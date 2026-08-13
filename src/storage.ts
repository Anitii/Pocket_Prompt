import type { LibraryData, Project, Prompt, PromptVersion, ViewMode } from './types';

export const STORAGE_KEY = 'prompt-library.data.v1';
/**
 * 瀏覽模式獨立存放，與 Prompt 資料完全分離：
 * 它只是介面偏好，不會出現在 JSON 匯出，也不會影響任何 Prompt 或版本資料。
 */
export const VIEW_MODE_KEY = 'prompt-library.viewMode';
export const SYNC_SCROLL_KEY = 'prompt-library.syncScroll';
export const COLLAPSED_PROJECTS_KEY = 'prompt-library.collapsedProjects';
/** 2 = 支援版本歷史；1 = 舊格式（Prompt 直接帶 content），匯入時自動升級 */
export const DATA_VERSION = 2;

export function emptyData(): LibraryData {
  return { version: DATA_VERSION, prompts: [], projects: [] };
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/* -------------------------------------------------------------------------- */
/* 驗證                                                                        */
/* -------------------------------------------------------------------------- */

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIsoLike(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function optionalString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export class ValidationError extends Error {}

function normalizeProject(raw: unknown, index: number): Project {
  if (!isObject(raw)) throw new ValidationError(`projects[${index}] 不是物件`);
  if (typeof raw.name !== 'string' || raw.name.trim() === '') {
    throw new ValidationError(`projects[${index}].name 缺少或不是字串`);
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : createId(),
    name: raw.name,
    // parentId 先原樣帶入，稍後再統一檢查是否存在與是否成環
    parentId: typeof raw.parentId === 'string' && raw.parentId ? raw.parentId : null,
    createdAt: isIsoLike(raw.createdAt) ? raw.createdAt : new Date().toISOString(),
  };
}

/**
 * 修正專案的父子關係：
 * 指向不存在的專案、指向自己、或形成循環時，一律改為最上層專案。
 */
function repairProjectHierarchy(projects: Project[]): void {
  const byId = new Map(projects.map((p) => [p.id, p]));

  for (const project of projects) {
    if (project.parentId === null) continue;
    if (project.parentId === project.id || !byId.has(project.parentId)) {
      project.parentId = null;
      continue;
    }
    // 沿著父鏈往上走，如果走回自己就是循環
    const seen = new Set<string>([project.id]);
    let cursor: string | null = project.parentId;
    while (cursor) {
      if (seen.has(cursor)) {
        project.parentId = null;
        break;
      }
      seen.add(cursor);
      cursor = byId.get(cursor)?.parentId ?? null;
    }
  }
}

function normalizeVersion(raw: unknown, promptIndex: number, index: number): PromptVersion {
  if (!isObject(raw)) throw new ValidationError(`prompts[${promptIndex}].versions[${index}] 不是物件`);
  if (typeof raw.content !== 'string') {
    throw new ValidationError(`prompts[${promptIndex}].versions[${index}].content 缺少或不是字串`);
  }
  const versionNumber = raw.versionNumber;
  if (typeof versionNumber !== 'number' || !Number.isInteger(versionNumber) || versionNumber < 1) {
    throw new ValidationError(
      `prompts[${promptIndex}].versions[${index}].versionNumber 必須是 1 以上的整數`,
    );
  }
  const createdAt = isIsoLike(raw.createdAt) ? raw.createdAt : new Date().toISOString();
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : createId(),
    versionNumber,
    name: optionalString(raw.name),
    note: optionalString(raw.note),
    content: raw.content,
    createdAt,
    updatedAt: isIsoLike(raw.updatedAt) ? raw.updatedAt : createdAt,
  };
}

function normalizePrompt(raw: unknown, index: number, validProjectIds: Set<string>): Prompt {
  if (!isObject(raw)) throw new ValidationError(`prompts[${index}] 不是物件`);
  if (typeof raw.title !== 'string') {
    throw new ValidationError(`prompts[${index}].title 缺少或不是字串`);
  }

  const createdAt = isIsoLike(raw.createdAt) ? raw.createdAt : new Date().toISOString();
  const updatedAt = isIsoLike(raw.updatedAt) ? raw.updatedAt : createdAt;

  let versions: PromptVersion[];
  if (Array.isArray(raw.versions)) {
    if (raw.versions.length === 0) {
      throw new ValidationError(`prompts[${index}].versions 不可為空陣列`);
    }
    versions = raw.versions.map((v, i) => normalizeVersion(v, index, i));

    // 版本編號不得重複
    const seenNumbers = new Set<number>();
    for (const version of versions) {
      if (seenNumbers.has(version.versionNumber)) {
        throw new ValidationError(
          `prompts[${index}] 的版本編號 v${version.versionNumber} 重複，版本編號必須唯一`,
        );
      }
      seenNumbers.add(version.versionNumber);
    }
  } else if (typeof raw.content === 'string') {
    // 舊格式（DATA_VERSION 1）：把單一 content 升級成 v1
    versions = [
      {
        id: createId(),
        versionNumber: 1,
        name: '',
        note: '',
        content: raw.content,
        createdAt,
        updatedAt,
      },
    ];
  } else {
    throw new ValidationError(`prompts[${index}] 缺少 versions 陣列（或舊格式的 content 字串）`);
  }

  versions.sort((a, b) => a.versionNumber - b.versionNumber);

  // 版本 id 不得重複
  const seenVersionIds = new Set<string>();
  for (const version of versions) {
    while (seenVersionIds.has(version.id)) version.id = createId();
    seenVersionIds.add(version.id);
  }

  const projectId =
    typeof raw.projectId === 'string' && validProjectIds.has(raw.projectId) ? raw.projectId : null;

  const tags = Array.isArray(raw.tags)
    ? Array.from(
        new Set(
          raw.tags
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      )
    : [];

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : createId(),
    title: raw.title,
    projectId,
    tags,
    isFavorite: raw.isFavorite === true,
    createdAt,
    updatedAt,
    // 校正最新版本資訊，以實際存在的最大編號為準
    latestVersionNumber: versions[versions.length - 1].versionNumber,
    versions,
  };
}

/**
 * 驗證並正規化一份備份資料。格式錯誤時丟出 ValidationError，
 * 呼叫端捕捉後顯示提示，原有資料不受影響。
 */
export function parseLibraryData(raw: unknown): LibraryData {
  if (!isObject(raw)) throw new ValidationError('檔案內容不是 JSON 物件');
  if (!Array.isArray(raw.prompts)) throw new ValidationError('缺少 prompts 陣列');
  if (!Array.isArray(raw.projects)) throw new ValidationError('缺少 projects 陣列');

  const projects = raw.projects.map(normalizeProject);

  const seenProjectIds = new Set<string>();
  for (const project of projects) {
    while (seenProjectIds.has(project.id)) project.id = createId();
    seenProjectIds.add(project.id);
  }
  repairProjectHierarchy(projects);

  const prompts = raw.prompts.map((p, i) => normalizePrompt(p, i, seenProjectIds));

  const seenPromptIds = new Set<string>();
  for (const prompt of prompts) {
    while (seenPromptIds.has(prompt.id)) prompt.id = createId();
    seenPromptIds.add(prompt.id);
  }

  return { version: DATA_VERSION, prompts, projects };
}

/* -------------------------------------------------------------------------- */
/* LocalStorage                                                                */
/* -------------------------------------------------------------------------- */

export function loadFromStorage(): LibraryData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    return parseLibraryData(JSON.parse(raw));
  } catch (error) {
    console.warn('讀取 LocalStorage 失敗，改用空白資料。', error);
    return emptyData();
  }
}

