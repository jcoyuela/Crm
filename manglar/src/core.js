// Lógica sin interfaz: modelo de datos, menciones, contexto para la IA, estadísticas y exportación.
export const TYPES = {
  personaje: 'Personaje', lugar: 'Lugar', objeto: 'Objeto', saber: 'Saber', trama: 'Hilo de trama',
};
export const STATUS = { idea: 'Idea', borrador: 'Borrador', revision: 'En revisión', lista: 'Lista' };

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

export const DEFAULT_PROMPTS = {
  pulso: `Escribe el pasaje que corresponde a esta indicación, continuando la escena donde termina el texto actual:

{indicacion}

Extensión aproximada: {palabras} palabras. Devuelve solo la prosa, sin títulos ni comentarios, y no repitas lo ya escrito.`,
  ampliar: `Amplía este fragmento con detalle sensorial, acción o pensamiento que ya esté implícito. No añadas hechos nuevos a la trama. Devuelve solo el fragmento ampliado.

{seleccion}`,
  reescribir: `Reescribe este fragmento conservando los hechos, la voz y una extensión parecida. Busca más claridad y ritmo. Devuelve solo el fragmento reescrito.

{seleccion}`,
  acortar: `Acorta este fragmento a cerca de la mitad sin perder hechos ni voz. Devuelve solo el fragmento acortado.

{seleccion}`,
  resumir: `Resume la escena en dos o tres frases, en presente: qué ocurre, qué cambia y qué queda pendiente. Devuelve solo el resumen.

{escena}`,
};
export const PROMPT_LABELS = {
  pulso: 'Escribir un pulso', ampliar: 'Ampliar selección', reescribir: 'Reescribir selección',
  acortar: 'Acortar selección', resumir: 'Resumir escena',
};

export const newScene = (o = {}) => ({ id: uid(), title: 'Escena sin título', summary: '', status: 'idea', povId: '', text: '', beats: [], versions: [], ...o });
export const newChapter = (o = {}) => ({ id: uid(), title: 'Capítulo nuevo', act: '', scenes: [newScene()], ...o });
export const newEntry = (o = {}) => ({ id: uid(), type: 'personaje', name: 'Ficha nueva', aliases: [], description: '', notes: '', include: 'auto', related: [], advances: [], ...o });
export const newProject = (o = {}) => ({
  schema: 1, id: uid(), title: 'Novela sin título', genre: '', premise: '', voice: 'Tercera persona limitada',
  tense: 'Pasado', language: 'Español', style: '', goal: 500, updatedAt: Date.now(),
  chapters: [newChapter({ title: 'Capítulo 1' })], entries: [], chats: [], prompts: {}, log: {}, ...o,
});

const str = (v, d = '') => (typeof v === 'string' ? v : d);
const arr = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

