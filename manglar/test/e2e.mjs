// Recorre los flujos principales en Chromium. La API de Anthropic está simulada.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const b = await chromium.launch();
const cx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const pg = await cx.newPage(); const errors = [], calls = [];
pg.on('pageerror', (e) => errors.push(e.message));
pg.on('console', (m) => m.type() === 'error' && !/401/.test(m.text()) && errors.push(m.text()));
let reply = 'Prosa simulada de prueba.', fail = false;
await cx.route('https://api.anthropic.com/**', (r) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
  calls.push(r.request().postDataJSON());
  if (fail) return r.fulfill({ status: 401, headers: cors, contentType: 'application/json', body: '{"type":"error","error":{"type":"authentication_error","message":"no"}}' });
  const ev = [['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }], ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }], ...reply.match(/[^]{1,9}/g).map((t) => ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: t } }]), ['content_block_stop', { index: 0 }], ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }], ['message_stop', {}]];
  r.fulfill({ headers: cors, contentType: 'text/event-stream', body: ev.map(([t, d]) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`).join('') });
});
const step = async (n, f) => { try { await f(); console.log('ok  ', n); } catch (e) { console.log('FALLA', n, '\n', e.message.slice(0, 700)); process.exitCode = 1; } };
const tab = (t) => pg.locator('nav').getByRole('button', { name: t, exact: true }).click();
const btn = (t) => pg.getByRole('button', { name: t, exact: true });
const shot = (n) => pg.screenshot({ path: `${root}test/shots/${n}.png` });
const saved = () => pg.waitForFunction(() => document.querySelector('#saved')?.textContent === 'Guardado en este navegador');
await pg.goto('file://' + root + 'dist/manglar.html');

await step('abrir ejemplo y ver el mapa', async () => { await btn('Abrir ejemplo').click(); await pg.locator('.card').first().waitFor(); assert.equal(await pg.locator('.card').count(), 4); await shot('mapa'); });
await step('mover escena con botones y arrastrando', async () => {
  await btn('Mover después').first().click(); assert.equal(await pg.locator('.card input.title').first().inputValue(), 'La fila de los baldes');
  await btn('Mover antes').nth(1).click();
  await pg.locator('.card .grip').nth(3).dragTo(pg.locator('.card').nth(0), { targetPosition: { x: 100, y: 5 } });
  assert.equal(await pg.locator('.card input.title').first().inputValue(), 'Lo que baja del cerro');
  await pg.locator('.card .grip').nth(0).dragTo(pg.locator('.chapter').nth(1).locator('.add'));
  assert.equal(await pg.locator('.card input.title').last().inputValue(), 'Lo que baja del cerro');
});
await step('matriz', async () => { await btn('Matriz').click(); assert.ok(await pg.locator('.matrix td.on').count() > 5); await shot('matriz'); });
await step('escribir, contar y conservar tras recargar', async () => {
  await tab('Manuscrito'); await pg.locator('#text').press('Control+End'); await pg.keyboard.type('\n\nTomás esperaba.'); await saved(); await shot('manuscrito');
  await pg.reload(); await pg.locator('.book').first().click(); await tab('Manuscrito'); assert.match(await pg.locator('#text').inputValue(), /Tomás esperaba\.$/);
});
await step('marcas alineadas con el texto', async () => { const r = await pg.evaluate(() => [document.querySelector('.mirror').scrollHeight, document.querySelector('#text').scrollHeight]); assert.ok(Math.abs(r[0] - r[1]) < 3, r.join()); });
await step('IA sin clave lleva a Ajustes', async () => { await btn('Resumir con IA').click(); await btn('Ir a Ajustes').click(); await pg.locator('#key').fill('sk-ant-prueba'); await shot('ajustes'); });
await step('pulso: propuesta y aceptación con versión', async () => {
  await tab('Manuscrito'); await pg.locator('.tree').getByText('La fila de los baldes').click(); await btn('Pulsos').click(); await btn('Proponer').click(); await btn('Añadir al final').waitFor(); await shot('pulso');
  await btn('Añadir al final').click(); assert.match(await pg.locator('#text').inputValue(), /barril\.\n\nProsa simulada de prueba\.$/);
  const c = calls.at(-1); assert.ok(c.stream && c.model === 'claude-opus-5-6' && c.fallbacks === 'default'); assert.ok(c.system.includes('Dueño del camión') && c.system.includes('El pozo se calla') && !c.system.includes('Decidir si se queda'));
  await btn('Versiones').click(); await btn('Restaurar').click(); assert.match(await pg.locator('#text').inputValue(), /barril\.$/);
});
await step('reescribir selección en su lugar', async () => { reply = '—Cuando pueda.'; await pg.evaluate(() => { const t = document.querySelector('#text'), i = t.value.indexOf('—Para cuando se pueda.'); t.focus(); t.setSelectionRange(i, i + 22); }); await btn('Reescribir').click(); await btn('Reemplazar').click(); const v = await pg.locator('#text').inputValue(); assert.ok(v.includes('ceiba.\n\n—Cuando pueda.\n\n—Yo puedo hoy')); });
await step('extraer fichas nuevas sin duplicar', async () => { reply = JSON.stringify({ fichas: [{ nombre: 'La ceiba', tipo: 'lugar', descripcion: 'Árbol.' }, { nombre: 'evelio', tipo: 'personaje', descripcion: 'x' }] }); await btn('Escena').click(); await btn('Buscar fichas nuevas con IA').click(); await btn('Crear fichas marcadas').waitFor(); assert.equal(await pg.locator('[data-found]').count(), 1); await btn('Crear fichas marcadas').click(); assert.ok(calls.at(-1).output_config.format.schema); });
await step('ficha: HTML escapado y edición', async () => { await tab('Enciclopedia'); await btn('Nueva ficha').click(); await pg.locator('[data-en][data-f=name]').fill('<img src=x onerror=alert(1)>'); await pg.locator('[data-en][data-f=description]').click(); assert.equal(await pg.locator('.tree img').count(), 0); await pg.locator('.tree').getByText('Nohemí').click(); await shot('fichas'); });
await step('taller conserva el hilo', async () => { reply = 'Primera respuesta.'; await tab('Taller'); await btn('Nueva conversación').first().click(); await pg.locator('#msg').fill('¿Y Tomás?'); await btn('Enviar').click(); await pg.getByText('Primera respuesta.').waitFor(); await btn('Enviar').waitFor(); await pg.locator('#msg').fill('Siga'); await btn('Enviar').click(); await pg.waitForFunction(() => document.querySelectorAll('.msg').length === 4); assert.equal(calls.at(-1).messages.length, 3); assert.ok(calls.at(-1).system.includes('Padre de Nohemí')); await shot('taller'); });
await step('clave rechazada: mensaje claro y texto conservado', async () => { fail = true; await btn('Enviar').waitFor(); await pg.locator('#msg').fill('Otra'); await btn('Enviar').click(); await pg.getByText('Anthropic no aceptó la clave').waitFor(); assert.equal(await pg.locator('#msg').inputValue(), 'Otra'); fail = false; });
await step('revisión', async () => { await tab('Revisión'); await pg.getByText('Palabras por capítulo').waitFor(); await shot('revision'); });
await step('exportar e importar copia, sin la clave', async () => { await tab('Ajustes'); const get = async (t) => { const [d] = await Promise.all([pg.waitForEvent('download'), btn(t).click()]); return d.path(); }; assert.equal(readFileSync(await get('Exportar a Word')).subarray(0, 2).toString(), 'PK'); const f = await get('Guardar copia completa'); assert.ok(!readFileSync(f, 'utf8').includes('sk-ant')); await pg.locator('nav .brand').click(); const [ch] = await Promise.all([pg.waitForEvent('filechooser'), btn('Importar copia').click()]); await ch.setFiles(f); await pg.getByRole('heading', { name: /\(copia\)/ }).waitFor(); });
await step('novela nueva con Enter', async () => { await pg.locator('nav .brand').click(); await btn('Nueva novela').click(); await pg.locator('dialog input[name=title]').fill('Prueba'); await pg.keyboard.press('Enter'); await pg.locator('.top').getByText('Prueba').waitFor(); await btn('Eliminar').click(); await btn('Eliminar').last().click(); await pg.getByText('El mapa está vacío').waitFor(); await pg.locator('nav .brand').click(); await shot('inicio'); });
await step('móvil sin desborde horizontal', async () => { await pg.setViewportSize({ width: 390, height: 844 }); await pg.locator('.book').nth(1).click(); for (const t of ['Mapa', 'Manuscrito', 'Enciclopedia', 'Taller', 'Revisión', 'Ajustes']) { await tab(t); assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), t); if (t === 'Manuscrito') { await shot('movil'); const [a, z] = await pg.evaluate(() => [document.querySelector('.paper').getBoundingClientRect().bottom, document.querySelector('.panel').getBoundingClientRect().top]); assert.ok(z >= a - 1 && await pg.evaluate(() => document.querySelector('#text').getBoundingClientRect().bottom <= document.querySelector('.panel').getBoundingClientRect().top), 'el panel tapa el texto'); } } });
await step('tema oscuro', async () => { await pg.setViewportSize({ width: 1440, height: 900 }); await btn('Cambiar tema claro u oscuro').click(); await tab('Manuscrito'); await shot('oscuro'); });
await step('sin errores en la consola', async () => assert.deepEqual(errors, []));
await b.close();
