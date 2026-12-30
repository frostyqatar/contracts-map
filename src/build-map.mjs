// Builds index.html (the just-the-map page) from src/tree.json + src/content*.json.
// Usage: node src/build-map.mjs [--draft] [--ship]
//   --ship   also writes the copy named in project.json (`copyName`, e.g. Finance_Map_Explorer.html)
//   --draft  tolerate missing explainers (fills placeholders) instead of failing
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));
const draft = process.argv.includes('--draft');
const ship = process.argv.includes('--ship');

const project = JSON.parse(read('project.json'));
const topic = project.topic;
const brand = project.brand || `${topic} Map`;
const nodes = JSON.parse(read('src/tree.json'));
const byId = new Map(nodes.map((n) => [n.id, n]));
const divisions = (byId.get(0).children || []).map((id) => byId.get(id));

if (!nodes.length || !nodes[0] || nodes[0].parent !== null || nodes[0].depth !== 0) {
  console.error('src/tree.json must start with the root node (id 0, parent null, depth 0).');
  process.exit(1);
}

const content = {};
for (const file of fs.readdirSync(path.join(root, 'src')).filter((f) => /^content.*\.json$/.test(f)).sort()) {
  Object.assign(content, JSON.parse(read(`src/${file}`)));
}
const missing = [];
for (const n of nodes) {
  if (!content[n.id] || !content[n.id].d || !content[n.id].e) {
    missing.push(n.id);
    content[n.id] = {
      d: (content[n.id] && content[n.id].d) || 'Explainer pending.',
      e: (content[n.id] && content[n.id].e) || 'Example pending.',
    };
  }
}
if (missing.length && !draft) {
  console.error(`Missing explainers/examples for ${missing.length} node(s): ${missing.join(', ')}`);
  console.error('Fill src/content*.json first, or pass --draft to build with placeholders.');
  process.exit(1);
}

const compact = nodes.map((n) => ({ id: n.id, n: n.name, p: n.parent, c: n.children }));
const font = fs.readFileSync(path.join(root, 'assets/fonts/ibm-plex-sans-latin.woff2')).toString('base64');
const safe = (s) => s.replace(/<\//g, '<\\/');
const title = `${brand} — ${nodes.length} concepts, each with a plain-English example`;
const desc = `An interactive map of ${topic.toLowerCase()}: ${divisions.length} divisions, every sub-section and concept in its place. Select any concept for a plain-English explainer and a worked example.`;

const html = read('src/template.html')
  .replace('__TITLE__', () => title)
  .replace('__DESC__', () => desc)
  .replace('__BRAND__', () => brand)
  .replace('__TOPIC__', () => topic)
  .replace('__FONT_B64__', () => font)
  .replace('/*__TREE_JSON__*/', () => safe(JSON.stringify(compact)))
  .replace('/*__CONTENT_JSON__*/', () => safe(JSON.stringify(content)));

fs.writeFileSync(path.join(root, 'index.html'), html);
const copies = [];
if (ship && project.copyName) {
  fs.writeFileSync(path.join(root, project.copyName), html);
  copies.push(project.copyName);
}
console.log(`Built index.html${copies.length ? ' + ' + copies.join(', ') : ''}: ${nodes.length} nodes, ${divisions.length} divisions, ${Object.keys(content).length} explainers, ${missing.length} missing, ${(html.length / 1024).toFixed(0)} KB${draft ? ' (draft)' : ''}`);
