import type { Project, Prompt, ViewMode } from '../types';
import { flattenProjects, latestVersion, versionLabel } from '../types';
import { CopyButton } from './CopyButton';
import { formatTime, plainSummary } from '../utils';

export interface HistoryMatch {
  versionId: string;
  versionNumber: number;
}

interface Props {
  prompt: Prompt;
  projects: Project[];
  viewMode: ViewMode;
  /** 關鍵字只出現在歷史版本時，標示命中的版本 */
  historyMatch: HistoryMatch | null;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onMove: (projectId: string | null) => void;
  onTagClick: (tag: string) => void;
  onOpenHistory: (versionId?: string) => void;
}

const VISIBLE_TAGS = 3;

export function PromptCard({
  prompt,
  projects,
  viewMode,
  historyMatch,
  onToggleFavorite,
  onEdit,
  onDelete,
  onMove,
  onTagClick,
  onOpenHistory,
}: Props) {
  const latest = latestVersion(prompt);
  const compact = viewMode === 'compact';
  const projectName = prompt.projectId
    ? projects.find((p) => p.id === prompt.projectId)?.name ?? '未分類'
    : '未分類';

  const shownTags = prompt.tags.slice(0, VISIBLE_TAGS);
  const hiddenTags = prompt.tags.slice(VISIBLE_TAGS);

  /* 標籤永遠維持一行：容器不換行且裁切，單一標籤過長時以 … 截斷 */
  const tagChips = (
    <span className="card-tags">
      {shownTags.map((tag) => (
        <button
          key={tag}
          className="chip chip-ghost"
          onClick={() => onTagClick(tag)}
          title={`#${tag}`}
        >
          #{tag}
        </button>
      ))}
      {hiddenTags.length > 0 && (
        <span className="chip chip-more" title={hiddenTags.map((t) => `#${t}`).join('  ')}>
          +{hiddenTags.length}
        </span>
      )}
    </span>
  );

  /* 操作一律使用圖示按鈕，節省卡片空間（皆有 title 與 aria-label） */
  const actions = (
    <div className="card-actions">
      <button
        className={`icon-btn${prompt.isFavorite ? ' is-fav' : ''}`}
        onClick={onToggleFavorite}
        title={prompt.isFavorite ? '取消收藏' : '收藏'}
        aria-label={prompt.isFavorite ? '取消收藏' : '收藏'}
      >
        {prompt.isFavorite ? '★' : '☆'}
      </button>
      {/* 預設複製最新版本 */}
      <CopyButton
        text={latest.content}
        className="icon-btn"
        iconOnly
        title={`複製最新版本 v${latest.versionNumber}`}
      />
      <button className="icon-btn" onClick={onEdit} title="編輯" aria-label="編輯">
        <span aria-hidden="true">✎</span>
      </button>
      <button
        className="icon-btn icon-btn-count"
        onClick={() => onOpenHistory()}
        title={`版本紀錄（${prompt.versions.length} 個版本）`}
        aria-label={`版本紀錄，共 ${prompt.versions.length} 個版本`}
      >
        <span aria-hidden="true">⟲</span>
        <span className="icon-count">{prompt.versions.length}</span>
      </button>
      <button
        className="icon-btn icon-btn-danger"
        onClick={onDelete}
        title="刪除"
        aria-label="刪除"
      >
        <span aria-hidden="true">🗑</span>
      </button>
    </div>
  );

  const projectSelect = (
    <select
      className="project-select"
      value={prompt.projectId ?? ''}
      onChange={(event) => onMove(event.target.value || null)}
      title="移動到其他專案"
      aria-label={`所屬專案：${projectName}`}
    >
      <option value="">📁 未分類</option>
      {flattenProjects(projects).map(({ project, depth }) => (
        <option key={project.id} value={project.id}>
          {'　'.repeat(depth)}
          📁 {project.name}
        </option>
      ))}
    </select>
  );

  /* ------------------------------ 精簡模式 ------------------------------ */
  if (compact) {
    return (
      <article className="card card-compact">
        <div className="compact-row">
          <h3
            className="card-title"
            onClick={() => onOpenHistory()}
            title={prompt.title || '未命名 Prompt'}
          >
            {prompt.title || '未命名 Prompt'}
          </h3>
          <span className="badge badge-latest">v{latest.versionNumber}</span>
          {projectSelect}
          {tagChips}
          <span className="spacer compact-break" />
          <span className="muted small nowrap compact-time">{formatTime(prompt.updatedAt)}</span>
          {actions}
        </div>
        {historyMatch && (
          <button className="history-hit" onClick={() => onOpenHistory(historyMatch.versionId)}>
            🔍 在歷史版本中找到（v{historyMatch.versionNumber}）— 點擊查看
          </button>
        )}
      </article>
    );
  }

  /* ------------------------------ 摘要模式 ------------------------------ */
  return (
    <article className="card">
      <div className="card-top">
        <h3
          className="card-title"
          onClick={() => onOpenHistory()}
          title={prompt.title || '未命名 Prompt'}
        >
          {prompt.title || '未命名 Prompt'}
        </h3>
        {actions}
      </div>

      <div className="card-version-line">
        <span className="badge badge-latest">v{latest.versionNumber}</span>
        <span className="version-name">{versionLabel(latest)}</span>
        <span className="spacer" />
        <span className="muted small nowrap">更新於 {formatTime(prompt.updatedAt)}</span>
      </div>

      <div className="card-meta">
        {projectSelect}
        {tagChips}
      </div>

      {/* 只顯示一行純文字摘要，換行不會撐高卡片 */}
      <p className="prompt-preview" title="完整內容請開啟版本紀錄">
        {plainSummary(latest.content) || '（空白內容）'}
      </p>

      {historyMatch && (
        <button className="history-hit" onClick={() => onOpenHistory(historyMatch.versionId)}>
          🔍 在歷史版本中找到（v{historyMatch.versionNumber}）— 點擊查看
        </button>
      )}
    </article>
  );
}
