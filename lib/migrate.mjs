/**
 * 把旧版 SelfLoop 状态迁到 SelfGraft 命名：
 *   中央目录  <root>/.selfloop  →  <root>/.selfgraft
 *   项目画像  <project>/.selfloop → <project>/.selfgraft
 *   评价脚本里的 SELFLOOP_* 环境变量与 `.selfloop` 字面量一并改写。
 *
 * 只动状态目录与评价脚本文本，不碰产品代码。
 */
import fs from 'node:fs';
import path from 'node:path';
import { centralDir, exists, isDir, ensureDir, readText, writeText } from './util.mjs';

export const LEGACY_DIR = '.selfloop';
export const CURRENT_DIR = '.selfgraft';

const TEXT_EXT = /\.(mjs|cjs|js|json|md|txt|yml|yaml)$/i;

/** 只改环境变量前缀与目录字面量；历史专名 SelfLoop 留在文档里当履历 */
export function rewriteLegacyText(text) {
  return String(text)
    .replaceAll('SELFLOOP_', 'SELFGRAFT_')
    .replaceAll('.selfloop', '.selfgraft');
}

function moveDir(src, dst) {
  ensureDir(path.dirname(dst));
  try {
    fs.renameSync(src, dst);
  } catch (e) {
    // Windows 上目录被占用时 rename 常 EPERM：退化为递归复制再删源
    if (e && (e.code === 'EPERM' || e.code === 'EACCES' || e.code === 'EXDEV')) {
      fs.cpSync(src, dst, { recursive: true, force: false, errorOnExist: true });
      fs.rmSync(src, { recursive: true, force: true });
      return;
    }
    throw e;
  }
}

/**
 * 若目标已存在：把源目录下「目标没有的」条目搬过去；两边都有的目录做浅合并，
 * 两边都有的文件保留目标侧（不覆盖新写入），源侧改名为 *.legacy。<stamp>。
 */
function mergeMove(src, dst, { stamp }) {
  ensureDir(dst);
  const moved = [];
  const kept = [];
  const renamed = [];
  for (const name of fs.readdirSync(src)) {
    const from = path.join(src, name);
    const to = path.join(dst, name);
    if (!exists(to)) {
      moveDir(from, to);
      moved.push(name);
      continue;
    }
    if (isDir(from) && isDir(to)) {
      const nested = mergeMove(from, to, { stamp });
      moved.push(...nested.moved.map((n) => path.join(name, n)));
      kept.push(...nested.kept.map((n) => path.join(name, n)));
      renamed.push(...nested.renamed.map((n) => path.join(name, n)));
      try { fs.rmdirSync(from); } catch { /* 非空则留着 */ }
      continue;
    }
    const backup = `${name}.legacy.${stamp}`;
    moveDir(from, path.join(src, backup));
    // 备份仍留在源目录，随后源目录整体改名为 .selfloop.migrated.<stamp>
    renamed.push(`${name} → ${backup}`);
    kept.push(name);
  }
  return { moved, kept, renamed };
}

function rewriteTreeTexts(dir, report) {
  if (!isDir(dir)) return;
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const p = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        if (ent.name === 'node_modules' || ent.name === '.git') continue;
        stack.push(p);
        continue;
      }
      if (!TEXT_EXT.test(ent.name)) continue;
      const before = readText(p);
      const after = rewriteLegacyText(before);
      if (after !== before) {
        writeText(p, after);
        report.rewritten.push(path.relative(dir, p).replace(/\\/g, '/'));
      }
    }
  }
}

/**
 * 迁移一个项目侧的 `.selfloop` → `.selfgraft`。
 * @returns {{ project: string, action: string, details?: object }}
 */
