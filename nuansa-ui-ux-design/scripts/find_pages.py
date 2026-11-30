#!/usr/bin/env python3
"""List every page, view, modal and tab in a project, so a redesign can't skip any.

Usage:
    python find_pages.py <project-root>                         # print the inventory
    python find_pages.py <project-root> --out REDESIGN-CHECKLIST.md
    python find_pages.py <project-root> --verify REDESIGN-CHECKLIST.md [--since <git-ref>]
    python find_pages.py <project-root> --json

What it finds (stdlib only, no project code is executed):
  - file-based routes: Next.js (app/ and pages/), Nuxt, SvelteKit, Remix, Astro,
    plain .html/.htm/.php pages
  - code-defined routes: React Router, Vue Router, Angular, Laravel routes/web.php
    (incl. Route::resource and Auth::routes), Express, Flask, Django urls.py, Rails routes.rb
  - server templates: Laravel Blade, Django/Jinja, Rails ERB, EJS/Pug/Handlebars/Nunjucks/
    Twig, Razor (.cshtml); partials and layouts are listed separately
  - per page: modals/dialogs/drawers and tab groups, which are easy to forget
  - shared components (Button, Input, Card, Table, Sidebar, Navbar…) and layouts
  - pages every site needs that weren't found (404, error, empty states), so they are
    either created or consciously skipped

The checklist groups pages into Auth, Dashboard/admin, Settings & profile, Public,
Errors & system, plus a Foundation section (tokens + core components) to do first.

--verify re-scans the project and fails (exit 1) when:
  - any checklist item is still "[ ]", or "[-]" (skipped) without a reason after " — "
  - a page exists in the project but is missing from the checklist
A ticked page that still calls native alert/confirm/prompt also fails. Leftover legacy
styling in a ticked page (inline styles other than custom properties, hard-coded hex
colors, <font>/<center>, bgcolor) is a warning, or a failure with --strict. With
--since <git-ref>, when a ticked page's file hasn't changed since that ref (a hint the
page was never actually touched; pages restyled only through shared CSS are fine, but
check their screenshots).
"""
import argparse
import datetime
import json
import os
import re
import subprocess
import sys
from collections import OrderedDict

SKIP_DIRS = {
    "node_modules", "vendor", "bower_components", "dist", "build", "out", ".next", ".nuxt",
    ".svelte-kit", ".output", ".vercel", "coverage", ".git", "storage", "__pycache__", ".venv",
    "venv", "env", ".cache", ".idea", ".vscode", "public/build", "tmp", "log", "logs",
    "ui-before", "ui-after", "ui-report", "responsive-report", "migrations", "seeders", "factories",
}
TEST_RE = re.compile(r"(\.test\.|\.spec\.|\.stories\.|__tests__|__mocks__|/tests?/|/e2e/|/cypress/)", re.I)
PARTIAL_DIRS = {
    "layouts", "layout", "partials", "partial", "includes", "include", "inc", "components",
    "component", "shared", "elements", "fragments", "widgets", "blocks", "sections", "parts",
}
EMAIL_DIRS = {"emails", "email", "mail", "mails", "notifications"}
NON_PAGE_PHP = re.compile(
    r"(^|/)(config|koneksi|connection|conn|db|database|functions?|helpers?|init|bootstrap|"
    r"autoload|setup|install|cron|ajax|api|proses|process|action|handler|logout|session|"
    r"upload|download|export|delete|hapus|insert|update|save|simpan)[\w-]*\.php$", re.I)

CATEGORIES = OrderedDict([
    ("auth", ("Auth", re.compile(
        r"log-?in|sign-?in|sign-?up|regist|daftar|masuk|forgot|lupa|reset|password|verif|otp|"
        r"2fa|two-?factor|confirm-?email|activate|aktivasi|auth|invite|magic-?link", re.I))),
    ("error", ("Errors & system", re.compile(
        r"(^|[/_.-])(404|403|401|419|429|500|503)([/_.-]|$)|not-?found|error|maintenance|"
        r"offline|forbidden|unauthori[sz]ed|expired|coming-?soon", re.I))),
    ("settings", ("Settings & profile", re.compile(
        r"setting|pengaturan|profil|account|akun|preference|billing|tagihan|subscription|"
        r"langganan|security|keamanan|notifications?-settings|password-change|team|members?", re.I))),
    ("dashboard", ("Dashboard / admin", re.compile(
        r"admin|dashboard|dasbor|panel|backoffice|back-office|cms|manage|kelola|console|"
        r"(^|/)app(/|$)|(^|/)portal(/|$)|(^|/)member(/|$)|(^|/)user/", re.I))),
    ("public", ("Public pages", re.compile(r".*"))),
])

MODAL_ID_RE = re.compile(r"""id\s*=\s*["']([\w:-]*(?:modal|dialog|drawer|offcanvas|popup|popover|sheet|lightbox)[\w:-]*)["']""", re.I)
DIALOG_TAG_RE = re.compile(r"""<dialog\b[^>]*?(?:id\s*=\s*["']([^"']+)["'])?""", re.I)
MODAL_COMPONENT_RE = re.compile(r"<([A-Z]\w*(?:Modal|Dialog|Drawer|Sheet|Popup|Popover|Lightbox))\b")
MODAL_CLASS_RE = re.compile(r"""class(?:Name)?\s*=\s*["'][^"']*\b(modal|offcanvas|drawer)\b(?![-_])""", re.I)
TAB_TARGET_RE = re.compile(r"""data-(?:bs-)?toggle\s*=\s*["'](?:tab|pill)["'][^>]*?(?:data-(?:bs-)?target|href)\s*=\s*["']#([\w-]+)""", re.I)
TAB_LABEL_RE = re.compile(r"""<(?:a|button|span|li|div)\b[^>]*class\s*=\s*["'][^"']*\b(?:tab|tab-item|tabs__item|nav-link)\b[^"']*["'][^>]*>\s*([^<]{1,40}?)\s*<""", re.I)
TABLIST_RE = re.compile(r"""role\s*=\s*["']tablist["']|\bnav-tabs\b|\bnav-pills\b|<(?:[A-Z]\w*)?Tabs?\b(?!\w)|<v-tabs\b|<el-tabs\b|<a-tabs\b|<mat-tab-group\b""")
LEGACY_RES = [
    ("inline style", re.compile(r"""\sstyle\s*=\s*(?:["'](?!\s*--)|\{\{?\s*(?!['"]?--))""")),  # style="--tint: …" (custom property only) is fine
    ("hex color in markup", re.compile(r"(?<!content=\")(?<!&)#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b(?![\w-])")),
    ("<font>/<center>/bgcolor", re.compile(r"<font\b|<center\b|\bbgcolor\s*=", re.I)),
    ("native alert/confirm/prompt", re.compile(r"(?<![\w.$])(?:window\.)?(?:alert|confirm|prompt)\s*\(")),
]

