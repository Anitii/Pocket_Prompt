import { useEffect, useMemo, useRef, useState } from 'react';
import type { LibraryData, Project, Prompt, Scope, SortKey, ViewMode } from './types';
import { latestVersion, projectWithDescendants } from './types';
import { useLibrary, type NewVersionInfo, type PromptMeta } from './useLibrary';
import {
  downloadBackup,
  loadCollapsedProjects,
  loadViewMode,
  parseLibraryData,
  saveCollapsedProjects,
  saveViewMode,
  ValidationError,
} from './storage';
import { Sidebar } from './components/Sidebar';
import { PromptCard, type HistoryMatch } from './components/PromptCard';
import { PromptEditor } from './components/PromptEditor';
import { VersionHistoryDialog } from './components/VersionHistoryDialog';
import { ConfirmDialog, Modal } from './components/Modal';

type EditorState =
  | { open: false }
  | { open: true; promptId: string | null; versionId: string | null };

type HistoryState = { open: false } | { open: true; promptId: string; versionId: string | null };

type DialogState =
  | { kind: 'none' }
  | { kind: 'deletePrompt'; prompt: Prompt }
  | { kind: 'deleteVersion'; prompt: Prompt; versionId: string }
  | { kind: 'deleteProject'; project: Project }
  | { kind: 'projectName'; project: Project | null; parentId: string | null }
  | { kind: 'import'; incoming: LibraryData }
  | { kind: 'importError'; message: string };

const SORT_LABELS: Record<SortKey, string> = {
  updatedDesc: '最近更新',
  updatedAsc: '最早更新',
  createdDesc: '最近建立',
  titleAsc: '標題 A→Z',
};

/** 搜尋結果一律以 Prompt 主體為單位，同一則不會因多版本重複出現 */
interface Row {
  prompt: Prompt;
  historyMatch: HistoryMatch | null;
}

