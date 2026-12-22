// Genera dist/manglar.html: un solo archivo que funciona con doble clic.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const { outputFiles } = await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'iife', platform: 'browser', target: 'es2022', write: false, charset: 'utf8' });
const js = outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/app.css', 'utf8');
const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src https://api.anthropic.com; base-uri 'none'; form-action 'none'";
mkdirSync('dist', { recursive: true });
writeFileSync('dist/manglar.html', `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${csp}"><title>Manglar</title><style>${css}</style></head>
<body><div id="app"></div><div id="toasts"></div><script>${js}</script></body></html>
`);
console.log('dist/manglar.html', Math.round((js.length + css.length) / 1024) + ' KB');
