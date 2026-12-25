'use strict';
// Oberfläche im echten Browser, im Format eines iPhones, gegen den echten Server
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { start } = require('../server/index.js');

let browser, app, base, dataDir;
test.before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drumdran-ui-'));
  app = await start({ port: 0, host: '127.0.0.1', dataDir });
  base = `http://127.0.0.1:${app.server.address().port}/`;
  browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
});
test.after(async () => { await browser?.close(); app?.server.closeAllConnections(); app?.server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

async function open(t, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, acceptDownloads: true, ...opts });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base);
  await page.locator('.card').first().waitFor();
  t.after(async () => { await ctx.close(); if (!opts.failing) assert.deepEqual(errors, [], 'keine Fehler im Browser'); });
  return page;
}
const pdf = async (page, sel) => {
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator(sel).first().click()]);
  return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) };
};

test('Startet mit der Liste, jede Kategorie in einer Karte, hell und ohne Querscrollen', async t => {
  const page = await open(t, { viewport: { width: 360, height: 700 }, colorScheme: 'dark' });
  assert.deepEqual(await page.locator('.gh h2').allTextContents(), ['Kinderlieder', 'Weihnachtslieder', 'Ohne Kategorie']);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(246, 241, 243)');
  assert.ok(await page.evaluate(() => document.fonts.check('800 16px Lied')), 'Liedschrift geladen');
});

test('Alle Knöpfe haben dieselbe Schriftgröße', async t => {
  const page = await open(t);
  const sizes = await page.evaluate(() => [...new Set([...document.querySelectorAll('button')].filter(b => !b.closest('#keys') || b.className === 'w').map(b => getComputedStyle(b).fontSize))]);
  assert.deepEqual(sizes, ['16px']);
});

test('Lied als Text einfügen, Punkt setzen, speichern, bearbeiten, löschen', async t => {
  const page = await open(t);
  await page.click('#add');
  await page.fill('#title', 'Mein <b>Lied</b>');
  await page.click('#ta'); await page.keyboard.insertText('• 5↓ | 1 1 3\n• Zweite Zeile: 1 2 –');
  assert.equal(await page.inputValue('#ta'), '5\u0323 | 1 1 3\n1 2 –\nZweite Zeile');
  await page.evaluate(() => document.getElementById('ta').setSelectionRange(6, 6));
  await page.click('#dotup');
  assert.equal(await page.inputValue('#ta'), '5\u0323 | 1\u0307 1 3\n1 2 –\nZweite Zeile');
  await page.click('#save');
  await page.locator('.li b', { hasText: 'Mein <b>Lied</b>' }).waitFor();
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'mappe.json'), 'utf8')).songs.find(s => s.title.startsWith('Mein'));
  assert.deepEqual(saved.rows, [{ n: "5, | 1' 1 3", t: '' }, { n: '1 2 -', t: 'Zweite Zeile' }]);

  await page.locator('.li', { hasText: 'Mein <' }).locator('[data-edit]').click();
  await page.click('[data-m=keys]');
  await page.click('[data-k="7,"]'); await page.click('#save');
  await page.locator('#ed').waitFor({ state: 'hidden' });
  await page.locator('.li', { hasText: 'Mein <' }).locator('[data-edit]').click();
  await page.click('[data-m=keys]');
  assert.equal(await page.locator('.row').first().locator('.n').count(), 6);
  await page.click('#del'); await page.click('#yes');
  await page.locator('.li b', { hasText: 'Mein <' }).waitFor({ state: 'detached' });
});

test('Kategorie anlegen, Lieder zuordnen und wieder löschen', async t => {
  const page = await open(t);
  await page.click('[data-newcat]'); await page.fill('#cname', 'Ruhiges');
  await page.locator('.chk', { hasText: 'Amazing Grace' }).click(); await page.click('#cok');
  const card = page.locator('.card', { hasText: 'Ruhiges' });
  await card.locator('b', { hasText: 'Amazing Grace' }).waitFor();
  await page.click('[data-v=sheets]');
  await page.locator('.cap', { hasText: 'Ruhiges, Deckblatt' }).waitFor();
  await page.click('[data-v=list]');
  await card.locator('[data-cat]').click(); await page.click('#cdel'); await page.click('#yes');
  await card.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.card', { hasText: 'Ohne Kategorie' }).locator('b', { hasText: 'Amazing Grace' }).count(), 1);
});