export default function App() {
  const library = useLibrary();
  const { data } = library;

  const [scope, setScope] = useState<Scope>({ kind: 'all' });
  const [query, setQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('updatedDesc');
  const [editor, setEditor] = useState<EditorState>({ open: false });
  const [history, setHistory] = useState<HistoryState>({ open: false });
  const [dialog, setDialog] = useState<DialogState>({ kind: 'none' });
  const [projectNameDraft, setProjectNameDraft] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadViewMode());
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(() =>
    loadCollapsedProjects(),
  );

  useEffect(() => {
    saveCollapsedProjects(collapsedProjects);
  }, [collapsedProjects]);

  const toggleProjectCollapse = (projectId: string) => {
    setCollapsedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  // 記住使用者選擇的瀏覽模式；只影響列表顯示，不碰 Prompt 資料。
  useEffect(() => {
    saveViewMode(viewMode);
  }, [viewMode]);

  /** 切換瀏覽模式：不動搜尋／專案／標籤／排序，並盡量保留捲動位置 */
  const changeViewMode = (mode: ViewMode) => {
    if (mode === viewMode) return;
    const top = mainRef.current?.scrollTop ?? 0;
    setViewMode(mode);
    requestAnimationFrame(() => {
      if (mainRef.current) mainRef.current.scrollTop = top;
    });
  };

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? null : current)), 2200);
  };

  const findPrompt = (id: string) => data.prompts.find((p) => p.id === id) ?? null;

  /* --------------------------- 搜尋 / 篩選 / 排序 --------------------------- */

  // 選取專案時一併包含其子專案的 Prompt
  const scopeProjectIds = useMemo(
    () =>
      scope.kind === 'project' ? projectWithDescendants(data.projects, scope.projectId) : null,
    [scope, data.projects],
  );

  const rows = useMemo<Row[]>(() => {
    const needle = query.trim().toLowerCase();

    const matched: Row[] = [];
    for (const prompt of data.prompts) {
      // 範圍（以 Prompt 主體資料為準）
      if (scope.kind === 'favorites' && !prompt.isFavorite) continue;
      if (scope.kind === 'uncategorized' && prompt.projectId !== null) continue;
      if (scope.kind === 'project') {
        if (!prompt.projectId || !scopeProjectIds?.has(prompt.projectId)) continue;
      }
      if (favoritesOnly && !prompt.isFavorite) continue;
      if (selectedTags.length > 0 && !selectedTags.every((tag) => prompt.tags.includes(tag))) {
        continue;
      }

      if (!needle) {
        matched.push({ prompt, historyMatch: null });
        continue;
      }

      const latest = latestVersion(prompt);
      const inTitle = prompt.title.toLowerCase().includes(needle);
      const inLatest = latest.content.toLowerCase().includes(needle);

      if (inTitle || inLatest) {
        matched.push({ prompt, historyMatch: null });
        continue;
      }

      // 內容搜尋涵蓋所有歷史版本；只在舊版本命中時標示出來
      const hit = [...prompt.versions]
        .sort((a, b) => b.versionNumber - a.versionNumber)
        .find((v) => v.content.toLowerCase().includes(needle));

      if (hit) {
        matched.push({
          prompt,
          historyMatch: { versionId: hit.id, versionNumber: hit.versionNumber },
        });
      }
    }

    matched.sort((a, b) => {
      switch (sortKey) {
        case 'updatedAsc':
          return Date.parse(a.prompt.updatedAt) - Date.parse(b.prompt.updatedAt);
        case 'createdDesc':
          return Date.parse(b.prompt.createdAt) - Date.parse(a.prompt.createdAt);
        case 'titleAsc':
          return a.prompt.title.localeCompare(b.prompt.title, 'zh-Hant');
        case 'updatedDesc':
        default:
          return Date.parse(b.prompt.updatedAt) - Date.parse(a.prompt.updatedAt);
      }
    });
    return matched;
  }, [data.prompts, scope, scopeProjectIds, query, selectedTags, favoritesOnly, sortKey]);

  const scopeTitle = useMemo(() => {
    switch (scope.kind) {
      case 'favorites':
        return '收藏';
      case 'uncategorized':
        return '未分類';
      case 'project':
        return data.projects.find((p) => p.id === scope.projectId)?.name ?? '專案';
      default:
        return '全部 Prompt';
    }
  }, [scope, data.projects]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  /* --------------------------------- 匯入 --------------------------------- */

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const incoming = parseLibraryData(JSON.parse(text));
      setDialog({ kind: 'import', incoming });
    } catch (error) {
      const message =
        error instanceof ValidationError
          ? error.message
          : error instanceof SyntaxError
            ? '不是有效的 JSON 檔案'
            : '無法讀取檔案';
      setDialog({ kind: 'importError', message });
    }
  };

  /* -------------------------------- 編輯器 -------------------------------- */

  const editorPrompt = editor.open && editor.promptId ? findPrompt(editor.promptId) : null;

  const handleCreatePrompt = (meta: PromptMeta, content: string) => {
    library.addPrompt(meta, content);
    setEditor({ open: false });
    showToast('已新增 Prompt（v1）');
  };

  const handleSaveCurrent = (meta: PromptMeta, versionId: string, content: string) => {
    if (!editorPrompt) return;
    library.updatePromptMeta(editorPrompt.id, meta);
    library.saveVersionContent(editorPrompt.id, versionId, content);
    setEditor({ open: false });
    showToast('已儲存目前版本（版本編號不變）');
  };

  const handleCreateVersion = (meta: PromptMeta, content: string, info: NewVersionInfo) => {
    if (!editorPrompt) return;
    library.updatePromptMeta(editorPrompt.id, meta);
    library.createVersion(editorPrompt.id, content, info);
    setEditor({ open: false });
    showToast(`已建立 v${editorPrompt.latestVersionNumber + 1}`);
  };

  const historyPrompt = history.open ? findPrompt(history.promptId) : null;
  const defaultProjectId = scope.kind === 'project' ? scope.projectId : null;

  /* --------------------------------- 畫面 --------------------------------- */

  return (
    <div className="app">
      <Sidebar
        projects={data.projects}
        scope={scope}
        totalCount={data.prompts.length}
        favoriteCount={library.favoriteCount}
        uncategorizedCount={library.promptCountByProject.uncategorized}
        countsByProject={library.promptCountByProject.totals}
        collapsed={collapsedProjects}
        open={sidebarOpen}
        onSelectScope={setScope}
        onToggleCollapse={toggleProjectCollapse}
        onCreateProject={(parentId) => {
          setProjectNameDraft('');
          setDialog({ kind: 'projectName', project: null, parentId });
        }}
        onRenameProject={(project) => {
          setProjectNameDraft(project.name);
          setDialog({ kind: 'projectName', project, parentId: project.parentId });
        }}
        onDeleteProject={(project) => setDialog({ kind: 'deleteProject', project })}
        onExport={() => {
          downloadBackup(data);
          showToast('已匯出 JSON 備份檔（含完整版本歷史）');
        }}
        onImport={() => fileInputRef.current?.click()}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="main" ref={mainRef}>
        <div className="toolbar">
          <button
            className="icon-btn menu-btn"
            onClick={() => setSidebarOpen(true)}
            aria-label="開啟選單"
          >
            ☰
          </button>

          <input
            className="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜尋標題或內容（含歷史版本）…"
            aria-label="搜尋 Prompt"
          />

          <select
            className="select"
            value={sortKey}
            onChange={(event) => setSortKey(event.target.value as SortKey)}
            aria-label="排序方式"
          >
            {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>

          <label className="toggle">
            <input
              type="checkbox"
              checked={favoritesOnly}
              onChange={(event) => setFavoritesOnly(event.target.checked)}
            />
            <span>僅顯示收藏</span>
          </label>

          <button
            className="btn btn-primary"
            onClick={() => setEditor({ open: true, promptId: null, versionId: null })}
          >
            ＋ 新增 Prompt
          </button>
        </div>

        {library.allTags.length > 0 && (
          <div className="tagbar">
            <span className="muted small">標籤：</span>
            {library.allTags.map(({ tag, count }) => (
              <button
                key={tag}
                className={`chip chip-ghost${selectedTags.includes(tag) ? ' is-on' : ''}`}
                onClick={() => toggleTag(tag)}
              >
                #{tag} <span className="muted">{count}</span>
              </button>
            ))}
            {selectedTags.length > 0 && (
              <button className="link-btn" onClick={() => setSelectedTags([])}>
                清除標籤篩選
              </button>
            )}
          </div>
        )}

        <div className="list-head">
          <h1>{scopeTitle}</h1>
          <span className="muted small">共 {rows.length} 則</span>
          <span className="spacer" />
          {/* 瀏覽模式：只影響列表顯示，不改變搜尋、專案、標籤與排序 */}
          <div className="viewmode-switch" role="group" aria-label="瀏覽模式">
            <button
              className={`viewmode-btn${viewMode === 'summary' ? ' is-on' : ''}`}
              onClick={() => changeViewMode('summary')}
              aria-pressed={viewMode === 'summary'}
              title="每則顯示一行內容摘要"
            >
              ☰ 摘要模式
            </button>
            <button
              className={`viewmode-btn${viewMode === 'compact' ? ' is-on' : ''}`}
              onClick={() => changeViewMode('compact')}
              aria-pressed={viewMode === 'compact'}
              title="不顯示內容預覽，一次看到更多 Prompt"
            >
              ▤ 精簡模式
            </button>
          </div>
        </div>

        <div className={`list list-${viewMode}`}>
          {rows.length === 0 ? (
            <div className="empty">
              <p>目前沒有符合條件的 Prompt。</p>
              <button
                className="btn btn-primary"
                onClick={() => setEditor({ open: true, promptId: null, versionId: null })}
              >
                建立第一則 Prompt
              </button>
            </div>
          ) : (
            rows.map(({ prompt, historyMatch }) => (
              <PromptCard
                key={prompt.id}
                prompt={prompt}
                projects={data.projects}
                viewMode={viewMode}
                historyMatch={historyMatch}
                onToggleFavorite={() => library.toggleFavorite(prompt.id)}
                onEdit={() => setEditor({ open: true, promptId: prompt.id, versionId: null })}
                onDelete={() => setDialog({ kind: 'deletePrompt', prompt })}
                onMove={(projectId) => {
                  library.movePrompt(prompt.id, projectId);
                  showToast('已移動 Prompt');
                }}
                onTagClick={toggleTag}
                onOpenHistory={(versionId) =>
                  setHistory({ open: true, promptId: prompt.id, versionId: versionId ?? null })
                }
              />
            ))
          )}
        </div>
      </main>

      {/* 隱藏的匯入檔案選擇器 */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        style={{ display: 'none' }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void handleImportFile(file);
        }}
      />

      {historyPrompt && (
        <VersionHistoryDialog
          prompt={historyPrompt}
          projects={data.projects}
          initialVersionId={history.open ? history.versionId : null}
          onClose={() => setHistory({ open: false })}
          onEditVersion={(versionId) => {
            setHistory({ open: false });
            setEditor({ open: true, promptId: historyPrompt.id, versionId });
          }}
          onRestoreVersion={(versionId) => {
            const version = historyPrompt.versions.find((v) => v.id === versionId);
            library.restoreVersion(historyPrompt.id, versionId);
            showToast(
              `已將 v${version?.versionNumber} 的內容複製為 v${historyPrompt.latestVersionNumber + 1}，舊版本全部保留`,
            );
          }}
          onDeleteVersion={(versionId) =>
            setDialog({ kind: 'deleteVersion', prompt: historyPrompt, versionId })
          }
          onUpdateVersionInfo={(versionId, info) => {
            library.updateVersionInfo(historyPrompt.id, versionId, info);
            showToast('已更新版本名稱／說明');
          }}
        />
      )}

      {editor.open && (
        <PromptEditor
          prompt={editorPrompt}
          editingVersionId={editor.versionId}
          projects={data.projects}
          tagSuggestions={library.allTags.map((t) => t.tag)}
          defaultProjectId={defaultProjectId}
          onCreatePrompt={handleCreatePrompt}
          onSaveCurrent={handleSaveCurrent}
          onCreateVersion={handleCreateVersion}
          onClose={() => setEditor({ open: false })}
        />
      )}

      {dialog.kind === 'deletePrompt' && (
        <ConfirmDialog
          title="刪除 Prompt"
          danger
          confirmLabel="刪除"
          message={
            <>
              確定要刪除「<strong>{dialog.prompt.title || '未命名 Prompt'}</strong>」嗎？
              <br />
              包含全部 <strong>{dialog.prompt.versions.length}</strong> 個版本，此動作無法復原。
            </>
          }
          onCancel={() => setDialog({ kind: 'none' })}
          onConfirm={() => {
            library.deletePrompt(dialog.prompt.id);
            setDialog({ kind: 'none' });
            showToast('已刪除 Prompt');
          }}
        />
      )}

      {dialog.kind === 'deleteVersion' &&
        (() => {
          const target = dialog.prompt.versions.find((v) => v.id === dialog.versionId);
          if (!target) return null;
          const remaining = dialog.prompt.versions.length - 1;
          return (
            <ConfirmDialog
              title="刪除版本"
              danger
              confirmLabel={`刪除 v${target.versionNumber}`}
              message={
                <>
                  確定要刪除「<strong>{dialog.prompt.title || '未命名 Prompt'}</strong>」的{' '}
                  <strong>v{target.versionNumber}</strong>
                  {target.name.trim() && <>（{target.name}）</>} 嗎？
                  <br />
                  刪除後剩下的 <strong>{remaining}</strong> 個版本編號會
                  <strong>依序順延</strong>，重新編為 v1～v{remaining}。
                  <br />
                  此動作無法復原。
                </>
              }
              onCancel={() => setDialog({ kind: 'none' })}
              onConfirm={() => {
                library.deleteVersion(dialog.prompt.id, dialog.versionId);
                setDialog({ kind: 'none' });
                showToast(`已刪除 v${target.versionNumber}，其餘版本編號已順延`);
              }}
            />
          );
        })()}

      {dialog.kind === 'deleteProject' && (
        <ConfirmDialog
          title="刪除專案"
          danger
          confirmLabel="刪除專案"
          message={
            <>
              確定要刪除專案「<strong>{dialog.project.name}</strong>」嗎？
              <br />
              專案內的{' '}
              <strong>{library.promptCountByProject.counts.get(dialog.project.id) ?? 0}</strong> 則
              Prompt 不會被刪除，會自動移至「未分類」。
              {(() => {
                const children = data.projects.filter((p) => p.parentId === dialog.project.id);
                if (children.length === 0) return null;
                const parentName = dialog.project.parentId
                  ? data.projects.find((p) => p.id === dialog.project.parentId)?.name
                  : null;
                return (
                  <>
                    <br />
                    底下的 <strong>{children.length}</strong> 個子專案也不會被刪除，會提升到
                    {parentName ? `「${parentName}」底下` : '最上層'}。
                  </>
                );
              })()}
            </>
          }
          onCancel={() => setDialog({ kind: 'none' })}
          onConfirm={() => {
            library.deleteProject(dialog.project.id);
            if (scope.kind === 'project' && scope.projectId === dialog.project.id) {
              setScope({ kind: 'all' });
            }
            setDialog({ kind: 'none' });
            showToast('已刪除專案，Prompt 已移至未分類');
          }}
        />
      )}

      {dialog.kind === 'projectName' && (
        <Modal
          title={
            dialog.project
              ? '修改專案名稱'
              : dialog.parentId
                ? `在「${data.projects.find((p) => p.id === dialog.parentId)?.name ?? ''}」底下建立子專案`
                : '建立專案'
          }
          onClose={() => setDialog({ kind: 'none' })}
          footer={
            <>
              <button className="btn" onClick={() => setDialog({ kind: 'none' })}>
                取消
              </button>
              <button
                className="btn btn-primary"
                disabled={projectNameDraft.trim() === ''}
                onClick={() => {
                  if (dialog.project) {
                    library.renameProject(dialog.project.id, projectNameDraft);
                    showToast('已更新專案名稱');
                  } else {
                    const id = library.addProject(projectNameDraft, dialog.parentId);
                    if (dialog.parentId) {
                      // 確保新子專案在側邊欄看得到
                      setCollapsedProjects((prev) => {
                        const next = new Set(prev);
                        next.delete(dialog.parentId!);
                        return next;
                      });
                    }
                    setScope({ kind: 'project', projectId: id });
                    showToast(dialog.parentId ? '已建立子專案' : '已建立專案');
                  }
                  setDialog({ kind: 'none' });
                }}
              >
                儲存
              </button>
            </>
          }
        >
          <label className="field">
            <span>專案名稱</span>
            <input
              value={projectNameDraft}
              onChange={(event) => setProjectNameDraft(event.target.value)}
              placeholder="例如：行銷文案"
              autoFocus
            />
          </label>
        </Modal>
      )}

      {dialog.kind === 'import' && (
        <Modal
          title="匯入資料"
          onClose={() => setDialog({ kind: 'none' })}
          footer={
            <>
              <button className="btn" onClick={() => setDialog({ kind: 'none' })}>
                取消
              </button>
              <button
                className="btn"
                onClick={() => {
                  library.mergeAll(dialog.incoming);
                  setDialog({ kind: 'none' });
                  showToast('已合併匯入資料');
                }}
              >
                合併到現有資料
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  library.replaceAll(dialog.incoming);
                  setScope({ kind: 'all' });
                  setSelectedTags([]);
                  setDialog({ kind: 'none' });
                  showToast('已覆蓋匯入資料');
                }}
              >
                覆蓋現有資料
              </button>
            </>
          }
        >
          <div className="confirm-message">
            <p>
              檔案格式檢查通過，包含 <strong>{dialog.incoming.prompts.length}</strong> 則 Prompt、
              <strong>
                {dialog.incoming.prompts.reduce((sum, p) => sum + p.versions.length, 0)}
              </strong>{' '}
              個版本、<strong>{dialog.incoming.projects.length}</strong> 個專案。
            </p>
            <p>
              目前本機有 <strong>{data.prompts.length}</strong> 則 Prompt、
              <strong>{data.projects.length}</strong> 個專案。
            </p>
            <p className="warn">
              「覆蓋現有資料」會刪除目前所有內容與版本歷史且無法復原，建議先執行一次「匯出全部資料」。
              若只是要把另一台電腦的資料帶進來，請選「合併到現有資料」。
            </p>
          </div>
        </Modal>
      )}

      {dialog.kind === 'importError' && (
        <Modal
          title="匯入失敗"
          onClose={() => setDialog({ kind: 'none' })}
          footer={
            <button className="btn btn-primary" onClick={() => setDialog({ kind: 'none' })}>
              我知道了
            </button>
          }
        >
          <div className="confirm-message">
            <p>這個檔案不是有效的 Prompt Library 備份檔：</p>
            <p className="warn">{dialog.message}</p>
            <p>現有資料未被更動。</p>
          </div>
        </Modal>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