COMPONENT_KINDS = OrderedDict([
    ("Button", re.compile(r"button|btn", re.I)),
    ("Input / form field", re.compile(r"input|field|select|textarea|checkbox|radio|switch|toggle|form", re.I)),
    ("Card", re.compile(r"card|tile|panel", re.I)),
    ("Badge / status", re.compile(r"badge|chip|tag|pill|status|label", re.I)),
    ("Table / list", re.compile(r"table|datagrid|grid|list", re.I)),
    ("Modal / dialog", re.compile(r"modal|dialog|drawer|sheet|popup", re.I)),
    ("Toast / alert", re.compile(r"toast|alert|notif|snackbar|flash", re.I)),
    ("Navigation", re.compile(r"nav|header|topbar|sidebar|menu|footer|breadcrumb|tabs?", re.I)),
    ("Empty / loading / error", re.compile(r"empty|skeleton|loading|spinner|error", re.I)),
])


def rel(root, path):
    return os.path.relpath(path, root).replace(os.sep, "/")


def read(path, limit=400_000):
    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            return f.read(limit)
    except OSError:
        return ""


def walk(root):
    for dirpath, dirnames, filenames in os.walk(root):
        r = rel(root, dirpath)
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and f"{r}/{d}".lstrip("./") not in SKIP_DIRS and not d.startswith("."))
        for fn in sorted(filenames):
            p = os.path.join(dirpath, fn)
            rp = rel(root, p)
            if TEST_RE.search("/" + rp) or fn.endswith((".min.js", ".min.css", ".map")):
                continue
            yield p, rp


def is_partial(rp):
    parts = rp.lower().split("/")
    name = parts[-1]
    return name.startswith("_") or any(d in PARTIAL_DIRS for d in parts[:-1])


def is_email(rp):
    return any(d in EMAIL_DIRS for d in rp.lower().split("/")[:-1])


def looks_like_layout(rp):
    name = rp.lower().rsplit("/", 1)[-1]
    return bool(re.search(r"layout|base\.|master|app\.blade|main\.blade|template\.|_app\.|_document\.|root\.|^_?(header|footer|sidebar|navbar|nav|topbar|menu)\b", name)) or "/layouts/" in "/" + rp.lower()


def strip_ext(name):
    for ext in (".blade.php", ".html.erb", ".erb", ".cshtml"):
        if name.endswith(ext):
            return name[: -len(ext)]
    return os.path.splitext(name)[0]


def category_of(route, file):
    if route and re.search(r"\*|pathMatch|\[\.\.\.|\[\[\.\.\.", route):
        return "error"
    hay = f"{route or ''} {file or ''}"
    for key, (_, rx) in CATEGORIES.items():
        if rx.search(hay):
            return key
    return "public"


def pretty_name(route, file):
    base = route if route and route not in ("/",) else ""
    if not base and file:
        base = strip_ext(file.rsplit("/", 1)[-1])
        if base.lower() in ("index", "page", "+page", "_index"):
            d = file.rsplit("/", 2)
            base = d[-2] if len(d) > 2 else "Home"
    if not base or base == "/":
        return "Home"
    if re.search(r"\*|pathMatch|\[\.\.\.", base):
        return "404 / catch-all"
    base = re.sub(r"(/index)?\.(html?|php|aspx?|jsp)$", "", base.strip("/"))
    last = [s for s in re.split(r"/", base) if s][-1:] or ["Home"]
    s = re.sub(r"\.(html?|php|aspx?|jsp)$", "", last[0])
    if s.lower() in ("index", "page"):
        return "Home"
    s = re.sub(r"^[\[\(:$@{<]+|[\]\)}>]+$", "", s)
    s = re.sub(r"[-_]+", " ", s).strip()
    return (s[:1].upper() + s[1:]) if s else "Home"


def detect_stack(root):
    stack = set()
    pkg = read(os.path.join(root, "package.json"))
    for dep, name in [("\"next\"", "next"), ("\"nuxt\"", "nuxt"), ("@sveltejs/kit", "sveltekit"), ("@remix-run", "remix"),
                      ("\"astro\"", "astro"), ("react-router", "react-router"), ("vue-router", "vue-router"),
                      ("@angular/router", "angular"), ("\"express\"", "express"), ("\"vue\"", "vue"), ("\"react\"", "react")]:
        if dep in pkg:
            stack.add(name)
    if "laravel/framework" in read(os.path.join(root, "composer.json")):
        stack.add("laravel")
    if os.path.exists(os.path.join(root, "manage.py")):
        stack.add("django")
    if "rails" in read(os.path.join(root, "Gemfile")):
        stack.add("rails")
    req = read(os.path.join(root, "requirements.txt")) + read(os.path.join(root, "pyproject.toml"))
    if re.search(r"(?i)\bflask\b", req):
        stack.add("flask")
    if re.search(r"(?i)\bdjango\b", req):
        stack.add("django")
    return stack


