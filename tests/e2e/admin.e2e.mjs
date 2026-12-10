// End-to-end test of the admin screens on a phone, against the in-browser mock API.
// Usage: node tests/e2e/admin.e2e.mjs [screenshot-dir]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('../../site/', import.meta.url));
const MOCK = fileURLToPath(new URL('./mock-api.js', import.meta.url));
const shots = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png' };

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = path.endsWith('/js/api.js') ? MOCK : join(ROOT, path === '/' ? 'index.html' : path);
  try { res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(await readFile(file)); }
  catch { res.writeHead(404); res.end('not found'); }
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('dialog', (d) => d.accept());
let n = 0;
const step = async (name, fn) => { await fn(); console.log(`PASS ${++n}. ${name}`); };
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
const toast = () => page.locator('.toast').last();

try {
  await page.goto(base + 'admin.html');

  await step('wrong password shows an error', async () => {
    await page.getByLabel('Email').fill('admin@camp.test');
    await page.getByLabel('Password').fill('nope');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('alert').filter({ hasText: 'don’t match' }).waitFor();
  });

  await step('admin signs in and sees an empty session list', async () => {
    await page.getByLabel('Password').fill('pw');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByText('No sessions yet').waitFor();
    await page.getByText('Test Admin · admin').waitFor();
  });

  await step('create a session from camp defaults with the 2026 teams', async () => {
    await page.getByLabel('Name', { exact: true }).fill('The Week 2027');
    await page.getByLabel('Start date').fill('2027-07-26');
    await page.getByLabel('End date').fill('2027-08-02');
    await page.getByLabel('Also add the 10 teams').check();
    await shot('1-new-session');
    await page.getByRole('button', { name: 'Create session' }).click();
    await page.getByRole('heading', { name: 'The Week 2027' }).waitFor();
  });

  await step('teams tab lists 10 teams; add one with a live badge preview', async () => {
    await page.getByRole('tab', { name: 'Teams' }).click();
    await page.getByRole('heading', { name: 'Teams (10)' }).waitFor();
    await page.getByLabel('Team name').fill('Wisconsin');
    await page.getByLabel('Short name').fill('UW');
    await page.getByLabel('Badge color').fill('#C5050C');
    await page.getByLabel('Text color').fill('#FFFFFF');
    await page.locator('form.panel .plank', { hasText: 'Wisconsin' }).waitFor();
    await page.getByRole('button', { name: 'Add team' }).click();
    await page.getByRole('heading', { name: 'Teams (11)' }).waitFor();
  });

  await step('duplicate team name is rejected with a clear message', async () => {
    await page.getByLabel('Team name').fill('Iowa');
    await page.getByRole('button', { name: 'Add team' }).click();
    await page.getByRole('alert').filter({ hasText: 'already a team with that name' }).waitFor();
  });

  await step('edit a team name and move it', async () => {
    await page.locator('.item', { hasText: 'Army' }).getByRole('button', { name: 'Edit' }).click();
    await page.locator('.item form').getByLabel('Team name').fill('Army West Point');
    await page.getByRole('button', { name: 'Save team' }).click();
    await page.locator('.list .plank', { hasText: 'Army West Point' }).waitFor();
    await page.getByRole('button', { name: 'Move Notre Dame down' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.list .plank')[1]?.textContent === 'Notre Dame');
    await shot('2-teams');
  });

  await step('events tab: 15 regular + 5 special, Tug of War worth 20 at Team', async () => {
    await page.getByRole('tab', { name: 'Events & points' }).click();
    await page.getByRole('heading', { name: 'Regular events (15)' }).waitFor();
    await page.getByRole('heading', { name: 'Special events (5)' }).waitFor();
    assert.equal(await page.getByLabel('Team points for Tug of War').inputValue(), '20');
    assert.equal(await page.getByLabel('Team points for Basketball').inputValue(), '');
    assert.equal(await page.getByLabel('SV', { exact: true }).inputValue(), '15');
  });

  await step('change points and add an event; survives a reload', async () => {
    await page.getByLabel('JV', { exact: true }).fill('12');
    await page.getByLabel('Team points for Football').fill('25');
    await page.getByRole('button', { name: 'Save points' }).click();
    await toast().filter({ hasText: 'Points saved' }).waitFor();
    await page.locator('form', { has: page.getByPlaceholder('e.g. Basketball') }).getByPlaceholder('e.g. Basketball').fill('Kickball');
    await page.locator('form', { has: page.getByPlaceholder('e.g. Basketball') }).getByRole('button', { name: 'Add' }).click();
    await page.getByRole('heading', { name: 'Regular events (16)' }).waitFor();
    await page.reload();
    await page.getByRole('heading', { name: 'Regular events (16)' }).waitFor();
    assert.equal(await page.getByLabel('JV', { exact: true }).inputValue(), '12');
    assert.equal(await page.getByLabel('Team points for Football').inputValue(), '25');
    await shot('3-events-points');
  });

  await step('go live and make it public', async () => {
    await page.getByRole('tab', { name: 'Go live' }).click();
    await page.getByText('Ready to go live.').waitFor();
    await page.getByRole('button', { name: 'Go live' }).click();
    await page.locator('.chip.live').first().waitFor();
    await page.getByLabel('Parents can see this session').check();
    await page.locator('.chip.public').first().waitFor();
    await shot('4-go-live');
  });

  await step('staff: unknown email explains what to do; known email is added', async () => {
    await page.goto(base + 'admin.html#/staff');
    await page.getByLabel('Login email').fill('nobody@camp.test');
    await page.getByLabel('Display name').fill('Nobody');
    await page.getByRole('button', { name: 'Add to staff' }).click();
    await page.getByRole('alert').filter({ hasText: 'No login exists' }).waitFor();
    await page.getByLabel('Login email').fill('counselor@camp.test');
    await page.getByLabel('Display name').fill('Coach Sam');
    await page.getByRole('button', { name: 'Add to staff' }).click();
    await page.getByText('Coach Sam').waitFor();
  });

  await step('the last admin cannot demote themself', async () => {
    await page.getByLabel('Role for Test Admin').selectOption('scorer');
    await toast().filter({ hasText: 'at least one active admin' }).waitFor();
    assert.equal(await page.getByLabel('Role for Test Admin').inputValue(), 'admin');
    await shot('5-staff');
  });

  await step('a blank session lists what is missing and cannot go live', async () => {
    await page.goto(base + 'admin.html#/');
    await page.getByLabel('Name', { exact: true }).fill('Test Blank');
    await page.getByLabel('Start from').selectOption('blank');
    await page.getByRole('button', { name: 'Create session' }).click();
    await page.getByRole('heading', { name: 'Test Blank' }).waitFor();
    await page.getByRole('tab', { name: 'Go live' }).click();
    await page.getByText('Add at least two teams.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Go live' }).isDisabled(), true);
  });

  await step('a setup session with no results can be deleted', async () => {
    await page.getByRole('tab', { name: 'Details' }).click();
    await page.getByRole('button', { name: 'Delete session' }).click();
    await page.getByRole('heading', { name: 'Sessions' }).waitFor();
    assert.equal(await page.getByText('Test Blank').count(), 0);
  });

  await step('copying a session brings its teams and points', async () => {
    await page.getByLabel('Name', { exact: true }).fill('The Week 2028');
    await page.getByLabel('Start from').selectOption({ label: 'Copy of The Week 2027 (teams, events & points)' });
    await page.getByRole('button', { name: 'Create session' }).click();
    await page.getByRole('heading', { name: 'The Week 2028' }).waitFor();
    await page.getByRole('tab', { name: 'Teams' }).click();
    await page.getByRole('heading', { name: 'Teams (11)' }).waitFor();
    await page.getByRole('tab', { name: 'Events & points' }).click();
    await page.getByRole('heading', { name: 'Regular events (16)' }).waitFor();
    assert.equal(await page.getByLabel('Team points for Tug of War').inputValue(), '20');
  });

  await step('public page shows the live public session with logo and team badges', async () => {
    await page.goto(base);
    await page.getByRole('heading', { name: 'The Week 2027' }).waitFor();
    await page.locator('.standings .item').nth(10).waitFor();
    assert.equal(await page.locator('.standings .item').count(), 11);
    assert.equal(await page.locator('.standings .item').first().locator('.points').innerText(), '0\nPTS');
    assert.ok(await page.getByRole('img', { name: 'Camp Ojibwa, est. 1928' }).isVisible());
    await shot('6-public');
  });

  await step('signing out returns to the sign-in form', async () => {
    await page.goto(base + 'admin.html#/');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Sign in' }).waitFor();
  });

  assert.deepEqual(errors, [], 'no JavaScript errors');
  console.log(`\n${n} steps passed`);
} catch (e) {
  console.error(`FAIL after ${n} steps:`, e.message);
  if (shots) await page.screenshot({ path: `${shots}/failure.png`, fullPage: true });
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
