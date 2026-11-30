# Frameworks, UI Libraries and Admin Templates

Most projects aren't plain CSS. They sit on Bootstrap, an admin template (AdminLTE, Stisla,
Mazer, SB Admin), Tailwind, shadcn/ui, MUI, Ant Design, Vuetify, Element Plus or Filament.
The rule is the same everywhere:

> **Theme the library at its source of truth, then use its components as-is.** Never
> restyle page by page, never fork a component to change its color, never stack your own
> CSS on top of the library's with `!important`.

Why: the library already has one Button, one Input, one Card. If its tokens say radius 8px
and primary terracotta, every page follows automatically, including the ones you didn't
touch. Page-level overrides are how "login looks different from dashboard" happens.

## Contents
- First: find what the project uses
- Bootstrap 5 (and Bootstrap-based admin templates)
- AdminLTE, Stisla, Mazer, SB Admin and other templates
- Tailwind CSS
- shadcn/ui
- MUI (Material UI)
- Ant Design
- Vuetify
- Element Plus
- Filament (Laravel)
- Laravel Blade, Livewire, Inertia
- Icon libraries
- Mixed stacks

---

## First: find what the project uses

`style_audit.py` lists the CSS frameworks and icon libraries it finds; `package.json`,
`composer.json` and `<link>` tags tell the rest. Pick **one** base. Two CSS frameworks
(Bootstrap + Tailwind) or two component libraries (MUI + Ant) is a migration problem: keep
the one most pages use, and plan the other's removal with the user instead of styling both.

## Bootstrap 5 (and Bootstrap-based admin templates)

Bootstrap 5.3 exposes CSS variables and Sass variables. Prefer Sass when the project
compiles Bootstrap; otherwise override CSS variables after `bootstrap.css`.

```scss
// _tokens.scss, imported BEFORE bootstrap
$primary: #b4532a;
$body-bg: #faf7f2;
$body-color: #2b2118;
$font-family-sans-serif: "Plus Jakarta Sans", system-ui, sans-serif;
$border-radius: .625rem;  $border-radius-sm: .5rem;  $border-radius-lg: .875rem;
$input-btn-padding-y: .625rem;  $input-btn-padding-x: 1rem;   // ≈ 40px controls
$btn-font-weight: 600;
$enable-shadows: false;  $enable-gradients: false;
$card-border-color: #ece4d8;  $card-cap-bg: transparent;
@import "bootstrap/scss/bootstrap";
```
```css
/* No build step: after bootstrap.css */
:root {
  --bs-primary: #b4532a; --bs-primary-rgb: 180, 83, 42;
  --bs-body-bg: #faf7f2; --bs-body-color: #2b2118;
  --bs-body-font-family: "Plus Jakarta Sans", system-ui, sans-serif;
  --bs-border-radius: .625rem; --bs-border-color: #ece4d8;
}
.btn-primary { --bs-btn-bg: var(--bs-primary); --bs-btn-border-color: var(--bs-primary);
  --bs-btn-hover-bg: #9c4623; --bs-btn-hover-border-color: #9c4623; }
```
- Component variables (`--bs-btn-*`, `--bs-card-*`, `--bs-table-*`, `--bs-modal-*`) change a
  component everywhere; set them once on the class, not per page.
- Use the utilities that already exist (`gap-3`, `p-4`, `d-flex`) instead of inline styles.
- Bootstrap's spacing scale (0–5 = 0, 4, 8, 16, 24, 48px) is on the 4/8 grid: stick to it.
- Replace `.shadow-lg` everywhere, `.btn-outline-*` mixed with filled for the same role,
  and `text-uppercase` buttons: they're the "default Bootstrap" look.

## AdminLTE, Stisla, Mazer, SB Admin and other templates

Very common in Indonesian admin panels. They're Bootstrap plus a layout (sidebar, topbar)
plus many demo widgets and plugins.

| Template | Base | Where to theme |
|---|---|---|
| AdminLTE 3 | Bootstrap 4 + jQuery | `build/scss/_variables.scss` (or override CSS after `adminlte.css`); sidebar skin classes `sidebar-dark-primary` / `sidebar-light-*`, navbar `navbar-white navbar-light` |
| AdminLTE 4 | Bootstrap 5.3 | Bootstrap Sass/CSS variables above + its own `--lte-*` variables |
| Stisla | Bootstrap 4 | `assets/css/style.css` / `components.css` (no Sass in the dist); override after them |
| Mazer | Bootstrap 5 | `src/scss` variables (`$primary`, …) or CSS variables after `app.css`; has a dark mode class |
| SB Admin 2 | Bootstrap 4 | `scss/_variables.scss` (`$primary`, gradients) — turn off `bg-gradient-*` |