// Reconstruye un proyecto importado campo por campo: lo desconocido se descarta.
export function normalizeProject(raw) {
  const r = obj(raw);
  if (!Array.isArray(r.chapters) || typeof r.title !== 'string') throw new Error('El archivo no es un proyecto de Manglar.');
  const seen = new Set();
  const id = (v) => { const s = /^[\w-]{1,64}$/.test(str(v)) && !seen.has(v) ? v : uid(); seen.add(s); return s; };
  const p = newProject();
  for (const k of ['title', 'genre', 'premise', 'voice', 'tense', 'language', 'style']) p[k] = str(r[k], p[k]);
  p.goal = Number.isFinite(r.goal) && r.goal >= 0 ? r.goal : 500;
  p.id = id(r.id);
  p.updatedAt = Number(r.updatedAt) || Date.now();
  p.chapters = arr(r.chapters).map(obj).map((c) => ({
    id: id(c.id), title: str(c.title, 'Capítulo'), act: str(c.act),
    scenes: arr(c.scenes).map(obj).map((s) => ({
      id: id(s.id), title: str(s.title, 'Escena'), summary: str(s.summary), status: STATUS[s.status] ? s.status : 'idea',
      povId: str(s.povId), text: str(s.text),
      beats: arr(s.beats).map(obj).map((b) => ({ id: id(b.id), text: str(b.text), done: !!b.done, words: Number(b.words) || 250 })),
      versions: arr(s.versions).map(obj).map((v) => ({ id: id(v.id), at: Number(v.at) || 0, label: str(v.label), text: str(v.text) })),
    })),
  }));
  p.entries = arr(r.entries).map(obj).map((e) => newEntry({
    id: id(e.id), type: TYPES[e.type] ? e.type : 'saber', name: str(e.name, 'Ficha'), aliases: arr(e.aliases).filter((a) => typeof a === 'string'),
    description: str(e.description), notes: str(e.notes), include: ['auto', 'always', 'never'].includes(e.include) ? e.include : 'auto',
    related: arr(e.related).filter((a) => typeof a === 'string'),
    advances: arr(e.advances).map(obj).map((a) => ({ id: id(a.id), sceneId: str(a.sceneId), text: str(a.text) })),
  }));
  p.chats = arr(r.chats).map(obj).map((c) => ({
    id: id(c.id), title: str(c.title, 'Conversación'), sceneId: str(c.sceneId), outline: c.outline !== false,
    messages: arr(c.messages).map(obj).filter((m) => ['user', 'assistant'].includes(m.role) && typeof m.content === 'string').map((m) => ({ role: m.role, content: m.content })),
  }));
  for (const k of Object.keys(DEFAULT_PROMPTS)) if (typeof obj(r.prompts)[k] === 'string') p.prompts[k] = r.prompts[k];
  for (const [d, v] of Object.entries(obj(r.log))) {
    if (/^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(v?.start) && Number.isFinite(v?.end)) p.log[d] = { start: v.start, end: v.end };
  }
  return p;
}

export const countWords = (t) => (t.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) || []).length;
export const allScenes = (p) => p.chapters.flatMap((c) => c.scenes);
export const findScene = (p, id) => {
  for (const chapter of p.chapters) { const scene = chapter.scenes.find((s) => s.id === id); if (scene) return { chapter, scene }; }
  return null;
};
export const totalWords = (p) => allScenes(p).reduce((n, s) => n + countWords(s.text), 0);

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Un solo patrón para todos los nombres; los más largos ganan ("Ana Luz" antes que "Ana").
export function mentionFinder(entries) {
  const map = new Map();
  for (const e of entries) for (const n of [e.name, ...e.aliases]) {
    const k = n.trim().toLocaleLowerCase();
    if (k.length > 1 && !map.has(k)) map.set(k, e);
  }
  if (!map.size) return () => [];
  const names = [...map.keys()].sort((a, b) => b.length - a.length).map(reEsc);
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  return (text) => [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length, entry: map.get(m[0].toLocaleLowerCase()) })).filter((m) => m.entry);
}
export const mentionedIds = (text, find) => new Set(find(text).map((m) => m.entry.id));

// Descripción de una ficha tal como está en una escena: suma los avances ya ocurridos.
export function entryAt(p, entry, sceneId) {
  const order = allScenes(p).map((s) => s.id);
  const at = sceneId ? order.indexOf(sceneId) : order.length - 1;
  const past = entry.advances.map((a) => ({ ...a, i: order.indexOf(a.sceneId) })).filter((a) => a.i >= 0 && a.i <= at && a.text.trim()).sort((a, b) => a.i - b.i);
  return [entry.description, ...past.map((a) => `Cambio posterior: ${a.text}`)].filter((t) => t.trim()).join('\n');
}

export function relevantEntries(p, text) {
  const ids = mentionedIds(text, mentionFinder(p.entries));
  return p.entries.filter((e) => e.include === 'always' || (e.include === 'auto' && ids.has(e.id)));
}

export function outlineText(p, untilId = null) {
  const out = [];
  for (const c of p.chapters) {
    const rows = [];
    let stop = false;
    for (const s of c.scenes) {
      if (s.id === untilId) { stop = true; break; }
      rows.push(`- ${s.title}: ${s.summary.trim() || '(sin resumen)'}`);
    }
    if (rows.length) out.push(`${c.title}\n${rows.join('\n')}`);
    if (stop) break;
  }
  return out.join('\n\n');
}

