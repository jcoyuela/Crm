import * as C from './core.js';
import { run, explain, MODELS } from './ai.js';
import { prefs, list, get, put, del } from './store.js';
import { demoProject } from './demo.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n) => n.toLocaleString('es');
const app = $('#app');
const VIEWS = [['mapa', 'Mapa'], ['escribir', 'Manuscrito'], ['fichas', 'Enciclopedia'], ['taller', 'Taller'], ['revision', 'Revisión'], ['ajustes', 'Ajustes']];

let P = null;                    // novela abierta
let find = () => [];             // buscador de menciones de P
let ui = { view: 'mapa', map: 'columnas', scene: null, entry: null, chat: null, side: 'contexto', filter: '', q: '' };
let gen = null;                  // trabajo de IA en curso o propuesta pendiente
let dirty = false, timer = 0, lastTotal = 0, sel = { start: 0, end: 0 };
const bus = 'BroadcastChannel' in self ? new BroadcastChannel('manglar') : null;

// ---------- guardado ----------
function touch() {
  dirty = true; note('Guardando…');
  clearTimeout(timer); timer = setTimeout(save, 400);
}
async function save() {
  clearTimeout(timer);
  if (!dirty || !P) return true;
  const p = P;
  dirty = false; p.updatedAt = Date.now();
  const now = C.totalWords(p);
  C.trackDay(p, lastTotal, now, C.localDay()); lastTotal = now;
  try { await put(p); if (!dirty) note('Guardado en este navegador'); bus?.postMessage(p.id); return true; }
  catch (e) { dirty = true; note('No se pudo guardar', true); toast('No se pudo guardar en este navegador. Exporte una copia desde Ajustes antes de cerrar.', true); return false; }
}
function note(t, bad) { const n = $('#saved'); if (n) { n.textContent = t; n.classList.toggle('bad', !!bad); } }
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => document.hidden && save());
addEventListener('beforeunload', (e) => { if (dirty || gen?.busy) { save(); e.preventDefault(); } });
if (bus) bus.onmessage = async ({ data }) => {
  if (P?.id !== data) { if (!P) home(); return; }
  if (dirty || gen) return toast('Esta novela también está abierta en otra pestaña. Cierre una para no perder cambios.', true);
  const fresh = await get(data); if (fresh && !dirty) { setProject(fresh); render(); }
};

