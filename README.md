# TypeDaily
A 3D typewriter for notes and journaling, in the browser. Open `index.html`; it is one self-contained file and works offline.

- `npm run build` bundles `src/`, three.js and the fonts into `dist/typewriter.html` (Node 20.19+)
- `npm test` drives the built file in Chrome (screenshots and exports go to `shots/`)

`models.js` 23 machines as data · `machine.js` geometry · `engine.js` 1 kHz mechanism · `paper.js` sheet physics · `ink.js` 300-dpi page · `audio.js` synthesised sound · `docs.js` storage and exports

Documents are kept in the browser's IndexedDB; nothing is uploaded.
