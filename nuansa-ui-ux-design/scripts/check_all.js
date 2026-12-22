#!/usr/bin/env node
/**
 * check_all.js — run every check of the skill with one command and print PASS / FAIL.
 *
 * Usage:
 *   node check_all.js --root .                                   # static HTML: served automatically
 *   node check_all.js --root . --url http://localhost:8000       # app already running
 *   node check_all.js --root . --url http://localhost:8000 --storage .auth/state.json --since <baseline-commit>
 *
 * Options:
 *   --root <dir>         Project root (default: current directory).
 *   --url <base>         Base URL of the running app. Without it, a plain HTML project is
 *                        served on a free local port; other stacks need the app running.
 *   --storage <file>     Logged-in session from login_state.js. Dashboard/settings routes are
 *                        checked with it; auth/public/error routes without it (logged out).
 *   --checklist <file>   Coverage checklist (default: REDESIGN-CHECKLIST.md in --root).
 *   --since <git-ref>    Baseline commit for the coverage gate's "file never changed" warning.
 *   --paths <p...>       Check only these routes instead of every static route found.
 *   --widths <list>      Default 375,768,1280 (phone, tablet, laptop). --full uses 375,768,1024,1280,1440 + a11y + perf.
 *   --full               All widths, accessibility (axe) and performance.
 *   --matrix             Responsive pass at 320,360,390,768,1024,1366,1920 and 844x390 (overrides
 *                        --widths). Use it for the final check.
 *   --dark               Add a second responsive pass in the dark theme; fails if the page stays light.
 *                        Contrast is measured only with --full and axe-core installed.
 *   --stress             Add the stress pass (long text, big numbers).
 *   --no-states          Skip state_check.js (forms, modals, data states, hover/focus).
 *   --no-composition     Skip composition_check.js (balanced gaps, bottom stack, edges).
 *   --devices [set]      Add device_check.js: emulated phones and tablets, portrait and landscape
 *                        (touch targets, tablet stretch, two navigations, keyboard, rotation…).
 *                        Optional set: default | quick | phones | tablets | all (default: default).
 *                        Use it for mobile web apps, PWAs and anything used on tablets.
 *   --pwa                Add pwa_check.js: manifest, icons, head tags, service worker, offline,
 *                        install/update UI. --pwa-light for sites that only need manifest + icons.
 *   --out <dir>          Reports and screenshots (default: ui-check).
 *
 * Steps:
 *   1. Coverage gate     find_pages.py --verify <checklist> (skipped with a warning if there's no checklist)
 *   2. Native dialogs    find_native_dialogs.py (0 alert/confirm/prompt in app code)
 *   3. Responsive + design, logged out   responsive_check.js on auth / public / error routes
 *   4. Responsive + design, logged in    responsive_check.js on dashboard / settings routes (with --storage)
 *      + state_check.js on the same routes: empty-form validation, modals, empty/error/slow data, hover/focus
 *      + composition_check.js on the same routes: dead gaps, touching surfaces, bottom stack, near-miss edges (3 phone heights, tablet, desktop)
 *   5. Buttons across all pages          same heights and corners everywhere (logged-in and logged-out pages together)
 *   6. Style fragmentation (info)        style_audit.py summary
 *   Optional: Devices (--devices)        device_check.js on the same routes and sessions
 *   Optional: PWA (--pwa / --pwa-light)  pwa_check.js (a manifest in the project without --pwa is reported as info)
 * Exit code 0 only when every step passes. Dynamic routes (/produk/[id], /users/:id) are
 * listed but not visited: check them with --paths and a real id.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawnSync, spawn } = require('child_process');

const HERE = __dirname;
const PY = process.env.PYTHON || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python');

function parseArgs(argv) {
  const a = { root: '.', widths: '375,768,1280', out: 'ui-check', paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], next = () => argv[++i];
    if (k === '--root') a.root = next();
    else if (k === '--url') a.url = next();
    else if (k === '--storage') a.storage = next();
    else if (k === '--checklist') a.checklist = next();
    else if (k === '--since') a.since = next();
    else if (k === '--widths') a.widths = next();
    else if (k === '--full') a.full = true;
    else if (k === '--matrix') a.matrix = true;
    else if (k === '--dark') a.dark = true;
    else if (k === '--stress') a.stress = true;
    else if (k === '--no-states') a.noStates = true;
    else if (k === '--no-composition') a.noComposition = true;
    else if (k === '--devices') a.devices = argv[i + 1] && !argv[i + 1].startsWith('--') ? next() : 'default';
    else if (k === '--pwa') a.pwa = 'full';
    else if (k === '--pwa-light') a.pwa = 'light';
    else if (k === '--out') a.out = next();
    else if (k === '--paths') { while (argv[i + 1] && !argv[i + 1].startsWith('--')) a.paths.push(next()); }
    else if (k === '--help' || k === '-h') a.help = true;
  }
  return a;
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// Async variant: the built-in static server lives in this process, so a blocking spawn would deadlock it.
function runAsync(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args);
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => resolve({ code, out }));
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.avif': 'image/avif' };

function serveStatic(root) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let file = path.join(root, p);
      if (!file.startsWith(path.resolve(root))) { res.writeHead(403); return res.end(); }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      if (!fs.existsSync(file) && fs.existsSync(file + '.html')) file += '.html';
      if (!fs.existsSync(file)) {
        const nf = path.join(root, '404.html');
        res.writeHead(404, { 'Content-Type': MIME['.html'] });
        return res.end(fs.existsSync(nf) ? fs.readFileSync(nf) : 'Not found');
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` }));
  });
}

// Is there a web app manifest anywhere in the project (outside dependencies/builds)?
function hasManifest(root) {
  const skip = /^(node_modules|vendor|\.git|dist|build|\.next|\.nuxt|coverage|ui-check)$/;
  let found = false;
  (function walk(dir, depth) {
    if (found || depth > 6) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const e of entries) {
      if (found) return;
      if (e.isDirectory()) { if (!skip.test(e.name)) walk(path.join(dir, e.name), depth + 1); }
      else if (/^(manifest\.webmanifest|site\.webmanifest|manifest\.json)$/i.test(e.name)) {
        try { const j = JSON.parse(fs.readFileSync(path.join(dir, e.name), 'utf8')); found = !!(j.icons || j.start_url || j.display); } catch (err) { /* not a web manifest */ }
      }
    }
  })(root, 0);
  return found;
}

