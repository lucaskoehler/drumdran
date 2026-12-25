'use strict';
/*
 * Server für Drum und Dran: liefert die Oberfläche aus und speichert die Mappe.
 * Keine Abhängigkeiten außer Node.js selbst.
 *
 *   GET    /health, /api/health    Status für Uptime Kuma
 *   GET    /api/mappe              alles: { songs, cats, look, rev, start }
 *   PUT    /api/songs/:id          Lied anlegen oder ersetzen  { title, rows, cat, pos }
 *   PATCH  /api/songs/:id          nur die Kategorie ändern  { cat }
 *   DELETE /api/songs/:id
 *   PUT    /api/cats/:id           Kategorie anlegen oder umbenennen  { name, pos }
 *   DELETE /api/cats/:id           die Lieder bleiben erhalten
 *   GET    /api/klaenge            eigene Aufnahmen aus data/klaenge  { files }
 *   GET    /klaenge/:datei         eine Aufnahme daraus
 *   PUT    /api/look               Aussehen  { hi, mid, lo, size, mode }
 *
 * Jede Änderung antwortet mit dem neuen Stand wie /api/mappe.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream');
const { Store, StoreError } = require('./store');
const pkg = require('../package.json');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.ttf': 'font/ttf', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8'
};
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'self'", "form-action 'none'"
].join('; ');
// Eigene Aufnahmen heißen wie der Ton: c4.m4a, h3.mp3 …
const SOUND_RE = /^[a-h][345]\.(m4a|mp3|wav|ogg)$/i;
const MAX_BODY = 2 * 1048576;

function createApp(opts = {}) {
  const dataDir = path.resolve(opts.dataDir || process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
  const webDir = path.join(__dirname, '..', 'web');
  const version = (process.env.DRUMDRAN_VERSION || pkg.version).replace(/^v/, '');
  const revision = (process.env.DRUMDRAN_REVISION || '').slice(0, 7);
  const soundDir = path.join(dataDir, 'klaenge');
  const store = new Store(dataDir, opts.starter !== undefined ? opts.starter : require('./start.json'));

  const send = (res, status, body) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer'
    });
    res.end(JSON.stringify(body));
  };
  const fail = (res, status, error) => send(res, status, { error });

  const readJson = req => new Promise((resolve, reject) => {
    // Nur JSON: Formulare fremder Seiten können so nichts ändern
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return reject(new StoreError(415, 'Erwartet JSON.'));
    let size = 0; const parts = [];
    req.on('data', c => {
      size += c.length;
      if (size <= MAX_BODY) return parts.push(c);
      // Rest verwerfen, damit die Fehlermeldung noch ankommt
      parts.length = 0; req.removeAllListeners('data'); req.resume();
      reject(new StoreError(413, 'Zu groß.'));
    });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch (e) { reject(new StoreError(400, 'Ungültiges JSON.')); } });
    req.on('error', reject);
  });

  const health = () => ({ app: 'drumdran', status: 'ok', version, revision, songs: store.data.songs.length, cats: store.data.cats.length });

  async function api(req, res, [kind, id, ...rest]) {
    const m = req.method;
    const single = id === undefined, item = id !== undefined && !rest.length;
    let run = null;
    if (kind === 'health' && single) run = { GET: health };
    else if (kind === 'mappe' && single) run = { GET: () => store.state() };
    else if (kind === 'klaenge' && single) run = { GET: async () => ({
      files: (await fs.promises.readdir(soundDir).catch(e => { if (e.code === 'ENOENT') return []; throw e; })).filter(n => SOUND_RE.test(n)).sort()
    }) };
    else if (kind === 'look' && single) run = { PUT: async () => store.putLook(await readJson(req)) };
    else if (kind === 'songs' && item) run = {
      PUT: async () => store.putSong(id, await readJson(req)),
      PATCH: async () => store.setSongCat(id, await readJson(req)),
      DELETE: () => store.removeSong(id)
    };
    else if (kind === 'cats' && item) run = {
      PUT: async () => store.putCat(id, await readJson(req)),
      DELETE: () => store.removeCat(id)
    };
    if (!run) return fail(res, 404, 'Unbekannter Pfad.');
    if (!Object.hasOwn(run, m)) return fail(res, 405, 'Methode nicht erlaubt.');
    return send(res, 200, await run[m]());
  }

  function serveStatic(req, res, pathname, root = webDir) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Methode nicht erlaubt.');
    let rel;
    try { rel = decodeURIComponent(pathname); } catch (e) { return fail(res, 400, 'Ungültiger Pfad.'); }
    if (rel.includes('\0')) return fail(res, 400, 'Ungültiger Pfad.');
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(root, '.' + path.posix.normalize('/' + rel));
    if (!file.startsWith(root + path.sep)) return fail(res, 404, 'Nicht gefunden.');
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return fail(res, 404, 'Nicht gefunden.');
      const ext = path.extname(file).toLowerCase();
      const etag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
      const headers = {
        'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': st.size,
        'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ETag: etag,
        'Cache-Control': 'no-cache' // immer nachfragen, damit ein Update sofort ankommt
      };
      if (ext === '.html') headers['Content-Security-Policy'] = CSP;
      if (req.headers['if-none-match'] === etag) { delete headers['Content-Length']; res.writeHead(304, headers); return res.end(); }
      if (req.method === 'HEAD') { res.writeHead(200, headers); return res.end(); }
      const rs = fs.createReadStream(file);
      // Lesefehler und abgebrochene Verbindungen dürfen nie den ganzen Server beenden
      rs.once('error', () => { if (res.headersSent) res.destroy(); else fail(res, 500, 'Datei nicht lesbar.'); });
      rs.once('open', () => { res.writeHead(200, headers); pipeline(rs, res, () => {}); });
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      let p;
      try { p = new URL(req.url, 'http://localhost').pathname; } catch (e) { return fail(res, 400, 'Ungültige Adresse.'); }
      if (p === '/health') return send(res, 200, health());
      if (p === '/api' || p.startsWith('/api/')) return await api(req, res, p.slice(5).split('/').filter(Boolean));
      // Aus dem Datenordner kommen nur Aufnahmen mit passendem Namen nach außen
      if (p.startsWith('/klaenge/')) return SOUND_RE.test(p.slice(9)) ? serveStatic(req, res, p.slice(8), soundDir) : fail(res, 404, 'Nicht gefunden.');
      return serveStatic(req, res, p);
    } catch (e) {
      if (e instanceof StoreError) return fail(res, e.status, e.message);
      console.error('[drumdran]', e);
      if (!res.headersSent) fail(res, 500, 'Interner Fehler.'); else res.destroy();
    }
  });
  return { server, store, dataDir };
}

async function start(opts = {}) {
  const app = createApp(opts);
  await app.store.init();
  const port = opts.port !== undefined ? opts.port : (+process.env.PORT || 8080);
  await new Promise((ok, no) => { app.server.once('error', no); app.server.listen(port, opts.host || process.env.HOST || '0.0.0.0', () => { app.server.off('error', no); ok(); }); });
  return app;
}

module.exports = { createApp, start };

if (require.main === module) {
  start().then(app => {
    console.log(`[drumdran] läuft auf Port ${app.server.address().port}, Daten in ${app.dataDir} (${app.store.data.songs.length} Lieder)`);
    const stop = sig => { console.log(`[drumdran] ${sig}, beende …`); app.server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
    process.on('SIGTERM', () => stop('SIGTERM'));
    process.on('SIGINT', () => stop('SIGINT'));
  }, e => { console.error('[drumdran] Start fehlgeschlagen:', e.message); process.exit(1); });
}
