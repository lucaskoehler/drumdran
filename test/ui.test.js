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
  assert.deepEqual(await page.locator('.gh').allTextContents(), ['Kinderlieder', 'Weihnachtslieder', 'Sonstige']);
  assert.deepEqual(await page.locator('.gh').evaluateAll(l => l.map(e => e.offsetHeight)), [44, 44, 44], 'schmale Kategorien, noch gut zu tippen');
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
  assert.equal(await page.locator('.card', { hasText: 'Sonstige' }).locator('b', { hasText: 'Amazing Grace' }).count(), 1);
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
  await page.click('#lookb'); await page.fill('#c-hi', '#1d4ed8'); await page.click('[data-mode=dark]');
  await Promise.all([page.waitForResponse(r => r.url().endsWith('/api/look')), page.click('#lok')]);
  await page.reload(); await page.locator('.card').first().waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.mode), 'dark');
  await page.click('#lookb');
  assert.equal(await page.inputValue('#c-hi'), '#1d4ed8');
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

test('Tastenfeld zeigt genau die 15 Zungen der Trommel', async t => {
  const page = await open(t);
  await page.click('#add'); await page.click('[data-m=keys]');
  const keys = await page.locator('#keys [data-k]').evaluateAll(l => l.map(b => b.dataset.k).filter(k => /\d/.test(k)));
  assert.deepEqual(keys, ["1'", "2'", "3'", '1', '2', '3', '4', '5', '6', '7', '3,', '4,', '5,', '6,', '7,']);
  await page.click('#close');
});

test('Aussehen: Trommel mit 15 Zungen, Farbe je Gruppe über die Farbauswahl', async t => {
  const page = await open(t);
  await page.click('#lookb');
  const drum = () => page.locator('.drum g').evaluateAll(l => l.map(g => [g.querySelector('text').textContent + (g.querySelector('circle:not(.dot)') ? (g.classList.contains('t-hi') ? "'" : ',') : ''), getComputedStyle(g.querySelector('text')).fill]));
  const before = await drum();
  assert.deepEqual(before.map(d => d[0]).sort(), ["1'", "2'", "3'", '1', '2', '3', '4', '5', '6', '7', '3,', '4,', '5,', '6,', '7,'].sort());
  assert.equal(await page.locator('#lbody input[type=color]').count(), 3);
  const field = await page.locator('#c-lo').elementHandle();
  await page.fill('#c-lo', '#00aa55');
  for (const [i, [tone, color]] of (await drum()).entries()) assert.equal(color, tone.endsWith(',') ? 'rgb(0, 170, 85)' : before[i][1], tone);
  assert.ok(await field.evaluate(e => e.isConnected), 'das Farbfeld bleibt bestehen, sonst schließt sich die Auswahl');
  await page.click('#lreset');
  assert.equal(await page.inputValue('#c-lo'), '#0a0a0a');
  await page.click('#lok');
});

test('Silben: Vorschau ordnet zu, der Hinweis hilft, wenn es nicht aufgeht', async t => {
  const page = await open(t);
  await page.click('#add'); await page.fill('#ta', '1 2 3\nAlle Vögel');
  assert.match(await page.textContent('#hint'), /„Alle Vögel“ hat 3 Zahlen, erkannt wurden 4 Silben/);
  await page.fill('#ta', '1 2 3 4\nAlle Vögel');
  assert.match(await page.textContent('#hint'), /ordnen sich von selbst zu/);
  assert.deepEqual(await page.locator('#prev text').allTextContents(), ['1', 'Al', '-', '2', 'le', '3', 'Vö', '-', '4', 'gel']);
  await page.click('#close'); await page.click('#yes');
});

