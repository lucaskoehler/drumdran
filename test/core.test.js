'use strict';
// Kern: Schreibweise der Töne, Umwandeln von eingefügtem Text, Layout der Blätter
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../web/core.js');
const starter = require('../server/start.json');

const plain = rows => rows.map(r => ({ n: r.n.join(' '), t: r.t }));
const song = (id, lines, cat = '', pos = 1) => ({ id, title: id, cat, pos, rows: Array.from({ length: lines }, () => ({ n: '1 2 3', t: 'la' })) });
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
  assert.deepEqual(pages.map(p => p.name), ['Kinderlieder, Deckblatt', 'Kinderlieder, Seite 1', 'Leer, Deckblatt', 'Ohne Kategorie, Seite 1']);
  assert.deepEqual(pages[0].ops.map(o => [o.k, o.v]), [['t', 'Kinderlieder']]);
});

test('Ein neues Lied verändert die vorhandenen Seiten nicht', () => {
  const songs = Array.from({ length: 9 }, (_, i) => song('l' + i, 4 + i % 3));
  const before = C.paginate(songs, [], C.LOOK), after = C.paginate([...songs, song('neu', 5)], [], C.LOOK);
  assert.ok(before.length > 1);
  assert.deepEqual(after.slice(0, before.length - 1), before.slice(0, -1));
});

test('Nichts läuft über den Rand, auch bei langen Liedern und großer Schrift', () => {
  const long = { id: 'lang', title: 'Ein sehr langer Titel '.repeat(6), cat: 'k', pos: 2, rows: Array.from({ length: 60 }, () => ({ n: Array(50).fill("5'").join(' '), t: 'Wort '.repeat(60) })) };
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

test('Abspielen: Schläge, Pausen, Zeilen und Tonhöhen', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} statt ${b}`);
  const { notes, total } = C.schedule([{ n: "5, 1 | 6 -" }, { n: '', t: 'Refrain' }, { n: "- 1' 5'" }]);
  const beat = notes[1].at;
  assert.deepEqual(notes.map(n => Math.round(n.at / beat * 10) / 10), [0, 1, 2, 5.5, 6.5]);
  near(total / beat, 7.5);
  [196, 261.63, 440, 523.25, 783.99].forEach((f, i) => near(notes[i].freq, f));
  assert.deepEqual(C.schedule([{ n: '', t: 'x' }]), { notes: [], total: 0 });
  assert.equal(C.schedule([{ n: '- | -' }]).total, 0, 'nur Pausen ergeben kein Lied');
});