test('PDF der ganzen Mappe und einer einzelnen Seite', async t => {
  const page = await open(t);
  const all = await pdf(page, '#pdf');
  assert.equal(all.name, 'Drum und Dran.pdf');
  const s = all.data.toString('latin1');
  assert.ok(s.startsWith('%PDF-'));
  await page.click('[data-v=sheets]');
  assert.equal((s.match(/\/Type\s*\/Page\b/g) || []).length, await page.locator('.page').count(), 'so viele Seiten wie in der Ansicht');
  assert.match(s, /\/BaseFont\s*\/\w*Lied/, 'Liedschrift ist eingebettet');
  const one = await pdf(page, '[data-page="1"]');
  assert.equal(one.name, 'Drum und Dran Kinderlieder Seite 1.pdf');
  assert.equal((one.data.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 1);
});

test('Farben und Dunkelmodus bleiben nach dem Neuladen', async t => {
  const page = await open(t);
  await page.click('#lookb'); await page.click('[data-lk=hi][data-c="#1d4ed8"]'); await page.click('[data-mode=dark]');
  await Promise.all([page.waitForResponse(r => r.url().endsWith('/api/look')), page.click('#lok')]);
  await page.reload(); await page.locator('.card').first().waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.mode), 'dark');
  await page.click('#lookb');
  assert.equal(await page.getAttribute('[data-lk=hi][data-c="#1d4ed8"]', 'aria-pressed'), 'true');
  await page.click('[data-mode=light]'); await page.click('#lok');
});

test('Änderungen vom anderen Gerät erscheinen beim Zurückkehren', async t => {
  const a = await open(t), b = await open(t);
  await a.click('[data-newcat]'); await a.fill('#cname', 'Vom iPad'); await a.click('#cok');
  await a.locator('h2', { hasText: 'Vom iPad' }).waitFor();
  await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await b.locator('h2', { hasText: 'Vom iPad' }).waitFor();
});

test('Fällt der Server beim Speichern aus, bleibt die Eingabe erhalten', async t => {
  const page = await open(t, { failing: true });
  await page.click('#add'); await page.fill('#title', 'Nicht verlieren');
  await page.click('[data-m=keys]'); await page.click('[data-k="1"]');
  await page.route('**/api/songs/**', r => r.abort());
  await page.click('#save');
  await page.locator('#toast', { hasText: 'konnte nicht gespeichert werden' }).waitFor();
  assert.ok(await page.locator('#ed').isVisible());
  await page.unroute('**/api/songs/**'); await page.click('#save');
  await page.locator('.li b', { hasText: 'Nicht verlieren' }).waitFor();
});

const row = (page, title) => page.locator('.li', { hasText: title });
const ring = loc => loc.locator('.p').evaluate(e => 1 - parseFloat(e.style.strokeDashoffset));

test('Liste: Antippen öffnet das Lied ohne Tastatur mit „Text“ vorn, das Symbol rechts springt zum Blatt', async t => {
  const page = await open(t, { hasTouch: true });
  await row(page, 'Amazing Grace').locator('.go').tap();
  await page.locator('#ed').waitFor();
  assert.equal(await page.inputValue('#title'), 'Amazing Grace');
  assert.equal(await page.evaluate(() => document.activeElement.matches('input,textarea,select')), false, 'kein Feld hat den Fokus');
  assert.deepEqual(await page.locator('[data-m]').allTextContents(), ['Text', 'Tasten']);
  assert.ok(await page.locator('#ta').isVisible());
  await page.click('[data-m=keys]'); await page.click('#close');
  await page.click('#add');
  assert.ok(await page.locator('#ta').isVisible(), 'beginnt immer mit Text');
  assert.equal(await page.evaluate(() => document.activeElement.matches('input,textarea,select')), false);
  await page.click('#close');
  await row(page, 'Amazing Grace').locator('[data-go]').tap();
  assert.equal(await page.getAttribute('[data-v=sheets]', 'aria-pressed'), 'true');
  const y = await page.locator('.song[aria-label^="Amazing"]').evaluate(e => e.getBoundingClientRect().top);
  assert.ok(y > 80 && y < 600, `Lied ist im Bild (${y})`);
});

