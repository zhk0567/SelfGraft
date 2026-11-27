import fs from 'node:fs';
import path from 'node:path';
import { centralDir, exists, isDir, readJson, writeJson, nowIso, slug } from './util.mjs';

export function projectFile(projectDir) {
  return path.join(projectDir, '.selfgraft', 'project.json');
}

export function loadProjectAt(projectDir) {
  const p = readJson(projectFile(projectDir));
  if (!p) throw new Error(`不是 SelfGraft 项目（找不到 ${projectFile(projectDir)}）。先跑 selfgraft adopt <目录>`);
  return p;
}

/**
 * 解析项目引用：目录路径 / 项目 id。
 */
export function resolveProject(ref, root) {
  if (!ref) throw new Error('缺少项目参数（目录或 id）');
  if (exists(ref) && isDir(ref) && exists(projectFile(ref))) {
    const p = loadProjectAt(ref);
    return { project: p, dir: ref };
  }
  const index = readJson(path.join(centralDir(root), 'index.json'));
  const hit = index?.projects?.find((p) => p.id === ref || p.name === ref);
  if (!hit) throw new Error(`找不到项目 ${ref}：既不是已 adopt 的目录，也不在 index.json 里`);
  if (!exists(projectFile(hit.root))) {
    throw new Error(`项目 ${ref} 还没 adopt（缺 ${projectFile(hit.root)}）`);
  }
  return { project: loadProjectAt(hit.root), dir: hit.root };
}

export function saveProject(project) {
  project.updatedAt = nowIso();
  return writeJson(projectFile(project.root), project);
}

export function bumpLevel(project, level) {
  if (project.level !== level) {
    project.levelBefore = project.level;
    project.level = level;
  }
  return project;
}

export function newProjectFromScan(scan, { id, license } = {}) {
  return {
    schema: 1,
    id: id || scan.id || slug(scan.name),
    name: scan.name,
    root: scan.root,
    ...(scan.target ? { target: scan.target } : {}),
    kind: scan.kind,
    stack: scan.stack || [],
    license: license || scan.license || 'unknown',
    git: Boolean(scan.git),
    entry: scan.entry || undefined,
    build: scan.build ?? null,
    test: scan.test ?? null,
    evals: [],
    budgets: {},
    level: scan.level || 'L1',
    identity: 'identity.md',
    known_debt: [],
    notes: '',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

export function listAdopted(root) {
  const index = readJson(path.join(centralDir(root), 'index.json'));
  const out = [];
  for (const p of index?.projects || []) {
    const f = projectFile(p.root);
    if (!exists(f)) continue;
    const proj = readJson(f);
    if (proj.dropped) continue; // 退出循环的项目不再进任何汇总
    out.push(proj);
  }
  return out;
}

/** 项目 .selfgraft 子路径 */
export function sl(projectDir, ...parts) {
  return path.join(projectDir, '.selfgraft', ...parts);
}

export function evalsDir(projectDir) {
  return sl(projectDir, 'evals');
}

export function baselinePath(projectDir) {
  return sl(projectDir, 'baseline.json');
}

export { fs };
