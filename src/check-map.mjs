// Verification pass for index.html (the map page), driven through headless Chrome/CDP.
// Usage: node src/check-map.mjs [--shots]
// Checks coverage, placement, just-the-map chrome, popover for every node, interactions,
// mobile bottom sheet, and layout fits from 320px to 1920px.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { Browser, sleep } = await import(pathToFileURL('C:/Users/provo/.config/opencode/skills/taste-skill/scripts/lib/cdp.mjs').href);
const shotsDir = path.join(root, '.taste-skill', 'map-shots');
fs.mkdirSync(shotsDir, { recursive: true });
const TAKE_SHOTS = process.argv.includes('--shots');

const project = JSON.parse(fs.readFileSync(path.join(root, 'project.json'), 'utf8'));
const tree = JSON.parse(fs.readFileSync(path.join(root, 'src/tree.json'), 'utf8'));
const content = {};
for (const file of fs.readdirSync(path.join(root, 'src')).filter((f) => /^content.*\.json$/.test(f)).sort()) {
  Object.assign(content, JSON.parse(fs.readFileSync(path.join(root, 'src', file), 'utf8')));
}
const byId = new Map(tree.map((n) => [n.id, n]));
const childrenOf = (id) => byId.get(id).children || [];
const depthOf = (n) => n.depth;
const pathOf = (id) => { const p = []; let n = byId.get(id); while (n) { p.unshift(n); n = n.parent == null ? null : byId.get(n.parent); } return p; };
const N = tree.length;
const divs = childrenOf(0);
const countAt = (fn) => tree.filter(fn).length;