function lastLine(out, re) {
  const lines = out.trim().split('\n').filter((l) => re.test(l));
  return lines.length ? lines[lines.length - 1].trim() : '';
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*?/, '').replace(/^ \* ?/gm, ''));
    return;
  }
  const root = path.resolve(args.root);
  const out = path.resolve(args.out);
  fs.mkdirSync(out, { recursive: true });
  const checklist = path.resolve(args.checklist || path.join(root, 'REDESIGN-CHECKLIST.md'));
  const results = [];
  const add = (name, status, detail) => { results.push({ name, status, detail }); console.log(`\n${status === 'PASS' ? '✓' : status === 'FAIL' ? '✗' : '•'} ${name}: ${status}${detail ? ' — ' + detail : ''}`); };

  // 1. Coverage gate
  if (fs.existsSync(checklist)) {
    const r = run(PY, [path.join(HERE, 'find_pages.py'), root, '--verify', checklist, ...(args.since ? ['--since', args.since] : [])]);
    console.log(r.out.trim().split('\n').slice(0, 40).join('\n'));
    add('Coverage (find_pages --verify)', r.code === 0 ? 'PASS' : 'FAIL', lastLine(r.out, /NOT DONE|complete/));
  } else {
    add('Coverage (find_pages --verify)', 'FAIL', `no checklist at ${path.relative(process.cwd(), checklist)} — create it in Phase 1: find_pages.py ${args.root} --out REDESIGN-CHECKLIST.md`);
  }

  // 2. Native dialogs
  {
    const r = run(PY, [path.join(HERE, 'find_native_dialogs.py'), root]);
    add('Native alert/confirm/prompt', r.code === 0 ? 'PASS' : 'FAIL', r.out.trim().split('\n')[0]);
    if (r.code !== 0) console.log(r.out.trim().split('\n').slice(1, 25).join('\n'));
  }

  // Routes from the project scan
  const scan = run(PY, [path.join(HERE, 'find_pages.py'), root, '--json']);
  let pages = [];
  let stack = [];
  try { const j = JSON.parse(scan.out.slice(scan.out.indexOf('{'))); pages = j.pages; stack = j.stack; } catch (e) { console.log('(could not read the page scan: ' + scan.out.slice(0, 200) + ')'); }
  const isDynamic = (r) => /[\[\]:{}<>$*]/.test(r);
  const routes = pages.filter((p) => p.route);
  const dyn = [...new Set(routes.filter((p) => isDynamic(p.route)).map((p) => p.route))];
  let groups;
  if (args.paths.length) {
    // With a session, auth pages still run logged out (a logged-in user is usually redirected away from /login).
    const authRe = /log-?in|sign-?in|sign-?up|regist|daftar|masuk|forgot|lupa|reset|verif|^\/?$|404|error/i;
    groups = args.storage ? { public: args.paths.filter((p) => authRe.test(p)), app: args.paths.filter((p) => !authRe.test(p)) } : { public: args.paths, app: [] };
  } else {
    const pick = (cats) => [...new Set(routes.filter((p) => !isDynamic(p.route) && cats.includes(p.category)).map((p) => p.route))].sort();
    groups = { public: pick(['auth', 'public', 'error']), app: pick(['dashboard', 'settings']) };
    if (!args.storage) { groups.public = [...groups.public, ...groups.app]; groups.app = []; }
  }

  // Base URL
  let base = args.url, server = null;
  if (!base) {
    const staticSite = stack.includes('plain files') && pages.some((p) => /\.html?$/.test(p.file || ''));
    if (staticSite) {
      ({ server, url: base } = await serveStatic(root));
      console.log(`\n(serving ${root} at ${base})`);
    }
  }

  const rcArgs = (list, sub, storage) => [path.join(HERE, 'responsive_check.js'), '--url', base, '--paths', ...list, '--out', path.join(out, sub),
    ...(args.matrix ? ['--matrix'] : ['--widths', args.full ? '375,768,1024,1280,1440' : args.widths]), ...(args.full ? [] : ['--no-a11y', '--no-perf']), ...(args.stress ? ['--stress'] : []),
    ...(storage ? ['--storage', storage] : [])];
  const reports = [];
  if (!base) {
    add('Responsive + design', 'FAIL', `start the app (e.g. npm run dev / php artisan serve / python manage.py runserver) and pass --url — stack: ${stack.join(', ')}`);
  } else {
    for (const [key, label, storage] of [['public', 'logged out: auth / public / error', null], ['app', 'logged in: dashboard / settings', args.storage]]) {
      const list = groups[key];
      if (!list.length) continue;
      const r = await runAsync(process.execPath, rcArgs(list, key, storage));
      const failing = r.out.split('\n').filter((l) => /^✗|^\s{4}\S/.test(l)).slice(0, 60);
      if (failing.length) console.log(failing.join('\n'));
      add(`Responsive + design (${label}, ${list.length} route${list.length > 1 ? 's' : ''})`, r.code === 0 ? 'PASS' : 'FAIL', lastLine(r.out, /issue\(s\) found|No issues found/).replace(/ — screenshots.*/, ''));
      const rep = path.join(out, key, 'report.json');
      if (fs.existsSync(rep)) reports.push(...JSON.parse(fs.readFileSync(rep, 'utf8')));
      if (args.dark) {
        const dk = await runAsync(process.execPath, [...rcArgs(list, `${key}-dark`, storage), '--dark', '--no-perf']);
        const dkLines = dk.out.split('\n').filter((l) => /^✗|^\s{4}(?!\(info\))\S/.test(l)).slice(0, 40);
        if (dkLines.length) console.log(dkLines.join('\n'));
        add(`Dark theme (${label})`, dk.code === 0 ? 'PASS' : 'FAIL', lastLine(dk.out, /issue\(s\) found|No issues found/).replace(/ — screenshots.*/, '') + ' — look at the -dark screenshots');
      }
      if (!args.noStates) {
        const st = await runAsync(process.execPath, [path.join(HERE, 'state_check.js'), '--url', base, '--paths', ...list, '--out', path.join(out, `states-${key}`), ...(storage ? ['--storage', storage] : [])]);
        const stLines = st.out.split('\n').filter((l) => /^✗|^\s{4}(?!\(info\))\S/.test(l)).slice(0, 40);
        if (stLines.length) console.log(stLines.join('\n'));
        add(`States & interactions (${label})`, st.code === 0 ? 'PASS' : 'FAIL', lastLine(st.out, /issue\(s\) found|No issues found/).replace(/ — state screenshots.*/, '') + ' — forms empty, modals, empty/error/loading data, hover/focus');
      }
      if (!args.noComposition) {
        const cp = await runAsync(process.execPath, [path.join(HERE, 'composition_check.js'), '--url', base, '--paths', ...list, '--out', path.join(out, `composition-${key}`), ...(storage ? ['--storage', storage] : [])]);
        const cpLines = cp.out.split('\n').filter((l) => /^✗|^\s{4}(?!\(info\))\S/.test(l)).slice(0, 40);
        if (cpLines.length) console.log(cpLines.join('\n'));
        add(`Composition (${label})`, cp.code === 0 ? 'PASS' : 'FAIL', lastLine(cp.out, /issue\(s\) found|No issues found/).replace(/ — annotated screenshots.*/, '') + ' — balanced gaps, bottom stack, edges');
      }
    }
    if (args.devices) {
      for (const [key, label, storage] of [['public', 'logged out', null], ['app', 'logged in', args.storage]]) {
        const list = groups[key];
        if (!list.length) continue;
        const dv = await runAsync(process.execPath, [path.join(HERE, 'device_check.js'), '--url', base, '--paths', ...list, '--devices', args.devices, '--out', path.join(out, `devices-${key}`), ...(storage ? ['--storage', storage] : [])]);
        const dvLines = dv.out.split('\n').filter((l) => /^✗|^\s{4}(?!\(info\))\S/.test(l)).slice(0, 40);
        if (dvLines.length) console.log(dvLines.join('\n'));
        add(`Phones & tablets (${label}, devices: ${args.devices})`, dv.code === 0 ? 'PASS' : 'FAIL', lastLine(dv.out, /issue\(s\) found|No issues found/).replace(/ — device screenshots.*/, '') + ' — touch, tablet layout, keyboard, rotation');
      }
    }
    if (args.pwa) {
      const list = args.storage ? [...groups.public, ...groups.app] : groups.public;
      const pw = await runAsync(process.execPath, [path.join(HERE, 'pwa_check.js'), '--url', base, ...(list.length ? ['--paths', ...list] : []), '--root', root, '--out', path.join(out, 'pwa'),
        ...(args.pwa === 'light' ? ['--light'] : []), ...(args.storage ? ['--storage', args.storage] : [])]);
      const pwLines = pw.out.split('\n').filter((l) => /^\s{4}(?!\(info\))\S/.test(l)).slice(0, 30);
      if (pwLines.length) console.log(pwLines.join('\n'));
      add(`PWA${args.pwa === 'light' ? ' (light)' : ''}`, pw.code === 0 ? 'PASS' : 'FAIL', lastLine(pw.out, /issue\(s\) found|No issues found/).replace(/ — report\.json.*/, '') + ' — manifest, icons, service worker, offline, install/update');
    }
    if (!args.storage && routes.some((p) => ['dashboard', 'settings'].includes(p.category))) {
      add('Pages behind login', 'INFO', 'checked without a session — if they redirected to login, create one with login_state.js and pass --storage');
    }
  }
  if (server) server.close();

  // 5. Buttons across every checked page (both runs together)
  if (reports.length > 1) {
    const byWidth = {};
    for (const e of reports) {
      const btns = (e.design && e.design.buttons) || [];
      const w = byWidth[e.width] = byWidth[e.width] || { h: new Map(), r: new Map() };
      const page = new URL(e.url).pathname;
      for (const b of btns) {
        if (!w.h.has(b.h)) w.h.set(b.h, new Set()); w.h.get(b.h).add(page);
        if (!w.r.has(b.radius)) w.r.set(b.radius, new Set()); w.r.get(b.radius).add(page);
      }
    }
    const problems = [];
    const fmt = (m) => [...m.entries()].map(([v, s]) => `${typeof v === 'number' ? v + 'px' : v} (${[...s].slice(0, 3).join(', ')}${s.size > 3 ? ' +' + (s.size - 3) : ''})`).join('; ');
    for (const [w, d] of Object.entries(byWidth)) {
      if (d.h.size > 3) problems.push(`@${w}px ${d.h.size} heights: ${fmt(d.h)}`);
      if (d.r.size > 2) problems.push(`@${w}px ${d.r.size} corner styles: ${fmt(d.r)}`);
    }
    problems.forEach((p) => console.log('    ' + p));
    add('Buttons identical on every page', problems.length ? 'FAIL' : 'PASS', problems.length ? 'one Button component (sm/default/lg, one radius) everywhere' : '');
  }
  if (!args.pwa && hasManifest(root)) add('PWA', 'INFO', 'a web app manifest was found — add --pwa (installable app) or --pwa-light (manifest + icons only) to check it');
  if (dyn.length) add('Dynamic routes', 'INFO', `not visited: ${dyn.slice(0, 8).join(', ')}${dyn.length > 8 ? ' …' : ''} — re-run with --paths and real ids`);

  // 6. Style fragmentation (info)
  {
    const r = run(PY, [path.join(HERE, 'style_audit.py'), root, '--json']);
    try {
      const j = JSON.parse(r.out);
      add('Style fragmentation', 'INFO', `${j.unique_colors} colors, ${j.unique_font_sizes} font sizes, ${j.off_grid_spacing.length} off-grid spacing values, ${j.inline_style_total} inline styles, ${j.important_total} !important${j.icon_libraries && Object.keys(j.icon_libraries).length > 1 ? `, ${Object.keys(j.icon_libraries).length} icon libraries (${Object.keys(j.icon_libraries).join(', ')})` : ''}`);
    } catch (e) { add('Style fragmentation', 'INFO', 'style_audit.py output unreadable'); }
  }

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log('\n──────── Summary ────────');
  for (const r of results) console.log(`${r.status.padEnd(4)}  ${r.name}${r.status !== 'PASS' && r.detail ? ' — ' + r.detail : ''}`);
  console.log(failed.length ? `\nNOT DONE: ${failed.length} check(s) failing. Fix them, then run check_all.js again.` : '\nALL CHECKS PASS. Still look at the screenshots in ' + path.relative(process.cwd(), out) + ': scripts catch broken rules, not taste.');
  process.exit(failed.length ? 1 : 0);
})();
