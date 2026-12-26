'use strict';
// Kern: Schreibweise der Töne, Umwandeln von eingefügtem Text, Layout der Blätter
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../web/core.js');
const starter = require('../server/start.json');

const plain = rows => rows.map(r => ({ n: r.n.join(' '), t: r.t }));
const song = (id, lines, cat = '', pos = 1) => ({ id, title: id, cats: cat ? { [cat]: pos } : {}, pos, rows: Array.from({ length: lines }, () => ({ n: '1 2 3', t: 'la' })) });
const { UP, DN } = C;

test('Eingefügter Text aus dem Chat wird umgewandelt', () => {
  const text = '• 5↓ | 1 1 1 3 | 2 1 2\n• 3 | 1 1 3 5 | 6 –\n• 3 | 1 6↓ 6↓ 5↓ | 1↑ –';
  assert.equal(C.convert(text), `5${DN} | 1 1 1 3 | 2 1 2\n3 | 1 1 3 5 | 6 –\n3 | 1 6${DN} 6${DN} 5${DN} | 1${UP} –`);
  assert.deepEqual(plain(C.parse(C.convert(text))).map(r => r.n), ['5, | 1 1 1 3 | 2 1 2', '3 | 1 1 3 5 | 6 -', "3 | 1 6, 6, 5, | 1' -"]);
});

test('Umwandeln: Liedtext, Überschrift, Klammern, Striche als Aufzählung', () => {
  assert.equal(C.convert('Alle meine Entchen: 1 2 3 4 | 5 5'), '1 2 3 4 | 5 5\nAlle meine Entchen');
  assert.equal(C.convert('1 2\nRefrain:\n3 4'), '1 2\n\nRefrain\n3 4');
  assert.equal(C.convert('5 6 5 4 | 3 1 (schnell)'), '5 6 5 4 | 3 1\n(schnell)');
  assert.equal(C.convert('- 1 2 3\n- 3 4 5'), '1 2 3\n3 4 5');
  assert.equal(C.convert('- 1 2 3'), '– 1 2 3', 'eine einzelne Zeile darf mit einer Pause beginnen');
});

test('Umwandeln ist stabil: ein zweites Mal ändert nichts', () => {
  for (const s of starter.songs) {
    const t = C.toText(s.rows.map(r => ({ n: C.toks(r.n), t: r.t })));
    assert.equal(C.convert(t), t, s.title);
  }
});

test('Alle Lieder überstehen den Weg durch das Textfeld unverändert', () => {
  for (const s of starter.songs) {
    const text = C.toText(s.rows.map(r => ({ n: C.toks(r.n), t: r.t })));
    assert.deepEqual(plain(C.parse(text)), s.rows, s.title);
  }
});

test('Text lesen: ohne Leerzeichen, mehrzeiliger Liedtext, Überschrift nach Leerzeile', () => {
  assert.deepEqual(plain(C.parse('6666|5\nerste\nzweite\n\nRefrain\n1')), [
    { n: '6 6 6 6 | 5', t: 'erste zweite' }, { n: '', t: 'Refrain' }, { n: '1', t: '' }
  ]);
  assert.deepEqual(C.parse(''), []);
  assert.deepEqual(C.parse('\n \n'), []);
  assert.equal(C.isNotes('2 Kinder'), false);
});

test('Unbekannte Zeichen in Tönen fallen weg', () => {
  assert.deepEqual(C.toks("1 8 9' 0 x 2, | -"), ['1', '2,', '|', '-']);
  assert.deepEqual(C.toks(undefined), []);
});

test('Aussehen: ungültige Werte werden durch Standard ersetzt', () => {
  assert.deepEqual(C.goodLook({ hi: 'red;}', mid: '#123456', size: 9, mode: 'x' }), { ...C.LOOK, mid: '#123456' });
  assert.deepEqual(C.goodLook(null), C.LOOK);
  assert.equal(C.goodLook({ mode: 'dark' }).mode, 'dark');
});

test('Jede Kategorie: Deckblatt nur mit Namen, eigene Seitenzählung, ohne Kategorie am Ende', () => {
  const cats = [{ id: 'a', name: 'Kinderlieder', pos: 1 }, { id: 'b', name: 'Leer', pos: 2 }];
  const pages = C.paginate([song('x', 3, 'a'), song('y', 3, 'weg')], cats, C.LOOK);
  assert.deepEqual(pages.map(p => p.name), ['Kinderlieder, Deckblatt', 'Kinderlieder, Seite 1', 'Leer, Deckblatt', 'Sonstige, Deckblatt', 'Sonstige, Seite 1']);
  assert.deepEqual(pages[0].ops.map(o => [o.k, o.v]), [['t', 'Kinderlieder']]);
});