function toast(t, bad) {
  const d = document.createElement('div'); d.className = 'toast' + (bad ? ' bad' : ''); d.setAttribute('role', bad ? 'alert' : 'status'); d.textContent = t;
  $('#toasts').append(d); setTimeout(() => d.remove(), bad ? 7000 : 3500);
}
function ask({ title, text = '', fields = [], ok = 'Aceptar', danger }) {
  return new Promise((done) => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${fields.map((f) => `<label>${esc(f.label)}${f.area ? `<textarea name="${f.name}" rows="3">${esc(f.value)}</textarea>` : `<input name="${f.name}" value="${esc(f.value)}" ${f.required ? 'required' : ''} autocomplete="off">`}</label>`).join('')}<div class="row end"><button value="" formnovalidate class="quiet">Cancelar</button><button value="ok" class="${danger ? 'danger' : 'main'}">${esc(ok)}</button></div></form>`;
    document.body.append(d);
    d.addEventListener('close', () => { done(d.returnValue === 'ok' ? Object.fromEntries(new FormData($('form', d))) : null); d.remove(); });
    // Enter debe confirmar, no pulsar «Cancelar» (el primer botón del formulario).
    d.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); $('button[value=ok]', d).click(); } });
    d.showModal(); ($('input,textarea', d) || $('button[value=ok]', d)).focus();
  });
}
function download(name, data, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------- navegación ----------
const refind = () => { find = C.mentionFinder(P.entries); };
function setProject(p) {
  P = p; lastTotal = C.totalWords(p); refind();
  if (!C.findScene(p, ui.scene)) ui.scene = C.allScenes(p)[0]?.id ?? null;
  if (!p.entries.some((e) => e.id === ui.entry)) ui.entry = p.entries[0]?.id ?? null;
  if (!p.chats.some((c) => c.id === ui.chat)) ui.chat = p.chats[0]?.id ?? null;
}
const scene = () => C.findScene(P, ui.scene)?.scene;
const entry = () => P.entries.find((e) => e.id === ui.entry);
const chat = () => P.chats.find((c) => c.id === ui.chat);
const opt = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(t)}</option>`).join('');
const sceneOpts = (v, none) => `<option value="">${none}</option>` + P.chapters.map((c) => `<optgroup label="${esc(c.title)}">${c.scenes.map((s) => `<option value="${esc(s.id)}" ${s.id === v ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}</optgroup>`).join('');

async function home() {
  if (P && !(await save())) return;
  gen?.ctl?.abort(); gen = null; P = null; document.title = 'Manglar';
  let ps = [];
  try { ps = (await list()).sort((a, b) => b.updatedAt - a.updatedAt); } catch { toast('Este navegador no permite guardar datos. Pruebe fuera del modo privado.', true); }
  app.className = 'home';
  app.innerHTML = `<header><div class="brand">${LOGO}<span>Manglar</span></div><button data-do="theme" class="quiet">Cambiar tema</button></header>
  <main><h1>Sus novelas</h1><div class="row"><button class="main" data-do="new">Nueva novela</button><button data-do="import">Importar copia</button>${ps.length ? '<button class="quiet" data-do="demo">Abrir ejemplo</button>' : ''}</div>
  ${ps.length ? `<ul class="books">${ps.map((p) => `<li><button class="book" data-do="open" data-id="${esc(p.id)}"><small>${esc(p.genre || 'Sin género')}</small><strong>${esc(p.title)}</strong><span>${esc(p.premise || 'Sin premisa todavía')}</span><small>${num(C.totalWords(p))} palabras, ${C.allScenes(p).length} escenas</small></button><button class="quiet small" data-do="delproject" data-id="${esc(p.id)}" aria-label="Eliminar ${esc(p.title)}">Eliminar</button></li>`).join('')}</ul>`
    : `<div class="empty"><h2>Todavía no hay novelas aquí</h2><p>Empiece una propia o abra el ejemplo, un misterio breve con escenas y fichas ya cargadas.</p><button data-do="demo">Abrir ejemplo</button></div>`}
  <p class="muted">Todo se guarda en este navegador. Exporte copias con frecuencia.</p></main>`;
}
async function openProject(p) { ui = { ...ui, view: 'mapa', scene: null, entry: null, chat: null, q: '', filter: '' }; setProject(p); render(); }

function render() {
  if (!P) return home();
  document.title = `${P.title} – Manglar`;
  app.className = 'work';
  app.innerHTML = `<nav aria-label="Secciones"><button class="brand" data-do="home" title="Volver a sus novelas">${LOGO}<span>Manglar</span></button>${VIEWS.map(([k, t]) => `<button data-do="view" data-id="${k}" ${ui.view === k ? 'aria-current="page"' : ''}>${t}</button>`).join('')}<div class="today">${today()}</div></nav>
  <section class="view v-${ui.view}"><header class="top"><h1>${esc(P.title)}</h1><span id="saved" role="status">${dirty ? 'Guardando…' : 'Guardado en este navegador'}</span></header>${{ mapa, escribir, fichas, taller, revision, ajustes }[ui.view]()}</section>`;
  if (ui.view === 'escribir') paint();
  if (ui.view === 'taller') { const m = $('.msgs'); if (m) m.scrollTop = m.scrollHeight; }
}
function today() {
  const l = P.log[C.localDay()], n = Math.max(0, l ? C.totalWords(P) - l.start : C.totalWords(P) - lastTotal);
  const pct = P.goal ? Math.min(100, Math.round((n / P.goal) * 100)) : 0;
  return `<span>Hoy: ${num(n)}${P.goal ? ` de ${num(P.goal)}` : ''} palabras</span>${P.goal ? `<progress max="100" value="${pct}" aria-label="Meta diaria"></progress>` : ''}`;
}

// ---------- mapa ----------
function mapa() {
  const tabs = `<div class="tabs">${[['columnas', 'Columnas'], ['escaleta', 'Escaleta'], ['matriz', 'Matriz']].map(([k, t]) => `<button data-do="map" data-id="${k}" aria-pressed="${ui.map === k}">${t}</button>`).join('')}<button class="main" data-do="addchapter">Añadir capítulo</button></div>`;
  if (!P.chapters.length) return tabs + '<div class="empty"><h2>El mapa está vacío</h2><p>Añada un capítulo para empezar a colocar escenas.</p></div>';
  if (ui.map === 'matriz') return tabs + matriz();
  return tabs + `<div class="${ui.map === 'columnas' ? 'board' : 'outline'}">${P.chapters.map((c, i) => `<section class="chapter" data-chapter="${esc(c.id)}"><header><input class="act" data-ch="${esc(c.id)}" data-f="act" value="${esc(c.act)}" placeholder="Acto o parte" aria-label="Acto"><input class="title" data-ch="${esc(c.id)}" data-f="title" value="${esc(c.title)}" aria-label="Título del capítulo"><div class="row"><button class="icon" data-do="chmove" data-id="${esc(c.id)}" data-dir="-1" ${i ? '' : 'disabled'} aria-label="Mover capítulo antes">←</button><button class="icon" data-do="chmove" data-id="${esc(c.id)}" data-dir="1" ${i < P.chapters.length - 1 ? '' : 'disabled'} aria-label="Mover capítulo después">→</button><button class="quiet small" data-do="delchapter" data-id="${esc(c.id)}">Eliminar</button></div></header>
  ${c.scenes.map((s) => card(s)).join('')}<button class="add" data-do="addscene" data-id="${esc(c.id)}">Añadir escena</button></section>`).join('')}</div>`;
}
function card(s) {
  const ids = [...C.mentionedIds(`${s.summary}\n${s.text}`, find)].slice(0, 5);
  return `<article class="card st-${s.status}" data-scene="${esc(s.id)}"><div class="row"><span class="grip" draggable="true" title="Arrastrar para mover" aria-hidden="true">⠿</span><input class="title" data-sc="${esc(s.id)}" data-f="title" value="${esc(s.title)}" aria-label="Título de la escena"></div><textarea data-sc="${esc(s.id)}" data-f="summary" rows="3" placeholder="¿Qué ocurre y qué cambia?" aria-label="Resumen de la escena">${esc(s.summary)}</textarea>
  <div class="chips">${ids.map((i) => { const e = P.entries.find((x) => x.id === i); return `<span class="chip t-${e.type}">${esc(e.name)}</span>`; }).join('')}</div>
  <div class="row"><select data-sc="${esc(s.id)}" data-f="status" aria-label="Estado">${opt(C.STATUS, s.status)}</select><small>${num(C.countWords(s.text))} pal.</small><span class="grow"></span><button class="icon" data-do="step" data-id="${esc(s.id)}" data-dir="-1" aria-label="Mover antes">↑</button><button class="icon" data-do="step" data-id="${esc(s.id)}" data-dir="1" aria-label="Mover después">↓</button><button class="small" data-do="write" data-id="${esc(s.id)}">Escribir</button></div></article>`;
}
function matriz() {
  if (!P.entries.length) return '<div class="empty"><h2>Faltan fichas para cruzar</h2><p>La matriz muestra en qué escenas aparece cada personaje, lugar u objeto. Cree fichas en la Enciclopedia.</p></div>';
  return `<div class="scroll"><table class="matrix"><thead><tr><th scope="col">Escena</th>${P.entries.map((e) => `<th scope="col"><button class="link" data-do="entry" data-id="${esc(e.id)}">${esc(e.name)}</button></th>`).join('')}</tr></thead><tbody>${P.chapters.map((c) => `<tr class="group"><th colspan="${P.entries.length + 1}">${esc(c.title)}</th></tr>` + c.scenes.map((s) => { const hits = find(`${s.summary}\n${s.text}`); return `<tr><th scope="row"><button class="link" data-do="write" data-id="${esc(s.id)}">${esc(s.title)}</button></th>${P.entries.map((e) => { const n = hits.filter((h) => h.entry === e).length, pov = s.povId === e.id; return `<td class="${n || pov ? 'on t-' + e.type : ''}">${pov ? '<b title="Punto de vista">◆</b> ' : ''}${n || ''}</td>`; }).join('')}</tr>`; }).join('')).join('')}</tbody></table></div><p class="muted">El número indica las menciones. ◆ marca el punto de vista.</p>`;
}

// ---------- manuscrito ----------
function escribir() {
  const s = scene();
  const tree = `<aside class="tree" aria-label="Escenas">${P.chapters.map((c) => `<h3>${esc(c.title)}</h3>${c.scenes.map((x) => `<button data-do="pick" data-id="${esc(x.id)}" class="st-${x.status}" ${x.id === ui.scene ? 'aria-current="true"' : ''}><span>${esc(x.title)}</span><small>${num(C.countWords(x.text))}</small></button>`).join('')}<button class="add" data-do="addscene" data-id="${esc(c.id)}">Añadir escena</button>`).join('')}</aside>`;
  if (!s) return `<div class="desk">${tree}<div class="empty"><h2>Elija una escena</h2><p>Si no hay ninguna, créela desde el Mapa.</p></div></div>`;
  return `<div class="desk">${tree}<div class="paper"><input class="title" data-sc="${esc(s.id)}" data-f="title" value="${esc(s.title)}" aria-label="Título de la escena">
  <div class="tools"><span class="muted">Con la selección:</span>${['ampliar', 'reescribir', 'acortar'].map((k) => `<button class="small" data-do="edit" data-id="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}<span class="grow"></span><small id="wc">${num(C.countWords(s.text))} palabras</small></div>
  <div class="editor"><div class="mirror" aria-hidden="true"></div><textarea id="text" spellcheck="true" lang="es" placeholder="Empiece a escribir, o añada un pulso en el panel para que la IA proponga un pasaje." aria-label="Texto de la escena">${esc(s.text)}</textarea></div><div id="gen">${genBox('escribir')}</div></div>
  <aside class="panel"><div class="tabs">${[['contexto', 'Escena'], ['pulsos', 'Pulsos'], ['versiones', 'Versiones']].map(([k, t]) => `<button data-do="side" data-id="${k}" aria-pressed="${ui.side === k}">${t}</button>`).join('')}</div><div id="side">${side(s)}</div></aside></div>`;
}
function side(s) {
  if (ui.side === 'pulsos') return `<p class="muted">Un pulso describe lo que debe pasar. La IA lo convierte en prosa y usted decide si entra.</p>${s.beats.map((b, i) => `<div class="beat ${b.done ? 'done' : ''}"><label>Pulso ${i + 1}<textarea rows="4" data-beat="${esc(b.id)}" data-f="text" placeholder="Ej.: ella descubre la carta y finge no haberla leído">${esc(b.text)}</textarea></label><div class="row"><select data-beat="${esc(b.id)}" data-f="words" aria-label="Extensión">${[100, 200, 250, 400, 700, 1000].map((n) => `<option ${n === +b.words ? 'selected' : ''} value="${n}">${n} palabras</option>`).join('')}</select><button class="main small" data-do="beat" data-id="${esc(b.id)}">Proponer</button><button class="quiet small" data-do="delbeat" data-id="${esc(b.id)}">Quitar</button></div></div>`).join('')}<button class="add" data-do="addbeat">Añadir pulso</button>`;
  if (ui.side === 'versiones') return `<button data-do="snap">Guardar versión</button><p class="muted">También se guarda una versión antes de cada cambio de la IA. Se conservan las últimas 40.</p>${s.versions.map((v) => `<div class="version"><strong>${esc(v.label)}</strong><small>${new Date(v.at).toLocaleString('es')}, ${num(C.countWords(v.text))} palabras</small><details><summary>Leer</summary><p class="pre">${esc(v.text)}</p></details><button class="small" data-do="restore" data-id="${esc(v.id)}">Restaurar</button></div>`).join('') || '<p>Aún no hay versiones de esta escena.</p>'}`;
  const { entries } = C.buildContext(P, { sceneId: s.id });
  const people = Object.fromEntries([['', 'Sin definir'], ...P.entries.filter((e) => e.type === 'personaje').map((e) => [e.id, e.name])]);
  return `<label>Resumen<textarea rows="5" data-sc="${esc(s.id)}" data-f="summary" placeholder="¿Qué ocurre y qué cambia?">${esc(s.summary)}</textarea></label><button class="small" data-do="summarize">Resumir con IA</button>
  <label>Punto de vista<select data-sc="${esc(s.id)}" data-f="povId">${opt(people, s.povId)}</select></label><label>Estado<select data-sc="${esc(s.id)}" data-f="status">${opt(C.STATUS, s.status)}</select></label>
  <h3>Fichas que verá la IA</h3>${entries.map((e) => `<details class="mini t-${e.type}"><summary>${esc(e.name)}</summary><p class="pre">${esc(C.entryAt(P, e, s.id) || 'Sin descripción')}</p><button class="link" data-do="entry" data-id="${esc(e.id)}">Abrir ficha</button></details>`).join('') || '<p class="muted">Ninguna ficha aparece todavía en esta escena.</p>'}
  <button class="small" data-do="extract">Buscar fichas nuevas con IA</button><hr><button class="small" data-do="critique">Pedir lectura crítica</button> <button class="quiet small" data-do="delscene">Eliminar escena</button>`;
}
function paint() {
  const t = $('#text'), m = $('.mirror'); if (!t) return;
  let out = '', i = 0; for (const h of find(t.value)) { out += esc(t.value.slice(i, h.start)) + `<mark class="t-${h.entry.type}">${esc(t.value.slice(h.start, h.end))}</mark>`; i = h.end; }
  m.innerHTML = out + esc(t.value.slice(i)) + '\n';
}

// ---------- IA ----------
const cfg = () => ({ key: prefs.get('key') || sessionKey, model: prefs.get('model', MODELS[0].id), effort: prefs.get('effort', 'medium') });
let sessionKey = '';
function genBox(where) {
  if (!gen || gen.where !== where || gen.project !== P.id || (where === 'escribir' && gen.scene !== ui.scene)) return '';
  const b = (d, t, c = '') => `<button class="${c}" data-do="${d}">${t}</button>`;
  return `<section class="proposal" aria-live="polite"><h3>${esc(gen.title)}</h3>${gen.found ? (gen.found.length ? gen.found.map((f, i) => `<label class="check"><input type="checkbox" data-found="${i}" ${f.on ? 'checked' : ''}><span><b>${esc(f.name)}</b> (${C.TYPES[f.type]}). ${esc(f.description)}</span></label>`).join('') : '<p>No apareció nada que no tenga ya una ficha.</p>') : `<p class="pre" id="gentext">${esc(gen.text) || '<span class="muted">Pensando…</span>'}</p>`}${gen.error ? `<p class="bad" role="alert">${esc(gen.error)}</p>` : ''}
  <div class="row">${gen.busy ? b('stop', 'Detener') : `${gen.found ? (gen.found.length ? b('takefound', 'Crear fichas marcadas', 'main') : '') : gen.text ? (gen.kind === 'pulso' ? b('take', 'Añadir al final', 'main') + b('takecursor', 'Insertar en el cursor') : b('take', gen.kind === 'resumir' ? 'Usar como resumen' : 'Reemplazar', 'main')) : ''}${b('again', 'Otra propuesta')}${b('drop', 'Descartar', 'quiet')}`}</div></section>`;
}
function showGen() { const g = $('#gen'); if (g) g.innerHTML = genBox(ui.view); }
async function ready() {
  if (gen?.busy) { toast('Ya hay una propuesta en marcha. Deténgala o espere a que termine.'); return false; }
  if (cfg().key) return true;
  if (await ask({ title: 'Falta su clave de Anthropic', text: 'La IA funciona con su propia cuenta de la API de Claude. Puede escribir y organizar sin ella.', ok: 'Ir a Ajustes' })) { ui.view = 'ajustes'; render(); $('#key')?.focus(); }
  return false;
}
async function generate(job) {
  if (!(await ready())) return;
  const g = gen = { ...job, project: P.id, text: '', busy: true, error: '', ctl: new AbortController(), job };
  showGen(); $('#gen')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  try {
    const r = await run({ ...cfg(), context: job.context, messages: [{ role: 'user', content: job.prompt }], schema: job.schema, signal: g.ctl.signal, onText: job.schema ? null : (t) => { g.text = t; const n = gen === g && $('#gentext'); if (n) n.textContent = t; } });
    if (job.schema) g.found = JSON.parse(r.text).fichas.filter((f) => C.TYPES[f.tipo] && f.nombre.trim() && !P?.entries.some((e) => [e.name, ...e.aliases].some((n) => n.toLocaleLowerCase() === f.nombre.trim().toLocaleLowerCase()))).map((f) => ({ name: f.nombre.trim(), type: f.tipo, description: f.descripcion, on: true }));
    else g.text = r.text.trim();
    if (r.cut) g.error = 'La respuesta alcanzó el límite de longitud y quedó cortada.';
  } catch (e) { g.error = explain(e) || 'Detenido.'; }
  g.busy = false; if (gen === g && P) showGen();
}
const tpl = (k, v) => C.fill(P.prompts[k] ?? C.DEFAULT_PROMPTS[k], v);
const sceneJob = (kind, title, vars, extra = {}) => ({ where: 'escribir', scene: ui.scene, kind, title, context: C.buildContext(P, { sceneId: ui.scene, extra: Object.values(vars).join('\n') }).text, prompt: tpl(kind, vars), ...extra });
function applyText(label, value, caret) {
  const s = scene(); C.saveVersion(s, label); s.text = value; gen = null; touch(); render();
  const t = $('#text'); if (t && caret != null) { t.focus({ preventScroll: true }); t.setSelectionRange(caret, caret); }
}

// ---------- enciclopedia ----------
function fichas() {
  const e = entry(), q = ui.q.toLocaleLowerCase();
  const shown = P.entries.filter((x) => (!ui.filter || x.type === ui.filter) && (!q || [x.name, ...x.aliases, x.description].join(' ').toLocaleLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return `<div class="desk two"><aside class="tree"><button class="main" data-do="addentry">Nueva ficha</button><input type="search" id="q" value="${esc(ui.q)}" placeholder="Buscar" aria-label="Buscar fichas"><select id="filter" aria-label="Tipo de ficha"><option value="">Todos los tipos</option>${opt(C.TYPES, ui.filter)}</select><div id="entries">${shown.map((x) => `<button data-do="entry" data-id="${esc(x.id)}" ${x.id === ui.entry ? 'aria-current="true"' : ''}><i class="dot t-${x.type}"></i><span>${esc(x.name)}</span></button>`).join('') || '<p class="muted">Sin resultados.</p>'}</div></aside>
  ${e ? entryForm(e) : '<div class="empty"><h2>Aquí vive su mundo</h2><p>Guarde personajes, lugares y objetos. Cuando un nombre aparezca en una escena, la IA recibirá su ficha.</p></div>'}</div>`;
}
function entryForm(e) {
  const A = (f) => `data-en="${esc(e.id)}" data-f="${f}"`;
  const used = P.chapters.flatMap((c) => c.scenes).map((s) => [s, find(`${s.summary}\n${s.text}`).filter((h) => h.entry === e).length]).filter(([, n]) => n);
  return `<div class="form"><div class="cols"><label>Nombre<input ${A('name')} value="${esc(e.name)}"></label><label>Tipo<select ${A('type')}>${opt(C.TYPES, e.type)}</select></label></div>
  <label>Otros nombres, separados por comas<input ${A('aliases')} value="${esc(e.aliases.join(', '))}"></label>
  <label>Descripción que recibe la IA<textarea rows="7" ${A('description')}>${esc(e.description)}</textarea></label>
  <label>Notas privadas, que la IA nunca ve<textarea rows="3" ${A('notes')}>${esc(e.notes)}</textarea></label>
  <label>Cuándo incluirla<select ${A('include')}>${opt({ auto: 'Cuando se mencione', always: 'Siempre', never: 'Nunca' }, e.include)}</select></label>
  <h3>Cómo cambia en la historia</h3><p class="muted">Cada cambio cuenta desde la escena elegida. Antes de ella, la IA no lo conoce.</p>
  ${e.advances.map((a) => `<div class="advance"><select data-av="${esc(a.id)}" data-f="sceneId" aria-label="Desde la escena">${sceneOpts(a.sceneId, 'Elija una escena')}</select><textarea rows="2" data-av="${esc(a.id)}" data-f="text" aria-label="Qué cambia" placeholder="¿Qué cambia?">${esc(a.text)}</textarea><button class="quiet small" data-do="deladvance" data-id="${esc(a.id)}">Quitar</button></div>`).join('')}<button class="add" data-do="addadvance">Añadir cambio</button>
  <h3>Relacionada con</h3><div class="chips">${P.entries.filter((x) => x !== e).map((x) => `<button class="chip t-${x.type}" data-do="relate" data-id="${esc(x.id)}" aria-pressed="${e.related.includes(x.id) || x.related.includes(e.id)}">${esc(x.name)}</button>`).join('') || '<span class="muted">Cree otra ficha para relacionarlas.</span>'}</div>
  <h3>Aparece en</h3>${used.map(([s, n]) => `<button class="link" data-do="write" data-id="${esc(s.id)}">${esc(s.title)} (${n})</button>`).join(' ') || '<p class="muted">Ninguna escena la menciona.</p>'}
  <hr><button class="quiet" data-do="delentry">Eliminar ficha</button></div>`;
}

// ---------- taller ----------
const STARTERS = ['¿Qué cabos sueltos tiene la trama hasta ahora?', 'Proponga tres maneras de elevar la tensión en la próxima escena.', 'Entreviste a mi protagonista: haga una pregunta a la vez.'];
function taller() {
  const c = chat(), busy = gen?.busy && gen.where === 'taller' && gen.chat === c?.id;
  return `<div class="desk two"><aside class="tree"><button class="main" data-do="addchat">Nueva conversación</button>${P.chats.map((x) => `<button data-do="chat" data-id="${esc(x.id)}" ${x.id === ui.chat ? 'aria-current="true"' : ''}><span>${esc(x.title)}</span></button>`).join('')}</aside>
  ${c ? `<div class="chat"><div class="ctx"><label>Escena<select data-chat="sceneId">${sceneOpts(c.sceneId, 'Ninguna en particular')}</select></label><label class="check"><input type="checkbox" data-chat="outline" ${c.outline ? 'checked' : ''}> Incluir la escaleta completa</label><button class="quiet small" data-do="delchat">Eliminar</button></div>
  <div class="msgs">${c.messages.map((m, i) => `<article class="msg ${m.role}"><b>${m.role === 'user' ? 'Usted' : 'Claude'}</b><p class="pre">${esc(m.content)}</p>${m.role === 'assistant' ? `<div class="row"><button class="link" data-do="copy" data-id="${i}">Copiar</button>${c.sceneId ? `<button class="link" data-do="toscene" data-id="${i}">Añadir a la escena</button>` : ''}</div>` : ''}</article>`).join('') || `<div class="empty"><h2>Piense en voz alta</h2><p>Claude recibe la premisa, la escaleta y las fichas que usted mencione.</p>${STARTERS.map((t) => `<button data-do="starter">${t}</button>`).join('')}</div>`}${busy ? `<article class="msg assistant"><b>Claude</b><p class="pre" id="gentext">${esc(gen.text) || 'Pensando…'}</p></article>` : ''}${gen?.where === 'taller' && gen.chat === c.id && gen.error ? `<p class="bad" role="alert">${esc(gen.error)}</p>` : ''}</div>
  <form id="ask"><textarea id="msg" rows="3" aria-label="Mensaje" placeholder="Pregunte sobre su novela">${esc(ui.draft || '')}</textarea>${busy ? '<button type="button" data-do="stop">Detener</button>' : '<button class="main">Enviar</button>'}</form></div>`
    : `<div class="empty"><h2>Converse sobre su novela</h2><p>Abra una conversación para probar ideas, resolver dudas de trama o pedir una lectura crítica.</p><button data-do="addchat">Nueva conversación</button></div>`}</div>`;
}
async function send(text) {
  const c = chat(); text = text.trim();
  if (!c || !text || !(await ready())) return;
  ui.draft = ''; c.messages.push({ role: 'user', content: text });
  if (c.messages.length === 1) c.title = text.slice(0, 48);
  touch();
  const g = gen = { where: 'taller', chat: c.id, project: P.id, text: '', error: '', busy: true, ctl: new AbortController() }, p = P;
  render();
  try {
    const context = C.buildContext(p, { sceneId: c.sceneId || null, extra: c.messages.map((m) => m.content).join('\n'), outline: c.outline ? 'all' : 'none' }).text;
    const r = await run({ ...cfg(), context, messages: c.messages.map((m) => ({ ...m })), signal: g.ctl.signal, onText: (t) => { g.text = t; const n = gen === g && $('#gentext'); if (n) { n.textContent = t; const m = $('.msgs'); if (m.scrollHeight - m.scrollTop - m.clientHeight < 160) m.scrollTop = m.scrollHeight; } } });
    c.messages.push({ role: 'assistant', content: r.text || '(respuesta vacía)' });
    if (r.cut) g.error = 'La respuesta quedó cortada por su longitud.';
  } catch (e) {
    g.error = explain(e) || '';
    if (g.text) c.messages.push({ role: 'assistant', content: g.text });
    else { c.messages.pop(); if (P === p) ui.draft = text; }
  }
  g.busy = false; if (P === p) { touch(); if (ui.view === 'taller') { const d = $('#msg')?.value; if (d) ui.draft = d; render(); } }
}

// ---------- revisión y ajustes ----------
function revision() {
  const s = C.stats(P), max = Math.max(1, ...s.chapters.map((c) => c.words)), days = Object.entries(P.log).sort().slice(-14), top = Math.max(1, ...days.map(([, d]) => d.end - d.start));
  return `<div class="review"><dl class="facts"><div><dt>Palabras</dt><dd>${num(s.words)}</dd></div><div><dt>Escenas</dt><dd>${s.scenes}</dd></div><div><dt>Lectura</dt><dd>${num(s.minutes)} min</dd></div><div><dt>Diálogo</dt><dd>${s.dialogue} %</dd></div></dl>
  <section><h2>Palabras por capítulo</h2>${s.chapters.map((c) => `<div class="bar"><span>${esc(c.title)}</span><i style="width:${(c.words / max) * 100}%"></i><b>${num(c.words)}</b></div>`).join('')}</section>
  <section><h2>Estado de las escenas</h2>${Object.entries(s.status).map(([k, n]) => `<div class="bar"><span>${C.STATUS[k]}</span><i style="width:${(n / Math.max(1, s.scenes)) * 100}%"></i><b>${n}</b></div>`).join('')}</section>
  <section><h2>Últimos días</h2>${days.map(([d, v]) => `<div class="bar"><span>${d}</span><i style="width:${(Math.max(0, v.end - v.start) / top) * 100}%"></i><b>${num(v.end - v.start)}</b></div>`).join('') || '<p class="muted">Su avance aparecerá cuando empiece a escribir.</p>'}</section>
  <section><h2>Palabras que más repite</h2><p class="chips">${s.repeated.map(([w, n]) => `<span class="chip">${esc(w)} <b>${n}</b></span>`).join('') || '<span class="muted">Nada destaca todavía.</span>'}</p></section>
  <section><h2>Por atender</h2>${s.noSummary.map((x) => `<p><button class="link" data-do="write" data-id="${esc(x.id)}">${esc(x.title)}</button> tiene texto pero no resumen.</p>`).join('')}${s.unused.map((e) => `<p><button class="link" data-do="entry" data-id="${esc(e.id)}">${esc(e.name)}</button> no aparece en ninguna escena.</p>`).join('')}${s.noSummary.length + s.unused.length ? '' : '<p class="muted">Nada pendiente.</p>'}</section></div>`;
}
function ajustes() {
  const c = cfg(), F = (f, l, area) => `<label>${l}${area ? `<textarea rows="3" data-pr="${f}">${esc(P[f])}</textarea>` : `<input data-pr="${f}" value="${esc(P[f])}">`}</label>`;
  return `<div class="settings"><section><h2>La novela</h2>${F('title', 'Título')}${F('genre', 'Género')}${F('premise', 'Premisa', 1)}<div class="cols">${F('voice', 'Voz narrativa')}${F('tense', 'Tiempo verbal')}</div>${F('language', 'Idioma')}${F('style', 'Guía de estilo para la IA', 1)}<label>Meta diaria de palabras<input type="number" min="0" data-pr="goal" value="${P.goal}"></label></section>
  <section><h2>Asistente con IA</h2><label>Clave de la API de Anthropic<input type="password" id="key" value="${esc(c.key)}" placeholder="sk-ant-…" autocomplete="off" spellcheck="false"></label><label class="check"><input type="checkbox" id="remember" ${prefs.get('key') ? 'checked' : ''}> Recordarla en este navegador</label><p class="muted">Se crea en platform.claude.com y el consumo se cobra a esa cuenta. Sin marcar la casilla, se olvida al cerrar. No la recuerde en una computadora compartida. Nunca se incluye en las copias.</p>
  <label>Modelo<select id="model">${opt(Object.fromEntries(MODELS.map((m) => [m.id, m.name])), c.model)}</select></label><label>Esfuerzo<select id="effort">${opt({ low: 'Rápido', medium: 'Equilibrado', high: 'Profundo' }, c.effort)}</select></label><button data-do="testkey">Probar conexión</button><p class="muted">Al usar la IA, la escena, las fichas incluidas y la escaleta se envían a Anthropic. Opus 5.6 requiere que Anthropic conserve los datos 30 días.</p></section>
  <section><h2>Copias y manuscrito</h2><div class="row"><button class="main" data-do="docx">Exportar a Word</button><button data-do="md">Exportar a Markdown</button><button data-do="backup">Guardar copia completa</button></div><p class="muted">La copia completa incluye fichas, versiones y conversaciones. Puede importarla en otro navegador.</p><button class="quiet" data-do="theme">Cambiar tema claro u oscuro</button></section>
  <section><h2>Instrucciones de la IA</h2><p class="muted">Conserve las palabras entre llaves: ahí se inserta su texto.</p>${Object.keys(C.DEFAULT_PROMPTS).map((k) => `<details><summary>${C.PROMPT_LABELS[k]}</summary><textarea rows="7" data-prompt="${k}" aria-label="${C.PROMPT_LABELS[k]}">${esc(P.prompts[k] ?? C.DEFAULT_PROMPTS[k])}</textarea><button class="small" data-do="resetprompt" data-id="${k}">Volver al original</button></details>`).join('')}</section></div>`;
}

// ---------- acciones ----------
const goScene = (id) => { ui.scene = id; ui.view = 'escribir'; sel = { start: 0, end: 0 }; render(); };
const act = {
  home, theme() { const d = document.documentElement, dark = d.dataset.theme ? d.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; d.dataset.theme = dark ? 'light' : 'dark'; prefs.set('theme', d.dataset.theme); },
  async new() { const r = await ask({ title: 'Nueva novela', fields: [{ name: 'title', label: 'Título', required: true, value: '' }, { name: 'genre', label: 'Género', value: '' }, { name: 'premise', label: 'Premisa, en una o dos frases', area: 1, value: '' }], ok: 'Crear' }); if (r) { const p = C.newProject(r); await put(p); openProject(p); } },
  async demo() { const p = demoProject(); await put(p); openProject(p); },
  async open({ id }) { const p = await get(id); p ? openProject(p) : home(); },
  async delproject({ id }) { const p = await get(id); if (p && await ask({ title: `¿Eliminar «${p.title}»?`, text: 'Se borrará de este navegador y no se puede recuperar sin una copia.', ok: 'Eliminar', danger: 1 })) { await del(id); home(); } },
  import() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { try { const p = C.normalizeProject(JSON.parse(await i.files[0].text())); if (await get(p.id)) { p.id = C.uid(); p.title += ' (copia)'; } await put(p); openProject(p); } catch (e) { toast(e instanceof SyntaxError ? 'El archivo no es una copia válida.' : e.message, true); } }; i.click(); },
  view({ id }) { ui.view = id; render(); }, map({ id }) { ui.map = id; render(); }, side({ id }) { ui.side = id; render(); },
  addchapter() { P.chapters.push(C.newChapter({ title: `Capítulo ${P.chapters.length + 1}` })); touch(); render(); },
  chmove({ id, dir }) { const i = P.chapters.findIndex((c) => c.id === id); P.chapters.splice(i + +dir, 0, P.chapters.splice(i, 1)[0]); touch(); render(); },
  async delchapter({ id }) { const c = P.chapters.find((x) => x.id === id); if (await ask({ title: `¿Eliminar «${c.title}»?`, text: `Se perderán sus ${c.scenes.length} escenas y versiones.`, ok: 'Eliminar', danger: 1 })) { P.chapters = P.chapters.filter((x) => x !== c); setProject(P); touch(); render(); } },
  addscene({ id }) { const s = C.newScene(); P.chapters.find((c) => c.id === id).scenes.push(s); ui.scene = s.id; touch(); render(); const f = $(`input[data-sc="${s.id}"]`); f?.focus(); f?.select(); },
  async delscene() { const { chapter, scene: s } = C.findScene(P, ui.scene); if (await ask({ title: `¿Eliminar «${s.title}»?`, text: 'También se borran sus versiones.', ok: 'Eliminar', danger: 1 })) { chapter.scenes.splice(chapter.scenes.indexOf(s), 1); gen?.ctl?.abort(); gen = null; setProject(P); touch(); render(); } },
  step({ id, dir }) { if (C.stepScene(P, id, +dir)) { touch(); render(); $(`[data-do=step][data-id="${id}"][data-dir="${dir}"]`)?.focus(); } },
  write({ id }) { goScene(id); }, pick({ id }) { goScene(id); }, entry({ id }) { ui.entry = id; ui.view = 'fichas'; render(); },
  addbeat() { scene().beats.push({ id: C.uid(), text: '', words: 250, done: false }); touch(); render(); [...document.querySelectorAll('[data-beat][data-f=text]')].pop()?.focus(); },
  delbeat({ id }) { const s = scene(); s.beats = s.beats.filter((b) => b.id !== id); touch(); render(); },
  beat({ id }) { const b = scene().beats.find((x) => x.id === id); b.text.trim() ? generate(sceneJob('pulso', 'Propuesta para el pulso', { indicacion: b.text, palabras: b.words }, { beat: id })) : toast('Describa primero qué debe pasar en el pulso.'); },
  edit({ id }) { const t = $('#text'), { start, end } = sel, text = t.value.slice(start, end); text.trim() ? generate(sceneJob(id, `Propuesta para ${id}`, { seleccion: text }, { start, original: text })) : toast('Seleccione primero un fragmento del texto.'); },
  summarize() { const s = scene(); s.text.trim() ? generate(sceneJob('resumir', 'Resumen propuesto', { escena: s.text })) : toast('La escena todavía no tiene texto.'); },
  extract() {
    const s = scene(); if (!s.text.trim()) return toast('La escena todavía no tiene texto.');
    generate({ where: 'escribir', scene: s.id, kind: 'extraer', title: 'Fichas encontradas en la escena', context: C.buildContext(P, { sceneId: s.id }).text, prompt: `Identifica personajes, lugares, objetos o saberes importantes de la escena actual que no tengan ficha. Ya existen: ${P.entries.map((e) => e.name).join(', ') || 'ninguna'}. Describe cada uno en una o dos frases, solo con lo que dice el texto.`,
      schema: { type: 'object', additionalProperties: false, required: ['fichas'], properties: { fichas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['nombre', 'tipo', 'descripcion'], properties: { nombre: { type: 'string' }, tipo: { type: 'string', enum: Object.keys(C.TYPES) }, descripcion: { type: 'string' } } } } } } });
  },
  takefound() { const f = gen.found.filter((x) => x.on); P.entries.push(...f.map(({ name, type, description }) => C.newEntry({ name, type, description }))); gen = null; refind(); touch(); render(); toast(f.length === 1 ? 'Se creó 1 ficha.' : `Se crearon ${f.length} fichas.`); },
  take() {
    const s = scene(), g = gen;
    if (g.kind === 'resumir') { s.summary = g.text; gen = null; touch(); return render(); }
    if (g.kind === 'pulso') { const b = s.beats.find((x) => x.id === g.beat); if (b) b.done = true; const v = (s.text.trimEnd() ? s.text.trimEnd() + '\n\n' : '') + g.text; return applyText('Antes de un pulso', v, v.length); }
    const at = s.text.slice(g.start, g.start + g.original.length) === g.original ? g.start : s.text.indexOf(g.original);
    if (at < 0) return toast('El fragmento original cambió. Selecciónelo de nuevo y pida otra propuesta.', true);
    applyText(`Antes de ${g.kind}`, s.text.slice(0, at) + g.text + s.text.slice(at + g.original.length), at + g.text.length);
  },
  takecursor() { const s = scene(), i = Math.min(sel.end, s.text.length), a = s.text.slice(0, i).trimEnd(), z = s.text.slice(i).trimStart(), b = s.beats.find((x) => x.id === gen.beat); if (b) b.done = true; const h = (a ? a + '\n\n' : '') + gen.text; applyText('Antes de un pulso', h + (z ? '\n\n' + z : ''), h.length); },
  again() { generate(gen.job); }, drop() { gen = null; showGen(); }, stop() { gen?.ctl?.abort(); },
  snap() { toast(C.saveVersion(scene(), 'Guardada a mano') ? 'Versión guardada.' : 'No hay cambios desde la última versión.'); touch(); render(); },
  restore({ id }) { const s = scene(), v = s.versions.find((x) => x.id === id).text; applyText('Antes de restaurar', v); },
  critique() { const s = scene(), c = { id: C.uid(), title: `Lectura: ${s.title}`, sceneId: s.id, outline: true, messages: [] }; P.chats.unshift(c); ui.chat = c.id; ui.view = 'taller'; ui.draft = 'Haz una lectura crítica de esta escena: qué funciona, dónde decae el ritmo, qué contradice las fichas y los tres cambios que más la mejorarían. Cita fragmentos concretos.'; touch(); render(); $('#msg').focus(); },
  addentry() { const e = C.newEntry(ui.filter ? { type: ui.filter } : {}); P.entries.push(e); ui.entry = e.id; ui.q = ''; refind(); touch(); render(); const f = $('[data-en][data-f=name]'); f.focus(); f.select(); },
  async delentry() { const e = entry(); if (await ask({ title: `¿Eliminar la ficha «${e.name}»?`, ok: 'Eliminar', danger: 1 })) { P.entries = P.entries.filter((x) => x !== e); for (const x of P.entries) x.related = x.related.filter((i) => i !== e.id); for (const s of C.allScenes(P)) if (s.povId === e.id) s.povId = ''; setProject(P); touch(); render(); } },
  addadvance() { entry().advances.push({ id: C.uid(), sceneId: '', text: '' }); touch(); render(); },
  deladvance({ id }) { const e = entry(); e.advances = e.advances.filter((a) => a.id !== id); touch(); render(); },
  relate({ id }) { const e = entry(), o = P.entries.find((x) => x.id === id), on = e.related.includes(id) || o.related.includes(e.id); e.related = e.related.filter((x) => x !== id); o.related = o.related.filter((x) => x !== e.id); if (!on) e.related.push(id); touch(); render(); },
  addchat() { const c = { id: C.uid(), title: 'Conversación nueva', sceneId: '', outline: true, messages: [] }; P.chats.unshift(c); ui.chat = c.id; ui.draft = ''; touch(); render(); $('#msg').focus(); },
  chat({ id }) { ui.chat = id; ui.draft = ''; render(); }, starter(_, b) { send(b.textContent); },
  async delchat() { const c = chat(); if (await ask({ title: '¿Eliminar esta conversación?', ok: 'Eliminar', danger: 1 })) { if (gen?.chat === c.id) { gen.ctl.abort(); gen = null; } P.chats = P.chats.filter((x) => x !== c); setProject(P); touch(); render(); } },
  async copy({ id }) { try { await navigator.clipboard.writeText(chat().messages[id].content); toast('Copiado.'); } catch { toast('El navegador no permitió copiar.', true); } },
  toscene({ id }) { const c = chat(), hit = C.findScene(P, c.sceneId); if (!hit) return toast('Esa escena ya no existe.', true); C.saveVersion(hit.scene, 'Antes de añadir del taller'); hit.scene.text = (hit.scene.text.trimEnd() ? hit.scene.text.trimEnd() + '\n\n' : '') + c.messages[id].content; touch(); toast('Añadido al final de la escena.'); },
  docx() { download(C.slug(P.title) + '.docx', C.toDocx(P), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); },
  md() { download(C.slug(P.title) + '.md', C.toMarkdown(P), 'text/markdown'); },
  backup() { download(`${C.slug(P.title)}-${C.localDay()}.manglar.json`, JSON.stringify(P, null, 1), 'application/json'); },
  resetprompt({ id }) { delete P.prompts[id]; touch(); const t = $(`[data-prompt=${id}]`); t.value = C.DEFAULT_PROMPTS[id]; },
  async testkey(_, b) { if (!cfg().key) return toast('Escriba primero su clave.', true); b.disabled = true; try { await run({ ...cfg(), effort: 'low', context: '', messages: [{ role: 'user', content: 'Responde solo: listo' }] }); toast('Conexión correcta.'); } catch (e) { toast(explain(e), true); } b.disabled = false; },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) Promise.resolve(act[b.dataset.do]({ ...b.dataset }, b)).catch((x) => { console.error(x); toast('No se pudo completar la acción: ' + x.message, true); }); });