const html = fs.readFileSync(path.join(root, 'index.html'));
const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const results = [];
const check = (name, cond, detail = '') => {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

const browser = await Browser.launch({ width: 1440, height: 900 });
const page = await browser.newPage({ width: 1440, height: 900, dsf: 1 });
await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
await page.goto(url, { settleMs: 1500 });
const compact = tree.map((n) => ({ id: n.id, n: n.name, p: n.parent, c: n.children, depth: n.depth }));
await page.eval(`(() => { window.__T = ${JSON.stringify(compact)}; window.__C = ${JSON.stringify(content)}; return true; })()`);

async function setView(w, h, mobile = false) {
  await page.setViewport({ width: w, height: h, dsf: 1, mobile });
  await sleep(550);
}
async function shot(name) {
  await page.screenshot({ path: path.join(shotsDir, name), format: 'jpeg', quality: 82 });
}
async function mouseClick(x, y) {
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(400);
}
async function pressEscape() {
  await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(350);
}
const state = () => page.eval(`(() => {
  const pop = document.getElementById('popover'), scrim = document.getElementById('popScrim');
  const rect = pop.hidden ? null : pop.getBoundingClientRect();
  const active = document.querySelector('#map .is-active');
  return {
    hidden: pop.hidden, isOpen: pop.classList.contains('is-open'), side: pop.dataset.side || '',
    title: (document.getElementById('popTitle') || {}).textContent || '',
    def: (document.querySelector('#popBody .definition') || {}).textContent || '',
    ex: (document.querySelector('#popBody .example-text') || {}).textContent || '',
    exLabel: (document.querySelector('#popBody .example-label') || {}).textContent || '',
    crumbs: [...document.querySelectorAll('#popBody .crumb')].map(b => b.textContent),
    rect: rect && { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height },
    vw: innerWidth, vh: innerHeight,
    activeId: active ? active.dataset.id : null,
    onPath: [...document.querySelectorAll('#map .is-on-path')].map(b => b.dataset.id),
    accentPaths: document.querySelectorAll('#mapLines path[stroke="#1b6c80"]').length,
    focus: document.activeElement ? (document.activeElement.id || document.activeElement.dataset.id || document.activeElement.tagName) : '',
    scrimHidden: scrim.hidden, sheetOpen: document.documentElement.classList.contains('sheet-open'),
    bodyOverflow: getComputedStyle(document.body).overflow,
  };
})()`);

/* ---------- 1. structure ---------- */
const base = await page.eval(`(() => {
  const T = window.__T, C = window.__C;
  const byId = new Map(T.map(n => [n.id, n]));
  const pathOf = id => { const p = []; let n = byId.get(id); while (n) { p.unshift(n); n = n.p == null ? null : byId.get(n.p); } return p; };
  const root = T[0];
  const buttons = [...document.querySelectorAll('#map button[data-id]')];
  const ids = buttons.map(b => Number(b.dataset.id));
  const idSet = new Set(ids);
  const missing = T.filter(n => !idSet.has(n.id)).map(n => n.id);
  const extra = ids.filter(id => !byId.has(id));
  const misplaced = [];
  for (const n of T) {
    const b = buttons.find(x => Number(x.dataset.id) === n.id);
    if (!b) continue;
    if (n.depth === 0) { if (!b.classList.contains('root-node')) misplaced.push([n.id, 'root']); }
    else if (n.depth === 1) { if (!b.classList.contains('lane-head') || !b.closest('.lane') || Number(b.closest('.lane').dataset.lane) !== n.id) misplaced.push([n.id, 'lane']); }
    else if (n.depth === 2) { if (!b.classList.contains('group-title') || !b.closest('.lane') || Number(b.closest('.lane').dataset.lane) !== n.p) misplaced.push([n.id, 'group']); }
    else {
      const lane = b.closest('.lane');
      const divId = pathOf(n.id)[1].id;
      if (!b.classList.contains('concept') || !lane || Number(lane.dataset.lane) !== divId) misplaced.push([n.id, 'lane-wrong']);
      if (n.depth >= 4) {
        const parentLi = b.closest('.node').parentElement.closest('.node');
        const pbtn = parentLi && parentLi.querySelector(':scope > .concept');
        if (!pbtn || Number(pbtn.dataset.id) !== n.p) misplaced.push([n.id, 'nesting']);
      }
    }
  }
  const depths = {}; for (const n of T) depths[n.depth] = (depths[n.depth] || 0) + 1;
  const lanes = document.querySelectorAll('.lane').length;
  const heads = document.querySelectorAll('.lane-head').length;
  const groups = document.querySelectorAll('.group-title').length;
  const concepts = document.querySelectorAll('.concept').length;
  const rootEl = document.querySelector('.root-node');
  const h1s = [...document.querySelectorAll('h1')];
  const svg = document.getElementById('mapLines');
  return {
    total: buttons.length, unique: idSet.size, missing, extra, misplaced,
    rootText: rootEl.textContent.trim(), rootName: root.n,
    chromeEls: document.querySelectorAll('header, nav, input, select, textarea, .topbar, .topbar-title, .titlebar').length,
    h1s: h1s.length, h1Hidden: h1s[0] && getComputedStyle(h1s[0]).clipPath !== 'none' && h1s[0].getBoundingClientRect().width <= 1,
    skip: !!document.querySelector('.skip-link'),
    fontLoaded: [...document.fonts].some(f => f.family.includes('IBM Plex Sans') && f.status === 'loaded'),
    overflow: document.documentElement.scrollWidth > innerWidth,
    layout: document.getElementById('map').dataset.layout,
    lanes, heads, groups, concepts, depths,
    rootTop: Math.round(rootEl.getBoundingClientRect().top),
    lineSvg: { kids: svg.querySelectorAll('path').length, w: svg.getAttribute('width') },
    laneNames: [...document.querySelectorAll('.lane-head .lane-name')].map(n => n.textContent),
    documentTitle: document.title,
    titleMatches: document.title.includes('${(project.brand || project.topic + ' Map').replace(/'/g, "\\'")}'),
  };
})()`);
const wantLanes = divs.length, wantGroups = countAt((n) => depthOf(n) === 2), wantConcepts = countAt((n) => depthOf(n) >= 3);
check('map renders every tree node as one button, none missing or extra', base.total === N && base.unique === N && base.missing.length === 0 && base.extra.length === 0, `${base.total} buttons for ${N} nodes`);
check('every button sits in the right place (root, lane, group, nested sub-section)', base.misplaced.length === 0, base.misplaced.slice(0, 5).map((m) => m.join(':')).join(' '));
check('lanes / groups / concepts match the tree', base.lanes === wantLanes && base.heads === wantLanes && base.groups === wantGroups && base.concepts === wantConcepts, `${base.lanes} lanes, ${base.groups} groups, ${base.concepts} concepts`);
check('root pill is labelled from the tree', base.rootText === base.rootName);
check('the page is just the map: no topbar, title, dek, tabs or search chrome', base.chromeEls === 0 && base.rootTop < 60 && base.titleMatches, `chrome=${base.chromeEls}, rootTop=${base.rootTop}px`);
check('one screen-reader h1 (hidden), skip link present', base.h1s === 1 && base.h1Hidden && base.skip);
check('IBM Plex Sans loaded', base.fontLoaded);
check('no horizontal overflow at 1440', !base.overflow);
check('wide layout: SVG connectors drawn', base.layout === 'wide' && base.lineSvg.kids > 0 && Number(base.lineSvg.w) > 1000, JSON.stringify(base.lineSvg));
check('lane order matches the tree', base.laneNames.join('|') === divs.map((id) => byId.get(id).name).join('|'));

/* ---------- 2. every node opens its own explainer + example ---------- */
const every = await page.eval(`(() => {
  const T = window.__T, C = window.__C;
  const byId = new Map(T.map(n => [n.id, n]));
  const pathOf = id => { const p = []; let n = byId.get(id); while (n) { p.unshift(n); n = n.p == null ? null : byId.get(n.p); } return p; };
  const bad = [];
  for (const n of T) {
    openNode(n.id);
    const title = (document.getElementById('popTitle') || {}).textContent || '';
    const def = (document.querySelector('#popBody .definition') || {}).textContent || '';
    const ex = (document.querySelector('#popBody .example-text') || {}).textContent || '';
    const label = (document.querySelector('#popBody .example-label') || {}).textContent || '';
    const crumbs = [...document.querySelectorAll('#popBody .crumb')].map(b => b.textContent);
    const wantCrumbs = pathOf(n.id).slice(0, -1).map(a => a.n);
    if (title !== n.n || def !== C[n.id].d || ex !== C[n.id].e || !label.includes('Example') || crumbs.join(' > ') !== wantCrumbs.join(' > ')) bad.push(n.id);
  }
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  return { bad, checked: T.length };
})()`);
check('opening any node shows its title, definition, Example label, example text and full breadcrumb', every.bad.length === 0, `${every.checked} nodes checked${every.bad.length ? ', bad: ' + every.bad.slice(0, 6).join(',') : ''}`);

/* ---------- 3. interaction path on a depth-3 concept ---------- */
const pick = (() => {
  const c3 = tree.find((n) => n.depth === 3);
  const c4 = tree.find((n) => n.depth === 4) || null;
  const c2 = tree.find((n) => n.depth === 2);
  const deep = tree.filter((n) => n.depth >= 4).sort((a, b) => b.depth - a.depth)[0] || tree[tree.length - 1];
  const lastDivId = divs[divs.length - 1];
  const lastInLastLane = tree.filter((n) => pathOf(n.id)[1] && pathOf(n.id)[1].id === lastDivId && n.depth >= 3).pop();
  return { c3, c4, c2, deep, lastDivId, lastInLastLane };
})();

const clickMap = async (id) => {
  await page.eval(`(() => { const b = document.querySelector('#map button[data-id="${id}"]'); b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
  await sleep(450);
};
await clickMap(pick.c3.id);
let s = await state();
check('clicking a concept opens the dialog with its exact explainer', !s.hidden && s.isOpen && s.title === pick.c3.name && s.def === content[pick.c3.id].d && s.ex === content[pick.c3.id].e && s.exLabel.includes('Example') && s.accentPaths >= 1, `title="${s.title}"`);
check('selection marks the concept active and ancestors on-path', s.activeId === String(pick.c3.id) && pathOf(pick.c3.id).slice(0, -1).every((a) => s.onPath.includes(String(a.id))) && s.accentPaths >= 1, `onPath=${s.onPath.join(',')}`);
check('popover shows the full breadcrumb', s.crumbs.join(' > ') === pathOf(pick.c3.id).slice(0, -1).map((a) => a.name).join(' > '), s.crumbs.join(' > '));
check('popover sits inside the desktop viewport', s.rect && s.rect.left >= 11 && s.rect.right <= s.vw - 11 && s.rect.top >= 11 && s.rect.bottom <= s.vh - 11, s.rect ? `${Math.round(s.rect.left)},${Math.round(s.rect.top)} ${Math.round(s.rect.width)}x${Math.round(s.rect.height)}` : '');
check('popover body takes focus', s.focus === 'popBody', s.focus);
await pressEscape();

/* scroll-follow: open a concept near the top, scroll the page 60px, popover must track the anchor */
await page.eval(`window.scrollTo(0, 0); true`);
await sleep(300);
await page.eval(`document.querySelector('#map button[data-id="${pick.c3.id}"]').click(); true`);
await sleep(450);
s = await state();
if (await page.eval(`document.documentElement.scrollHeight - innerHeight >= 60`)) {
  const before = s.rect;
  await page.eval(`window.scrollBy(0, 60); true`);
  await sleep(350);
  s = await state();
  check('popover follows the page while scrolling', s.rect && before && Math.abs((before.top - s.rect.top) - 60) <= 4, before && s.rect ? `${Math.round(before.top)} -> ${Math.round(s.rect.top)}` : '');
  await pressEscape();
} else {
  console.log('SKIP  popover scroll-follow (the whole map fits the viewport at 1440)');
}

if (pick.c4) {
  const c4 = pick.c4, p4 = byId.get(c4.parent);
  await clickMap(c4.id);
  s = await state();
  const guide = await page.eval(`(() => { const b = document.querySelector('#map button[data-id="${p4.id}"]'); const subs = b && b.closest('.node').querySelector(':scope > .subs'); return subs ? getComputedStyle(subs).borderLeftColor : ''; })()`);
  check('a nested sub-concept opens its own explainer and breadcrumb', s.title === c4.name && s.activeId === String(c4.id) && s.crumbs.join(' > ') === pathOf(c4.id).slice(0, -1).map((a) => a.name).join(' > '), s.title);
  check('its parent is marked on the path, sub-section guide tinted', s.onPath.includes(String(p4.id)) && guide === 'rgb(139, 182, 192)', `guide=${guide}`);

  const crumbIdx = s.crumbs.length - 2;
  const wantParent = crumbIdx >= 0 ? pathOf(c4.id)[crumbIdx] : pathOf(c4.id)[0];
  if (crumbIdx >= 0) {
    await page.eval(`(() => { document.querySelectorAll('#popBody .crumb')[${crumbIdx}].click(); return true; })()`);
    await sleep(350);
    s = await state();
    check('clicking a breadcrumb navigates to that ancestor', s.title === wantParent.name && s.activeId === String(wantParent.id), s.title);
  }
  await pressEscape();
  s = await state();
  const focusAfterEsc = await page.eval(`(() => { const a = document.activeElement; return a && a.dataset ? a.dataset.id : ''; })()`);
  check('Escape closes the popover, clears selection and restores focus to the trigger', s.hidden && !s.isOpen && s.activeId === null && s.accentPaths === 0 && String(focusAfterEsc) === String(wantParent.id), `focus=${focusAfterEsc}, want ${wantParent.id}`);
} else {
  console.log('SKIP  no depth-4 node in this tree, nested sub-section checks skipped');
  await pressEscape();
}

await clickMap(pick.c3.id);
await mouseClick(4, 4);
s = await state();
check('clicking outside closes the popover', s.hidden && s.activeId === null, `hidden=${s.hidden}`);

await clickMap(pick.lastInLastLane.id);
s = await state();
check('right-edge concept popover clamps inside the viewport', s.rect && s.rect.left >= 11 && s.rect.right <= s.vw - 11 && s.rect.top >= 11 && s.rect.bottom <= s.vh - 11, s.rect ? `right=${Math.round(s.rect.right)} of ${s.vw}` : '');
await pressEscape();

await clickMap(pick.lastDivId);
s = await state();
check('division header opens the division explainer', s.title === byId.get(pick.lastDivId).name && s.def === content[pick.lastDivId].d && s.activeId === String(pick.lastDivId) && s.onPath.includes('0'), s.title);
await pressEscape();
const focusBackHead = await page.eval(`(() => { const a = document.activeElement; return a && a.dataset ? a.dataset.id : ''; })()`);
check('Escape after a division restores focus to its lane header', String(focusBackHead) === String(pick.lastDivId));

await page.eval(`document.querySelector('.root-node').click(); true`);
await sleep(350);
s = await state();
check('root pill opens the root explainer with no breadcrumb', s.title === byId.get(0).name && s.def === content[0].d && s.crumbs.length === 0, s.title);
await pressEscape();

/* ---------- 4. phone bottom sheet ---------- */
await setView(390, 844, true);
await page.eval(`(() => { const b = document.querySelector('#map .lane-head'); b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
await sleep(450);
s = await state();
check('phone: explainer is a bottom sheet with scrim and scroll lock', s.side === 'sheet' && !s.scrimHidden && s.isOpen && s.sheetOpen && s.bodyOverflow === 'hidden', `side=${s.side}`);
check('phone sheet stays inside the viewport', s.rect && s.rect.left >= 7 && s.rect.right <= s.vw - 7 && s.rect.top >= 0 && s.rect.bottom <= s.vh - 7, s.rect ? `${Math.round(s.rect.left)}..${Math.round(s.rect.right)} x ${Math.round(s.rect.top)}..${Math.round(s.rect.bottom)} of ${s.vw}x${s.vh}` : '');
const closeSize = await page.eval(`(() => { const r = document.querySelector('[data-close]').getBoundingClientRect(); return Math.round(Math.min(r.width, r.height)); })()`);
check('phone close button is at least 40px', closeSize >= 39, `${closeSize}px`);
const overflowSheet = await page.eval(`document.documentElement.scrollWidth > innerWidth`);
check('no horizontal overflow with the sheet open on phone', !overflowSheet);
await page.eval(`(() => { const c = document.querySelector('#popBody .crumb'); if (c) c.click(); return true; })()`);
await sleep(350);
s = await state();
check('phone: breadcrumb navigates inside the sheet', s.title === byId.get(0).name && s.crumbs.length === 0, s.title);
await page.eval(`document.querySelector('[data-close]').click(); true`);
await sleep(400);
s = await state();
check('phone close button dismisses the sheet and unlocks scroll', s.hidden && s.scrimHidden && !s.sheetOpen && s.bodyOverflow !== 'hidden');
const focusBack = await page.eval(`(() => { const a = document.activeElement; return a && a.dataset ? a.dataset.id : ''; })()`);
check('phone close returns focus to the anchor', String(focusBack) === '0', `focus=${focusBack}`);

await page.eval(`(() => { const b = document.querySelector('#map button[data-id="${pick.deep.id}"]'); b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
await sleep(450);
s = await state();
check('phone: deep concept opens in the sheet with all ancestors', s.title === pick.deep.name && s.side === 'sheet' && s.crumbs.join(' > ') === pathOf(pick.deep.id).slice(0, -1).map((a) => a.name).join(' > ') && s.rect && s.rect.top >= 0 && s.rect.bottom <= s.vh - 7, `${s.title} (${s.crumbs.length} crumbs)`);
await page.eval(`document.getElementById('popScrim').click(); true`);
await sleep(350);
s = await state();
check('phone: tapping the scrim dismisses the sheet', s.hidden && s.scrimHidden, `hidden=${s.hidden}`);

await page.eval(`(() => { const b = document.querySelector('#map .lane-head'); b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
await sleep(350);
await setView(1280, 800, false);
await page.eval(`window.scrollTo(0, 0); true`);
await sleep(300);
s = await state();
check('resizing from phone to desktop re-anchors the open popover', s.side !== 'sheet' && s.side !== '' && s.isOpen && s.scrimHidden, `side=${s.side}`);
await setView(390, 844, true);
await sleep(300);
s = await state();
check('resizing back to phone restores the bottom sheet', s.side === 'sheet' && !s.scrimHidden, `side=${s.side}`);
await page.eval(`document.getElementById('popScrim').click(); true`);
await sleep(300);

/* ---------- 5. responsive layout matrix ---------- */
const matrix = [[1920, 1080, 'wide'], [1440, 900, 'wide'], [1366, 900, 'wide'], [1280, 800, 'two'], [1024, 768, 'two'], [900, 900, 'two'], [768, 1024, 'two'], [720, 900, 'one'], [600, 900, 'one'], [520, 900, 'one'], [390, 844, 'one'], [320, 568, 'one']];
for (const [w, h, expect] of matrix) {
  await setView(w, h, w < 700);
  const r = await page.eval(`(() => {
    const m = document.getElementById('map'), svg = document.getElementById('mapLines');
    const lanes = [...document.querySelectorAll('.lane')].filter(l => l.getBoundingClientRect().width > 0);
    const lefts = new Set(lanes.map(l => Math.round(l.getBoundingClientRect().left)));
    const tops = new Set(lanes.map(l => Math.round(l.getBoundingClientRect().top)));
    return { layout: m.dataset.layout, overflow: document.documentElement.scrollWidth > innerWidth, svgDisplay: getComputedStyle(svg).display, svgKids: svg.querySelectorAll('path').length, cols: lefts.size, rows: tops.size };
  })()`);
  const wideOk = expect !== 'wide' || (r.svgDisplay !== 'none' && r.svgKids > 0 && r.cols === wantLanes && r.rows === 1);
  const twoOk = expect !== 'two' || (r.cols === 2 && r.rows === Math.ceil(wantLanes / 2));
  check(`${w}px: "${expect}" layout, no overflow${expect === 'wide' ? ', connectors drawn' : ''}`, r.layout === expect && !r.overflow && wideOk && twoOk, `${r.layout} cols=${r.cols} rows=${r.rows}${expect === 'wide' ? ` paths=${r.svgKids}` : ''}`);
}

/* ---------- 6. screenshots ---------- */
if (TAKE_SHOTS) {
  await setView(1440, 900, false);
  await page.eval(`window.scrollTo(0, 0); true`);
  await sleep(300);
  await shot('map-1440.jpg');
  await page.eval(`document.querySelector('.root-node').click(); true`);
  await sleep(400);
  await shot('map-1440-root.jpg');
  await pressEscape();
  await clickMap(pick.c3.id);
  await shot('map-1440-concept.jpg');
  await pressEscape();
  await setView(768, 1024, false);
  await shot('map-768.jpg');
  await setView(390, 844, true);
  await page.eval(`window.scrollTo(0, 0); true`);
  await sleep(300);
  await shot('map-390.jpg');
  await page.eval(`(() => { const b = document.querySelector('#map .lane-head'); b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
  await sleep(450);
  await shot('map-390-sheet.jpg');
  await page.eval(`document.getElementById('popScrim').click(); true`);
}

console.log('\nCONSOLE ERRORS:', page.consoleErrors.length ? page.consoleErrors : 'none');
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? ' — FAILED: ' + failed.map((f) => f.name).join('; ') : ''}`);
fs.writeFileSync(path.join(shotsDir, 'report.json'), JSON.stringify({ base, results, consoleErrors: page.consoleErrors }, null, 2));
await browser.close();
server.close();
process.exit(failed.length || page.consoleErrors.length ? 1 : 0);
