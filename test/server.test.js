'use strict';
// Server: API, Ablage auf der Platte, Neustart, Schutz vor ungültigen Eingaben und Pfaden
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { start, buildIndex } = require('../server/index.js');

const dirs = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'drumdran-')); dirs.push(d); return d; };
test.after(() => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

async function run(t, opts = {}) {
  const app = await start({ port: 0, host: '127.0.0.1', dataDir: opts.dataDir || tmp(), ...opts });
  let open = true;
  const stop = () => { if (!open) return; open = false; app.server.closeAllConnections(); return new Promise(r => app.server.close(r)); };
  t.after(stop);
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (method, p, body, headers = {}) => {
    const r = await fetch(base + p, { method, headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, headers: r.headers, text, json };
  };
  return { app, call, stop, base, file: path.join(app.dataDir, 'mappe.json') };
}
const lied = (o = {}) => ({ title: 'Test', cats: {}, pos: 5, rows: [{ n: "5, 1 2' | -", t: 'la' }], ...o });

test('Erster Start legt die mitgelieferten Lieder an', async t => {
  const { call, file } = await run(t);
  const s = (await call('GET', '/api/mappe')).json;
  assert.equal(s.songs.length, 11);
  assert.deepEqual(s.cats.map(c => c.name), ['Kinderlieder', 'Weihnachtslieder']);
  assert.ok(fs.existsSync(file));
  const h = (await call('GET', '/health')).json;
  assert.deepEqual([h.app, h.status, h.songs], ['drumdran', 'ok', 11]);
});

test('Lieder und Kategorien anlegen, ändern, löschen; alles übersteht einen Neustart', async t => {
  const dataDir = tmp(), a = await run(t, { dataDir, starter: { songs: [], cats: [] } });
  assert.equal((await a.call('PUT', '/api/cats/k1', { name: ' Ruhiges ', pos: 1 })).status, 200);
  assert.equal((await a.call('PUT', '/api/songs/s1', lied({ cats: { k1: 5 }, fremd: 1 }))).status, 200);
  await a.call('PUT', '/api/songs/s2', lied({ title: 'Zwei', pos: 1 }));
  await a.call('PATCH', '/api/songs/s2', { cat: 'k1', pos: 7 });
  let r = await a.call('PUT', '/api/look', { hi: '#ff0000', mid: '#000000', lo: '#0000ff', size: 1.2, mode: 'dark' });
  assert.equal(r.json.rev, 5);
  assert.deepEqual(r.json.songs.map(s => s.id), ['s2', 's1'], 'nach Position sortiert');
  assert.equal(r.json.songs[1].fremd, undefined, 'unbekannte Felder fallen weg');
  await a.stop();

  const b = await run(t, { dataDir });
  r = await b.call('GET', '/api/mappe');
  assert.equal(r.json.cats[0].name, 'Ruhiges');
  assert.deepEqual(r.json.songs.map(s => s.cats), [{ k1: 7 }, { k1: 5 }]);
  assert.equal(r.json.look.mode, 'dark');
  r = await b.call('DELETE', '/api/cats/k1');
  assert.deepEqual([r.json.cats.length, r.json.songs.map(s => s.cats)], [0, [{}, {}]], 'Lieder bleiben ohne Kategorie erhalten');
  r = await b.call('DELETE', '/api/songs/s1');
  assert.deepEqual(r.json.songs.map(s => s.id), ['s2']);
});

test('Eine geleerte Mappe bleibt nach dem Neustart leer', async t => {
  const dataDir = tmp(), a = await run(t, { dataDir, starter: { songs: [{ id: 's', ...lied() }], cats: [] } });
  await a.call('DELETE', '/api/songs/s'); await a.stop();
  const b = await run(t, { dataDir });
  assert.equal((await b.call('GET', '/api/mappe')).json.songs.length, 0);
});

test('Viele Änderungen gleichzeitig gehen nicht verloren', async t => {
  const { call, file } = await run(t, { starter: null });
  await Promise.all(Array.from({ length: 40 }, (_, i) => call('PUT', '/api/songs/p' + i, lied({ pos: i }))));
  assert.equal((await call('GET', '/api/mappe')).json.songs.length, 40);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).songs.length, 40);
  assert.deepEqual(fs.readdirSync(path.dirname(file)).filter(n => n.includes('.tmp-')), []);
});