test('Kindermodus: am Lied einschalten, Vorschau und Tasten zeigen Kreise, bleibt gespeichert', async t => {
  const page = await open(t);
  await page.locator('.li', { hasText: 'Ode an die Freude' }).locator('.go').click();
  const circles = () => page.locator('#prev circle').evaluateAll(l => l.filter(c => c.r.baseVal.value > 2).map(c => c.getAttribute('fill')));
  assert.equal((await circles()).length, 0);
  await page.click('#kids');
  assert.deepEqual((await circles()).slice(0, 4), ['#f6d959', '#f6d959', '#5c9f52', '#224823']);
  await page.click('[data-m=keys]');
  assert.ok(await page.locator('#keys').isVisible(), 'der Schalter blendet das Tastenfeld nicht aus');
  assert.equal(await page.locator('#rows .n').nth(2).evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(92, 159, 82)');
  await page.click('#save'); await page.locator('#ed').waitFor({ state: 'hidden' });
  await page.locator('.li', { hasText: 'Ode an die Freude' }).locator('.go').click();
  assert.ok(await page.isChecked('#kids'));
  await page.click('#close');
});

test('Kindermodus über die Kategorie gilt für alle Lieder darin', async t => {
  const page = await open(t);
  await page.locator('.card', { hasText: 'Kinderlieder' }).locator('[data-cat]').click();
  await page.click('#ckids'); await page.click('#cok'); await page.locator('#cd').waitFor({ state: 'hidden' });
  await page.locator('.li', { hasText: 'Bruder Jakob' }).locator('.go').click();
  assert.ok(await page.isChecked('#kids') && await page.isDisabled('#kids'));
  assert.match(await page.textContent('#kidsh'), /Über die Kategorie/);
  await page.locator('#cats .chip', { hasText: 'Kinderlieder' }).click();
  assert.equal(await page.isChecked('#kids'), false, 'ohne die Kategorie wieder aus');
  await page.click('#close'); await page.click('#yes');
});

test('Aussehen: acht Farbpunkte auf der Trommel, Tonhöhe steht vorn', async t => {
  const page = await open(t);
  await page.click('#lookb');
  assert.equal(await page.locator('.drum .dot').count(), 8);
  assert.deepEqual(await page.locator('.tone span').allTextContents(), ['Hohe TönePunkt oben', 'Mittlere Töneohne Punkt', 'Tiefe TönePunkt unten']);
  await page.click('#lok');
});

test('Info: Text für Chatbots lässt sich kopieren, sein Beispiel passt zur App', async t => {
  const page = await open(t);
  assert.equal((await page.locator('.hb').textContent()).trim(), '', 'oben nur Symbole');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('#infob');
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'prompt', 'keine Tastatur beim Öffnen');
  await page.click('#icopy'); await page.locator('#toast', { hasText: 'Kopiert' }).waitFor();
  const text = await page.inputValue('#prompt');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), text);
  const rows = await page.evaluate(s => Core.parse(Core.convert(s)).map(r => [r.n.join(' '), r.t]), text.split('Beispiel:\n')[1].split('\n\n')[0]);
  assert.deepEqual(rows, [['1 2 3 4 | 5 5', 'Alle meine Entchen'], ['6 6 6 6 | 5 -', 'schwimmen auf dem See,']]);
  // ohne HTTPS fehlt die Zwischenablage, dann hilft die Markierung
  await page.evaluate(async () => { await navigator.clipboard.writeText(''); Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); window.kopie = ''; document.addEventListener('copy', () => { window.kopie = String(document.activeElement.value); }); });
  await page.click('#icopy');
  assert.equal(await page.evaluate(() => window.kopie), text);
  await page.click('#ino');
});

test('Zeile unter den Blättern bleibt einzeilig, auch bei langem Kategorienamen', async t => {
  const page = await open(t, { viewport: { width: 360, height: 700 } });
  await page.click('[data-newcat]'); await page.fill('#cname', 'Lieder für lange Winterabende'); await page.click('#cok');
  await page.locator('h2', { hasText: 'Winterabende' }).waitFor();
  await page.click('[data-v=sheets]');
  await page.locator('.cap', { hasText: 'Winterabende' }).waitFor();
  assert.deepEqual([...new Set(await page.locator('.cap').evaluateAll(l => l.map(e => e.offsetHeight)))], [44]);
  assert.equal((await page.locator('.cap .btn').allTextContents()).join('').trim(), '', 'nur das Druckersymbol');
  assert.match(await page.locator('.cap .btn').first().getAttribute('aria-label'), /drucken$/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
});

test('Lied in mehreren Kategorien: steht in beiden, Symbol führt zum richtigen Blatt', async t => {
  const page = await open(t);
  const card = n => page.locator('.card', { has: page.locator('h2', { hasText: n }) });
  await card('Sonstige').locator('[data-edit]', { hasText: 'Ode an die Freude' }).click();
  await page.locator('#cats .chip', { hasText: 'Kinderlieder' }).click();
  await page.locator('#cats .chip', { hasText: 'Weihnachtslieder' }).click();
  assert.equal(await page.locator('#cats [aria-pressed=true]').count(), 2);
  await page.click('#save'); await page.locator('#ed').waitFor({ state: 'hidden' });
  for (const n of ['Kinderlieder', 'Weihnachtslieder']) assert.equal(await card(n).locator('.li b').last().textContent(), 'Ode an die Freude', 'am Ende von ' + n);
  assert.equal(await card('Sonstige').locator('b', { hasText: 'Ode' }).count(), 0);
  await card('Weihnachtslieder').locator('.li', { hasText: 'Ode' }).locator('[data-go]').click();
  assert.equal(await page.locator('.page [data-id]', { hasNot: page.locator('x') }).evaluateAll(l => l.filter(e => /^Ode/.test(e.getAttribute('aria-label'))).length), 2, 'zweimal auf den Blättern');
  const top = await page.evaluate(() => [...document.querySelectorAll('.page [data-id]')].filter(e => /^Ode/.test(e.getAttribute('aria-label'))).map(e => e.getBoundingClientRect().top));
  assert.ok(top[0] < 0 && top[1] > 0 && top[1] < 760, 'das Blatt der Weihnachtslieder ist zu sehen');
  await page.click('[data-v=list]');
  await card('Weihnachtslieder').locator('[data-cat]').click();
  await page.locator('.chk', { hasText: 'Ode' }).click(); await page.click('#cok'); await page.locator('#cd').waitFor({ state: 'hidden' });
  assert.equal(await card('Weihnachtslieder').locator('b', { hasText: 'Ode' }).count(), 0);
  assert.equal(await card('Kinderlieder').locator('b', { hasText: 'Ode' }).count(), 1, 'in der anderen Kategorie bleibt es');
});

/* Am Griff ziehen, mit dem Finger oder mit der Maus */
async function pull(page, grip, dy, touch) {
  await grip.scrollIntoViewIfNeeded();
  const b = await grip.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2, n = 12;
  if (touch) {
    const cdp = await page.context().newCDPSession(page), send = (type, py) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: py === null ? [] : [{ x, y: py }] });
    await send('touchStart', y); for (let i = 1; i <= n; i++) await send('touchMove', y + dy * i / n); await send('touchEnd', null);
  } else { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + dy, { steps: n }); await page.mouse.up(); }
}
const titles = (page, n) => page.locator('.card', { has: page.locator('h2', { hasText: n }) }).locator('.li b').allTextContents();

