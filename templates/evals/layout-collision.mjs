/**
 * 布局碰撞 / 横向溢出 / 运行时错误（模板，实验性）
 *
 * 这是 V8「文字压字」问题的通用版：把 `~/.dsh/tmp/mapcheck` 里
 * 一次性脚本的核心判定搬成可复用评价。与 audit4 的差异写在 DEVELOPMENT.md。
 *
 * 环境变量：
 *   SELFGRAFT_TARGET    html 文件路径（file:// 打开）
 *   SELFGRAFT_BASE      或 http(s) 地址，二者必给其一
 *   SELFGRAFT_WIDTHS    逗号分隔，默认 390,768,1440
 *   SELFGRAFT_HEIGHT    默认 900
 *   SELFGRAFT_OVERLAP   重叠阈值（占较小矩形面积），默认 0.3
 *   SELFGRAFT_PLAYWRIGHT playwright-core 的绝对目录（可选）
 *   SELFGRAFT_CHROME    Chrome 可执行文件（可选）
 *   SELFGRAFT_INCLUDE_SVG 设为 1 时连 SVG 文字一并检测（默认跳过 text/textPath）
 *
 * exit: 0 pass / 1 fail / 2 环境错误（没 playwright / 没 Chrome / 没入口）
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const out = process.env.SELFGRAFT_OUT;
const target = process.env.SELFGRAFT_TARGET || '';
const base = process.env.SELFGRAFT_BASE || '';
const widths = (process.env.SELFGRAFT_WIDTHS || '390,768,1440').split(',').map(Number).filter((n) => n > 0);
const height = Number(process.env.SELFGRAFT_HEIGHT || 900);
const minOverlap = Number(process.env.SELFGRAFT_OVERLAP || 0.3);

if (!out) { console.error('缺少 SELFGRAFT_OUT'); process.exit(2); }
if (!base && !target) { console.error('既没有 SELFGRAFT_TARGET 也没有 SELFGRAFT_BASE'); process.exit(2); }
if (!base && !fs.existsSync(target)) { console.error(`入口文件不存在：${target}`); process.exit(2); }

const require = createRequire(import.meta.url);
let chromium = null;
const pwCandidates = [
  'playwright-core',
  'playwright',
  process.env.SELFGRAFT_PLAYWRIGHT,
  path.join(process.env.USERPROFILE || '', '.dsh', 'tmp', 'mapcheck', 'node_modules', 'playwright-core'),
].filter(Boolean);
for (const c of pwCandidates) {
  try { chromium = require(c).chromium; break; } catch { /* 换下一个 */ }
}
if (!chromium) {
  console.error('找不到 playwright-core。安装：npm i -D playwright-core；或设 SELFGRAFT_PLAYWRIGHT=<目录>');
  process.exit(2);
}

const chrome = [
  process.env.SELFGRAFT_CHROME,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean).find((p) => fs.existsSync(p));
if (!chrome) { console.error('找不到 Chrome/Edge；设 SELFGRAFT_CHROME=<exe>'); process.exit(2); }

const url = base || pathToFileURL(target).href;
const artifactDir = path.join(path.dirname(out), 'artifacts');
fs.mkdirSync(artifactDir, { recursive: true });

/** 在页面里量：文字碰撞 + 横向溢出 */
function measure(overlapThreshold) {
  const style = document.createElement('style');
  style.textContent = '*,*::before,*::after{content-visibility:visible!important}';
  document.head.appendChild(style);
  void document.body.offsetHeight;

  // 文字被祖先的 overflow 裁掉时，getClientRects 给的是**未裁**的矩形，
  // 会跟邻居假性重叠（省略号、跑马灯、滚动容器都中招）。所以先按祖先裁剪。
  function clipByAncestors(r, el) {
    let left = r.left, top = r.top, right = r.right, bottom = r.bottom;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      const clipsX = cs.overflowX && cs.overflowX !== 'visible';
      const clipsY = cs.overflowY && cs.overflowY !== 'visible';
      if (!clipsX && !clipsY) continue;
      const box = n.getBoundingClientRect();
      if (clipsX) { left = Math.max(left, box.left); right = Math.min(right, box.right); }
      if (clipsY) { top = Math.max(top, box.top); bottom = Math.min(bottom, box.bottom); }
      if (right - left <= 1 || bottom - top <= 1) return null;
    }
    return { x: left, y: top, w: right - left, h: bottom - top };
  }

  // 旋转/斜切过的文字，轴对齐矩形必然比字形大，跟邻居的"重叠"没有意义。
  function rotationOf(el) {
    let deg = 0;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const t = getComputedStyle(n).transform;
      if (!t || t === 'none') continue;
      const m = t.match(/^matrix3?d?\(([^)]+)\)$/);
      if (!m) continue;
      const v = m[1].split(',').map(Number);
      deg += Math.atan2(v[1], v[0]) * 180 / Math.PI;
    }
    return deg;
  }

  // SVG 文字（尤其 textPath）常把多语/比例刻意叠在同一弧上；默认跳过，除非显式打开。
  const includeSvg = String(window.__SELFGRAFT_INCLUDE_SVG || '') === '1';

  const rects = [];
  let selfPairs = 0;
  let skippedRotated = 0;
  let skippedClipped = 0;
  let skippedSvg = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const text = node.nodeValue;
    if (!text || !text.trim()) continue;
    const p = node.parentElement;
    if (p && /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE)$/.test(p.tagName)) continue;
    if (!includeSvg && p && p.closest && p.closest('svg')) { skippedSvg += 1; continue; }
    // 装饰层：aria-hidden 或纯展示叠字（pointer-events:none 的绝对/固定定位）
    if (p && p.closest && p.closest('[aria-hidden="true"]')) { skippedClipped += 1; continue; }
    const cs = p ? getComputedStyle(p) : null;
    if (cs && (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0)) continue;
    if (cs && cs.pointerEvents === 'none' && (cs.position === 'absolute' || cs.position === 'fixed')) {
      skippedClipped += 1;
      continue;
    }
    if (p && Math.abs(rotationOf(p)) > 0.5) { skippedRotated += 1; continue; }
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      if (r.width <= 1 || r.height <= 1) continue;
      const clipped = p ? clipByAncestors(r, p) : null;
      if (!clipped) { skippedClipped += 1; continue; }
      rects.push({ ...clipped, t: text.trim().slice(0, 20) });
    }
  }

  rects.sort((a, b) => a.y - b.y);
  const samples = [];
  let collisions = 0;
  for (let i = 0; i < rects.length; i++) {
    const A = rects[i];
    for (let j = i + 1; j < rects.length; j++) {
      const B = rects[j];
      if (B.y >= A.y + A.h) break;
      if (B.x >= A.x + A.w || A.x >= B.x + B.w) continue;
      const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
      const oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
      if (ox <= 0 || oy <= 0) continue;
      const ratio = (ox * oy) / Math.max(1, Math.min(A.w * A.h, B.w * B.h));
      if (ratio <= overlapThreshold) continue;
      if (A.t === B.t) { selfPairs += 1; continue; } // 同一串字被父/子节点重复量到，单独计数
      collisions += 1;
      if (samples.length < 8) samples.push({ a: A.t, b: B.t, ratio: Number(ratio.toFixed(2)) });
    }
  }

  const de = document.documentElement;
  return {
    collisions,
    selfPairs,
    skippedRotated,
    skippedClipped,
    skippedSvg,
    samples,
    textRects: rects.length,
    scrollWidth: de.scrollWidth,
    clientWidth: de.clientWidth,
    overflow: de.scrollWidth - de.clientWidth > 1,
    title: document.title,
  };
}

