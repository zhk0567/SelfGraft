/**
 * 单文件静态页基线（模板）
 * 检查 doctype / title / viewport；可选离线约束。
 * 环境变量：SELFGRAFT_TARGET（html 路径）、SELFGRAFT_OUT、SELFGRAFT_OFFLINE=1
 */
import fs from 'node:fs';

const target = process.env.SELFGRAFT_TARGET || '';
const out = process.env.SELFGRAFT_OUT;

if (!out) { console.error('缺少 SELFGRAFT_OUT'); process.exit(2); }
if (!target) { console.error('没有 SELFGRAFT_TARGET：这个项目没登记入口文件'); process.exit(2); }
if (!fs.existsSync(target)) { console.error(`入口文件不存在：${target}`); process.exit(2); }

const html = fs.readFileSync(target, 'utf8');
const head = html.slice(0, 20000);

const gate = (name, pass, detail) => ({ name, pass, detail });
const gates = [];
const problems = [];

const hasDoctype = /^\s*(<!--[\s\S]*?-->\s*)*<!doctype\s+html/i.test(html);
if (!hasDoctype) problems.push('缺 <!doctype html>');
gates.push(gate('html.doctype', hasDoctype, hasDoctype ? '' : '缺 <!doctype html>，浏览器会进怪异模式'));

const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [, ''])[1].trim();
gates.push(gate('html.title', title.length > 0, title ? `${title.slice(0, 40)}` : '空 title'));
if (!title) problems.push('空 title');

const viewport = /<meta[^>]+name=["']viewport["'][^>]*>/i.test(head);
gates.push(gate('html.viewport', viewport, viewport ? '' : '缺 viewport meta，手机上会按 980px 缩放'));
if (!viewport) problems.push('缺 viewport meta');

const external = [...html.matchAll(/(?:src|href)\s*=\s*["'](?:https?:)?\/\//gi)].length;
if (process.env.SELFGRAFT_OFFLINE === '1') {
  gates.push(gate('html.offline', external === 0, `${external} 个外链资源`));
}

const metrics = {
  bytes: Buffer.byteLength(html, 'utf8'),
  externalRefs: external,
  inlineScripts: [...html.matchAll(/<script(?![^>]*\bsrc=)/gi)].length,
  styleBlocks: [...html.matchAll(/<style[\s>]/gi)].length,
  svgCount: [...html.matchAll(/<svg[\s>]/gi)].length,
  lines: html.split(/\r?\n/).length,
};

fs.writeFileSync(out, JSON.stringify({
  evaluator: 'html-static',
  metrics,
  gates,
  artifacts: [],
  notes: problems,
}, null, 2));

process.exit(gates.every((g) => g.pass) ? 0 : 1);