test('Lieder ziehen: mit dem Finger, gilt auf den Blättern und nach dem Neuladen', async t => {
  const page = await open(t, { hasTouch: true });
  const before = await titles(page, 'Sonstige'), rest = page.locator('.card', { has: page.locator('h2', { hasText: 'Sonstige' }) });
  const row = (await rest.locator('.li').first().boundingBox()).height;
  await Promise.all([page.waitForResponse(r => r.url().endsWith('/api/order')), pull(page, rest.locator('.li .grip').first(), row * 2, true)]);
  const want = [before[1], before[2], before[0], ...before.slice(3)];
  assert.deepEqual(await titles(page, 'Sonstige'), want);
  assert.equal(await page.locator('.moving,.lifted').count(), 0);
  await page.reload(); await page.locator('.card').first().waitFor();
  assert.deepEqual(await titles(page, 'Sonstige'), want);
  await page.click('[data-v=sheets]');
  const sheet = await page.locator('.page[data-in=""] [data-id]').evaluateAll(l => [...new Set(l.map(e => e.getAttribute('aria-label').replace(/ ändern$/, '')))]);
  assert.deepEqual(sheet, want);
});

test('Kategorien ziehen: klappen zu, „Sonstige“ bleibt zuletzt, Blätter folgen', async t => {
  const page = await open(t);
  const heads = () => page.locator('.gh h2').allTextContents(), before = await heads();
  const grip = page.locator('.gh .grip').first(), b = await grip.boundingBox();
  await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 20, b.y + 30, { steps: 3 });
  assert.equal(await page.locator('.li:visible').count(), 0, 'beim Ziehen nur die Namen');
  assert.ok(Math.abs((await grip.boundingBox()).y - b.y - 10) < 2, 'bleibt unter dem Finger');
  await page.mouse.move(b.x + 20, b.y + 900, { steps: 10 });
  await Promise.all([page.waitForResponse(r => r.url().endsWith('/api/order')), page.mouse.up()]);
  const want = [...before.slice(1, -1), before[0], 'Sonstige'];
  assert.deepEqual(await heads(), want);
  await page.click('[data-v=sheets]');
  assert.deepEqual((await page.locator('.cap', { hasText: 'Deckblatt' }).allTextContents()).map(s => s.replace(', Deckblatt', '')), want);
  await page.click('[data-v=list]');
  await page.locator('.gh .grip').nth(want.length - 2).press('ArrowUp');
  assert.equal((await heads())[want.length - 3], before[0], 'auch mit den Pfeiltasten');
});

test('Untere Kategorie ziehen: ohne Bewegung an einen anderen Platz ändert sich nichts', async t => {
  const page = await open(t, { viewport: { width: 390, height: 600 } });
  const heads = () => page.locator('.gh h2').allTextContents(), before = await heads();
  let puts = 0; page.on('request', r => { if (r.url().endsWith('/api/order')) puts++; });
  for (let i = 0; i < before.length - 1; i++) await pull(page, page.locator('.gh .grip').nth(i), 8);
  assert.deepEqual([await heads(), puts], [before, 0]);
});

test('Deckblatt „Sonstige“ lässt sich drucken, aber nicht bearbeiten', async t => {
  const page = await open(t);
  await page.click('[data-v=sheets]');
  const cover = page.locator('.page', { has: page.locator('.cap', { hasText: 'Sonstige, Deckblatt' }) });
  await cover.locator('> svg').click();
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal(await cover.locator('.cap .btn').count(), 1);
});