test('Ein neues Lied verändert die vorhandenen Seiten nicht', () => {
  const songs = Array.from({ length: 9 }, (_, i) => song('l' + i, 4 + i % 3));
  const before = C.paginate(songs, [], C.LOOK), after = C.paginate([...songs, song('neu', 5)], [], C.LOOK);
  assert.ok(before.length > 1);
  assert.deepEqual(after.slice(0, before.length - 1), before.slice(0, -1));
});

test('Nichts läuft über den Rand, auch bei langen Liedern und großer Schrift', () => {
  const long = { id: 'lang', title: 'Ein sehr langer Titel '.repeat(6), cats: { k: 2 }, pos: 2, rows: Array.from({ length: 60 }, () => ({ n: Array(50).fill("5'").join(' '), t: 'Wort '.repeat(60) })) };
  for (const [size] of C.SIZES) {
    const pages = C.paginate([song('kurz', 4, 'k'), long], [{ id: 'k', name: 'Weihnachtslieder und Winterlieder', pos: 1 }], { ...C.LOOK, size });
    assert.ok(pages.length > 3);
    for (const p of pages) for (const o of p.ops) {
      const xs = o.k === 'l' ? [o.x1, o.x2] : [o.x], ys = o.k === 'l' ? [o.y1, o.y2] : [o.y];
      for (const x of xs) assert.ok(x >= C.L - 2 && x <= C.R + 1, `x ${x} bei Größe ${size}`);
      for (const y of ys) assert.ok(y > 5 && y <= 290, `y ${y} bei Größe ${size}`);
      if (o.y !== 288) for (const y of ys) assert.ok(y <= C.BOT, `Inhalt ragt in die Fußzeile: ${y}`);
    }
  }
});

test('Farben landen auf den richtigen Tönen', () => {
  const look = { ...C.LOOK, hi: '#111111', mid: '#222222', lo: '#333333' };
  const ops = C.blocks({ title: 'x', rows: [{ n: "1' 1 1,", t: '' }] }, look)[1].ops;
  assert.deepEqual(ops.filter(o => o.k === 't').map(o => o.c), ['#111111', '#222222', '#333333']);
  const [up, down] = ops.filter(o => o.k === 'c'), base = ops.find(o => o.k === 't').y;
  assert.ok(up.y < base - 4 && down.y > base, 'Punkt oben und unten');
});

test('Eigene Texte werden in der Vorschau maskiert', () => {
  assert.ok(!C.preview([{ n: '1', t: '<img src=x onerror=alert(1)>' }], C.LOOK).includes('<img'));
});

const syl = (text, n) => C.syllables(text, n, C.language([{ t: text }])).fit?.map(x => x.s + (x.hy ? '-' : '')).join(' ') ?? null;

test('Silben: Deutsch und Englisch werden von selbst getrennt', () => {
  for (const [t, n, want] of [
    ['Alle meine Entchen', 6, 'Al- le mei- ne Ent- chen'],
    ['Köpfchen in das Wasser,', 6, 'Köpf- chen in das Was- ser,'],
    ['Hörst du nicht die Glocken?', 6, 'Hörst du nicht die Glo- cken?'],
    ['wir betreten feuertrunken,', 8, 'wir be- tre- ten feu- er- trun- ken,'],
    ['Tochter aus Elysium,', 7, 'Toch- ter aus E- ly- si- um,'],
    ['Der Ofen, die Vögel, fröhlich täglich', 10, 'Der O- fen, die Vö- gel, fröh- lich täg- lich'],
    ['Drei Chinesen mit dem Kontrabass', 9, 'Drei Chi- ne- sen mit dem Kon- tra- bass'],
    ['Es tanzt ein Bi-Ba-Butzemann in unserm Haus herum', 14, 'Es tanzt ein Bi- Ba- But- ze- mann in un- serm Haus he- rum'],
    ['Twinkle, twinkle, the little star', 8, 'Twin- kle, twin- kle, the lit- tle star'],
    ['For auld lang syne, my dear', 8, null],
    ['how I wonder what you are!', 7, 'how I won- der what you are!'],
    ['Way, hey, and up she rises,', 7, 'Way, hey, and up she ri- ses,'],
    ['in a one-horse open sleigh, hey!', 8, 'in a one- horse o- pen sleigh, hey!']
  ]) assert.equal(syl(t, n), want);
});