export function saveToStorage(data: LibraryData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    console.error('寫入 LocalStorage 失敗（可能已超出容量）。', error);
  }
}

/** 首次使用預設為「摘要模式」 */
export function loadViewMode(): ViewMode {
  try {
    return localStorage.getItem(VIEW_MODE_KEY) === 'compact' ? 'compact' : 'summary';
  } catch {
    return 'summary';
  }
}

export function saveViewMode(mode: ViewMode): void {
  try {
    localStorage.setItem(VIEW_MODE_KEY, mode);
  } catch {
    // 偏好設定寫入失敗不影響使用
  }
}

/** 編輯器「跟隨模式」（左右同步捲動），預設開啟 */
export function loadSyncScroll(): boolean {
  try {
    return localStorage.getItem(SYNC_SCROLL_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveSyncScroll(on: boolean): void {
  try {
    localStorage.setItem(SYNC_SCROLL_KEY, on ? 'on' : 'off');
  } catch {
    // 忽略
  }
}

/** 側邊欄收合起來的專案 id */
export function loadCollapsedProjects(): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_PROJECTS_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

export function saveCollapsedProjects(ids: Set<string>): void {
  try {
    localStorage.setItem(COLLAPSED_PROJECTS_KEY, JSON.stringify([...ids]));
  } catch {
    // 忽略
  }
}

/* -------------------------------------------------------------------------- */
/* 匯出                                                                        */
/* -------------------------------------------------------------------------- */

export function downloadBackup(data: LibraryData): void {
  const payload: LibraryData = {
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    prompts: data.prompts,
    projects: data.projects,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const link = document.createElement('a');
  link.href = url;
  link.download = `prompt-library-backup-${stamp}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