test('Ungültige Eingaben werden abgelehnt und ändern nichts', async t => {
  const { call } = await run(t, { starter: null });
  const bad = [
    ['PUT', '/api/songs/s', lied({ title: '  ' })], ['PUT', '/api/songs/s', lied({ title: 5 })],
    ['PUT', '/api/songs/s', lied({ rows: [] })], ['PUT', '/api/songs/s', lied({ rows: [{ n: '1 8', t: '' }] })],
    ['PUT', '/api/songs/s', lied({ rows: [{ n: '1' }] })], ['PUT', '/api/songs/s', lied({ rows: [null] })],
    ['PUT', '/api/songs/s', lied({ pos: null })], ['PUT', '/api/songs/s', lied({ cats: { '../x': 1 } })], ['PUT', '/api/songs/s', lied({ cats: { k: 'x' } })], ['PUT', '/api/songs/s', lied({ cats: ['k'] })],
    ['PUT', '/api/songs/..%2Fx', lied()], ['PUT', '/api/songs/s', '{kaputt'], ['PUT', '/api/songs/s', 'null'],
    ['PUT', '/api/cats/k', { name: '', pos: 1 }], ['PUT', '/api/cats/k', []],
    ['PUT', '/api/look', { hi: 'url(x)', mid: '#000000', lo: '#000000', size: 1 }], ['PUT', '/api/look', null]
  ];
  for (const [m, p, b] of bad) assert.equal((await call(m, p, b === null ? 'null' : b)).status, 400, `${p} ${JSON.stringify(b)}`);
  assert.equal((await call('PATCH', '/api/songs/fehlt', { cat: 'k', pos: 1 })).status, 404);
  assert.equal((await call('POST', '/api/songs/s', lied())).status, 405);
  assert.equal((await call('GET', '/api/unbekannt')).status, 404);
  assert.equal((await call('PUT', '/api/songs/s', JSON.stringify(lied()), { 'Content-Type': 'text/plain' })).status, 415, 'keine Formulare fremder Seiten');
  assert.equal((await call('PUT', '/api/songs/s', lied({ title: 'x'.repeat(3e6) }))).status, 413);
  assert.deepEqual([(await call('GET', '/api/mappe')).json.songs.length, (await call('GET', '/health')).status], [0, 200]);
});

test('Beschädigte Datei: der vorige Stand kommt zurück, die defekte bleibt liegen', async t => {
  const dataDir = tmp(), a = await run(t, { dataDir, starter: null });
  await a.call('PUT', '/api/songs/eins', lied()); await a.call('PUT', '/api/songs/zwei', lied()); await a.stop();
  fs.writeFileSync(a.file, '{"songs":[');
  const b = await run(t, { dataDir });
  assert.deepEqual((await b.call('GET', '/api/mappe')).json.songs.map(s => s.id), ['eins']);
  assert.equal(fs.readdirSync(dataDir).filter(n => n.includes('.defekt-')).length, 1);
});

test('Ist gar nichts mehr lesbar, startet der Server nicht mit Beispielen', async () => {
  const dataDir = tmp();
  fs.writeFileSync(path.join(dataDir, 'mappe.json'), 'x'); fs.writeFileSync(path.join(dataDir, 'mappe.vorher.json'), 'x');
  await assert.rejects(start({ port: 0, host: '127.0.0.1', dataDir }), /nicht lesbar/);
  await assert.rejects(start({ port: 0, host: '127.0.0.1', dataDir }), /nicht lesbar/, 'auch nicht beim zweiten Versuch');
});