class Inventory:
    def __init__(self, root):
        self.root = root
        self.pages = OrderedDict()   # key -> dict(route, file, source, category, subs)
        self.layouts = []
        self.components = []
        self.emails = []
        self.notes = []

    def add(self, route=None, file=None, source="", category=None, name=None):
        if route is not None:
            route = "/" + route.strip("/") if route.strip("/") else "/"
        if route and re.match(r"^/(api|_next|static|assets|storage|sanctum|livewire|telescope|horizon)(/|$)", route):
            return None
        key = file or f"route:{route}"
        if key in self.pages:
            p = self.pages[key]
            if route and not p["route"]:
                p["route"] = route
            if source and source not in p["source"]:
                p["source"] += f", {source}"
            return p
        if route and not file:
            for p in self.pages.values():  # same route already known from a file
                if p["route"] == route:
                    if source and source not in p["source"]:
                        p["source"] += f", {source}"
                    return p
        p = {"route": route, "file": file, "source": source, "name": name or pretty_name(route, file),
             "category": category or category_of(route, file), "subs": []}
        self.pages[key] = p
        return p

    def attach_file(self, route, file, source):
        """A route that renders a known view file: merge into one entry."""
        if file and file in self.pages:
            p = self.pages[file]
            if not p["route"] and route:
                p["route"] = "/" + route.strip("/") if route.strip("/") else "/"
                p["name"] = pretty_name(p["route"], file)
                p["category"] = category_of(p["route"], file)
            if source not in p["source"]:
                p["source"] += f", {source}"
            stale = f"route:{p['route']}"
            if stale in self.pages and stale != file:
                del self.pages[stale]
            return p
        return self.add(route, file, source)


# ---------- file-based routing ----------

def scan_files(inv, stack):
    root = inv.root
    files = list(walk(root))
    view_index = {}  # lowercase basename w/o ext -> rel path, for mapping router components
    for p, rp in files:
        low = rp.lower()
        name = rp.rsplit("/", 1)[-1]
        ext = os.path.splitext(name)[1].lower()

        # Next.js app router
        m = re.match(r"^(?:src/)?app/(.*?)(?:^|/)?(page|not-found|error|global-error|loading)\.(tsx|jsx|ts|js|mdx)$", rp)
        if m and ("next" in stack or "/page." in "/" + rp):
            segs = [s for s in m.group(1).split("/") if s and not re.match(r"^\(.*\)$", s) and not s.startswith("@")]
            kind = m.group(2)
            route = "/".join(segs)
            if kind == "page":
                inv.add(route, rp, "next app router")
            else:
                inv.add(route, rp, f"next {kind}", category="error" if kind != "loading" else None,
                        name={"not-found": "404 (not-found)", "error": "Error boundary", "global-error": "Global error", "loading": "Loading state"}[kind] + (f" · /{route}" if route else ""))
            continue
        if re.match(r"^(?:src/)?app/.*(layout|template)\.(tsx|jsx|ts|js)$", rp) and "next" in stack:
            inv.layouts.append(rp)
            continue
        # Next.js pages router / Nuxt / Astro
        m = re.match(r"^(?:src/)?pages/(.+)\.(tsx|jsx|ts|js|mdx|md|vue|astro|html)$", rp)
        if m and (stack & {"next", "nuxt", "astro"} or ext in (".vue", ".astro")):
            path = m.group(1)
            if path.startswith("api/") or path.split("/")[-1] in ("_app", "_document", "_middleware"):
                if path.split("/")[-1] in ("_app", "_document"):
                    inv.layouts.append(rp)
                continue
            if is_partial(path + ext) and "components" in path:
                continue
            path = re.sub(r"(^|/)index$", "", path)
            path = re.sub(r"(^|/)_(\w+)", r"\1[\2]", path) if "nuxt" in stack else path
            src = "nuxt pages" if ext == ".vue" else "astro pages" if ext == ".astro" else "next pages router"
            inv.add(path, rp, src, category="error" if re.match(r"^(404|500|_error|error)$", path) else None)
            continue
        # SvelteKit
        m = re.match(r"^src/routes/(.*?)\+(page|error|layout)\.svelte$", rp)
        if m:
            segs = [s for s in m.group(1).split("/") if s and not re.match(r"^\(.*\)$", s)]
            if m.group(2) == "page":
                inv.add("/".join(segs), rp, "sveltekit")
            elif m.group(2) == "error":
                inv.add("/".join(segs), rp, "sveltekit error", category="error", name="Error page" + (f" · /{'/'.join(segs)}" if segs else ""))
            else:
                inv.layouts.append(rp)
            continue
        # Remix (flat routes)
        m = re.match(r"^app/routes/([^/]+?)(?:/route)?\.(tsx|jsx|ts|js)$", rp)
        if m and "remix" in stack:
            segs = []
            for s in m.group(1).split("."):
                if s in ("_index", "index"):
                    continue
                if s.startswith("_"):
                    continue  # pathless layout
                segs.append(":" + s[1:] if s.startswith("$") else s.rstrip("_"))
            if m.group(1).startswith("api") or m.group(1).startswith("resources"):
                continue
            inv.add("/".join(segs), rp, "remix")
            continue

        # Server templates
        if low.endswith(".blade.php"):
            if is_email(rp):
                inv.emails.append(rp)
            elif looks_like_layout(rp) or is_partial(rp):
                (inv.layouts if looks_like_layout(rp) else inv.components).append(rp)
            elif low.startswith("resources/views/"):
                inv.add(None, rp, "blade view")
                view_index[strip_ext(rp[len("resources/views/"):]).replace("/", ".").lower()] = rp
            continue
        if ext == ".cshtml":
            n = name.lower()
            if n.startswith("_") or "/shared/" in "/" + low:
                (inv.layouts if "layout" in n else inv.components).append(rp)
            elif "/views/" in "/" + low or "/pages/" in "/" + low:
                inv.add(None, rp, "razor")
            continue
        if low.endswith((".html.erb", ".erb")) and "app/views/" in low:
            if is_email(rp) or "_mailer/" in low:
                inv.emails.append(rp)
            elif "/layouts/" in low:
                inv.layouts.append(rp)
            elif name.startswith("_"):
                inv.components.append(rp)
            else:
                inv.add(None, rp, "rails view")
            continue
        if ext in (".ejs", ".pug", ".hbs", ".handlebars", ".njk", ".twig", ".jinja", ".jinja2", ".j2", ".liquid", ".mustache") or (
                ext in (".html", ".htm") and re.search(r"(^|/)(templates|views)/", low)):
            if is_email(rp):
                inv.emails.append(rp)
            elif looks_like_layout(rp):
                inv.layouts.append(rp)
            elif is_partial(rp):
                inv.components.append(rp)
            else:
                inv.add(None, rp, "template")
                key = strip_ext(re.sub(r"^.*?(templates|views)/", "", rp)).lower()
                view_index[key] = rp
            continue
        # SPA view components (pages/views folders) — mapped to router entries below
        if ext in (".vue", ".jsx", ".tsx", ".svelte") and re.search(r"(^|/)(views|pages|screens|routes)/", low) and not is_partial(rp):
            inv.add(None, rp, "view component")
            view_index[strip_ext(name).lower()] = rp
            continue
        if ext in (".vue", ".jsx", ".tsx", ".svelte", ".js", ".ts") and re.search(r"(^|/)components?/", low):
            inv.components.append(rp)
            continue
        # Plain HTML / PHP pages
        if ext in (".html", ".htm"):
            if is_partial(rp) or looks_like_layout(rp) and "index" not in name:
                (inv.layouts if looks_like_layout(rp) else inv.components).append(rp)
                continue
            route = re.sub(r"(^|/)index\.html?$", r"\1", rp)
            inv.add(route, rp, "html file")
            continue
        if ext == ".php" and not low.startswith(("app/", "config/", "database/", "routes/", "tests/", "bootstrap/", "src/")):
            if NON_PAGE_PHP.search(rp) or is_partial(rp):
                if re.search(r"header|footer|sidebar|navbar|nav|menu|layout|template", name, re.I):
                    inv.layouts.append(rp)
                continue
            txt = read(p, 60_000)
            if not re.search(r"<(html|body|div|form|main|section|table|h1|h2)\b|include|require", txt, re.I):
                continue
            route = re.sub(r"(^|/)index\.php$", r"\1", rp)
            inv.add(route, rp, "php file")
            continue
    return files, view_index


