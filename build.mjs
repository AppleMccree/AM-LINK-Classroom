import fs from 'node:fs/promises';
const read = file => fs.readFile(new URL(file, import.meta.url), 'utf8');
const out = new URL('./deploy/', import.meta.url);
const routes = [['/', 'index.html'], ['/classroom', 'index.html'], ['/teacher', 'teacher.html'], ['/teacher/', 'teacher.html']];
for (const name of await fs.readdir(new URL('./public/', import.meta.url))) {
  if (/\.(mjs|css)$/.test(name)) routes.push(['/' + name, name]);
}
const assets = {};
for (const [route, name] of routes) {
  const type = name.endsWith('.html') ? 'text/html' : name.endsWith('.css') ? 'text/css' : 'text/javascript';
  assets[route] = { body: await read('./public/' + name), type: type + '; charset=utf-8' };
}
const backend = await read('./backend.mjs');
const source = backend.replace('const ASSETS=__ASSETS__;', () => 'const ASSETS=' + JSON.stringify(assets) + ';');
const modules = await Promise.all(['./study-server.mjs', './background.mjs'].map(read));
await fs.mkdir(out, { recursive: true });
await fs.writeFile(new URL('_worker.js', out), [source, ...modules].join('\n'));
await fs.writeFile(new URL('index.html', out), assets['/'].body);
console.log('Built', Object.keys(assets).length, 'assets');