test('Silben von Hand: Trennstrich und Unterstrich, sonst bleibt der Text am Stück', () => {
  assert.equal(syl('like a dia-mond in the sky', 7), 'like a dia- mond in the sky');
  assert.equal(syl('wer_ wohl', 3), 'wer  wohl');
  assert.equal(syl('Alle meine', 3), null, 'nicht mit englischen Regeln zurechtbiegen');
  assert.deepEqual(C.syllables('Alle meine', 3), { fit: null, count: 4 });
  const texts = r => C.blocks({ title: 'x', rows: [r] }, C.LOOK)[1].ops.filter(o => o.s < 5 && o.k === 't').map(o => o.v);
  assert.deepEqual(texts({ n: '1 2', t: 'Alle meine_' }), ['Alle meine'], 'Unterstrich wird nie gedruckt');
  assert.deepEqual(texts({ n: '1 2', t: 'Alle' }), ['Al', '-', 'le']);
});

test('Silben stehen mittig unter ihrer Zahl und überlappen sich nicht', () => {
  for (const [size] of C.SIZES) for (const s of starter.songs) for (const b of C.blocks(s, { ...C.LOOK, size }).slice(1)) {
    const nums = b.ops.filter(o => o.k === 't' && o.b && o.mid), sy = b.ops.filter(o => o.k === 't' && !o.b && o.mid && o.v !== '-');
    for (const o of sy) assert.ok(nums.some(n => Math.abs(n.x - o.x) < 0.001 && n.y < o.y), `${s.title}: ${o.v}`);
    for (let i = 1; i < sy.length; i++) if (sy[i].y === sy[i - 1].y) assert.ok(sy[i].x - sy[i - 1].x >= (sy[i].v.length + sy[i - 1].v.length) * 0.56 * 3.9 / 2, `${s.title}: ${sy[i - 1].v} ${sy[i].v}`);
  }
});

test('Alle mitgelieferten Liedtexte passen zu ihren Zahlen', () => {
  for (const s of starter.songs) for (const r of s.rows) if (r.t && r.n) assert.ok(C.syllables(r.t, C.countNotes(C.toks(r.n)), C.language(s.rows)).fit, `${s.title}: ${r.t}`);
});

test('Festes Raster: gleiche Abstände, Zahlen stehen im ganzen Lied untereinander', () => {
  for (const [size] of C.SIZES) for (const s of starter.songs) {
    const rows = C.blocks(s, { ...C.LOOK, size }).slice(1).flatMap(b => {
      const byY = new Map();
      for (const o of b.ops) if (o.k === 't' && o.b && o.mid || o.k === 'l' && o.y1 === o.y2) {
        const y = o.k === 't' ? o.y : o.y1 + 2 * size; const k = y.toFixed(2);
        byY.set(k, [...(byY.get(k) || []), o.k === 't' ? o.x : (o.x1 + o.x2) / 2]);
      }
      return [...byY.values()];
    });
    const step = rows[0][1] - rows[0][0];
    for (const r of rows) r.forEach((x, i) => assert.ok(Math.abs(x - (rows[0][0] + i * step)) < 0.01, `${s.title}, Größe ${size}`));
  }
});

test('Kindermodus: farbige Kreise nach Aufkleber, eigene Farben zählen nicht', () => {
  const look = { ...C.LOOK, hi: '#111111', mid: '#222222', lo: '#333333' };
  const row = { n: "1 2 3 4 5 6 7 1' 5, 2'", t: '' };
  const ops = C.blocks({ title: 'x', kids: true, rows: [row] }, look)[1].ops;
  assert.deepEqual(ops.filter(o => o.k === 'c' && o.r > 2).map(o => o.c), [...C.KIDS, C.KIDS[0], C.NO_STICKER, C.NO_STICKER]);
  assert.deepEqual(ops.filter(o => o.k === 't').map(o => o.c), Array.from({ length: 10 }, (_, i) => (i === 2 ? '#3d3000' : '#ffffff')));
  assert.equal(C.blocks({ title: 'x', rows: [row] }, look)[1].ops.filter(o => o.k === 'c' && o.r > 2).length, 0);
});

test('Kindermodus gilt über das Lied oder über die Kategorie', () => {
  const big = (song, cats) => C.paginate([song], cats, C.LOOK).some(p => p.ops.some(o => o.k === 'c' && o.r > 2));
  const s = song('x', 2, 'k');
  assert.equal(big(s, [{ id: 'k', name: 'K' }]), false);
  assert.equal(big(s, [{ id: 'k', name: 'K', kids: true }]), true);
  assert.equal(big({ ...s, kids: true }, []), true);
});