document.addEventListener('submit', (e) => { if (e.target.id === 'ask') { e.preventDefault(); send($('#msg').value); } });
document.addEventListener('keydown', (e) => { if (e.target.id === 'msg' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!gen?.busy) send(e.target.value); } });
document.addEventListener('selectionchange', () => { const t = document.activeElement; if (t?.id === 'text') sel = { start: t.selectionStart, end: t.selectionEnd }; });

document.addEventListener('input', (e) => {
  const t = e.target, d = t.dataset, v = t.value;
  if (t.id === 'key' || t.id === 'remember') { const k = $('#key').value.trim(); sessionKey = k; $('#remember').checked ? prefs.set('key', k) : prefs.del('key'); return; }
  if (t.id === 'model' || t.id === 'effort') return prefs.set(t.id, v);
  if (t.id === 'msg') { ui.draft = v; return; }
  if (t.id === 'q' || t.id === 'filter') { t.id === 'q' ? (ui.q = v) : (ui.filter = v); const x = document.createElement('div'); x.innerHTML = fichas(); $('#entries').innerHTML = $('#entries', x).innerHTML; return; }
  if (d.found) { gen.found[d.found].on = t.checked; return; }
  if (t.id === 'text') { scene().text = v; paint(); $('#wc').textContent = `${num(C.countWords(v))} palabras`; $('.today').innerHTML = today(); }
  else if (d.sc) { C.findScene(P, d.sc).scene[d.f] = v; if (d.f === 'status') t.closest('.card')?.classList.replace([...t.closest('.card').classList].find((c) => c.startsWith('st-')), 'st-' + v); }
  else if (d.ch) P.chapters.find((c) => c.id === d.ch)[d.f] = v;
  else if (d.beat) { const b = scene().beats.find((x) => x.id === d.beat); b[d.f] = d.f === 'words' ? +v : v; }
  else if (d.en) { const x = entry(); x[d.f] = d.f === 'aliases' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v; if (d.f === 'name' || d.f === 'aliases') refind(); }
  else if (d.av) entry().advances.find((a) => a.id === d.av)[d.f] = v;
  else if (d.chat) chat()[d.chat] = t.type === 'checkbox' ? t.checked : v;
  else if (d.pr) { P[d.pr] = d.pr === 'goal' ? Math.max(0, +v || 0) : v; if (d.pr === 'title') $('.top h1').textContent = v; }
  else if (d.prompt) P.prompts[d.prompt] = v;
  else return;
  touch();
});
// Al terminar de editar nombres o tipo se refrescan listas y marcas.
document.addEventListener('change', (e) => { const d = e.target.dataset; if ((d.en && ['name', 'type', 'aliases'].includes(d.f)) || (d.sc && ui.view === 'escribir' && ['povId', 'status'].includes(d.f)) || d.chat === 'sceneId') setTimeout(() => { const a = document.activeElement, k = a?.dataset?.f, en = a?.dataset?.en; render(); if (en && k) $(`[data-en][data-f=${k}]`)?.focus(); }, 0); });

