'use strict';
/*
 * Ablage auf der Platte, ohne Datenbank:
 *
 *   data/mappe.json          Lieder, Kategorien und Aussehen
 *   data/mappe.vorher.json   der Stand vor der letzten Änderung
 *
 * Geschrieben wird immer erst in eine neue Datei, die dann umbenannt wird. So hinterlässt
 * ein Absturz nie eine halbe Mappe.
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const NOTES_RE = /^(?:(?:[1-7][,']?|\||-)(?: (?:[1-7][,']?|\||-))*)?$/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const SIZES = [0.86, 1, 1.2];

class StoreError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = message => { throw new StoreError(400, message); };
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const text = (v, max, what) => (typeof v === 'string' && v.length <= max ? v : bad(`${what} ist ungültig.`));
const pos = v => (Number.isFinite(v) ? v : bad('Die Position ist ungültig.'));
const catId = v => (typeof v === 'string' && ID_RE.test(v) ? v : bad('Die Kategorie ist ungültig.'));
// Kategorien eines Lieds: { Kennung: Platz in dieser Kategorie }. Früher gab es nur eine, als cat.
function catMap(o) {
  if (o.cats === undefined) return o.cat === undefined || o.cat === '' ? {} : { [catId(o.cat)]: pos(o.pos) };
  if (!isObj(o.cats) || Object.keys(o.cats).length > 200) bad('Die Kategorien sind ungültig.');
  return Object.fromEntries(Object.entries(o.cats).map(([k, p]) => [catId(k), pos(p)]));
}

function checkId(id) { if (typeof id !== 'string' || !ID_RE.test(id)) bad('Ungültige Kennung.'); return id; }

// Nur bekannte Felder übernehmen, alles andere fällt weg
function readSong(id, o) {
  if (!isObj(o)) bad('Das Lied fehlt.');
  const title = text(o.title, 200, 'Der Titel').trim();
  if (!title) bad('Der Titel fehlt.');
  if (!Array.isArray(o.rows) || !o.rows.length || o.rows.length > 300) bad('Die Zeilen des Lieds sind ungültig.');
  const rows = o.rows.map(r => {
    if (!isObj(r)) bad('Eine Zeile ist ungültig.');
    const n = text(r.n, 2000, 'Eine Zahlenzeile');
    if (!NOTES_RE.test(n)) bad('Eine Zahlenzeile enthält unbekannte Zeichen.');
    return { n, t: text(r.t, 4000, 'Ein Liedtext') };
  });
  return { id: checkId(id), title, cats: catMap(o), kids: o.kids === true, pos: pos(o.pos), rows };
}
function readCat(id, o) {
  if (!isObj(o)) bad('Die Kategorie fehlt.');
  const name = text(o.name, 60, 'Der Name').trim();
  if (!name) bad('Der Name fehlt.');
  return { id: checkId(id), name, kids: o.kids === true, pos: pos(o.pos) };
}
function readLook(o) {
  if (!isObj(o)) bad('Das Aussehen fehlt.');
  for (const k of ['hi', 'mid', 'lo']) if (!COLOR_RE.test(o[k])) bad('Eine Farbe ist ungültig.');
  if (!SIZES.includes(o.size)) bad('Die Größe ist ungültig.');
  return { hi: o.hi, mid: o.mid, lo: o.lo, size: o.size, mode: o.mode === 'dark' ? 'dark' : 'light' };
}
function readAll(o) {
  if (!isObj(o) || !Array.isArray(o.songs) || !Array.isArray(o.cats)) bad('Die Mappe ist unvollständig.');
  return {
    songs: o.songs.map(s => readSong(s && s.id, s)),
    cats: o.cats.map(c => readCat(c && c.id, c)),
    look: o.look ? readLook(o.look) : null
  };
}

class Store {
  constructor(dir, starter) {
    this.dir = dir;
    this.file = path.join(dir, 'mappe.json');
    this.prev = path.join(dir, 'mappe.vorher.json');
    this.starter = starter;
    this.data = null;
    this.rev = 0;
    this.start = crypto.randomBytes(6).toString('hex'); // neu bei jedem Serverstart, damit die Oberfläche neu lädt
    this.queue = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.dir, { recursive: true });
    for (const n of await fs.readdir(this.dir)) if (n.startsWith('mappe.json.tmp-')) await fs.rm(path.join(this.dir, n), { force: true });
    const load = async f => {
      try { return { data: readAll(JSON.parse(await fs.readFile(f, 'utf8'))) }; }
      catch (e) {
        if (e.code === 'ENOENT') return { missing: true };
        if (e instanceof SyntaxError || e instanceof StoreError) return { broken: true };
        throw e;
      }
    };
    const now = await load(this.file);
    if (now.data) { this.data = now.data; return; }
    const before = await load(this.prev);
    if (now.broken) {
      const keep = `${this.file}.defekt-${Date.now()}`;
      await fs.rename(this.file, keep);
      console.warn(`[drumdran] mappe.json ist beschädigt und wird als ${path.basename(keep)} aufgehoben.`);
    }
    if (before.data) {
      console.warn('[drumdran] Der Stand vor der letzten Änderung wird verwendet.');
      this.data = before.data;
    } else if (now.broken || before.broken) {
      // Nie mit den Beispielen weitermachen, wenn es schon eine eigene Mappe gab
      throw new Error('Die Mappe ist nicht lesbar. Bitte mappe.json aus einem Backup zurückspielen.');
    } else this.data = readAll(this.starter || { songs: [], cats: [] });
    await this.write(this.data, false);
  }

  // Auf die Platte schreiben und warten, bis es wirklich dort liegt
  async write(data, keepPrev = true) {
    const tmp = `${this.file}.tmp-${crypto.randomBytes(4).toString('hex')}`;
    try {
      const h = await fs.open(tmp, 'w');
      try { await h.writeFile(JSON.stringify(data, null, 1)); await h.sync(); } finally { await h.close(); }
      if (keepPrev) await fs.copyFile(this.file, this.prev).catch(e => { if (e.code !== 'ENOENT') throw e; });
      await fs.rename(tmp, this.file);
    } catch (e) { await fs.rm(tmp, { force: true }).catch(() => {}); throw e; }
  }

  // Änderungen laufen nacheinander. Erst wenn die Platte sie hat, gelten sie auch im Speicher.
  change(fn) {
    const run = this.queue.then(async () => {
      const next = structuredClone(this.data);
      fn(next);
      await this.write(next);
      this.data = next;
      this.rev++;
      return this.state();
    });
    this.queue = run.catch(() => {});
    return run;
  }

  state() {
    const by = (a, b) => a.pos - b.pos;
    return { songs: [...this.data.songs].sort(by), cats: [...this.data.cats].sort(by), look: this.data.look, rev: this.rev, start: this.start };
  }

  put(list, item) {
    return this.change(d => {
      const i = d[list].findIndex(x => x.id === item.id);
      if (i < 0) d[list].push(item); else d[list][i] = item;
    });
  }
  putSong(id, o) { return this.put('songs', readSong(id, o)); }
  putCat(id, o) { return this.put('cats', readCat(id, o)); }
  setSongCat(id, o) {
    checkId(id);
    if (!isObj(o)) bad('Die Kategorie fehlt.');
    const cat = catId(o.cat), at = o.pos === null ? null : pos(o.pos);
    return this.change(d => {
      const s = d.songs.find(x => x.id === id);
      if (!s) throw new StoreError(404, 'Lied nicht gefunden.');
      if (at === null) delete s.cats[cat]; else s.cats[cat] = at;
    });
  }
  // Neue Reihenfolge von Hand: { cats: [Kennungen] } oder { cat, songs: [Kennungen] }, cat '' heißt ohne Kategorie.
  // Was inzwischen auf einem anderen Gerät dazukam und in der Liste fehlt, bleibt dahinter.
  setOrder(o) {
    const ids = isObj(o) ? o.cats ?? o.songs : null;
    if (!Array.isArray(ids) || ids.length > 5000) bad('Die Reihenfolge ist ungültig.');
    ids.forEach(checkId);
    const cat = o.cats || o.cat === '' ? '' : catId(o.cat);
    return this.change(d => {
      const known = new Set(d.cats.map(c => c.id));
      const list = o.cats ? d.cats : d.songs.filter(s => (cat ? Object.hasOwn(s.cats, cat) : !Object.keys(s.cats).some(k => known.has(k))));
      const old = x => (cat ? x.cats[cat] : x.pos), rank = new Map(ids.map((id, i) => [id, i]));
      list.map(x => [rank.get(x.id) ?? Infinity, old(x), x])
        .sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]))
        .forEach(([, , x], i) => { if (cat) x.cats[cat] = i + 1; else x.pos = i + 1; });
    });
  }
  removeSong(id) { checkId(id); return this.change(d => { d.songs = d.songs.filter(s => s.id !== id); }); }
  removeCat(id) {
    checkId(id);
    return this.change(d => {
      d.cats = d.cats.filter(c => c.id !== id);
      for (const s of d.songs) delete s.cats[id];
    });
  }
  putLook(o) { const look = readLook(o); return this.change(d => { d.look = look; }); }
}

module.exports = { Store, StoreError };