# ---------- code-defined routes ----------

def map_view(view_index, ref):
    if not ref:
        return None
    k = ref.strip().lower().replace("\\", "/")
    k = re.sub(r"\.(vue|jsx|tsx|js|ts|svelte|html|ejs|pug|hbs|njk|twig|j2|jinja2?)$", "", k)
    for cand in (k, k.replace("/", "."), k.rsplit("/", 1)[-1]):
        if cand in view_index:
            return view_index[cand]
    return None


def scan_code_routes(inv, files, view_index, stack):
    for p, rp in files:
        low = rp.lower()
        ext = os.path.splitext(low)[1]
        if ext not in (".js", ".jsx", ".ts", ".tsx", ".vue", ".php", ".py", ".rb", ".mjs", ".cjs"):
            continue
        txt = read(p)
        if not txt:
            continue
        # Laravel
        if low.startswith("routes/") and ext == ".php":
            for m in re.finditer(r"Route::(get|view|any|match\([^)]*\))\(\s*['\"]([^'\"]*)['\"](\s*,\s*['\"]([\w.\-/]+)['\"])?", txt):
                f = map_view(view_index, m.group(4)) if m.group(1) == "view" else None
                inv.attach_file(m.group(2), f, "laravel route") if f else inv.add(m.group(2), None, "laravel route")
            for m in re.finditer(r"Route::resource\(\s*['\"]([^'\"]+)['\"]", txt):
                b = m.group(1).strip("/")
                for suffix, nm in (("", "index"), ("/create", "create"), ("/{id}", "show"), ("/{id}/edit", "edit")):
                    inv.add(b + suffix, None, "laravel resource", name=f"{pretty_name(b, None)} · {nm}")
            if re.search(r"Auth::routes\(", txt):
                for r_, n in (("login", "Login"), ("register", "Register"), ("password/reset", "Forgot password"),
                              ("password/reset/{token}", "Reset password"), ("password/confirm", "Confirm password"), ("email/verify", "Verify email")):
                    inv.add(r_, None, "Auth::routes()", category="auth", name=n)
            continue
        # Django
        if low.endswith("urls.py"):
            for m in re.finditer(r"\b(?:re_)?path\(\s*r?['\"]([^'\"]*)['\"]\s*,\s*(?!include)([^\n]*)", txt):
                route = re.sub(r"<(?:\w+:)?(\w+)>", r"{\1}", m.group(1)).lstrip("^").rstrip("$")
                tm = re.search(r"template_name\s*=\s*['\"]([^'\"]+)['\"]", m.group(2))
                f = map_view(view_index, tm.group(1)) if tm else None
                inv.attach_file(route, f, "django urls") if f else inv.add(route, None, "django urls")
            if "django.contrib.auth.urls" in txt:
                for r_, n in (("accounts/login", "Login"), ("accounts/password_reset", "Forgot password"),
                              ("accounts/password_change", "Change password"), ("accounts/reset/{token}", "Reset password")):
                    inv.add(r_, None, "django auth urls", category="auth", name=n)
            continue
        # Flask
        if ext == ".py":
            for m in re.finditer(r"@\w+\.(?:route|get)\(\s*['\"]([^'\"]+)['\"]", txt):
                body = txt[m.end(): m.end() + 1500]
                tm = re.search(r"render_template\(\s*['\"]([^'\"]+)['\"]", body)
                f = map_view(view_index, tm.group(1)) if tm else None
                inv.attach_file(m.group(1), f, "flask route") if f else (inv.add(m.group(1), None, "flask route") if tm or "flask" in stack else None)
            continue
        # Rails
        if low == "config/routes.rb":
            for m in re.finditer(r"^\s*get\s+['\"]([^'\"]+)['\"]", txt, re.M):
                inv.add(m.group(1), None, "rails routes")
            for m in re.finditer(r"^\s*resources?\s+:(\w+)", txt, re.M):
                b = m.group(1)
                for suffix, nm in (("", "index"), ("/new", "new"), ("/:id", "show"), ("/:id/edit", "edit")):
                    inv.add(b + suffix, None, "rails resources", name=f"{pretty_name(b, None)} · {nm}")
            if "devise_for" in txt:
                for r_, n in (("users/sign_in", "Login"), ("users/sign_up", "Register"), ("users/password/new", "Forgot password")):
                    inv.add(r_, None, "devise", category="auth", name=n)
            continue
        # JS routers
        is_router = re.search(r"react-router|createBrowserRouter|createRouter|vue-router|RouterModule|@angular/router|new\s+VueRouter|Routes\s*=", txt)
        if is_router and ext in (".js", ".jsx", ".ts", ".tsx", ".vue", ".mjs"):
            for m in re.finditer(r"<Route\b[^>]*?\bpath\s*=\s*\{?\s*[\"'`]([^\"'`]+)[\"'`]([^>]*)>", txt):
                em = re.search(r"element\s*=\s*\{\s*<\s*(\w+)|component\s*=\s*\{\s*(\w+)", m.group(2))
                f = map_view(view_index, (em.group(1) or em.group(2)) if em else None)
                inv.attach_file(m.group(1), f, "router") if f else inv.add(m.group(1), None, "router")
            spans = children_spans(txt)
            for m in re.finditer(r"\bpath\s*:\s*[\"'`]([^\"'`]*)[\"'`]", txt):
                if m.group(1).startswith(("http", "./", "../")):
                    continue
                route = m.group(1)
                if not route.startswith("/"):
                    for start, end, parent in spans:
                        if start < m.start() < end and parent is not None:
                            route = parent.rstrip("/") + "/" + route
                    route = route if route.startswith("/") else "/" + route
                body = txt[m.end(): m.end() + 400]
                cm = re.search(r"(?:component|element)\s*:\s*(?:<\s*)?(?:\(\)\s*=>\s*import\(\s*['\"]([^'\"]+)['\"]|(\w+))|loadComponent\s*:\s*\(\)\s*=>\s*import\(\s*['\"]([^'\"]+)['\"]", body)
                ref = (cm.group(1) or cm.group(2) or cm.group(3)) if cm else None
                f = map_view(view_index, ref.rsplit("/", 1)[-1] if ref else None)
                inv.attach_file(route, f, "router") if f else inv.add(route, None, "router")
            continue
        # Express
        if re.search(r"require\(['\"]express['\"]\)|from ['\"]express['\"]", txt):
            for m in re.finditer(r"\b(?:app|router)\.get\(\s*['\"`]([^'\"`]+)['\"`]", txt):
                body = txt[m.end(): m.end() + 1200]
                rm = re.search(r"\.render\(\s*['\"`]([^'\"`]+)['\"`]", body)
                f = map_view(view_index, rm.group(1)) if rm else None
                if f:
                    inv.attach_file(m.group(1), f, "express route")
                elif rm:
                    inv.add(m.group(1), None, "express route")


