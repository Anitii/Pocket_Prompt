import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Project, Prompt } from '../types';
import { latestVersion, versionLabel, versionsNewestFirst } from '../types';
import { MarkdownPreview } from './MarkdownPreview';
import { CopyButton } from './CopyButton';
import { formatTime } from '../utils';

interface Props {
  prompt: Prompt;
  projects: Project[];
  /** 從搜尋結果點進來時，額外展開並捲動到該版本 */
  initialVersionId?: string | null;
  onClose: () => void;
  onEditVersion: (versionId: string) => void;
  onRestoreVersion: (versionId: string) => void;
  onDeleteVersion: (versionId: string) => void;
  onUpdateVersionInfo: (versionId: string, info: { name: string; note: string }) => void;
}

export function VersionHistoryDialog({
  prompt,
  projects,
  initialVersionId,
  onClose,
  onEditVersion,
  onRestoreVersion,
  onDeleteVersion,
  onUpdateVersionInfo,
}: Props) {
  const latest = latestVersion(prompt);
  const history = versionsNewestFirst(prompt);

  // 首次開啟時只展開最新版本；由搜尋結果進入時一併展開目標版本。
  // 之後完全由使用者控制，可以同時展開多個，也可以全部收合。
  const [openIds, setOpenIds] = useState<Set<string>>(() => {
    const initial = new Set<string>([latest.id]);
    if (initialVersionId) initial.add(initialVersionId);
    return initial;
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');

  const bodyRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLElement>(null);

  const projectName = prompt.projectId
    ? projects.find((p) => p.id === prompt.projectId)?.name ?? '未分類'
    : '未分類';

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // 從搜尋結果進入時捲動到命中的版本
  useLayoutEffect(() => {
    if (initialVersionId && targetRef.current) {
      targetRef.current.scrollIntoView({ block: 'start' });
    }
  }, [initialVersionId]);

  const toggle = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startEdit = (versionId: string, name: string, note: string) => {
    setNameDraft(name);
    setNoteDraft(note);
    setEditingId(versionId);
    setOpenIds((prev) => new Set(prev).add(versionId));
  };

  const allCollapsed = openIds.size === 0;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="version-history-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`版本紀錄：${prompt.title}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <h2>
            <span className="modal-title-text" title={prompt.title || '未命名 Prompt'}>
              版本紀錄・{prompt.title || '未命名 Prompt'}
            </span>
            <span className="head-sub muted small">
              📁 {projectName}　{prompt.versions.length} 個版本
            </span>
          </h2>
          <div className="card-actions modal-head-actions">
            <button
              className="btn btn-small"
              onClick={() =>
                setOpenIds(allCollapsed ? new Set(history.map((v) => v.id)) : new Set())
              }
            >
              {allCollapsed ? '全部展開' : '全部收合'}
            </button>
            <button className="icon-btn" onClick={onClose} aria-label="關閉">
              ✕
            </button>
          </div>
        </header>

        <div className="vh-body" ref={bodyRef}>
          <p className="muted small vh-hint">由新到舊排列，點標題列可展開或收合；可同時展開多個版本比較。</p>

          {history.map((version) => {
            const isOpen = openIds.has(version.id);
            const isLatest = version.versionNumber === latest.versionNumber;
            return (
              <section
                key={version.id}
                className={`vh-item${isOpen ? ' is-open' : ''}${isLatest ? ' is-latest' : ''}`}
                ref={version.id === initialVersionId ? targetRef : undefined}
              >
                {/* 時間軸節點 */}
                <span className="vh-dot" aria-hidden="true" />

                {/* 整條標題列都可點擊 */}
                <button
                  className="vh-head"
                  onClick={() => toggle(version.id)}
                  aria-expanded={isOpen}
                  aria-controls={`vh-panel-${version.id}`}
                >
                  <span className="vh-head-main">
                    <span className="vh-head-title">
                      <span className={`badge${isLatest ? ' badge-latest' : ''}`}>
                        v{version.versionNumber}
                      </span>
                      <span className="version-name">{versionLabel(version)}</span>
                      {isLatest && <span className="tag-latest">目前版本</span>}
                    </span>
                    <span className="muted small vh-head-time">
                      更新於 {formatTime(version.updatedAt)}
                    </span>
                  </span>
                  <span className="spacer" />
                  <span className="vh-chevron" aria-hidden="true">
                    {isOpen ? '⌃' : '⌄'}
                  </span>
                </button>

                <div className="vh-panel-wrap" id={`vh-panel-${version.id}`}>
                  <div className="vh-panel">
                    <div className="vh-panel-inner">
                      <div className="vh-actions">
                        <CopyButton
                          text={version.content}
                          label="複製此版本"
                          title={`複製 v${version.versionNumber} 的原始內容`}
                        />
                        <button
                          className="btn btn-small"
                          onClick={() =>
                            onRestoreVersion(version.id)
                          }
                          title={`以 v${version.versionNumber} 的內容建立 v${prompt.latestVersionNumber + 1}`}
                        >
                          以此版本建立 v{prompt.latestVersionNumber + 1}
                        </button>
                        <button
                          className="btn btn-small"
                          onClick={() => startEdit(version.id, version.name, version.note)}
                        >
                          編輯名稱／說明
                        </button>
                        <button
                          className="btn btn-small"
                          onClick={() => onEditVersion(version.id)}
                        >
                          編輯內容
                        </button>
                        <button
                          className="btn btn-small btn-danger-ghost"
                          onClick={() => onDeleteVersion(version.id)}
                          disabled={prompt.versions.length <= 1}
                          title={
                            prompt.versions.length <= 1
                              ? '至少要保留一個版本'
                              : `刪除 v${version.versionNumber}，其餘版本編號會順延`
                          }
                        >
                          刪除此版本
                        </button>
                        <span className="spacer" />
                        <span className="muted small">
                          建立於 {formatTime(version.createdAt)}
                          {version.updatedAt !== version.createdAt && (
                            <>　最後儲存 {formatTime(version.updatedAt)}</>
                          )}
                        </span>
                      </div>

                      {editingId === version.id ? (
                        <div className="new-version-form">
                          <div className="editor-meta">
                            <label className="field field-grow">
                              <span>版本名稱（選填）</span>
                              <input
                                value={nameDraft}
                                onChange={(event) => setNameDraft(event.target.value)}
                                placeholder="未命名版本"
                                autoFocus
                              />
                            </label>
                            <label className="field field-grow">
                              <span>修改說明（選填）</span>
                              <input
                                value={noteDraft}
                                onChange={(event) => setNoteDraft(event.target.value)}
                                placeholder="這個版本改了什麼"
                              />
                            </label>
                          </div>
                          <div className="form-actions">
                            <button className="btn btn-small" onClick={() => setEditingId(null)}>
                              取消
                            </button>
                            <button
                              className="btn btn-small btn-primary"
                              onClick={() => {
                                onUpdateVersionInfo(version.id, {
                                  name: nameDraft,
                                  note: noteDraft,
                                });
                                setEditingId(null);
                              }}
                            >
                              儲存名稱／說明
                            </button>
                          </div>
                        </div>
                      ) : (
                        version.note.trim() !== '' && (
                          <p className="detail-note">修改說明：{version.note}</p>
                        )
                      )}

                      <div className="vh-content">
                        <MarkdownPreview content={version.content} />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
