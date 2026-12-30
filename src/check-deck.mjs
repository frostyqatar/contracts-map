// Verification pass for slides.html (the scroll-through study deck), via headless Chrome/CDP.
// Usage: node src/check-deck.mjs [--shots]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { Browser, sleep } = await import(pathToFileURL('C:/Users/provo/.config/opencode/skills/taste-skill/scripts/lib/cdp.mjs').href);
const shotsDir = path.join(root, '.taste-skill', 'deck-shots');
fs.mkdirSync(shotsDir, { recursive: true });
const TAKE_SHOTS = process.argv.includes('--shots');

const tree = JSON.parse(fs.readFileSync(path.join(root, 'src/tree.json'), 'utf8'));
const content = {};
for (const file of fs.readdirSync(path.join(root, 'src')).filter((f) => /^content.*\.json$/.test(f)).sort()) {
  Object.assign(content, JSON.parse(fs.readFileSync(path.join(root, 'src', file), 'utf8')));
}
const byId = new Map(tree.map((n) => [n.id, n]));
const childrenOf = (id) => byId.get(id).children || [];
const pathOf = (id) => { const p = []; let n = byId.get(id); while (n) { p.unshift(n); n = n.parent == null ? null : byId.get(n.parent); } return p; };
const order = [];
(function walk(id) { order.push(id); for (const k of childrenOf(id)) walk(k); })(0);
const N = order.length;
const divisions = childrenOf(0);
const D = divisions.length;
const compact = tree.map((n) => ({ id: n.id, n: n.name, p: n.parent, c: n.children, depth: n.depth }));