const results = [];
const pageErrors = [];
const artifacts = [];

const browser = await chromium.launch({ executablePath: chrome, headless: true });
try {
  for (const w of widths) {
    const page = await browser.newPage({ viewport: { width: w, height } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e.message || e).slice(0, 300)));
    try {
      await page.addInitScript((flag) => { window.__SELFGRAFT_INCLUDE_SVG = flag; }, process.env.SELFGRAFT_INCLUDE_SVG || '');
      await page.goto(url, { waitUntil: 'load', timeout: 45000 });
      await page.evaluate(() => (document.fonts ? document.fonts.ready.then(() => true) : true));
      const m = await page.evaluate(measure, minOverlap);
      const shot = path.join(artifactDir, `w${w}.png`);
      await page.screenshot({ path: shot, fullPage: true });
      artifacts.push({ kind: 'screenshot', width: w, path: shot });
      results.push({ width: w, ...m, pageErrors: errs.length });
      pageErrors.push(...errs);
    } catch (e) {
      results.push({ width: w, error: String(e.message || e).slice(0, 300), pageErrors: errs.length });
      pageErrors.push(...errs);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}

const bad = results.filter((r) => r.error);
const collisions = results.reduce((n, r) => n + (r.collisions || 0), 0);
const overflow = results.filter((r) => r.overflow).map((r) => r.width);
const gates = [
  { name: 'runtime.pageerror', pass: pageErrors.length === 0, detail: pageErrors.length ? pageErrors[0] : '' },
  { name: 'layout.overflow', pass: overflow.length === 0, detail: overflow.length ? `横向溢出：${overflow.join(', ')}px` : '' },
  { name: 'layout.text-collision', pass: collisions === 0, detail: collisions ? `${collisions} 处文字重叠` : '' },
];

const metrics = {
  collisions,
  selfPairs: results.reduce((n, r) => n + (r.selfPairs || 0), 0),
  skippedRotated: results.reduce((n, r) => n + (r.skippedRotated || 0), 0),
  skippedClipped: results.reduce((n, r) => n + (r.skippedClipped || 0), 0),
  skippedSvg: results.reduce((n, r) => n + (r.skippedSvg || 0), 0),
  pageErrors: pageErrors.length,
  textRects: results.reduce((n, r) => n + (r.textRects || 0), 0),
  widthsChecked: results.length,
  widthsFailed: bad.length,
};

fs.writeFileSync(out, JSON.stringify({
  evaluator: 'layout-collision',
  metrics,
  gates,
  artifacts,
  details: results,
  notes: [
    'text-collision 是启发式：只统计不同文本、重叠面积 > min(矩形) 的阈值；同一串字的父子重复单独记为 selfPairs。',
    '矩形先按祖先的 overflow 裁剪，旋转/斜切过的文字整体跳过（skippedRotated / skippedClipped），避免跑马灯、省略号、贴纸式旋转元素造成假阳性。',
    '默认跳过 SVG 内文字（skippedSvg）；装饰弧字/textPath 多语叠层不算布局回归。要测 SVG 时设 SELFGRAFT_INCLUDE_SVG=1。',
    'aria-hidden 与 pointer-events:none 的绝对/固定层也跳过。',
    '单页评价：不会点击标签页/路由，动态内容需要后续扩展 SELFGRAFT_ROUTES。',
  ],
}, null, 2));

console.error(JSON.stringify(metrics));
process.exit(gates.every((g) => g.pass) ? 0 : 1);