def children_spans(txt):
    """(start, end, absolute parent path) for every `children: [ … ]` block in a router file."""
    raw = []
    for m in re.finditer(r"children\s*:\s*\[", txt):
        depth, i = 1, m.end()
        while i < len(txt) and depth:
            c = txt[i]
            if c == "[":
                depth += 1
            elif c == "]":
                depth -= 1
            i += 1
        before = [pm for pm in re.finditer(r"\bpath\s*:\s*[\"'`]([^\"'`]*)[\"'`]", txt[: m.start()])]
        raw.append([m.start(), i, before[-1].group(1) if before else None, before[-1].start() if before else -1])
    raw.sort(key=lambda r: r[0])
    out = []
    for start, end, parent, ppos in raw:  # make parents absolute through outer spans
        if parent is not None and not parent.startswith("/"):
            for s2, e2, p2 in out:
                if s2 < ppos < e2 and p2:
                    parent = p2.rstrip("/") + "/" + parent
            parent = parent if parent.startswith("/") else "/" + parent
        out.append((start, end, parent))
    return out


VIEW_ROOT_RE = re.compile(r"^.*?(resources/views/|app/views/|templates/|views/|pages/)")
AUTH_VIEW_ALIASES = {
    "login": ["auth/login"], "register": ["auth/register"], "password/reset": ["auth/passwords/email", "auth/forgot-password"],
    "password/reset/{token}": ["auth/passwords/reset", "auth/reset-password"], "password/confirm": ["auth/passwords/confirm", "auth/confirm-password"],
    "email/verify": ["auth/verify", "auth/verify-email"], "accounts/login": ["registration/login"],
    "accounts/password_reset": ["registration/password_reset_form"], "users/sign_in": ["devise/sessions/new"], "users/sign_up": ["devise/registrations/new"],
}