// Arrastrar escenas entre capítulos.
let drag = null;
document.addEventListener('dragstart', (e) => { const c = e.target.classList?.contains('grip') && e.target.closest('[data-scene]'); if (!c) return; drag = c.dataset.scene; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); e.dataTransfer.setDragImage(c, 20, 20); });
document.addEventListener('dragover', (e) => { if (drag && e.target.closest?.('[data-chapter]')) e.preventDefault(); });
document.addEventListener('dragend', () => { drag = null; });
document.addEventListener('drop', (e) => {
  const ch = drag && e.target.closest?.('[data-chapter]'); if (!ch) return; e.preventDefault();
  const over = e.target.closest('[data-scene]'), list = P.chapters.find((c) => c.id === ch.dataset.chapter).scenes;
  let i = list.length; if (over) { const r = over.getBoundingClientRect(); i = list.findIndex((s) => s.id === over.dataset.scene) + (e.clientY > r.top + r.height / 2 ? 1 : 0); }
  C.moveScene(P, drag, ch.dataset.chapter, i); drag = null; touch(); render();
});

const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3v11M16 14C9 14 6 20 5 29M16 14c7 0 10 6 11 15M16 14c-3 2-5 8-5 15M16 14c3 2 5 8 5 15M8 7c3-4 13-4 16 0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
if (prefs.get('theme')) document.documentElement.dataset.theme = prefs.get('theme');
home();