export function migrateProjectDir(projectDir, { stamp = Date.now().toString(36), force = false } = {}) {
  const legacy = path.join(projectDir, LEGACY_DIR);
  const current = path.join(projectDir, CURRENT_DIR);
  const id = path.basename(projectDir);
  if (!exists(legacy)) {
    if (exists(current)) return { project: id, action: 'already-current' };
    return { project: id, action: 'skip-no-legacy' };
  }
  if (!exists(current)) {
    moveDir(legacy, current);
    const report = { rewritten: [] };
    rewriteTreeTexts(current, report);
    return { project: id, action: 'renamed', rewritten: report.rewritten };
  }
  if (!force) {
    return {
      project: id,
      action: 'conflict',
      detail: `同时存在 ${LEGACY_DIR} 与 ${CURRENT_DIR}；加 --force 合并（不覆盖已有文件）`,
    };
  }
  const merged = mergeMove(legacy, current, { stamp });
  const archive = path.join(projectDir, `${LEGACY_DIR}.migrated.${stamp}`);
  if (exists(legacy) && fs.readdirSync(legacy).length === 0) {
    fs.rmdirSync(legacy);
  } else if (exists(legacy)) {
    moveDir(legacy, archive);
  }
  const report = { rewritten: [] };
  rewriteTreeTexts(current, report);
  return { project: id, action: 'merged', ...merged, rewritten: report.rewritten, archive: exists(archive) ? archive : null };
}

/**
 * 迁移工作区中央目录，并扫描一级子目录里的项目画像。
 */
export function migrateWorkspace(root, { force = false, stamp = Date.now().toString(36) } = {}) {
  const results = { central: null, projects: [], stamp };
  const legacyCentral = path.join(root, LEGACY_DIR);
  const currentCentral = centralDir(root);

  if (exists(legacyCentral) && !exists(currentCentral)) {
    moveDir(legacyCentral, currentCentral);
    results.central = { action: 'renamed', from: LEGACY_DIR, to: CURRENT_DIR };
  } else if (exists(legacyCentral) && exists(currentCentral)) {
    if (!force) {
      results.central = {
        action: 'conflict',
        detail: `中央目录两边都在；加 --force 把旧内容合并进 ${CURRENT_DIR}（不覆盖已有文件）`,
      };
    } else {
      const merged = mergeMove(legacyCentral, currentCentral, { stamp });
      const archive = path.join(root, `${LEGACY_DIR}.migrated.${stamp}`);
      if (exists(legacyCentral) && fs.readdirSync(legacyCentral).length === 0) {
        fs.rmdirSync(legacyCentral);
      } else if (exists(legacyCentral)) {
        moveDir(legacyCentral, archive);
      }
      results.central = { action: 'merged', ...merged, archive: exists(archive) ? archive : null };
    }
  } else if (exists(currentCentral)) {
    results.central = { action: 'already-current' };
  } else {
    results.central = { action: 'skip-no-legacy' };
  }

  // 一级子目录：凡有 .selfloop 的都迁
  if (isDir(root)) {
    for (const name of fs.readdirSync(root)) {
      if (name === LEGACY_DIR || name === CURRENT_DIR || name.startsWith('.selfloop.migrated')) continue;
      const child = path.join(root, name);
      if (!isDir(child)) continue;
      if (!exists(path.join(child, LEGACY_DIR)) && !exists(path.join(child, CURRENT_DIR))) continue;
      results.projects.push(migrateProjectDir(child, { force, stamp }));
    }
  }

  // 中央状态文本也改写一遍（lessons / decisions / scan / index 里可能还有旧名）
  if (exists(currentCentral)) {
    const report = { rewritten: [] };
    rewriteTreeTexts(currentCentral, report);
    results.centralRewritten = report.rewritten;
  }

  return results;
}

/** 便于测试：只列会碰到的路径，不改磁盘 */
export function planMigrate(root) {
  const plan = { central: null, projects: [] };
  const legacyCentral = path.join(root, LEGACY_DIR);
  const currentCentral = centralDir(root);
  if (exists(legacyCentral) && !exists(currentCentral)) plan.central = 'rename';
  else if (exists(legacyCentral) && exists(currentCentral)) plan.central = 'merge-or-conflict';
  else if (exists(currentCentral)) plan.central = 'already-current';
  else plan.central = 'none';

  if (!isDir(root)) return plan;
  for (const name of fs.readdirSync(root)) {
    const child = path.join(root, name);
    if (!isDir(child)) continue;
    const hasL = exists(path.join(child, LEGACY_DIR));
    const hasC = exists(path.join(child, CURRENT_DIR));
    if (!hasL && !hasC) continue;
    plan.projects.push({
      id: name,
      action: hasL && !hasC ? 'rename' : hasL && hasC ? 'merge-or-conflict' : 'already-current',
    });
  }
  return plan;
}
