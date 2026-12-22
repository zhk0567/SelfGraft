import path from 'node:path';
import { readText, parseFrontmatter, readJson, exists } from './util.mjs';
import { validateSchema } from './schema.mjs';

export const CARD_DIR = '.selfgraft/cards';

export function loadOps(selfgraftHome) {
  const p = path.join(selfgraftHome, 'ops', 'ops.json');
  return readJson(p, { ops: [] });
}

export function loadCard(file) {
  const text = readText(file);
  if (!text) throw new Error(`读不到卡片文件：${file}`);
  const { meta, body, isFrontmatter } = parseFrontmatter(text);
  return { card: meta, body, isFrontmatter, file };
}

/**
 * 校验卡片：schema 底线 + 四条业务规则
 * 1) op 必须在算子库里
 * 2) skeleton 不超过 40 行
 * 3) license=idea-only 时不允许带 skeleton
 * 4) 没有反例的卡拒收（schema 已要求 minItems 1，这里再查内容非空）
 */
export function validateCard(card, { ops = [], schema } = {}) {
  const errors = schema ? validateSchema(schema, card) : [];
  const opIds = new Set((ops || []).map((o) => o.id));

  if (card.op && opIds.size > 0 && !opIds.has(card.op)) {
    errors.push(`$.op: 未知算子 ${card.op}（可选：${[...opIds].join(', ')}）`);
  }

  const skel = String(card.skeleton || '');
  const lines = skel.trim() ? skel.trim().split(/\r?\n/).length : 0;
  if (lines > 40) errors.push(`$.skeleton: ${lines} 行，超过 40 行上限——这不是一张卡，是一个模块，请拆`);

  if (card.license === 'idea-only' && skel.trim()) {
    errors.push('$.skeleton: license=idea-only 的卡禁止携带可编译代码骨架（合规闸门）');
  }
  if (['gpl', 'agpl', 'lgpl'].includes(String(card.license || '').toLowerCase()) && skel.trim()) {
    errors.push('$.skeleton: GPL 系许可禁止携带可编译骨架（外部供体只可 idea-only）');
  }

  for (const key of ['assumptions', 'antipatterns']) {
    if (Array.isArray(card[key]) && card[key].every((s) => !String(s).trim())) {
      errors.push(`$.${key}: 内容为空——没有反例/前提的卡等于空话`);
    }
  }

  return { ok: errors.length === 0, errors, skeletonLines: lines };
}

export function cardPath(selfgraftHome, id) {
  return path.join(selfgraftHome, 'cards', `${id}.md`);
}

export function cardExists(selfgraftHome, id) {
  return exists(cardPath(selfgraftHome, id));
}