def merge_routes_with_views(inv):
    """Attach route-only entries (from route files) to the template that renders them, by convention."""
    by_view = {}
    for key, p in inv.pages.items():
        if p["file"] and not p["route"]:
            v = strip_ext(VIEW_ROOT_RE.sub("", p["file"])).lower()
            by_view[v] = key
    for key in [k for k, p in inv.pages.items() if not p["file"] and p["route"]]:
        p = inv.pages[key]
        r = p["route"].strip("/").lower()
        plain = re.sub(r"/\{[^}]+\}|/:\w+|/<[^>]+>", "", r)
        cands = list(AUTH_VIEW_ALIASES.get(r, []))
        action = re.search(r"· (index|create|new|show|edit)$", p["name"])
        if action:
            cands.append(f"{plain}/{action.group(1)}".replace("/edit/edit", "/edit"))
            cands.append(re.sub(r"/(create|new|edit)$", "", plain) + "/" + action.group(1))
        cands += [plain, f"{plain}/index", f"auth/{plain}", (plain or "welcome"), "home" if not plain else plain]
        for c in cands:
            c = c.strip("/")
            if c in by_view and by_view[c] in inv.pages:
                target = inv.pages[by_view[c]]
                target["route"] = p["route"]
                target["source"] += f", {p['source']}"
                target["category"] = category_of(p["route"], target["file"])
                if p["category"] == "auth":
                    target["category"] = "auth"
                if re.search(r"Auth::routes|auth urls|devise", p["source"]):
                    target["name"] = p["name"]
                del inv.pages[key]
                del by_view[c]
                break


# ---------- per-page sub-views ----------

def scan_subviews(inv):
    for p in inv.pages.values():
        if not p["file"]:
            continue
        txt = read(os.path.join(inv.root, p["file"]))
        subs = []
        seen = set()
        for rx, label in ((MODAL_ID_RE, "Modal"), (DIALOG_TAG_RE, "Dialog"), (MODAL_COMPONENT_RE, "Modal")):
            for m in rx.finditer(txt):
                ident = (m.group(1) or "").strip()
                if label == "Dialog" and not ident:
                    ident = f"<dialog> #{len([s for s in subs if s.startswith('Dialog')]) + 1}"
                if not ident or ident.lower() in seen or re.search(r"(?i)(close|title|body|header|footer|content|label|backdrop|toggle|trigger|btn|button)$", ident):
                    continue
                seen.add(ident.lower())
                subs.append(f"{label}: `{ident}` — opens, fits 375px, Esc closes, focus moves in")
        if not any(s.startswith(("Modal", "Dialog")) for s in subs) and MODAL_CLASS_RE.search(txt):
            subs.append("Modal(s): markup with a modal/drawer class")
        tabs = sorted(set(TAB_TARGET_RE.findall(txt)))
        labels = list(OrderedDict.fromkeys(l.strip() for l in TAB_LABEL_RE.findall(txt) if l.strip() and not l.strip().startswith(("{", "<", "@"))))
        if tabs:
            subs.append("Tabs: " + ", ".join(f"`#{t}`" for t in tabs[:12]) + (" …" if len(tabs) > 12 else "") + " — each panel")
        elif labels:
            subs.append("Tabs: " + ", ".join(f"\"{l}\"" for l in labels[:12]) + (" …" if len(labels) > 12 else "") + " — each panel")
        elif TABLIST_RE.search(txt) or re.search(r"showTab\(|switchTab\(|setTab\(|activeTab|selectedTab|currentTab", txt):
            subs.append("Tabs: every tab panel")
        if re.search(r"<form\b|<Form\b|useForm\(|v-model", txt):
            subs.append("Form: empty submit shows inline errors · loading button · success toast · server error")
        if re.search(r"<table\b|<Table\b|DataTable|v-data-table|el-table", txt):
            subs.append("Table/list: loading · empty state · error + retry · many rows · mobile layout")
        p["subs"] = subs[:14]


def expected_missing(inv, stack):
    """Pages most sites need; flag those not found so they're created or consciously skipped."""
    cats = {p["category"] for p in inv.pages.values()}
    hay = " ".join(f"{p['route'] or ''} {p['file'] or ''}".lower() for p in inv.pages.values())
    missing = []
    if not re.search(r"404|not-?found", hay):
        missing.append(("error", "404 page (not found in project)"))
    if not re.search(r"(^|[/_. -])(500|error)", hay):
        missing.append(("error", "Error / 500 page (not found in project)"))
    has_login = re.search(r"log-?in|sign-?in|masuk", hay)
    if has_login and not re.search(r"forgot|lupa|password/reset|password_reset|reset", hay):
        missing.append(("auth", "Forgot / reset password (login exists, reset page not found)"))
    if has_login and not re.search(r"regist|sign-?up|daftar", hay):
        missing.append(("auth", "Register / sign up (not found — fine if accounts are invite-only)"))
    if "dashboard" in cats and "settings" not in cats:
        missing.append(("settings", "Profile / settings page (dashboard exists, none found)"))
    return missing


# ---------- output ----------

def build(root):
    stack = detect_stack(root)
    inv = Inventory(root)
    files, view_index = scan_files(inv, stack)
    scan_code_routes(inv, files, view_index, stack)
    merge_routes_with_views(inv)
    scan_subviews(inv)
    inv.missing = expected_missing(inv, stack)
    inv.stack = sorted(stack) or ["plain files"]
    return inv


def line_for(p):
    route = f"`{p['route']}`" if p["route"] else "(route not mapped)"
    file = f"`{p['file']}`" if p["file"] else f"defined in {p['source']}"
    return f"- [ ] **{p['name']}** — {route} — {file}"


