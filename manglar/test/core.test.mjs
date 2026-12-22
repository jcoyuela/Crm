import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import * as C from '../src/core.js';

const demo = () => {
  const a = C.newScene({ id: 'a', title: 'A', summary: 'Inés llega', text: 'Inés abrió la puerta.' });
  const b = C.newScene({ id: 'b', title: 'B', summary: 'Pelean', text: '—Vete —dijo Ana Luz.' });
  const c = C.newScene({ id: 'c', title: 'C', summary: 'Final secreto', text: '' });
  return C.newProject({ chapters: [C.newChapter({ id: 'c1', scenes: [a, b] }), C.newChapter({ id: 'c2', scenes: [c] })],
    entries: [C.newEntry({ id: 'i', name: 'Inés', description: 'Mecánica', notes: 'NOTA PRIVADA', advances: [{ id: 'x', sceneId: 'b', text: 'Herida en la mano' }] }), C.newEntry({ id: 'an', name: 'Ana' }), C.newEntry({ id: 'al', name: 'Ana Luz' })] });
};
test('menciones: límites de palabra, acentos y nombre más largo', () => {
  const f = C.mentionFinder(demo().entries);
  assert.deepEqual(f('INÉS vio a Ana Luz y a Ana. Anaconda, Inésita.').map((m) => m.entry.id), ['i', 'al', 'an']);
  assert.deepEqual(C.mentionFinder([C.newEntry({ name: 'C++ (viejo)' })])('usa C++ (viejo) hoy').length, 1);
});
test('avances: solo cuentan desde su escena', () => {
  const p = demo();
  assert.ok(!C.entryAt(p, p.entries[0], 'a').includes('Herida'));
  assert.ok(C.entryAt(p, p.entries[0], 'b').includes('Herida'));
  C.moveScene(p, 'b', 'c1', 0);
  assert.ok(C.entryAt(p, p.entries[0], 'a').includes('Herida'));
});
test('contexto: no filtra notas privadas ni escenas futuras', () => {
  const p = demo(), t = C.buildContext(p, { sceneId: 'b', extra: 'Inés' }).text;
  assert.ok(t.includes('Mecánica') && t.includes('Inés llega'));
  assert.ok(!t.includes('NOTA PRIVADA') && !t.includes('Final secreto'));
  p.entries[0].include = 'never';
  assert.ok(!C.buildContext(p, { sceneId: 'a' }).text.includes('Mecánica'));
});
test('mover escenas dentro y entre capítulos', () => {
  const p = demo(), ids = () => p.chapters.map((c) => c.scenes.map((s) => s.id).join('')).join('|');
  C.stepScene(p, 'a', 1); assert.equal(ids(), 'ba|c');
  C.stepScene(p, 'a', 1); assert.equal(ids(), 'b|ac');
  C.stepScene(p, 'c', 1); assert.equal(ids(), 'b|ac');
  C.stepScene(p, 'a', -1); assert.equal(ids(), 'ba|c');
  C.moveScene(p, 'c', 'c1', 1); assert.equal(ids(), 'bca|');
});
test('importar: ida y vuelta, basura e identificadores hostiles', () => {
  const p = demo(); assert.deepEqual(C.normalizeProject(JSON.parse(JSON.stringify(p))), p);
  assert.throws(() => C.normalizeProject({}));
  const bad = C.normalizeProject({ title: 'x', chapters: [{ id: '"><img>', scenes: [{ id: 'z' }, { id: 'z', status: 'no' }] }] });
  assert.match(bad.chapters[0].id, /^[\w-]+$/);
  assert.notEqual(bad.chapters[0].scenes[0].id, bad.chapters[0].scenes[1].id);
});
test('plantillas no reinterpretan el texto insertado', () => assert.equal(C.fill('{a} {b} {z}', { a: '{b} $&', b: 2 }), '{b} $& 2 {z}'));
test('versiones y registro diario', () => {
  const s = C.newScene({ text: 'uno' });
  assert.ok(C.saveVersion(s, 'x')); assert.ok(!C.saveVersion(s, 'x'));
  const p = demo(); C.trackDay(p, 10, 15, '2026-01-01'); C.trackDay(p, 15, 12, '2026-01-01');
  assert.deepEqual(p.log['2026-01-01'], { start: 10, end: 12 });
});
test('estadísticas', () => { const s = C.stats(demo()); assert.equal(s.words, 8); assert.equal(s.dialogue, 50); });
test('docx es un ZIP válido con XML bien formado', () => {
  const p = demo(); p.title = 'Ñandú & <Cía>';
  const f = mkdtempSync(tmpdir() + '/mg-') + '/n.docx'; writeFileSync(f, C.toDocx(p));
  const out = execFileSync('python3', ['-I', '-c', 'import sys,zipfile,xml.dom.minidom as m\nz=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None\n[m.parseString(z.read(n)) for n in z.namelist()]\nprint("Ñandú &amp; &lt;Cía&gt;" in z.read("word/document.xml").decode())', f]).toString();
  assert.equal(out.trim(), 'True');
});
