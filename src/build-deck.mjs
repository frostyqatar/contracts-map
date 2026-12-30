// Builds slides.html (the scroll-through study deck, one slide per tree node, depth-first).
// Usage: node src/build-deck.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const project = JSON.parse(read('project.json'));
const brand = project.brand || `${project.topic} Map`;
const tree = JSON.parse(read('src/tree.json'));
const content = {};
for (const file of fs.readdirSync(path.join(root, 'src')).filter((f) => /^content.*\.json$/.test(f)).sort()) {
  Object.assign(content, JSON.parse(read(`src/${file}`)));
}
const byId = new Map(tree.map((n) => [n.id, n]));
const divisions = (byId.get(0).children || []).map((id) => byId.get(id));

// One accent per division, assigned by position in the tree. First six are the house palette;
// a topic with more divisions cycles the colours.
const PALETTE = [
  { c: '#0d6b5b', cd: '#0b4f45', t: '#e2efe9' }, // teal
  { c: '#3548a4', cd: '#27357d', t: '#e6e9f6' }, // indigo
  { c: '#a3560f', cd: '#84430a', t: '#f4e8d8' }, // sienna
  { c: '#a82c48', cd: '#852037', t: '#f6e2e6' }, // cranberry
  { c: '#1b5a86', cd: '#12425f', t: '#e1edf4' }, // deep blue
  { c: '#733e92', cd: '#572c70', t: '#eee5f4' }, // violet
];
const palFor = (i) => PALETTE[i % PALETTE.length];
const PAPER = '#f6f1e6';
const INK = '#14161a';
const MINT = '#8fdcc9';
const DIV_TXT = '#f7f1e5';
const KINDS = { 2: 'Section', 3: 'Concept', 4: 'Sub-concept', 5: 'Sub-sub-concept', 6: 'Detail' };

const pathOf = (id) => {
  const p = [];
  let n = byId.get(id);
  while (n) { p.unshift(n); n = n.parent == null ? null : byId.get(n.parent); }
  return p;
};
const flat = [];
(function walk(id) {
  flat.push(byId.get(id));
  for (const k of byId.get(id).children || []) walk(k);
})(0);

const missing = flat.filter((n) => !content[n.id] || !content[n.id].d || !content[n.id].e).map((n) => n.id);
if (missing.length) {
  console.error(`Missing explainers/examples for ${missing.length} node(s): ${missing.join(', ')}`);
  process.exit(1);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const pad3 = (n) => String(n).padStart(3, '0');

function chaptersHtml(activeIdx) {
  const bars = divisions.map((d, i) => `<i${i === activeIdx ? ' class="on"' : ''} style="--ch:${palFor(i).c}"></i>`).join('');
  return `<span class="chapters${activeIdx < 0 ? ' all' : ''}" aria-hidden="true">${bars}</span>`;
}
const CUE = `<span class="cue">Scroll to begin <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.6v10.2M3.6 8.6 8 13l4.4-4.4"/></svg></span>`;

function slideHtml(node, idx) {
  const depth = node.depth;
  const full = pathOf(node.id);
  const div = depth === 0 ? null : full[1];
  const divIdx = div ? divisions.findIndex((d) => d.id === div.id) : -1;
  const pal = div ? palFor(divIdx) : null;
  const exp = content[node.id];
  const dark = depth <= 1;

  const bg = depth === 0 ? INK : depth === 1 ? pal.cd : depth === 2 ? pal.t : PAPER;
  const accent = depth === 0 ? MINT : depth === 1 ? DIV_TXT : pal.c;
  const barC = depth === 0 ? MINT : depth === 1 ? DIV_TXT : pal.c;
  const style = `--bg:${bg};--c:${accent};--bar:${barC}`;
  const classes = `slide ${dark ? 'dark' : 'light'} d${depth}`;

  const where = depth === 0 ? esc(brand) : esc(div.name);
  const rubric = depth === 0 ? 'Study deck' : depth === 1 ? `Division ${divIdx + 1} of ${divisions.length}` : (KINDS[depth] || 'Concept');

  // Location graph: main node (division) → sub-nodes → current node, drawn as a non-interactive node chain.
  const chain = full.slice(1);
  const graph = chain.length > 1
    ? `<div class="graph" role="img" aria-label="${esc('Path: ' + chain.map((a) => a.name).join(', then '))}">${chain.map((a, i) => (i === 0
      ? `<span class="g-node g-main">${esc(a.name)}</span>`
      : `<span class="g-step"><i class="g-link" aria-hidden="true"></i><span class="g-node${i === chain.length - 1 ? ' g-here' : ''}">${esc(a.name)}</span></span>`)).join('')}</div>`
    : '';

  const num = pad3(idx + 1);
  const foot = chaptersHtml(divIdx) + (depth === 0 ? CUE : '');

  return `<article class="${classes}" id="s-${node.id}" data-i="${idx + 1}" data-d="${depth}" data-div="${div ? div.id : 0}" data-bar="${barC}" style="${style}" aria-labelledby="t-${node.id}">`
    + `<span class="ghost" aria-hidden="true">${num}</span>`
    + `<header class="top"><span class="where"><i class="dot" aria-hidden="true"></i><span class="where-name">${where}</span></span><span class="count"><b>${num}</b> / ${flat.length}</span></header>`
    + `<div class="body">`
    + `<div class="copy"><p class="rubric">${rubric}</p><h2 class="title" id="t-${node.id}">${esc(node.name)}</h2>${graph}<p class="def">${esc(exp.d)}</p></div>`
    + `<div class="ex"><p class="ex-label"><i aria-hidden="true"></i>Example</p><p class="ex-text">${esc(exp.e)}</p></div>`
    + `</div>`
    + `<footer class="foot">${foot}</footer>`
    + `</article>`;
}

const slidesHtml = flat.map(slideHtml).join('\n');
const b64 = (p) => fs.readFileSync(path.join(root, p)).toString('base64');
const sans = b64('assets/fonts/ibm-plex-sans-latin.woff2');
const serif = b64('assets/fonts/source-serif-4-latin-wght-normal.woff2');
const serifIt = b64('assets/fonts/source-serif-4-latin-wght-italic.woff2');

const title = `${brand} — Study Deck · ${flat.length} slides`;
const desc = `The whole ${brand} as a scroll-through study deck: ${flat.length} slides, one concept each, every one with a plain-English definition and a worked example.`;

const html = read('src/slides-template.html')
  .replace('__TITLE__', () => title)
  .replace('__DESC__', () => desc)
  .replace('__H1__', () => `${brand} — Study Deck`)
  .replace('__SANS__', () => sans)
  .replace('__SERIF_IT__', () => serifIt)
  .replace('__SERIF__', () => serif)
  .replace('/*__SLIDES__*/', () => slidesHtml);

fs.writeFileSync(path.join(root, 'slides.html'), html);
console.log(`Built slides.html: ${flat.length} slides, ${divisions.length} divisions, ${(html.length / 1024).toFixed(0)} KB`);