test('Kindermodus: Kreise bleiben im Blatt, berühren sich nicht und decken keine Silbe zu', () => {
  for (const [size] of C.SIZES) for (const s of starter.songs) for (const b of C.blocks({ ...s, kids: true }, { ...C.LOOK, size }).slice(1)) {
    const cs = b.ops.filter(o => o.k === 'c' && o.r > 2), text = b.ops.filter(o => o.k === 't' && !o.b);
    cs.forEach((c, i) => {
      assert.ok(c.x - c.r >= C.L - 0.01 && c.x + c.r <= C.R + 0.5 && c.y - c.r >= -0.01 && c.y + c.r <= b.h, s.title);
      const n = cs[i + 1]; if (n && n.y === c.y) assert.ok(n.x - c.x > 2 * c.r + 0.5, s.title);
      for (const t of text) if (t.y > c.y && t.y - c.y < 12) assert.ok(t.y - 3 >= c.y + c.r, `${s.title}: ${t.v}`);
    });
  }
});

test('Deckblatt: Farbleiste nur bei Kategorien im Kindermodus, mittig unter dem Namen', () => {
  const cover = cat => C.paginate([song('x', 2, 'k')], [{ id: 'k', ...cat }], C.LOOK)[0];
  assert.deepEqual(cover({ name: 'K' }).ops.map(o => o.v), ['K']);
  for (const name of ['Kinderlieder', 'Die schönsten Lieder zum Singen und Tanzen für alle Kinder']) {
    const { ops } = cover({ name, kids: true }), plain = cover({ name }).ops, big = ops.filter(o => o.k === 'c' && o.r > 2);
    assert.deepEqual(ops.slice(0, plain.length), plain, 'der Name bleibt an seiner Stelle');
    assert.deepEqual(big.map(o => o.c), [...C.KIDS, C.KIDS[0]]);
    const text = ops.slice(plain.length).filter(o => o.k === 't').map(o => o.v).join('');
    assert.equal(text, '1C2D3E4F5G6A7H1C');
    assert.ok(Math.abs((big[0].x + big[7].x) / 2 - (C.L + C.R) / 2) < 0.01);
    assert.ok(big[0].x - big[0].r >= C.L && big[7].x + big[7].r <= C.R);
    assert.ok(big[0].y - big[0].r > plain.at(-1).y + 5 && Math.max(...ops.map(o => o.y)) < 297 - 15);
  }
});

test('Ein Lied in mehreren Kategorien steht auf den Blättern jeder Kategorie, neu am Ende', () => {
  const cats = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B', kids: true }];
  const songs = [{ ...song('alt', 2, 'a', 1), cats: { a: 1, b: 9 } }, song('b1', 2, 'b', 2), song('b2', 2, 'b', 3), song('ohne', 2)];
  assert.deepEqual(C.groups(songs, cats).map(g => g.songs.map(s => s.id)), [['alt'], ['b1', 'b2', 'alt'], ['ohne']]);
  const pages = C.paginate(songs, cats, C.LOOK).filter(p => p.songs.some(s => s.id === 'alt'));
  assert.deepEqual(pages.map(p => p.name), ['A, Seite 1', 'B, Seite 1']);
  assert.deepEqual(pages.map(p => p.ops.some(o => o.k === 'c' && o.r > 2)), [false, true], 'Kindermodus nur auf den Blättern dieser Kategorie');
  const vorher = C.paginate(songs.slice(1), cats, C.LOOK).find(p => p.name === 'B, Seite 1').songs;
  assert.deepEqual(pages[1].songs.slice(0, 2), vorher, 'gedruckte Lieder bleiben an ihrem Platz');
});

test('Sonstige: Deckblatt nur, wenn es Kategorien gibt und Lieder übrig sind', () => {
  const k = [{ id: 'k', name: 'K' }], names = (s, c) => C.paginate(s, c, C.LOOK).map(p => p.name);
  assert.deepEqual(names([song('x', 2)], []), ['Seite 1']);
  assert.deepEqual(names([song('x', 2, 'k')], k), ['K, Deckblatt', 'K, Seite 1']);
  assert.deepEqual(C.paginate([song('x', 2)], k, C.LOOK)[1].ops.map(o => o.v), ['Sonstige']);
});
