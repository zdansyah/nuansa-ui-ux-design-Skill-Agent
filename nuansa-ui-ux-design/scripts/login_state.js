#!/usr/bin/env node
/**
 * login_state.js — log in once and save the session, so pages behind login (dashboard,
 * settings, admin) can be checked by responsive_check.js / check_all.js with --storage.
 *
 * Usage:
 *   NUANSA_USER=admin@toko.id NUANSA_PASSWORD=rahasia node login_state.js --url http://localhost:8000/login
 *   node login_state.js --url http://localhost:8000/login --user admin@toko.id --password rahasia --out .auth/state.json
 *
 * Options:
 *   --url <login page>      Required. The page with the login form.
 *   --user <value>          Username/email (or env NUANSA_USER — keeps it out of shell history).
 *   --password <value>      Password (or env NUANSA_PASSWORD).
 *   --out <file>            Where to save the session (default: .auth/state.json).
 *   --success <url-part>    Text the URL must contain after logging in (e.g. /dashboard).
 *                           Default: any URL that is not the login page anymore.
 *   --user-field <css>      Selector for the username field if auto-detect fails.
 *   --password-field <css>  Selector for the password field if auto-detect fails.
 *   --submit <css>          Selector for the submit button if auto-detect fails.
 *   --timeout <ms>          How long to wait for the redirect (default: 15000).
 *
 * Auto-detects the username field (type=email, name/id containing email/user/login/
 * username, autocomplete=username, or the text input in the password's form), the first
 * visible password field and the form's submit button. Works with Laravel, Django,
 * Next-Auth/credentials, PHP sessions and most SPA login forms. It can't pass CAPTCHA or
 * 2FA: then copy the session cookie from a browser and use responsive_check.js --cookie.
 *
 * The saved file contains live session cookies: keep it out of git (add `.auth/` to
 * .gitignore) and delete it when you're done. Exit code 0 on success, 1 on failure
 * (a screenshot login-failed.png is saved next to --out).
 */
const fs = require('fs');
const path = require('path');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (e) {
  console.error('Playwright not found. Install with `npm i -D playwright && npx playwright install chromium`.');
  process.exit(2);
}

function parseArgs(argv) {
  const a = { out: '.auth/state.json', timeout: 15000, user: process.env.NUANSA_USER, password: process.env.NUANSA_PASSWORD };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], next = () => argv[++i];
    if (k === '--url') a.url = next();
    else if (k === '--user') a.user = next();
    else if (k === '--password') a.password = next();
    else if (k === '--out') a.out = next();
    else if (k === '--success') a.success = next();
    else if (k === '--user-field') a.userField = next();
    else if (k === '--password-field') a.passwordField = next();
    else if (k === '--submit') a.submit = next();
    else if (k === '--timeout') a.timeout = Number(next());
    else if (k === '--help' || k === '-h') a.help = true;
  }
  return a;
}

async function firstVisible(page, selectors) {
  for (const sel of selectors) {
    const loc = page.locator(sel);
    const n = await loc.count().catch(() => 0);
    for (let i = 0; i < n; i++) {
      const el = loc.nth(i);
      if (await el.isVisible().catch(() => false)) return el;
    }
  }
  return null;
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.url) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*?/, '').replace(/^ \* ?/gm, ''));
    process.exit(args.help ? 0 : 2);
  }
  if (!args.user || !args.password) {
    console.error('Missing credentials: pass --user/--password or set NUANSA_USER / NUANSA_PASSWORD. Ask the user for a test account; never guess one.');
    process.exit(2);
  }
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const fail = async (msg) => {
    const shot = path.join(path.dirname(args.out), 'login-failed.png');
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
    console.error(`✗ ${msg}\n  Screenshot: ${shot}\n  Current URL: ${page.url()}`);
    await browser.close();
    process.exit(1);
  };
  try {
    await page.goto(args.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  } catch (e) {
    await fail(`could not open ${args.url}: ${e.message.split('\n')[0]}`);
  }
  const pass = await firstVisible(page, [args.passwordField, 'input[type=password]'].filter(Boolean));
  if (!pass) await fail('no visible password field found — pass --password-field "<css>" (or the login form is behind a button/modal)');
  const formUser = 'form:has(input[type=password]) input:not([type=hidden]):not([type=password]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button])';
  const user = await firstVisible(page, [
    args.userField, 'input[type=email]', 'input[autocomplete=username]', 'input[autocomplete=email]',
    'input[name*=email i]', 'input[name*=user i]', 'input[name*=login i]', 'input[id*=email i]', 'input[id*=user i]', formUser,
  ].filter(Boolean));
  if (!user) await fail('no username/email field found — pass --user-field "<css>"');
  await user.fill(args.user);
  await pass.fill(args.password);
  const before = page.url();
  const submit = await firstVisible(page, [
    args.submit, 'form:has(input[type=password]) button[type=submit]', 'form:has(input[type=password]) input[type=submit]',
    'form:has(input[type=password]) button:not([type=button])', 'button[type=submit]',
  ].filter(Boolean));
  const nav = page.waitForURL((u) => (args.success ? u.href.includes(args.success) : u.href !== before), { timeout: args.timeout }).catch(() => null);
  if (submit) await submit.click(); else await pass.press('Enter');
  await nav;
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  const stillLogin = await page.locator('input[type=password]:visible').count().catch(() => 0);
  const urlOk = args.success ? page.url().includes(args.success) : page.url() !== before;
  if (!urlOk && stillLogin) {
    const err = await page.locator('[role=alert], .alert, .invalid-feedback, .error, .text-danger, [aria-invalid=true]').first().innerText().catch(() => '');
    await fail(`still on the login page after submitting${err ? ` — page says: "${err.trim().slice(0, 120)}"` : ''}. Wrong credentials, CAPTCHA or 2FA? For CAPTCHA/2FA use responsive_check.js --cookie with a session cookie copied from a browser.`);
  }
  fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
  await context.storageState({ path: args.out });
  const state = JSON.parse(fs.readFileSync(args.out, 'utf8'));
  console.log(`✓ Logged in — now at ${page.url()}`);
  console.log(`  Saved ${state.cookies.length} cookie(s)${state.origins.length ? ` + localStorage for ${state.origins.length} origin(s)` : ''} to ${args.out}`);
  console.log('  Use it with: check_all.js --storage ' + args.out + '   (or responsive_check.js --storage ' + args.out + ')');
  console.log('  ⚠ Contains a live session: keep .auth/ out of git and delete it when done.');
  await browser.close();
})();