How to modernize a template without breaking it:
1. **Keep its JS and markup structure** (sidebar toggle, treeview menus, DataTables,
   Select2): those are features.
2. **Theme through its variables**, then add one small override file loaded last. No edits
   inside `vendor/` or `node_modules/` (they're overwritten on update).
3. **Remove the demo noise**: unused widgets, colorful info-boxes in 4 colors, gradients,
   heavy shadows, breadcrumb + title + card title repeating the same words, footer
   "Copyright … All rights reserved. Version 3.2.0".
4. **Calm the sidebar**: one surface color, grouped menu with labels, active item as a soft
   pill (`admin-panel.md`), icons from one set at one size.
5. **Plugins follow the tokens**: DataTables (`.dataTables_wrapper` inputs/pagination use
   your form and button styles), Select2 (height = control height, same radius and focus
   ring), SweetAlert2 (fine as the custom dialog, but theme it: `customClass` with your
   button classes, or swap to `ui-feedback.js` for one consistent style), Toastr → your toast.
6. Several color "skins" in one template (`card-primary`, `card-success`, `card-warning`
   headers) become one neutral card style; color stays for status only.

## Tailwind CSS

Tokens live in the theme, not in class lists.

```css
/* Tailwind v4: app.css */
@import "tailwindcss";
@theme {
  --color-primary: #b4532a;  --color-primary-hover: #9c4623;
  --color-canvas: #faf7f2;   --color-ink: #2b2118;
  --font-sans: "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif;
  --radius-control: .625rem;
}
```
```js
// Tailwind v3: tailwind.config.js
theme: { extend: {
  colors: { primary: { DEFAULT: '#b4532a', hover: '#9c4623' }, canvas: '#faf7f2', ink: '#2b2118' },
  fontFamily: { sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui'] },
  borderRadius: { control: '.625rem' },
} }
```
- Make components: a `Button` component (React/Vue/Blade `<x-button>`) or `@apply` in one
  `.btn` class. Pages must not repeat `px-4 py-2 rounded-lg bg-blue-600 …` by hand.
- No arbitrary values (`text-[13px]`, `p-[7px]`, `bg-[#3a7bd5]`): `style_audit.py` lists them.
- Spacing utilities are already a 4px scale: `p-4` = 16px, `gap-6` = 24px. Use them.
- Use the `tailwind-merge`/`cva` pattern for variants when the project has it.

## shadcn/ui

Components are copied into the project (`components/ui/*`), themed by CSS variables in
`globals.css` (or `app.css`).

```css
:root {
  --background: oklch(0.985 0.006 80);  --foreground: oklch(0.24 0.02 50);
  --primary: oklch(0.55 0.14 40);       --primary-foreground: oklch(0.99 0 0);
  --muted: oklch(0.95 0.01 80);         --muted-foreground: oklch(0.5 0.02 50);
  --border: oklch(0.91 0.01 80);        --ring: oklch(0.55 0.14 40);
  --radius: 0.625rem;
}
.dark { /* same names, dark values */ }
```
(Older projects use HSL triplets like `--primary: 18 62% 44%`; keep the project's format.)
- Change the look in `globals.css` and in the `cva` variants of `components/ui/button.tsx`
  (sizes `default` / `sm` / `lg` / `icon`: keep heights on the 4px grid, e.g. h-9/h-10, h-8,
  h-11). Don't paste one-off `className` colors on `<Button>` in pages.
- Use `Dialog`/`AlertDialog`/`Sonner` instead of `alert/confirm`.

## MUI (Material UI)

```tsx
const theme = createTheme({
  palette: { primary: { main: '#b4532a' }, background: { default: '#faf7f2', paper: '#fff' }, text: { primary: '#2b2118' } },
  shape: { borderRadius: 10 },
  typography: { fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif', button: { textTransform: 'none', fontWeight: 600 } },
  components: {
    MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { minHeight: 40 } } },
    MuiPaper: { defaultProps: { elevation: 0 }, styleOverrides: { root: { border: '1px solid #ece4d8' } } },
    MuiTextField: { defaultProps: { size: 'small' } },
  },
});
// <ThemeProvider theme={theme}><CssBaseline />…
```
- Turning off elevation + uppercase buttons removes most of the "default Material" look.
- Use `sx` for layout only (spacing from `theme.spacing`), never for colors.

## Ant Design

```tsx
<ConfigProvider theme={{
  token: { colorPrimary: '#b4532a', colorBgLayout: '#faf7f2', colorText: '#2b2118',
           borderRadius: 10, fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif', controlHeight: 40 },
  components: { Button: { fontWeight: 600, primaryShadow: 'none' } },
}}>
```
- `controlHeight` sets buttons, inputs and selects together: the easiest way to get
  identical control heights.
- Use `App`'s `message` / `modal` / `notification` hooks instead of native dialogs.

## Vuetify

```js
createVuetify({
  theme: { themes: { light: { colors: { primary: '#b4532a', background: '#faf7f2', surface: '#ffffff' } } } },
  defaults: { VBtn: { variant: 'flat', rounded: 'lg' }, VCard: { elevation: 0, rounded: 'lg' },
              VTextField: { variant: 'outlined', density: 'comfortable' } },
});
```
Vuetify buttons are uppercase by default: set the Sass variable `$button-text-transform: none`
(or add the `text-none` class in the shared button component).

## Element Plus

```css
:root {
  --el-color-primary: #b4532a;
  --el-border-radius-base: 10px;
  --el-font-family: "Plus Jakarta Sans", system-ui, sans-serif;
  --el-component-size: 40px;
}
```
Generate the light/dark primary shades (`--el-color-primary-light-3` …) from the primary,
or use the SCSS `$colors` map if the project compiles Element Plus.

## Filament (Laravel)

```php
// app/Providers/Filament/AdminPanelProvider.php
->colors(['primary' => Color::hex('#b4532a'), 'gray' => Color::Stone])
->font('Plus Jakarta Sans')
->brandName('Toko Budi')->brandLogo(asset('logo.svg'))
->sidebarCollapsibleOnDesktop()
```
For deeper changes create a theme (`php artisan make:filament-theme`) and edit its CSS;
don't publish and edit Filament's Blade views unless there's no other way.

## Laravel Blade, Livewire, Inertia

- Blade: make anonymous components (`resources/views/components/button.blade.php` →
  `<x-button variant="primary" size="sm">`) with `$attributes->merge(['class' => …])`, and
  one layout per area (`layouts/app`, `layouts/guest` for auth, `layouts/admin`).
  Breeze/Jetstream already ship `x-primary-button`, `x-text-input`, `x-input-error`:
  restyle those components; every page follows.
- Livewire / Inertia (Vue/React): same idea, shared components plus one layout per area.
  Keep `wire:model`, `wire:click`, form `name`s and Inertia `useForm` fields untouched.

## Icon libraries

Pick one (rules in `components.md` → Icons). How each is themed:

| Library | Use | Size / stroke |
|---|---|---|
| Lucide (`lucide-react`, `lucide-vue-next`, `lucide-static`) | outline UI icons, the safe default | `size={20} strokeWidth={1.75}` or CSS `width/height` + `stroke-width` |
| Heroicons | Tailwind projects; outline 24, solid 20, mini 16 | pick one style; solid only for active states |
| Tabler Icons | large set, outline | `stroke-width` via CSS |
| Phosphor | 6 weights | choose one weight (regular or bold) project-wide |
| Material Symbols | MUI / Google style | one style (outlined / rounded) + `font-variation-settings` for weight |
| Bootstrap Icons | Bootstrap projects | font or SVG; size by `font-size` |
| Font Awesome | legacy projects | keep only if it's already everywhere; never mix with another set |

When a project mixes sets (Font Awesome in the sidebar, Bootstrap Icons in tables, emoji
in buttons), standardize on the set used most and replace the others page by page as part
of the checklist.

## Mixed stacks

- A Bootstrap app with a few Tailwind pages, or jQuery plugins inside a React app, is
  common. Theme each library from the same token values (one `tokens.css` or one JSON file
  that feeds Sass, Tailwind and the JS theme) so they match.
- Note in the report which library is the base and which should be phased out.