const html = fs.readFileSync(path.join(root, 'slides.html'));
const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const results = [];
const check = (name, cond, detail = '') => {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

const browser = await Browser.launch({ width: 390, height: 844 });
const page = await browser.newPage({ width: 390, height: 844, dsf: 1, mobile: true });
await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
await page.goto(url, { settleMs: 1800 });
await page.eval(`(() => { window.__T = ${JSON.stringify(compact)}; window.__C = ${JSON.stringify(content)}; return true; })()`);

async function setView(w, h, mobile) {
  await page.setViewport({ width: w, height: h, dsf: 1, mobile: !!mobile });
  await page.eval(`window.scrollTo({ top: 0, behavior: 'instant' })`);
  await sleep(550);
}
async function goSlide(id) {
  await page.eval(`(() => { const el = document.querySelector('#s-${id}'); window.scrollTo({ top: el.offsetTop, behavior: 'instant' }); })()`);
  await sleep(450);
}
async function shot(name) {
  await page.screenshot({ path: path.join(shotsDir, name), format: 'jpeg', quality: 82 });
}

/* ---------- 1. structure ---------- */
const base = await page.eval(`(() => {
  const T = window.__T, C = window.__C;
  const byId = new Map(T.map(n => [n.id, n]));
  const pathOf = id => { const p = []; let n = byId.get(id); while (n) { p.unshift(n); n = n.p == null ? null : byId.get(n.p); } return p; };
  const slides = [...document.querySelectorAll('.slide')];
  const ids = slides.map(s => Number(s.id.slice(2)));
  const bad = [];
  const graphs = [];
  slides.forEach((s, i) => {
    const id = ids[i], n = byId.get(id);
    const title = (s.querySelector('.title') || {}).textContent || '';
    const def = (s.querySelector('.def') || {}).textContent || '';
    const ex = (s.querySelector('.ex-text') || {}).textContent || '';
    const label = ((s.querySelector('.ex-label') || {}).textContent || '').trim();
    const g = s.querySelector('.graph');
    const gi = g ? {
      present: true, role: g.getAttribute('role'), label: g.getAttribute('aria-label') || '',
      nodes: [...g.querySelectorAll('.g-node')].map(x => x.textContent.trim()),
      here: ((g.querySelector('.g-here') || {}).textContent || '').trim(),
      steps: g.querySelectorAll('.g-step').length, links: g.querySelectorAll('.g-link').length,
      interactive: g.querySelectorAll('button,a,[tabindex],input,select,textarea,[role="button"],[role="link"]').length,
      pointer: getComputedStyle(g).pointerEvents, cursor: getComputedStyle(g).cursor,
    } : { present: false };
    graphs.push(gi);
    const wantPath = n ? pathOf(id).slice(1).map(a => a.n) : [];
    const pathOk = n && n.depth <= 1
      ? !gi.present
      : gi.present && gi.nodes.length === wantPath.length && gi.nodes.join('|') === wantPath.join('|')
        && gi.here === wantPath[wantPath.length - 1] && gi.steps === wantPath.length - 1 && gi.links === wantPath.length - 1
        && gi.nodes[0] === wantPath[0];
    if (!n || title !== n.n || def !== C[id].d || ex !== C[id].e || label !== 'Example' || !pathOk) bad.push(i + 1);
  });
  const crumbs = slides.filter(s => s.querySelector('.crumb')).length;
  const counts = slides.map(s => s.querySelector('.count').textContent.replace(/\\s+/g, ' ').trim());
  const cls = document.documentElement;
  const fonts = ['IBM Plex Sans', 'Source Serif 4'].map(f => ({ f, ok: [...document.fonts].some(x => x.family.includes(f) && x.status === 'loaded') }));
  const first = slides[0];
  return {
    total: slides.length, ids, bad, graphs, crumbs,
    countsOk: counts.every((c, i) => c === String(i + 1).padStart(3, '0') + ' / ' + slides.length),
    bars: slides.map(s => s.querySelectorAll('.chapters i').length),
    onBars: slides.map(s => s.querySelectorAll('.chapters i.on').length),
    fonts,
    titleFont: getComputedStyle(slides[Math.min(3, slides.length - 1)].querySelector('.title')).fontFamily,
    defFont: getComputedStyle(slides[Math.min(3, slides.length - 1)].querySelector('.def')).fontFamily,
    exStyle: getComputedStyle(slides[Math.min(3, slides.length - 1)].querySelector('.ex-text')).fontStyle,
    topFont: getComputedStyle(first.querySelector('.top')).fontFamily,
    snap: getComputedStyle(cls).scrollSnapType, scrollBehavior: getComputedStyle(cls).scrollBehavior,
    overflowX: document.documentElement.scrollWidth > innerWidth,
    brand: (first.querySelector('.where') || {}).textContent || '',
  };
})()`);
check('every tree node appears once, in depth-first tree order', base.total === N && base.ids.join(',') === order.join(','), `${base.total} slides / ${N} nodes`);
check('every slide has the node name, definition, Example label, example text and location graph', base.bad.length === 0, `${N - base.bad.length} / ${N} match${base.bad.length ? '; bad slides: ' + base.bad.slice(0, 8).join(',') : ''}`);
{
  const graphIdx = order.map((id, i) => ({ id, i, depth: byId.get(id).depth })).filter((x) => x.depth >= 2);
  const graphCount = base.graphs.filter((g) => g.present).length;
  const ariaBad = graphIdx.filter(({ id, i }) => {
    const g = base.graphs[i]; const want = pathOf(id).slice(1).map((a) => a.name);
    // Compare the whole label, not substrings: a node name can share a prefix with its ancestor.
    return !(g.present && g.role === 'img' && g.label === 'Path: ' + want.join(', then '));
  });
  const interactBad = graphIdx.filter(({ i }) => {
    const g = base.graphs[i];
    return !g.present || g.interactive !== 0 || g.pointer !== 'none' || g.cursor === 'pointer';
  });
  check('location graph: main node → sub-nodes → current node on every section/concept slide, non-interactive and labelled',
    base.crumbs === 0 && graphCount === graphIdx.length && ariaBad.length === 0 && interactBad.length === 0,
    `${graphCount} / ${graphIdx.length} graphs; aria ${graphIdx.length - ariaBad.length}/${graphIdx.length}; non-interactive ${graphIdx.length - interactBad.length}/${graphIdx.length}; old crumbs=${base.crumbs}`);
  const longest = base.graphs.filter((g) => g.present).sort((a, b) => b.nodes.length - a.nodes.length)[0];
  if (longest && longest.nodes.length > 2) check('location graph shows one node per level, up to the deepest path', longest.nodes.length === Math.max(...graphIdx.map(({ id }) => pathOf(id).length - 1)), `${longest.nodes.length} nodes: ${longest.nodes.join(' > ')}`);
}
check('every slide is numbered 001..N / N', base.countsOk, `001..${String(N).padStart(3, '0')} / ${N}`);
const wantOnBars = order.map((id) => (id === 0 ? 0 : 1));
check(`chapter bars: ${D} per slide, none lit on the cover and one lit on every other slide`, base.bars.every((b) => b === D) && base.onBars.every((b, i) => b === wantOnBars[i]), `${D} bars`);
const activeDivOk = await page.eval(`(() => {
  const T = window.__T, byId = new Map(T.map(n => [n.id, n]));
  const divs = byId.get(0).c;
  const pathOf = id => { const p = []; let n = byId.get(id); while (n) { p.unshift(n); n = n.p == null ? null : byId.get(n.p); } return p; };
  return [...document.querySelectorAll('.slide')].every(s => {
    const id = Number(s.id.slice(2)); const on = s.querySelector('.chapters i.on');
    if (id === 0) return !on;
    const div = pathOf(id)[1]; return on && [...s.querySelectorAll('.chapters i')].indexOf(on) === divs.indexOf(div.id);
  });
})()`);
check('the lit chapter bar matches the slide division', activeDivOk);
check('fonts: IBM Plex Sans UI + Source Serif 4 titles/definitions, italic examples', base.fonts.every((f) => f.ok) && base.titleFont.includes('Source Serif 4') && base.defFont.includes('Source Serif 4') && base.topFont.includes('IBM Plex Sans') && base.exStyle === 'italic', JSON.stringify(base.fonts));
check('scroll-snap y mandatory + smooth scrolling active', base.snap.includes('y') && base.snap.includes('mandatory') && base.scrollBehavior === 'smooth', `${base.snap} / ${base.scrollBehavior}`);
check('no horizontal overflow on phone', !base.overflowX);

/* ---------- 2. fit on phone / tablet / desktop ---------- */
for (const [w, h, mob] of [[390, 844, true], [360, 740, true], [320, 568, true], [768, 1024, false]]) {
  await setView(w, h, mob);
  const fit = await page.eval(`(() => {
    const bad = [], split = [];
    [...document.querySelectorAll('.slide')].forEach((s, i) => {
      const t = s.querySelector('.title');
      const over = s.scrollHeight - s.clientHeight;
      const tall = Math.round(s.getBoundingClientRect().height) - innerHeight;
      if (over > 1 || tall > 1) bad.push({ i: i + 1, name: t.textContent, over, tall });
      const node = t.firstChild;
      if (node && node.nodeType === 3) {
        const re = /\\S+/g; let m;
        while ((m = re.exec(t.textContent))) {
          if (m[0].includes('-')) continue; // breaking after an existing hyphen is fine
          const r = document.createRange(); r.setStart(node, m.index); r.setEnd(node, m.index + m[0].length);
          if (r.getClientRects().length > 1) split.push({ i: i + 1, word: m[0], title: t.textContent });
        }
      }
    });
    return { badCount: bad.length, worst: bad.sort((a, b) => Math.max(b.over, b.tall) - Math.max(a.over, a.tall)).slice(0, 4), splitCount: split.length, split: split.slice(0, 4), overX: document.documentElement.scrollWidth > innerWidth };
  })()`);
  check(`${w}x${h}: every slide fits the screen with nothing clipped`, fit.badCount === 0 && !fit.overX, fit.badCount ? JSON.stringify(fit.worst) : 'all fit');
  check(`${w}x${h}: no title word is broken across lines`, fit.splitCount === 0, fit.splitCount ? JSON.stringify(fit.split) : 'no split words');
}
for (const [w, h] of [[1440, 900], [1280, 800], [1024, 768], [1920, 1080]]) {
  await setView(w, h, false);
  const fit = await page.eval(`(() => {
    const bad = [];
    const slides = [...document.querySelectorAll('.slide')];
    slides.forEach((s, i) => { const over = s.scrollHeight - s.clientHeight; const tall = Math.round(s.getBoundingClientRect().height) - innerHeight; if (over > 1 || tall > 1) bad.push({ i: i + 1, name: s.querySelector('.title').textContent, over, tall }); });
    const cols = getComputedStyle(slides[Math.min(15, slides.length - 1)].querySelector('.body')).gridTemplateColumns.split(' ').length;
    return { badCount: bad.length, worst: bad.sort((a, b) => Math.max(b.over, b.tall) - Math.max(a.over, a.tall)).slice(0, 3), cols, overX: document.documentElement.scrollWidth > innerWidth };
  })()`);
  check(`${w}x${h}: two-column desktop slides fit, no overflow`, fit.badCount === 0 && !fit.overX && fit.cols === 2, `${fit.badCount ? JSON.stringify(fit.worst) : 'all fit'}; cols=${fit.cols}`);
}

/* ---------- 3. scroll, snap, progress, keyboard ---------- */
await setView(390, 844, true);
const st0 = await page.eval(`({ y: Math.round(scrollY), bar: document.getElementById('bar').style.transform, color: document.getElementById('bar').style.backgroundColor })`);

/* Wait until a smooth scroll animation stops (or maxMs passes). */
async function settle(maxMs = 6000) {
  let last = -1, stable = 0;
  for (let t = 0; t < maxMs; t += 150) {
    await sleep(150);
    const y = await page.eval(`Math.round(scrollY)`);
    if (y === last) { stable += 150; if (stable >= 300) return y; } else { stable = 0; last = y; }
  }
  return last;
}
const key = async (k, code, vk) => {
  await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await settle();
};
await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 195, y: 420, deltaX: 0, deltaY: 700 });
await settle();
const st1 = await page.eval(`({ y: Math.round(scrollY), top2: document.querySelectorAll('.slide')[1].offsetTop, bar: document.getElementById('bar').style.transform, color: document.getElementById('bar').style.backgroundColor })`);
check('one downward wheel lands exactly on slide 2', Math.abs(st1.y - st1.top2) <= 2, `y ${st0.y} -> ${st1.y} (slide 2 top ${st1.top2})`);
check('progress bar advances and switches to the new chapter colour', st0.bar.includes('scaleX(0)') && !st1.bar.includes('scaleX(0)') && st1.color !== st0.color, `${st0.color} -> ${st1.color}`);