def checklist(inv):
    out = []
    pages = list(inv.pages.values())
    n_sub = sum(len(p["subs"]) for p in pages)
    today = datetime.date.today().isoformat()
    out.append("# Redesign checklist\n")
    out.append(f"Generated by `find_pages.py` on {today} · stack: {', '.join(inv.stack)} · "
               f"{len(pages)} pages/views · {n_sub} modals/tabs/forms/tables · "
               f"{len(inv.layouts)} layouts · {len(inv.components)} partials/components\n")
    out.append("Rules: work top to bottom, a few pages per batch. Tick `[x]` only when the page (and every sub-item "
               "under it) uses the new tokens/components, has no legacy styling left, and was checked at 375px and "
               "1280px. Never delete a line: if something is truly out of scope, mark it `[-]` and write the reason "
               "after \" — \". Add pages you discover by hand. Finish with "
               "`python <skill>/scripts/find_pages.py . --verify REDESIGN-CHECKLIST.md`.\n")
    out.append("## 0. Foundation (before any page)\n")
    out.append("- [ ] Tokens: colors (60-30-10), spacing 4/8 scale, type scale (1–2 families), radius, shadow, control heights")
    out.append("- [ ] Button: primary / secondary / ghost / danger · heights 40 (default) and 32 (sm) · one radius · max 1 primary per area")
    out.append("- [ ] Form field: input / select / textarea / checkbox / switch + label, hint, error, disabled")
    out.append("- [ ] Card · Badge/status · Table (+ mobile) · Modal/dialog · Toast · Empty / loading / error states")
    for lay in sorted(set(inv.layouts))[:30]:
        out.append(f"- [ ] Layout: `{lay}`")
    if not inv.layouts:
        out.append("- [ ] Layouts: public header/footer, dashboard sidebar + topbar, auth layout (none detected — find or create them)")
    out.append("")
    order = ["auth", "dashboard", "settings", "public", "error"]
    titles = {k: v[0] for k, v in CATEGORIES.items()}
    num = 1
    for cat in order:
        items = [p for p in pages if p["category"] == cat]
        extra = [m for c, m in inv.missing if c == cat]
        if not items and not extra:
            continue
        out.append(f"## {num}. {titles[cat]} ({len(items)})\n")
        num += 1
        for p in sorted(items, key=lambda x: ((x["route"] or "~"), x["file"] or "")):
            out.append(line_for(p))
            for s in p["subs"]:
                out.append(f"  - [ ] {s}")
        for m in extra:
            out.append(f"- [ ] {m}")
        out.append("")
    if inv.emails:
        out.append(f"## {num}. Emails ({len(inv.emails)})\n")
        num += 1
        for e in inv.emails[:40]:
            out.append(f"- [ ] Email template — `{e}`")
        out.append("")
    if inv.components:
        out.append(f"## {num}. Shared partials & components ({len(inv.components)}) — restyle once, used everywhere\n")
        num += 1
        groups = OrderedDict((k, []) for k in COMPONENT_KINDS)
        groups["Other"] = []
        for c in sorted(set(inv.components)):
            base = c.rsplit("/", 1)[-1]
            kind = next((k for k, rx in COMPONENT_KINDS.items() if rx.search(base)), "Other")
            groups[kind].append(c)
        for k, cs in groups.items():
            if cs:
                shown = ", ".join(f"`{c}`" for c in cs[:15]) + (f" (+{len(cs) - 15} more)" if len(cs) > 15 else "")
                out.append(f"- [ ] {k}: {shown}")
        out.append("")
    out.append(f"## {num}. States on every data page\n")
    out.append("- [ ] Empty state (no data yet / no results for a filter)")
    out.append("- [ ] Loading (skeleton matching the final layout)")
    out.append("- [ ] Error + retry; field-level form errors")
    out.append("- [ ] Long text, big numbers, many rows (`responsive_check.js --stress`)")
    out.append("")
    out.append("## Final verification\n")
    out.append("- [ ] `find_pages.py --verify` passes (no `[ ]` left, no page missing)")
    out.append("- [ ] `state_check.js` clean on every route (empty forms, modals, empty/error/slow data, hover + focus)")
    statics = [p["route"] for p in pages if p["route"] and not re.search(r"[\[\]:{}<>$*]", p["route"])]
    if statics:
        shown = " ".join(sorted(set(statics))[:60])
        out.append(f"- [ ] `responsive_check.js` clean on every route: `--paths {shown}`")
    else:
        out.append("- [ ] `responsive_check.js` clean on every page")
    dyn = sorted({p["route"] for p in pages if p["route"] and re.search(r"[\[\]:{}<>$*]", p["route"])})
    if dyn:
        out.append(f"- [ ] Dynamic routes checked with a real sample value: {', '.join(f'`{d}`' for d in dyn[:20])}")
    out.append("- [ ] Pages behind login checked too (`--storage state.json` or `--cookie`)")
    out.append("- [ ] Feature inventory walked: every form, button, link and confirm still works")
    out.append("")
    if inv.notes:
        out.append("Notes: " + " ".join(inv.notes))
    return "\n".join(out)


def summary(inv):
    pages = list(inv.pages.values())
    by = OrderedDict()
    for p in pages:
        by.setdefault(p["category"], []).append(p)
    lines = [f"Stack: {', '.join(inv.stack)}", f"{len(pages)} pages/views found:"]
    for cat, items in by.items():
        lines.append(f"  {CATEGORIES[cat][0]}: {len(items)}")
        for p in items[:200]:
            subs = f"  [{'; '.join(p['subs'])}]" if p["subs"] else ""
            lines.append(f"    - {p['name']}  {p['route'] or ''}  {p['file'] or '(' + p['source'] + ')'}{subs}")
    for c, m in inv.missing:
        lines.append(f"  ? {CATEGORIES[c][0]}: {m}")
    lines.append(f"Layouts: {len(inv.layouts)} · partials/components: {len(inv.components)} · emails: {len(inv.emails)}")
    lines.append("Write the checklist with --out REDESIGN-CHECKLIST.md")
    return "\n".join(lines)


# ---------- verify ----------

