import { useEffect, useRef, useState } from 'react';
import type { Project, Prompt } from '../types';
import { flattenProjects, latestVersion, versionLabel } from '../types';
import { loadSyncScroll, saveSyncScroll } from '../storage';
import type { NewVersionInfo, PromptMeta } from '../useLibrary';
import { MarkdownPreview } from './MarkdownPreview';
import { TagInput } from './TagInput';

interface Props {
  /** null 代表新增 Prompt（會自動產生 v1） */
  prompt: Prompt | null;
  /** 要編輯哪一個版本；未指定時使用最新版本 */
  editingVersionId?: string | null;
  projects: Project[];
  tagSuggestions: string[];
  defaultProjectId: string | null;
  onCreatePrompt: (meta: PromptMeta, content: string) => void;
  /** 儲存目前版本：覆寫內容，不增加版本編號 */
  onSaveCurrent: (meta: PromptMeta, versionId: string, content: string) => void;
  /** 建立新版本：保留歷史，自動產生下一個編號 */
  onCreateVersion: (meta: PromptMeta, content: string, info: NewVersionInfo) => void;
  onClose: () => void;
}

const PLACEHOLDER = `# 標題

在這裡撰寫你的 Prompt。

- 支援清單
- 支援 **粗體**、\`程式碼\`

| 欄位 | 說明 |
| --- | --- |
| 表格 | 使用 remark-gfm |

> 引用區塊

\`\`\`ts
const example = "程式碼區塊";
\`\`\`

行內數學式：$E = mc^2$

區塊數學式：

$$
\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}
$$
`;

