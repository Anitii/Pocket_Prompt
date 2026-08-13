import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LibraryData, Project, Prompt, PromptVersion } from './types';
import { createId, loadFromStorage, saveToStorage } from './storage';

/** Prompt 主體欄位（不含版本內容） */
export interface PromptMeta {
  title: string;
  projectId: string | null;
  tags: string[];
}

/** 建立新版本時的選填資訊 */
export interface NewVersionInfo {
  name?: string;
  note?: string;
}

function nextVersionNumber(prompt: Prompt): number {
  return prompt.versions.reduce((max, v) => Math.max(max, v.versionNumber), 0) + 1;
}

function withVersion(prompt: Prompt, version: PromptVersion, now: string): Prompt {
  return {
    ...prompt,
    versions: [...prompt.versions, version],
    latestVersionNumber: version.versionNumber,
    updatedAt: now,
  };
}

export function useLibrary() {
  const [data, setData] = useState<LibraryData>(() => loadFromStorage());

  // 任何變動都立即寫回 LocalStorage，重整或關閉瀏覽器後資料仍在。
  useEffect(() => {
    saveToStorage(data);
  }, [data]);

  const mapPrompt = useCallback((id: string, fn: (prompt: Prompt) => Prompt) => {
    setData((prev) => ({
      ...prev,
      prompts: prev.prompts.map((p) => (p.id === id ? fn(p) : p)),
    }));
  }, []);

  /* --------------------------- Prompt 主體 --------------------------- */

  /** 新增 Prompt，並自動產生 v1 */
  const addPrompt = useCallback((meta: PromptMeta, content: string): string => {
    const now = new Date().toISOString();
    const prompt: Prompt = {
      id: createId(),
      title: meta.title.trim() || '未命名 Prompt',
      projectId: meta.projectId,
      tags: meta.tags,
      isFavorite: false,
      createdAt: now,
      updatedAt: now,
      latestVersionNumber: 1,
      versions: [
        { id: createId(), versionNumber: 1, name: '', note: '', content, createdAt: now, updatedAt: now },
      ],
    };
    setData((prev) => ({ ...prev, prompts: [prompt, ...prev.prompts] }));
    return prompt.id;
  }, []);

  /** 只更新標題／專案／標籤，不影響版本 */
  const updatePromptMeta = useCallback(
    (id: string, meta: PromptMeta) => {
      mapPrompt(id, (prompt) => ({
        ...prompt,
        title: meta.title.trim() || '未命名 Prompt',
        projectId: meta.projectId,
        tags: meta.tags,
        updatedAt: new Date().toISOString(),
      }));
    },
    [mapPrompt],
  );

  const deletePrompt = useCallback((id: string) => {
    setData((prev) => ({ ...prev, prompts: prev.prompts.filter((p) => p.id !== id) }));
  }, []);

  const toggleFavorite = useCallback(
    (id: string) => {
      mapPrompt(id, (prompt) => ({ ...prompt, isFavorite: !prompt.isFavorite }));
    },
    [mapPrompt],
  );

  const movePrompt = useCallback(
    (id: string, projectId: string | null) => {
      mapPrompt(id, (prompt) => ({
        ...prompt,
        projectId,
        updatedAt: new Date().toISOString(),
      }));
    },
    [mapPrompt],
  );

  /* ----------------------------- 版本 ----------------------------- */

  /**
   * 儲存目前版本：覆寫指定版本的內容，不產生新編號。
   * 適合修正錯字等小幅修改。
   */
  const saveVersionContent = useCallback(
    (promptId: string, versionId: string, content: string) => {
      const now = new Date().toISOString();
      mapPrompt(promptId, (prompt) => ({
        ...prompt,
        updatedAt: now,
        versions: prompt.versions.map((v) =>
          v.id === versionId ? { ...v, content, updatedAt: now } : v,
        ),
      }));
    },
    [mapPrompt],
  );

  /**
   * 建立新版本：保留所有歷史版本，自動產生下一個編號，
   * 完成後新版本即為最新版本。
   */
  const createVersion = useCallback(
    (promptId: string, content: string, info: NewVersionInfo = {}): void => {
      const now = new Date().toISOString();
      mapPrompt(promptId, (prompt) =>
        withVersion(
          prompt,
          {
            id: createId(),
            versionNumber: nextVersionNumber(prompt),
            name: (info.name ?? '').trim(),
            note: (info.note ?? '').trim(),
            content,
            createdAt: now,
            updatedAt: now,
          },
          now,
        ),
      );
    },
    [mapPrompt],
  );

  /**
   * 恢復舊版本：不覆蓋最新版本，而是把舊版本內容複製成一個新的最新版本。
   * 例如最新是 v5、恢復 v2 → 產生內容相同的 v6，v1～v5 全部保留。
   */
  const restoreVersion = useCallback(
    (promptId: string, versionId: string) => {
      const now = new Date().toISOString();
      mapPrompt(promptId, (prompt) => {
        const source = prompt.versions.find((v) => v.id === versionId);
        if (!source) return prompt;
        const number = nextVersionNumber(prompt);
        return withVersion(
          prompt,
          {
            id: createId(),
            versionNumber: number,
            name: source.name.trim() ? `${source.name}（恢復）` : `恢復自 v${source.versionNumber}`,
            note: `由 v${source.versionNumber} 恢復內容`,
            content: source.content,
            createdAt: now,
            updatedAt: now,
          },
          now,
        );
      });
    },
    [mapPrompt],
  );

  /**
   * 刪除單一版本，剩下的版本編號依序順延（重新編為 1、2、3…）。
   * 至少要保留一個版本，因此最後一個版本不可刪除。
   */
  const deleteVersion = useCallback(
    (promptId: string, versionId: string) => {
      mapPrompt(promptId, (prompt) => {
        if (prompt.versions.length <= 1) return prompt;
        const remaining = prompt.versions
          .filter((v) => v.id !== versionId)
          .sort((a, b) => a.versionNumber - b.versionNumber)
          .map((v, index) => ({ ...v, versionNumber: index + 1 }));
        if (remaining.length === prompt.versions.length) return prompt;
        return {
          ...prompt,
          versions: remaining,
          latestVersionNumber: remaining[remaining.length - 1].versionNumber,
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [mapPrompt],
  );

  /** 修改版本名稱與說明（不影響編號與內容） */
  const updateVersionInfo = useCallback(
    (promptId: string, versionId: string, info: { name: string; note: string }) => {
      mapPrompt(promptId, (prompt) => ({
        ...prompt,
        versions: prompt.versions.map((v) =>
          v.id === versionId ? { ...v, name: info.name.trim(), note: info.note.trim() } : v,
        ),
      }));
    },
    [mapPrompt],
  );

  /* ----------------------------- 專案 ----------------------------- */

  /** 建立專案；傳入 parentId 即為該專案的子專案 */
  const addProject = useCallback((name: string, parentId: string | null = null): string => {
    const project: Project = {
      id: createId(),
      name: name.trim() || '未命名專案',
      parentId,
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({ ...prev, projects: [...prev.projects, project] }));
    return project.id;
  }, []);

  const renameProject = useCallback((id: string, name: string) => {
    setData((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)),
    }));
  }, []);

  /**
   * 刪除專案：
   * - 專案內的 Prompt 自動移至「未分類」
   * - 子專案不會被刪除，會往上提升一層（接到被刪除專案的父專案底下）
   */
  const deleteProject = useCallback((id: string) => {
    setData((prev) => {
      const target = prev.projects.find((p) => p.id === id);
      const newParent = target?.parentId ?? null;
      return {
        ...prev,
        projects: prev.projects
          .filter((p) => p.id !== id)
          .map((p) => (p.parentId === id ? { ...p, parentId: newParent } : p)),
        prompts: prev.prompts.map((p) => (p.projectId === id ? { ...p, projectId: null } : p)),
      };
    });
  }, []);

  /* ----------------------------- 匯入 ----------------------------- */

  const replaceAll = useCallback((next: LibraryData) => {
    setData({ version: next.version, prompts: next.prompts, projects: next.projects });
  }, []);

  const mergeAll = useCallback((incoming: LibraryData) => {
    setData((prev) => {
      const projectIds = new Set(prev.projects.map((p) => p.id));
      const promptIds = new Set(prev.prompts.map((p) => p.id));

      const idRemap = new Map<string, string>();
      const newProjects: Project[] = [];
      for (const project of incoming.projects) {
        if (projectIds.has(project.id)) {
          const fresh = createId();
          idRemap.set(project.id, fresh);
          newProjects.push({ ...project, id: fresh });
        } else {
          newProjects.push(project);
        }
        projectIds.add(project.id);
      }
      // 專案 id 若被重新指派，父子關係也要跟著改指向新 id
      for (const project of newProjects) {
        if (project.parentId && idRemap.has(project.parentId)) {
          project.parentId = idRemap.get(project.parentId)!;
        }
      }

      // 只重新指派 Prompt id，版本編號、名稱、說明與時間原樣保留。
      const newPrompts: Prompt[] = incoming.prompts.map((prompt) => {
        const projectId = prompt.projectId
          ? idRemap.get(prompt.projectId) ?? prompt.projectId
          : null;
        const id = promptIds.has(prompt.id) ? createId() : prompt.id;
        promptIds.add(id);
        return { ...prompt, id, projectId };
      });

      return {
        ...prev,
        projects: [...prev.projects, ...newProjects],
        prompts: [...newPrompts, ...prev.prompts],
      };
    });
  }, []);

  /* --------------------------- 衍生資料 --------------------------- */

  const promptCountByProject = useMemo(() => {
    const counts = new Map<string, number>();
    let uncategorized = 0;
    for (const prompt of data.prompts) {
      if (prompt.projectId) {
        counts.set(prompt.projectId, (counts.get(prompt.projectId) ?? 0) + 1);
      } else {
        uncategorized += 1;
      }
    }

    // 每個專案的總數＝自己 + 所有子孫專案，讓收合時仍看得出底下有多少 Prompt
    const totals = new Map<string, number>();
    const parentOf = new Map(data.projects.map((p) => [p.id, p.parentId]));
    for (const [projectId, count] of counts) {
      let cursor: string | null | undefined = projectId;
      const guard = new Set<string>();
      while (cursor && !guard.has(cursor)) {
        guard.add(cursor);
        totals.set(cursor, (totals.get(cursor) ?? 0) + count);
        cursor = parentOf.get(cursor) ?? null;
      }
    }
    for (const project of data.projects) {
      if (!totals.has(project.id)) totals.set(project.id, 0);
    }

    return { counts, totals, uncategorized };
  }, [data.prompts, data.projects]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const prompt of data.prompts) {
      for (const tag of prompt.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag, count]) => ({ tag, count }));
  }, [data.prompts]);

  const favoriteCount = useMemo(
    () => data.prompts.filter((p) => p.isFavorite).length,
    [data.prompts],
  );

  return {
    data,
    addPrompt,
    updatePromptMeta,
    deletePrompt,
    toggleFavorite,
    movePrompt,
    saveVersionContent,
    createVersion,
    restoreVersion,
    deleteVersion,
    updateVersionInfo,
    addProject,
    renameProject,
    deleteProject,
    replaceAll,
    mergeAll,
    promptCountByProject,
    allTags,
    favoriteCount,
  };
}
