// Guardado local en IndexedDB. Un registro por novela.
let dbp;
const open = () => (dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('manglar', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('projects', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
}));
const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction('projects', mode);
    const r = fn(t.objectStore('projects'));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => no(t.error || new Error('No se pudo guardar'));
  });
};
export const list = () => tx('readonly', (s) => s.getAll());
export const get = (id) => tx('readonly', (s) => s.get(id));
export const put = (p) => tx('readwrite', (s) => s.put(p));
export const del = (id) => tx('readwrite', (s) => s.delete(id));

const mem = {};
export const prefs = {
  get(k, d = '') { try { return localStorage.getItem('manglar.' + k) ?? mem[k] ?? d; } catch { return mem[k] ?? d; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem('manglar.' + k, v); } catch { /* solo en memoria */ } },
  del(k) { delete mem[k]; try { localStorage.removeItem('manglar.' + k); } catch { /* nada que borrar */ } },
};
