/** 單一版本：只保存內容、編號、名稱、修改說明與時間 */
export interface PromptVersion {
  id: string;
  /** 由系統自動產生的版本編號（1, 2, 3…），使用者不可修改或重用 */
  versionNumber: number;
  /** 版本名稱（選填）；未命名時 UI 顯示「未命名版本」 */
  name: string;
  /** 修改說明（選填）；未填寫時 UI 隱藏該行 */
  note: string;
  content: string;
  createdAt: string;
  /** 「儲存目前版本」會更新這個時間，但不會產生新編號 */
  updatedAt: string;
}

/** Prompt 主體：標題、專案、標籤、收藏狀態，以及所有版本 */
export interface Prompt {
  id: string;
  title: string;
  projectId: string | null;
  tags: string[];
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  /** 最新版本資訊（永遠等於 versions 中最大的 versionNumber，匯入時會校正） */
  latestVersionNumber: number;
  /** 由舊到新排列，至少有一個版本（建立時自動產生 v1） */
  versions: PromptVersion[];
}

export interface Project {
  id: string;
  name: string;
  /** 上層專案；null 代表最上層專案。可多層巢狀。 */
  parentId: string | null;
  createdAt: string;
}

/** 專案樹攤平後的一列，depth 0 為最上層 */
export interface ProjectNode {
  project: Project;
  depth: number;
  hasChildren: boolean;
}

/**
 * 依父子關係把專案攤平成有序清單（父在前、子接續其後），
 * 供側邊欄樹狀顯示與下拉選單縮排使用。
 */
export function flattenProjects(projects: Project[]): ProjectNode[] {
  const childrenOf = new Map<string | null, Project[]>();
  for (const project of projects) {
    const key = project.parentId;
    const list = childrenOf.get(key);
    if (list) list.push(project);
    else childrenOf.set(key, [project]);
  }

  const rows: ProjectNode[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const project of childrenOf.get(parentId) ?? []) {
      const children = childrenOf.get(project.id) ?? [];
      rows.push({ project, depth, hasChildren: children.length > 0 });
      walk(project.id, depth + 1);
    }
  };
  walk(null, 0);
  return rows;
}

/** 取得某專案自己與其所有子孫專案的 id */
export function projectWithDescendants(projects: Project[], rootId: string): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const project of projects) {
    if (!project.parentId) continue;
    const list = childrenOf.get(project.parentId);
    if (list) list.push(project.id);
    else childrenOf.set(project.parentId, [project.id]);
  }
  const ids = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (ids.has(id)) continue;
    ids.add(id);
    for (const child of childrenOf.get(id) ?? []) stack.push(child);
  }
  return ids;
}

export interface LibraryData {
  version: number;
  exportedAt?: string;
  prompts: Prompt[];
  projects: Project[];
}

export type Scope =
  | { kind: 'all' }
  | { kind: 'favorites' }
  | { kind: 'uncategorized' }
  | { kind: 'project'; projectId: string };

export type SortKey = 'updatedDesc' | 'updatedAsc' | 'createdDesc' | 'titleAsc';

/** 列表瀏覽模式：summary = 摘要模式（含一行預覽）、compact = 精簡模式（無預覽） */
export type ViewMode = 'summary' | 'compact';

/** 取得最新版本（編號最大者） */
export function latestVersion(prompt: Prompt): PromptVersion {
  return prompt.versions.reduce((best, v) =>
    v.versionNumber > best.versionNumber ? v : best,
  );
}

/** 由新到舊排序，供時間軸使用 */
export function versionsNewestFirst(prompt: Prompt): PromptVersion[] {
  return [...prompt.versions].sort((a, b) => b.versionNumber - a.versionNumber);
}

export function versionLabel(version: PromptVersion): string {
  return version.name.trim() || '未命名版本';
}