// Arma el contexto de la IA. Las notas privadas de las fichas nunca se incluyen.
export function buildContext(p, { sceneId = null, extra = '', outline = 'before' } = {}) {
  const hit = sceneId ? findScene(p, sceneId) : null;
  const s = hit?.scene;
  const pov = s && p.entries.find((e) => e.id === s.povId);
  const entries = relevantEntries(p, [s?.title, s?.summary, s?.text, pov?.name, extra].filter(Boolean).join('\n'));
  const parts = [[
    `Título: ${p.title}`, p.genre && `Género: ${p.genre}`, p.premise && `Premisa: ${p.premise}`,
    `Narración: ${p.voice}. Tiempo verbal: ${p.tense}. Idioma: ${p.language}.`, p.style && `Guía de estilo: ${p.style}`,
  ].filter(Boolean).join('\n')];
  if (entries.length) parts.push('<fichas>\n' + entries.map((e) => `[${TYPES[e.type]}] ${e.name}${e.aliases.length ? ` (también: ${e.aliases.join(', ')})` : ''}\n${entryAt(p, e, sceneId) || '(sin descripción)'}`).join('\n\n') + '\n</fichas>');
  const o = outline === 'none' ? '' : outlineText(p, outline === 'before' ? sceneId : null);
  if (o) parts.push(`<${outline === 'before' ? 'lo_ocurrido_antes' : 'escaleta'}>\n${o}\n</${outline === 'before' ? 'lo_ocurrido_antes' : 'escaleta'}>`);
  if (s) parts.push(`<escena_actual>\nCapítulo: ${hit.chapter.title}\nEscena: ${s.title}${pov ? `\nPunto de vista: ${pov.name}` : ''}${s.summary ? `\nPlan: ${s.summary}` : ''}\n\n${s.text || '(todavía sin texto)'}\n</escena_actual>`);
  return { text: parts.join('\n\n'), entries };
}

export const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

export function moveScene(p, id, toChapterId, index) {
  const from = findScene(p, id);
  const to = p.chapters.find((c) => c.id === toChapterId);
  if (!from || !to) return false;
  const old = from.chapter.scenes.indexOf(from.scene);
  from.chapter.scenes.splice(old, 1);
  let i = index ?? to.scenes.length;
  if (from.chapter === to && old < i) i--;
  to.scenes.splice(Math.max(0, Math.min(i, to.scenes.length)), 0, from.scene);
  return true;
}
// Un paso arriba o abajo; al llegar al borde pasa al capítulo vecino.
export function stepScene(p, id, dir) {
  const { chapter, scene } = findScene(p, id);
  const i = chapter.scenes.indexOf(scene), ci = p.chapters.indexOf(chapter);
  if (i + dir >= 0 && i + dir < chapter.scenes.length) return moveScene(p, id, chapter.id, dir > 0 ? i + 2 : i - 1);
  const next = p.chapters[ci + dir];
  return next ? moveScene(p, id, next.id, dir > 0 ? 0 : next.scenes.length) : false;
}

export function saveVersion(scene, label, now = Date.now()) {
  if (!scene.text.trim() || scene.versions[0]?.text === scene.text) return false;
  scene.versions.unshift({ id: uid(), at: now, label, text: scene.text });
  scene.versions.length = Math.min(scene.versions.length, 40);
  return true;
}