def changed_since(root, ref):
    try:
        out = subprocess.run(["git", "-C", root, "diff", "--name-only", ref], capture_output=True, text=True, check=True).stdout
        untracked = subprocess.run(["git", "-C", root, "ls-files", "--others", "--exclude-standard"], capture_output=True, text=True).stdout
        top = subprocess.run(["git", "-C", root, "rev-parse", "--show-prefix"], capture_output=True, text=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError) as e:
        print(f"(--since skipped: {e})")
        return None
    files = set()
    for f in (out + "\n" + untracked).splitlines():
        f = f.strip()
        if not f:
            continue
        if top and f.startswith(top):
            f = f[len(top):]
        files.add(f)
    return files


def verify(inv, checklist_path, since=None, strict=False):
    text = read(checklist_path)
    if not text:
        print(f"Checklist not found or empty: {checklist_path}")
        return 1
    problems, warnings = [], []
    open_items, bad_skips, done_files = [], [], []
    for ln, line in enumerate(text.splitlines(), 1):
        if "find_pages.py --verify" in line or "find_pages.py` --verify" in line:
            continue  # the line about this very check
        m = re.match(r"^\s*[-*]\s*\[( |x|X|-|~)\]\s*(.*)$", line)
        if not m:
            continue
        mark, body = m.group(1), m.group(2)
        if mark == " ":
            open_items.append((ln, body))
        elif mark in "-~" and not re.search(r"\s[—–-]{1,2}\s*\S.{3,}$", body.split("`")[-1] if "`" in body else body):
            bad_skips.append((ln, body))
        elif mark in "xX":
            for f in re.findall(r"`([^`]+\.[\w.]+)`", body):
                done_files.append(f)
    if open_items:
        problems.append(f"{len(open_items)} item(s) still open:")
        problems += [f"    line {ln}: {b[:110]}" for ln, b in open_items[:40]]
        if len(open_items) > 40:
            problems.append(f"    … +{len(open_items) - 40} more")
    if bad_skips:
        problems.append(f"{len(bad_skips)} skipped item(s) without a reason (write ' — why' after the item):")
        problems += [f"    line {ln}: {b[:110]}" for ln, b in bad_skips[:20]]
    missing = [p for p in inv.pages.values() if (p["file"] and p["file"] not in text) or (not p["file"] and p["route"] and f"`{p['route']}`" not in text)]
    if missing:
        problems.append(f"{len(missing)} page(s) exist in the project but are not in the checklist:")
        problems += [f"    {p['name']} — {p['route'] or ''} {p['file'] or p['source']}" for p in missing[:40]]
    # legacy styling left in ticked pages (native dialogs always fail; the rest fail with --strict)
    legacy = []
    for f in sorted(set(done_files)):
        path = os.path.join(inv.root, f)
        if not os.path.isfile(path) or not re.search(r"\.(html?|php|vue|jsx|tsx|svelte|astro|erb|ejs|hbs|njk|twig|cshtml|j2|jinja2?)$", f):
            continue
        if f in inv.emails or is_email(f):
            continue  # email templates need inline styles and tables; judge them in an email client preview
        txt = read(path)
        counts = {label: len(rx.findall(txt)) for label, rx in LEGACY_RES}
        hits = [f"{label}×{n}" for label, n in counts.items() if n]
        if counts["native alert/confirm/prompt"]:
            problems.append(f"ticked but still calls native alert/confirm/prompt: {f} — use UI.toast/UI.confirm (ui-feedback.js)")
            legacy.append(f)
        elif hits:
            (problems if strict else warnings).append(f"ticked but still has legacy styling: {f} ({', '.join(hits)})")
            if strict:
                legacy.append(f)
    if since:
        changed = changed_since(inv.root, since)
        if changed is not None:
            for f in sorted(set(done_files)):
                if os.path.isfile(os.path.join(inv.root, f)) and f not in changed:
                    warnings.append(f"ticked but unchanged since {since}: {f} — confirm in the screenshots that it really got the new design")
    for line in problems:
        print("✗ " + line if not line.startswith("    ") else line)
    for w in warnings[:60]:
        print("! " + w)
    total = len(open_items) + len(bad_skips) + len(missing) + len(legacy)
    if total:
        print(f"\nNOT DONE — {total} problem(s). Keep going until this passes; don't report the redesign as finished.")
        return 1
    print(f"\nChecklist complete: every page ticked{' (review the warnings above)' if warnings else ''}.")
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("root", nargs="?", default=".")
    ap.add_argument("--out", help="write the Markdown checklist to this file (won't overwrite an existing one unless --force)")
    ap.add_argument("--force", action="store_true", help="overwrite --out if it exists")
    ap.add_argument("--verify", metavar="CHECKLIST", help="check a checklist against the project")
    ap.add_argument("--since", metavar="GIT_REF", help="with --verify: warn about ticked pages whose file didn't change since this ref")
    ap.add_argument("--strict", action="store_true", help="with --verify: legacy styling in a ticked page (inline styles, hex colors, <font>) is a failure, not a warning")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    root = os.path.abspath(a.root)
    if not os.path.isdir(root):
        sys.exit(f"Not a directory: {root}")
    inv = build(root)
    if a.verify:
        sys.exit(verify(inv, a.verify if os.path.isabs(a.verify) else os.path.join(os.getcwd(), a.verify), a.since, a.strict))
    if a.json:
        print(json.dumps({"stack": inv.stack, "pages": list(inv.pages.values()), "missing": inv.missing,
                          "layouts": inv.layouts, "components": inv.components, "emails": inv.emails}, indent=2))
        return
    if a.out:
        if os.path.exists(a.out) and not a.force:
            sys.exit(f"{a.out} exists — keep ticking it, or re-run with --force to regenerate (ticks are lost). Use --verify to find new pages.")
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(checklist(inv) + "\n")
        print(f"Wrote {a.out}: {len(inv.pages)} pages/views, {sum(len(p['subs']) for p in inv.pages.values())} sub-items.")
        print(summary(inv))
        return
    print(summary(inv))


if __name__ == "__main__":
    main()
