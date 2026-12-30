// Turns a nested outline (src/outline.json) into src/tree.json with depth-first pre-order ids.
// Usage: node src/outline-to-tree.mjs
//
// Outline shape — a node is either a string (leaf) or [name, [children...]]:
//   ["Finance", [
//     ["Personal Finance", [
//       ["Income and Budget", [
//         "Income",
//         ["Salary and business income", ["Salary", "Business income"]]
//       ]]
//     ]]
//   ]]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outline = JSON.parse(fs.readFileSync(path.join(root, 'src/outline.json'), 'utf8'));
const nodes = [];
(function walk(item, depth, parent) {
  const [name, kids] = Array.isArray(item) ? item : [item, []];
  const id = nodes.length;
  nodes.push({ id, name: String(name).trim(), depth, parent, children: [] });
  if (parent !== null) nodes[parent].children.push(id);
  for (const k of kids || []) walk(k, depth + 1, id);
})(outline, 0, null);

fs.writeFileSync(path.join(root, 'src/tree.json'), JSON.stringify(nodes, null, 1) + '\n');

const depths = {};
for (const n of nodes) depths[n.depth] = (depths[n.depth] || 0) + 1;
console.log(`${nodes.length} nodes -> src/tree.json   depths ${JSON.stringify(depths)}`);
const divIds = nodes[0].children;
console.log('divisions: ' + divIds.map((id, i) => {
  const next = i + 1 < divIds.length ? divIds[i + 1] : nodes.length;
  return `${nodes[id].name} (${next - id - 1} descendants)`;
}).join(', '));
if (nodes.length < 60 || nodes.length > 600) console.log(`NOTE  ${nodes.length} nodes is outside the 60..600 gate`);