test('Abspielen in der Liste: Pause, Weiter, Kreis, nur ein Lied gleichzeitig', async t => {
  const page = await open(t);
  const a = row(page, 'Alle meine Entchen').locator('.play'), b = row(page, 'Bruder Jakob').locator('.play');
  await a.click();
  assert.match(await a.getAttribute('aria-label'), /anhalten$/);
  await page.waitForFunction(e => parseFloat(e.style.strokeDashoffset) < .95, await a.locator('.p').elementHandle());
  assert.equal(await page.locator('#ed').isVisible(), false);
  assert.equal(await page.getAttribute('[data-v=list]', 'aria-pressed'), 'true', 'Ansicht bleibt');
  await a.click();
  assert.match(await a.getAttribute('aria-label'), /abspielen$/);
  await page.waitForTimeout(150);
  const p = await ring(a); await page.waitForTimeout(400);
  assert.equal(await ring(a), p, 'Pause hält den Fortschritt');
  await a.click();
  await page.waitForFunction(([e, p]) => 1 - parseFloat(e.style.strokeDashoffset) > p + .03, [await a.locator('.p').elementHandle(), p]);
  await b.click();
  assert.equal(await ring(a), 0);
  assert.match(await a.getAttribute('aria-label'), /abspielen$/);
  assert.match(await b.getAttribute('aria-label'), /anhalten$/);
});

test('Abspielen im Lied: klingende Zahl ist markiert, Ändern stoppt, am Ende springt der Knopf zurück', async t => {
  const page = await open(t);
  await page.click('#add'); const play = page.locator('#edplay .play');
  await play.click();
  await page.locator('#toast', { hasText: 'keine Zahlen' }).waitFor();
  await page.fill('#ta', '1 2 3 4\nla');
  await play.click();
  await page.waitForFunction(() => document.querySelector('#prev .now')?.textContent === '2');
  await page.click('[data-m=keys]');
  await page.waitForFunction(() => document.querySelector('#rows .now')?.textContent === '4');
  await page.waitForFunction(() => !document.querySelector('.now') && document.querySelector('#edplay .play').getAttribute('aria-label').endsWith('abspielen'));
  await play.click(); await page.click('[data-k="5"]');
  assert.match(await play.getAttribute('aria-label'), /abspielen$/, 'nach einer Änderung gestoppt');
  await play.click(); await page.click('#close'); await page.click('#yes');
  await page.waitForFunction(() => Drum.player.state().key === null);   // Verwerfen stoppt
});

test('Tastenfeld zeigt genau die 15 Zungen der Trommel', async t => {
  const page = await open(t);
  await page.click('#add'); await page.click('[data-m=keys]');
  const keys = await page.locator('#keys [data-k]').evaluateAll(l => l.map(b => b.dataset.k).filter(k => /\d/.test(k)));
  assert.deepEqual(keys, ["1'", "2'", "3'", '1', '2', '3', '4', '5', '6', '7', '3,', '4,', '5,', '6,', '7,']);
  await page.click('#close');
});

test('Eigene Aufnahmen klingen statt des erzeugten Tons, fehlende werden umgestimmt', async t => {
  // eine Aufnahme: a4, 0,3 s Stille, dann 1 s Rechteckton
  const rate = 8000, n = rate * 1.3, wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = rate * 0.3; i < n; i++) wav.writeInt16LE(Math.sin(i / rate * 440 * 2 * Math.PI) > 0 ? 8000 : -8000, 44 + i * 2);
  const dir = path.join(dataDir, 'klaenge'); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'a4.wav'), wav);
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const page = await open(t);
  await page.evaluate(() => {
    window.starts = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (at, from) { starts.push([this.playbackRate.value, from]); return start.call(this, at, from); };
  });
  await page.click('#add'); await page.fill('#ta', "6 6\u0323"); await page.click('#edplay .play');
  await page.waitForFunction(() => starts.length === 2);
  const s = await page.evaluate(() => starts);
  assert.ok(Math.abs(s[0][0] - 1) < 0.001 && Math.abs(s[1][0] - 0.5) < 0.001, JSON.stringify(s));
  assert.ok(s[0][1] > 0.28 && s[0][1] < 0.31, 'Stille am Anfang wird übersprungen');
  await page.click('#close'); await page.click('#yes');
});