test('Oberfläche: Sicherheitsregeln, Zwischenspeicher, kein Zugriff außerhalb von web/', async t => {
  const { call } = await run(t);
  const r = await call('GET', '/');
  assert.match(r.text, /<title>Drum und Dran<\/title>/);
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.doesNotMatch(r.text, /<script>|https?:\/\//, 'keine eingebetteten Skripte, nichts von fremden Servern');
  for (const m of r.text.matchAll(/(?:src|href)="([^"#]+)"/g)) assert.equal((await call('GET', '/' + m[1])).status, 200, m[1]);
  assert.equal((await call('GET', '/core.js', undefined, { 'If-None-Match': (await call('GET', '/core.js')).headers.get('etag') })).status, 304);
  for (const p of ['/%2e%2e/package.json', '/..%2fpackage.json', '/fonts/..%2f..%2fserver/index.js', '/%00', '/%zz']) {
    const x = await call('GET', p);
    assert.ok([400, 404].includes(x.status) && !x.text.includes('drumdran"'), p);
  }
});

test('Nach einem Update lädt die Seite nie alten Code aus einem Zwischenspeicher', async t => {
  const { call } = await run(t);
  const html = (await call('GET', '/')).text, refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1]);
  assert.ok(refs.length > 6);
  for (const r of refs) assert.match(r, /\?v=[0-9a-f]{10}$/, r);
  const etag = (await call('GET', '/')).headers.get('etag');
  assert.equal((await call('GET', '/', undefined, { 'If-None-Match': etag })).status, 304);

  // geänderter Inhalt, neue Kennung
  const web = path.join(tmp(), 'web');
  fs.cpSync(path.join(__dirname, '..', 'web'), web, { recursive: true });
  const before = buildIndex(web);
  assert.equal(buildIndex(web).etag, before.etag, 'ohne Änderung bleibt sie gleich');
  fs.appendFileSync(path.join(web, 'app.js'), '\n// neu');
  assert.notEqual(buildIndex(web).etag, before.etag);
});

test('Kindermodus wird gespeichert, alte Daten ohne Angabe bleiben gültig', async t => {
  const { call } = await run(t, { starter: { songs: [{ id: 'alt', ...lied() }], cats: [{ id: 'k', name: 'K', pos: 1 }] } });
  const get = async () => (await call('GET', '/api/mappe')).json;
  assert.deepEqual([(await get()).songs[0].kids, (await get()).cats[0].kids], [false, false]);
  await call('PUT', '/api/songs/alt', lied({ kids: true })); await call('PUT', '/api/cats/k', { name: 'K', kids: true, pos: 1 });
  await call('PATCH', '/api/songs/alt', { cat: 'k', pos: 1 });
  assert.deepEqual([(await get()).songs[0].kids, (await get()).cats[0].kids], [true, true]);
});

test('Mehrere Kategorien: aufnehmen, herausnehmen, alte Mappen mit einer Kategorie bleiben gültig', async t => {
  const dataDir = tmp(), { cats, ...alt } = lied({ cat: 'k', pos: 3 });
  fs.writeFileSync(path.join(dataDir, 'mappe.json'), JSON.stringify({ songs: [{ id: 'a', ...alt }, { id: 'b', ...alt, cat: '' }], cats: [{ id: 'k', name: 'K', pos: 1 }, { id: 'm', name: 'M', pos: 2 }], look: null }));
  const { call } = await run(t, { dataDir });
  const get = async () => (await call('GET', '/api/mappe')).json.songs.map(s => s.cats);
  assert.deepEqual(await get(), [{ k: 3 }, {}]);
  await call('PATCH', '/api/songs/a', { cat: 'm', pos: 8 });
  assert.deepEqual(await get(), [{ k: 3, m: 8 }, {}]);
  await call('PATCH', '/api/songs/a', { cat: 'k', pos: null });
  assert.deepEqual(await get(), [{ m: 8 }, {}]);
  assert.equal((await call('PATCH', '/api/songs/a', { cat: 'k' })).status, 400);
  await call('PATCH', '/api/songs/a', { cat: 'k', pos: 9 }); await call('DELETE', '/api/cats/m');
  assert.deepEqual(await get(), [{ k: 9 }, {}], 'nur die gelöschte Kategorie fällt weg');
});

test('Reihenfolge von Hand: Lieder je Kategorie, ohne Kategorie und Kategorien; Unbekanntes bleibt dahinter', async t => {
  const S = (id, pos, cats = {}) => ({ id, ...lied({ pos, cats }) });
  const { call } = await run(t, { starter: { songs: [S('a', 1, { k: 1, m: 1 }), S('b', 2, { k: 2, m: 2 }), S('c', 3, { k: 3 }), S('d', 4), S('e', 5)], cats: [{ id: 'k', name: 'K', pos: 1 }, { id: 'm', name: 'M', pos: 2 }] } });
  let r = (await call('PUT', '/api/order', { cat: 'k', songs: ['c', 'weg', 'a'] })).json;
  assert.deepEqual(Object.fromEntries(r.songs.map(s => [s.id, s.cats])), { a: { k: 2, m: 1 }, b: { k: 3, m: 2 }, c: { k: 1 }, d: {}, e: {} });
  r = (await call('PUT', '/api/order', { cat: '', songs: ['e', 'd'] })).json;
  assert.deepEqual(r.songs.filter(s => !Object.keys(s.cats).length).map(s => s.id), ['e', 'd']);
  r = (await call('PUT', '/api/order', { cats: ['m', 'k'] })).json;
  assert.deepEqual(r.cats.map(c => c.id), ['m', 'k']);
  for (const o of [{}, { cats: 'k' }, { songs: ['a'] }, { cat: 'k', songs: ['../x'] }]) assert.equal((await call('PUT', '/api/order', o)).status, 400);
});
