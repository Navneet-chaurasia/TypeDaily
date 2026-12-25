// Bundles everything (three.js, fonts, CSS) into one self-contained HTML file that opens straight from disk.
import { rolldown } from 'rolldown';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const b64 = (p) => readFileSync(new URL(p, import.meta.url)).toString('base64');
const b = await rolldown({ input: new URL('src/main.js', import.meta.url).pathname, logLevel: 'warn' });
const { output } = await b.generate({ format: 'iife', minify: true });
const js = output[0].code.replace(/<\/script/gi, '<\\/script');
const faces = ['CourierPrime', 'CourierPrimeItalic', 'SpecialElite', 'CutiveMono', 'PlexMono', 'PlexMonoItalic', 'XanhMono']
  .map((f) => `@font-face{font-family:"${f}";src:url(data:font/ttf;base64,${b64(`fonts/${f}.ttf`)}) format("truetype")}`).join('\n');
// Function replacers: bundled code may contain "$&"-style sequences.
const html = read('src/index.html').replace('/*FONTS*/', () => faces).replace('/*CSS*/', () => read('src/style.css')).replace('/*JS*/', () => js);
mkdirSync(new URL('dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('dist/typewriter.html', import.meta.url), html);
writeFileSync(new URL('index.html', import.meta.url), html); // served by GitHub Pages
console.log(`dist/typewriter.html ${(html.length / 1e6).toFixed(2)} MB`);
