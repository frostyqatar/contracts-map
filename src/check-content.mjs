// Validates the topic content before anything is built: src/tree.json + src/content*.json.
// No browser needed. Exit code 1 on any FAIL; WARN never fails the build.
// Usage: node src/check-content.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const project = JSON.parse(read('project.json'));
const nodes = JSON.parse(read('src/tree.json'));
const content = {};
for (const file of fs.readdirSync(path.join(root, 'src')).filter((f) => /^content.*\.json$/.test(f)).sort()) {
  Object.assign(content, JSON.parse(read(`src/${file}`)));
}

let fails = 0, warns = 0;
const check = (name, cond, detail = '') => {
  if (!cond) fails++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const warn = (name, ok, detail = '') => {
  if (!ok) { warns++; console.log(`WARN  ${name}${detail ? '  — ' + detail : ''}`); }
};

console.log(`TOPIC ${project.topic} (${project.slug}) — ${nodes.length} nodes, ${Object.keys(content).length} explainers\n`);

/* ---------- tree shape ---------- */
const byId = new Map(nodes.map((n) => [n.id, n]));
const rootNode = nodes.find((n) => n.parent === null);
check('one root at id 0 with depth 0', nodes.filter((n) => n.parent === null).length === 1 && rootNode && rootNode.id === 0 && rootNode.depth === 0);
check('node ids are unique and contiguous 0..N-1', new Set(nodes.map((n) => n.id)).size === nodes.length && nodes.every((n) => Number.isInteger(n.id) && n.id >= 0 && n.id < nodes.length));
check('ids are depth-first pre-order (id === position)', (() => {
  const order = [];
  (function walk(id) { const n = byId.get(id); if (!n) return; order.push(id); for (const k of n.children || []) walk(k); })(0);
  return order.length === nodes.length && order.every((id, i) => id === i);
})());
check('parent/child links agree and depths are consistent', nodes.every((n) => {
  if (n.parent === null) return n.id === 0;
  const p = byId.get(n.parent);
  return p && p.children.includes(n.id) && n.depth === p.depth + 1;
}) && nodes.every((n) => (n.children || []).every((k) => byId.has(k) && byId.get(k).parent === n.id)));

const depthCount = nodes.reduce((m, n) => { m[n.depth] = (m[n.depth] || 0) + 1; return m; }, {});
const divisions = (rootNode.children || []).map((id) => byId.get(id));
const maxDepth = Math.max(...nodes.map((n) => n.depth));
check('divisions: 2 to 8 at depth 1 (4–6 recommended)', divisions.length >= 2 && divisions.length <= 8, `${divisions.length} divisions`);
warn('divisions: 4–6 recommended for the wide map', divisions.length >= 4 && divisions.length <= 6, `${divisions.length} divisions`);
check('has concepts at depth 3 (root > division > section > concept)', (depthCount[3] || 0) > 0, JSON.stringify(depthCount));
check('max depth <= 8', maxDepth <= 8, `max depth ${maxDepth}`);
check('size 60..600 nodes (150–450 gives a book-length deck)', nodes.length >= 60 && nodes.length <= 600, `${nodes.length} nodes`);
warn('size 150..450 nodes recommended', nodes.length >= 150 && nodes.length <= 450, `${nodes.length} nodes`);

/* ---------- names ---------- */
const names = nodes.map((n) => n.name);
check('names are non-empty and trimmed', names.every((s) => typeof s === 'string' && s === s.trim() && s.length > 0));
const dupNames = [...new Set(names.filter((s, i) => names.indexOf(s) !== i))];
console.log(`INFO  ${dupNames.length} name(s) appear more than once (fine when a concept lives in two divisions): ${dupNames.slice(0, 6).join(', ') || 'none'}`);
check('no name ends with a period', names.every((s) => !s.endsWith('.')));
const longNames = nodes.filter((n) => n.name.length > 60).map((n) => n.name);
warn('names fit in 60 characters', longNames.length === 0, longNames.slice(0, 3).join(' | '));

/* ---------- content completeness ---------- */
const missing = nodes.filter((n) => !content[n.id] || !String(content[n.id].d || '').trim() || !String(content[n.id].e || '').trim()).map((n) => n.id);
check('every node has a definition and an example', missing.length === 0, missing.length ? `${missing.length} missing: ${missing.slice(0, 8).join(', ')}` : `${nodes.length} / ${nodes.length}`);
const extra = Object.keys(content).filter((k) => !byId.has(Number(k)));
warn('no explainers for unknown node ids', extra.length === 0, extra.slice(0, 8).join(', '));
if (missing.length) { console.log(`\n0 checks passed — fix the ${missing.length} missing explainers first.`); process.exit(1); }

/* ---------- content quality (the house style, written down) ---------- */
const words = (s) => s.trim().split(/\s+/).length;
const ds = nodes.map((n) => content[n.id].d.trim());
const es = nodes.map((n) => content[n.id].e.trim());
const endsOk = (s) => /[.!?]$/.test(s);
const defW = ds.map(words), exW = es.map(words);

check('definitions: 10–45 words each', defW.every((w) => w >= 10 && w <= 45), `range ${Math.min(...defW)}–${Math.max(...defW)}, median ${defW.slice().sort((a, b) => a - b)[defW.length >> 1]}`);
warn('definitions: 14–32 words keeps one slide comfortable', defW.every((w) => w >= 14 && w <= 32), `${defW.filter((w) => w < 14 || w > 32).length} outside`);
check('examples: 12–45 words each', exW.every((w) => w >= 12 && w <= 45), `range ${Math.min(...exW)}–${Math.max(...exW)}, median ${exW.slice().sort((a, b) => a - b)[exW.length >> 1]}`);
warn('examples: 15–32 words keeps one slide comfortable', exW.every((w) => w >= 15 && w <= 32), `${exW.filter((w) => w < 15 || w > 32).length} outside`);
check('definitions and examples are at least 40 / 60 characters', ds.every((s) => s.length >= 40) && es.every((s) => s.length >= 60));
check('every definition and example ends with a full stop', ds.every(endsOk) && es.every(endsOk));
check('no duplicated definitions', new Set(ds).size === ds.length, `${ds.length - new Set(ds).size} duplicates`);
check('no duplicated examples', new Set(es).size === es.length, `${es.length - new Set(es).size} duplicates`);

const withFigure = es.filter((s) => /\d/.test(s)).length;
check('examples are concrete: >= 80% carry a number', withFigure / es.length >= 0.8, `${withFigure} / ${es.length} (${Math.round((withFigure / es.length) * 100)}%)`);
const STARTERS = new Set('A An The After When To If With Each At On In Every For Since Before Once By During Because While Both Most Some Her His Their Its This That These As From Over Under Between Among Without Instead Rather Suppose Imagine Today Now Then There They He She It We You I Our Your My One Two Three Four Five Six Seven Eight Nine Ten Last Next Another Many Several All Any No Not'.split(' '));
const named = (s) => s.split(/[\s,;:.]+/).some((w) => /^[A-Z][a-z]{2,}/.test(w) && !STARTERS.has(w));
const bare = es.filter((s) => !/\d/.test(s) && !named(s)).length;
warn('examples without a number still name a party and place', bare / es.length <= 0.1, `${bare} of ${es.length} (${Math.round((bare / es.length) * 100)}%) have neither`);
const eG = ds.filter((s) => /\b(e\.g\.|for example|for instance)\b/i.test(s)).length;
warn('definitions define instead of giving examples', eG === 0, `${eG} contain "e.g." / "for example" / "for instance"`);
const soft = es.filter((s) => /^(for example|e\.g\.|for instance)/i.test(s)).length;
warn('examples start with the scenario, not "For example"', soft === 0, `${soft} start with a filler`);

console.log(`\n${fails === 0 ? 'OK' : 'FAILED'} — ${nodes.length} nodes checked, ${fails} fail, ${warns} warn`);
process.exit(fails ? 1 : 0);