export function PromptEditor({
  prompt,
  editingVersionId,
  projects,
  tagSuggestions,
  defaultProjectId,
  onCreatePrompt,
  onSaveCurrent,
  onCreateVersion,
  onClose,
}: Props) {
  const editingVersion = prompt
    ? prompt.versions.find((v) => v.id === editingVersionId) ?? latestVersion(prompt)
    : null;

  const [title, setTitle] = useState(prompt?.title ?? '');
  const [content, setContent] = useState(editingVersion?.content ?? '');
  const [projectId, setProjectId] = useState<string | null>(
    prompt ? prompt.projectId : defaultProjectId,
  );
  const [tags, setTags] = useState<string[]>(prompt?.tags ?? []);

  // 建立新版本的選填資訊，只有按下「建立新版本」才會展開
  const [newVersionOpen, setNewVersionOpen] = useState(false);
  const [versionName, setVersionName] = useState('');
  const [versionNote, setVersionNote] = useState('');

  /* --------------------------- 跟隨模式（同步捲動） --------------------------- */

  const [syncScroll, setSyncScroll] = useState(() => loadSyncScroll());
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  // 記住是誰觸發捲動，避免兩邊互相觸發造成無限迴圈
  const drivenBy = useRef<'editor' | 'preview' | null>(null);
  const releaseTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    saveSyncScroll(syncScroll);
  }, [syncScroll]);

  useEffect(() => () => window.clearTimeout(releaseTimer.current), []);

  /** 依捲動比例把另一側帶到相應位置 */
  const syncFrom = (source: 'editor' | 'preview') => {
    if (!syncScroll) return;
    if (drivenBy.current && drivenBy.current !== source) return;

    const from = source === 'editor' ? textareaRef.current : previewRef.current;
    const to = source === 'editor' ? previewRef.current : textareaRef.current;
    if (!from || !to) return;

    const fromMax = from.scrollHeight - from.clientHeight;
    const toMax = to.scrollHeight - to.clientHeight;
    if (fromMax <= 0 || toMax <= 0) return;

    drivenBy.current = source;
    to.scrollTop = (from.scrollTop / fromMax) * toMax;

    window.clearTimeout(releaseTimer.current);
    releaseTimer.current = window.setTimeout(() => {
      drivenBy.current = null;
    }, 120);
  };

  const meta: PromptMeta = { title, projectId, tags };

  const saveCurrent = () => {
    if (!prompt || !editingVersion) {
      onCreatePrompt(meta, content);
      return;
    }
    onSaveCurrent(meta, editingVersion.id, content);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      // Ctrl/Cmd + S 一律是「儲存目前版本」，不會產生新版本
      if ((event.ctrlKey || event.metaKey) && event.key === 's') {
        event.preventDefault();
        saveCurrent();
      }
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  });

  const nextNumber = prompt ? prompt.latestVersionNumber + 1 : 1;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal modal-editor"
        role="dialog"
        aria-modal="true"
        aria-label={prompt ? '編輯 Prompt' : '新增 Prompt'}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <h2>
            {prompt ? '編輯 Prompt' : '新增 Prompt'}
            {editingVersion && (
              <span className="head-sub">
                　編輯中：<span className="badge">v{editingVersion.versionNumber}</span>{' '}
                {versionLabel(editingVersion)}
                {editingVersion.versionNumber !== prompt?.latestVersionNumber && (
                  <span className="warn small">（這不是最新版本）</span>
                )}
              </span>
            )}
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="關閉">
            ✕
          </button>
        </header>

        <div className="editor-meta">
          <label className="field field-grow">
            <span>標題</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：技術文件摘要 Prompt"
              autoFocus
            />
          </label>
          <label className="field">
            <span>專案</span>
            <select
              value={projectId ?? ''}
              onChange={(event) => setProjectId(event.target.value || null)}
            >
              <option value="">未分類</option>
              {flattenProjects(projects).map(({ project, depth }) => (
                <option key={project.id} value={project.id}>
                  {'　'.repeat(depth)}
                  {depth > 0 ? '└ ' : ''}
                  {project.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="editor-meta">
          <label className="field field-grow">
            <span>標籤</span>
            <TagInput tags={tags} suggestions={tagSuggestions} onChange={setTags} />
          </label>
        </div>

        <div className="editor-split">
          <section className="editor-pane">
            <div className="pane-head">
              <span>Markdown 原始文字</span>
              <span className="spacer" />
              {/* 跟隨模式：任一側捲動時，另一側同步到相應位置 */}
              <button
                className={`sync-toggle${syncScroll ? ' is-on' : ''}`}
                onClick={() => setSyncScroll((v) => !v)}
                aria-pressed={syncScroll}
                title={
                  syncScroll
                    ? '跟隨模式開啟中：左右捲動會同步，點擊關閉'
                    : '跟隨模式已關閉：左右各自捲動，點擊開啟'
                }
              >
                <span aria-hidden="true">⇅</span> 跟隨模式：{syncScroll ? '開' : '關'}
              </button>
            </div>
            <textarea
              ref={textareaRef}
              className="editor-textarea"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              onScroll={() => syncFrom('editor')}
              placeholder={PLACEHOLDER}
              spellCheck={false}
            />
          </section>
          <section className="editor-pane">
            <div className="pane-head">即時預覽（Markdown + LaTeX）</div>
            <div className="preview-scroll" ref={previewRef} onScroll={() => syncFrom('preview')}>
              <MarkdownPreview content={content} />
            </div>
          </section>
        </div>

        {newVersionOpen && (
          <div className="new-version-form">
            <div className="new-version-head">
              建立 <span className="badge badge-latest">v{nextNumber}</span>
              <span className="muted small">
                　會保留所有歷史版本；名稱與說明皆為選填
              </span>
            </div>
            <div className="editor-meta">
              <label className="field field-grow">
                <span>版本名稱（選填）</span>
                <input
                  value={versionName}
                  onChange={(event) => setVersionName(event.target.value)}
                  placeholder="例如：加入輸出格式限制"
                  autoFocus
                />
              </label>
              <label className="field field-grow">
                <span>修改說明（選填）</span>
                <input
                  value={versionNote}
                  onChange={(event) => setVersionNote(event.target.value)}
                  placeholder="例如：把摘要從三段改成五段"
                />
              </label>
            </div>
          </div>
        )}

        <footer className="modal-foot">
          <span className="muted small">Ctrl / Cmd + S = 儲存目前版本，Esc 關閉</span>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            取消
          </button>

          {!prompt ? (
            <button className="btn btn-primary" onClick={() => onCreatePrompt(meta, content)}>
              建立 Prompt（v1）
            </button>
          ) : newVersionOpen ? (
            <>
              <button className="btn" onClick={() => setNewVersionOpen(false)}>
                返回
              </button>
              <button
                className="btn btn-primary"
                onClick={() =>
                  onCreateVersion(meta, content, { name: versionName, note: versionNote })
                }
              >
                確認建立 v{nextNumber}
              </button>
            </>
          ) : (
            <>
              <button className="btn" onClick={saveCurrent} title="更新目前版本內容，不增加版本編號">
                儲存目前版本（v{editingVersion?.versionNumber}）
              </button>
              <button
                className="btn btn-primary"
                onClick={() => setNewVersionOpen(true)}
                title="保留歷史版本，另外建立一個新版本"
              >
                建立新版本（v{nextNumber}）
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
