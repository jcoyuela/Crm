# Manglar

Taller de escritura de novelas en español. Aplicación original; toma como referencia funcional a los programas de su categoría (ver `../replica/recon.md`). «Manglar» es un nombre provisional: falta comprobar marcas y dominios.

**Usarla:** abra `dist/manglar.html` en Chrome, Edge o Firefox. No requiere instalación ni cuenta.

- Las novelas se guardan en el navegador (IndexedDB). Exporte copias desde Ajustes: borrar los datos del navegador las elimina.
- La IA es opcional y usa su propia clave de la API de Anthropic. La página solo puede conectarse a `api.anthropic.com`.

## Desarrollo

```bash
npm install
npm run build      # genera dist/manglar.html
npm test           # lógica
npm run test:e2e   # navegador, con la API simulada (requiere Playwright)
```

`src/core.js` lógica · `src/ai.js` Claude · `src/store.js` guardado · `src/app.js` interfaz