await key('ArrowDown', 'ArrowDown', 40);
let st = await page.eval(`({ y: Math.round(scrollY), top3: document.querySelectorAll('.slide')[2].offsetTop })`);
check('ArrowDown moves to slide 3', Math.abs(st.y - st.top3) <= 2, `y=${st.y}`);
await key('End', 'End', 35);
st = await page.eval(`(() => { const s = [...document.querySelectorAll('.slide')].pop(); return { y: Math.round(scrollY), top: s.offsetTop, title: s.querySelector('.title').textContent, bar: document.getElementById('bar').style.transform }; })()`);
check(`End jumps to slide ${N} (last)`, Math.abs(st.y - st.top) <= 2 && st.title === byId.get(order[N - 1]).name, `${st.title} @${st.y} bar=${st.bar}`);
await key('Home', 'Home', 36);
st = await page.eval(`({ y: Math.round(scrollY) })`);
check('Home returns to the cover', st.y <= 2, `y=${st.y}`);

/* ---------- 4. screenshots ---------- */
if (TAKE_SHOTS) {
  const divNode = (i) => byId.get(divisions[Math.min(i, D - 1)]);
  const group = tree.find((n) => n.depth === 2) || tree[1];
  const concept = tree.find((n) => n.depth === 3) || group;
  const deep = tree.filter((n) => n.depth >= 4).sort((a, b) => b.depth - a.depth || a.id - b.id)[0] || concept;
  const longTitle = tree.slice().sort((a, b) => b.name.length - a.name.length)[0];
  const last = tree[tree.length - 1];
  const picks = [
    ['m-01-cover.jpg', 0], ['m-02-division.jpg', divNode(0).id], ['m-03-section.jpg', group.id], ['m-04-concept.jpg', concept.id],
    ['m-05-deep.jpg', deep.id], ['m-06-last-division.jpg', divNode(D - 1).id], ['m-07-long-title.jpg', longTitle.id], ['m-08-last.jpg', last.id],
  ];
  await setView(390, 844, true);
  for (const [name, id] of picks) { await goSlide(id); await shot(name); }
  await setView(360, 640, true);
  await goSlide(deep.id); await shot('m-small-deep.jpg');
  await setView(1440, 900, false);
  for (const [name, id] of [['d-01-cover.jpg', 0], ['d-02-division.jpg', divNode(0).id], ['d-03-section.jpg', group.id], ['d-04-concept.jpg', concept.id], ['d-05-deep.jpg', deep.id], ['d-06-long-title.jpg', longTitle.id], ['d-07-last-division.jpg', divNode(D - 1).id]]) {
    await goSlide(id); await shot(name);
  }
}