export function trackDay(p, before, after, day) {
  if (before === after && !p.log[day]) return;
  (p.log[day] ??= { start: before, end: before }).end = after;
}
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const STOP = new Set('ante aquel aquella aquello aunque como con contra cual cuando desde donde ella ellas ellos entre era eran esa ese eso esta estaba estaban este esto estos estas fue había habían hacia hasta las los más mientras muy nada nunca para pero porque que quien ser sin sobre solo sólo sus también tan tanto tenía todavía todo todos una unas uno unos vez the and was were that with had have for from his her they you not but this there then into what when which would could been'.split(' '));
export function stats(p) {
  const text = allScenes(p).map((s) => s.text).join('\n');
  const find = mentionFinder(p.entries);
  const names = new Set(p.entries.flatMap((e) => [e.name, ...e.aliases]).flatMap((n) => n.toLocaleLowerCase().split(/\s+/)));
  const freq = new Map();
  for (const w of text.toLocaleLowerCase().match(/\p{L}{4,}/gu) || []) if (!STOP.has(w) && !names.has(w)) freq.set(w, (freq.get(w) || 0) + 1);
  const paras = text.split('\n').filter((l) => l.trim());
  const talk = paras.filter((l) => /^\s*[—–«“"]/.test(l)).reduce((n, l) => n + countWords(l), 0);
  const words = countWords(text);
  const used = new Set();
  for (const s of allScenes(p)) for (const i of mentionedIds(`${s.summary}\n${s.text}`, find)) used.add(i);
  return {
    words, scenes: allScenes(p).length, dialogue: words ? Math.round((talk / words) * 100) : 0,
    minutes: Math.round(words / 230),
    chapters: p.chapters.map((c) => ({ id: c.id, title: c.title, words: c.scenes.reduce((n, s) => n + countWords(s.text), 0) })),
    status: Object.fromEntries(Object.keys(STATUS).map((k) => [k, allScenes(p).filter((s) => s.status === k).length])),
    repeated: [...freq].filter(([, n]) => n > 2).sort((a, b) => b[1] - a[1]).slice(0, 14),
    noSummary: allScenes(p).filter((s) => s.text.trim() && !s.summary.trim()), unused: p.entries.filter((e) => !used.has(e.id)),
  };
}

export const toMarkdown = (p) => `# ${p.title}\n\n` + p.chapters.map((c) => `## ${c.title}\n\n${c.scenes.map((s) => s.text.trim()).filter(Boolean).map((t) => t.replace(/\n+/g, '\n\n')).join('\n\n* * *\n\n')}`).join('\n\n') + '\n';
export const slug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'novela';

// ---- Word (.docx): un ZIP sin compresión con el mínimo que Word necesita ----
const crcTable = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = (b) => { let c = ~0; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
export function zipStore(files) {
  const enc = new TextEncoder(), chunks = [], central = [];
  let offset = 0;
  const head = (sig, fields) => { const v = new DataView(new ArrayBuffer(4 + fields.reduce((n, [s]) => n + s, 0))); v.setUint32(0, sig, true); let o = 4; for (const [s, x] of fields) { s === 2 ? v.setUint16(o, x, true) : v.setUint32(o, x, true); o += s; } return new Uint8Array(v.buffer); };
  for (const [name, content] of files) {
    const n = enc.encode(name), d = enc.encode(content), crc = crc32(d);
    const common = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc], [4, d.length], [4, d.length], [2, n.length], [2, 0]];
    const local = head(0x04034b50, common);
    chunks.push(local, n, d);
    central.push(head(0x02014b50, [[2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), n);
    offset += local.length + n.length + d.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  const all = [...chunks, ...central, head(0x06054b50, [[2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]])];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let o = 0; for (const c of all) { out.set(c, o); o += c.length; }
  return out;
}
const xml = (t) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function toDocx(p) {
  const para = (t, style = '') => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${xml(t)}</w:t></w:r></w:p>`;
  const body = [para(p.title, 'Title')];
  for (const c of p.chapters) {
    body.push(para(c.title, 'Heading1'));
    c.scenes.filter((s) => s.text.trim()).forEach((s, i) => { if (i) body.push(para('* * *', 'Corte')); for (const l of s.text.split('\n')) if (l.trim()) body.push(para(l.trim())); });
  }
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const style = (id, name, ppr, rpr, extra = '') => `<w:style w:type="paragraph" ${extra}w:styleId="${id}"><w:name w:val="${name}"/>${extra ? '' : '<w:basedOn w:val="Normal"/>'}<w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  return zipStore([
    ['[Content_Types].xml', `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`],
    ['_rels/.rels', `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels', `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['word/styles.xml', `${H}<w:styles ${W}>${style('Normal', 'Normal', '<w:spacing w:line="480" w:lineRule="auto"/><w:ind w:firstLine="500"/>', '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/>', 'w:default="1" ')}${style('Title', 'Title', '<w:spacing w:before="2400" w:after="600"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>', '<w:b/><w:sz w:val="44"/>')}${style('Heading1', 'heading 1', '<w:pageBreakBefore/><w:spacing w:before="1200" w:after="480"/><w:ind w:firstLine="0"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/>', '<w:b/><w:sz w:val="30"/>')}${style('Corte', 'Corte de escena', '<w:ind w:firstLine="0"/><w:jc w:val="center"/>', '')}</w:styles>`],
    ['word/document.xml', `${H}<w:document ${W}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`],
  ]);
}