/* ---------- 5. print layout: one 9:16 slide per page ---------- */
await page.send('Emulation.setEmulatedMedia', { media: 'print' });
await page.setViewport({ width: 540, height: 960, dsf: 1, mobile: false });
await sleep(600);
const pfit = await page.eval(`(() => {
  const slides = [...document.querySelectorAll('.slide')];
  const bad = [];
  slides.forEach((s, i) => { const over = s.scrollHeight - s.clientHeight; if (over > 1) bad.push({ i: i + 1, name: s.querySelector('.title').textContent, over, h: s.scrollHeight }); });
  const s = slides[Math.min(3, slides.length - 1)];
  return { badCount: bad.length, worst: bad.sort((a, b) => b.over - a.over).slice(0, 5), h: s.getBoundingClientRect().height, w: s.getBoundingClientRect().width, title: getComputedStyle(s.querySelector('.title')).fontSize, def: getComputedStyle(s.querySelector('.def')).fontSize };
})()`);
check('print layout: 540x960 pages, every slide fits one page', pfit.badCount === 0 && Math.round(pfit.h) === 960 && Math.round(pfit.w) === 540, pfit.badCount ? JSON.stringify(pfit.worst) : `h=${pfit.h} w=${pfit.w} title=${pfit.title} def=${pfit.def}`);
if (TAKE_SHOTS) {
  const shots = [[0, 'p-01-cover.jpg'], [1, 'p-02-slide.jpg'], [Math.min(3, N - 1), 'p-03-slide.jpg'], [N - 1, 'p-04-last.jpg']];
  for (const [idx, name] of shots) {
    const id = order[idx];
    await page.eval(`(() => { const el = document.querySelector('#s-${id}'); window.scrollTo({ top: el.offsetTop, behavior: 'instant' }); })()`);
    await sleep(300);
    await page.screenshot({ path: path.join(shotsDir, name), format: 'jpeg', quality: 84 });
  }
}
await page.send('Emulation.setEmulatedMedia', { media: '' });

console.log('\nCONSOLE ERRORS:', page.consoleErrors.length ? page.consoleErrors : 'none');
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? ' — FAILED: ' + failed.map((f) => f.name).join('; ') : ''}`);
fs.writeFileSync(path.join(shotsDir, 'report.json'), JSON.stringify({ base: { ...base, ids: undefined }, pfit, results, consoleErrors: page.consoleErrors }, null, 2));
await browser.close();
server.close();
process.exit(failed.length || page.consoleErrors.length ? 1 : 0);
