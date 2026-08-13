import type { Project, Scope } from '../types';
import { flattenProjects } from '../types';

interface Props {
  projects: Project[];
  scope: Scope;
  totalCount: number;
  favoriteCount: number;
  uncategorizedCount: number;
  /** 專案自己與子孫專案的 Prompt 總數 */
  countsByProject: Map<string, number>;
  /** 收合起來的專案 id */
  collapsed: Set<string>;
  open: boolean;
  onSelectScope: (scope: Scope) => void;
  onToggleCollapse: (projectId: string) => void;
  onCreateProject: (parentId: string | null) => void;
  onRenameProject: (project: Project) => void;
  onDeleteProject: (project: Project) => void;
  onExport: () => void;
  onImport: () => void;
  onClose: () => void;
}

export function Sidebar({
  projects,
  scope,
  totalCount,
  favoriteCount,
  uncategorizedCount,
  countsByProject,
  collapsed,
  open,
  onSelectScope,
  onToggleCollapse,
  onCreateProject,
  onRenameProject,
  onDeleteProject,
  onExport,
  onImport,
  onClose,
}: Props) {
  const isActive = (candidate: Scope) => {
    if (candidate.kind === 'project' && scope.kind === 'project') {
      return candidate.projectId === scope.projectId;
    }
    return candidate.kind === scope.kind;
  };

  const navItem = (candidate: Scope, label: string, count: number) => (
    <button
      className={`nav-item${isActive(candidate) ? ' is-active' : ''}`}
      onClick={() => {
        onSelectScope(candidate);
        onClose();
      }}
    >
      <span className="nav-label">{label}</span>
      <span className="nav-count">{count}</span>
    </button>
  );

  // 攤平成樹狀清單後，隱藏所有位於收合節點底下的專案
  const rows = flattenProjects(projects);
  const hiddenIds = new Set<string>();
  for (const { project } of rows) {
    if (project.parentId && (collapsed.has(project.parentId) || hiddenIds.has(project.parentId))) {
      hiddenIds.add(project.id);
    }
  }
  const visibleRows = rows.filter(({ project }) => !hiddenIds.has(project.id));

  return (
    <>
      {open && <div className="sidebar-scrim" onClick={onClose} />}
      <aside className={`sidebar${open ? ' is-open' : ''}`}>
        <div className="brand">
          <span className="brand-mark">◆</span>
          <div>
            <div className="brand-name">Prompt Library</div>
            <div className="muted small">離線本機版</div>
          </div>
        </div>

        <nav className="nav-group">
          {navItem({ kind: 'all' }, '全部 Prompt', totalCount)}
          {navItem({ kind: 'favorites' }, '★ 收藏', favoriteCount)}
          {navItem({ kind: 'uncategorized' }, '未分類', uncategorizedCount)}
        </nav>

        <div className="nav-group">
          <div className="nav-group-head">
            <span>專案</span>
            <button
              className="icon-btn"
              onClick={() => onCreateProject(null)}
              title="建立最上層專案"
              aria-label="建立最上層專案"
            >
              ＋
            </button>
          </div>
          {visibleRows.length === 0 && <p className="muted small pad">尚未建立專案</p>}

          {visibleRows.map(({ project, depth, hasChildren }) => {
            const isCollapsed = collapsed.has(project.id);
            return (
              <div
                key={project.id}
                className={`nav-item nav-project${
                  isActive({ kind: 'project', projectId: project.id }) ? ' is-active' : ''
                }`}
                style={{ paddingLeft: 10 + depth * 14 }}
              >
                {hasChildren ? (
                  <button
                    className="nav-twisty"
                    onClick={() => onToggleCollapse(project.id)}
                    aria-expanded={!isCollapsed}
                    title={isCollapsed ? '展開子專案' : '收合子專案'}
                    aria-label={isCollapsed ? `展開 ${project.name} 的子專案` : `收合 ${project.name} 的子專案`}
                  >
                    {isCollapsed ? '▸' : '▾'}
                  </button>
                ) : (
                  <span className="nav-twisty nav-twisty-empty" aria-hidden="true" />
                )}

                <button
                  className="nav-label nav-label-btn"
                  onClick={() => {
                    onSelectScope({ kind: 'project', projectId: project.id });
                    onClose();
                  }}
                  title={project.name}
                >
                  {project.name}
                </button>
                <span className="nav-count">{countsByProject.get(project.id) ?? 0}</span>
                <span className="nav-tools">
                  <button
                    className="icon-btn icon-btn-sm"
                    onClick={() => onCreateProject(project.id)}
                    title="新增子專案"
                    aria-label={`在 ${project.name} 底下新增子專案`}
                  >
                    ＋
                  </button>
                  <button
                    className="icon-btn icon-btn-sm"
                    onClick={() => onRenameProject(project)}
                    title="修改名稱"
                    aria-label={`修改專案名稱：${project.name}`}
                  >
                    ✎
                  </button>
                  <button
                    className="icon-btn icon-btn-sm"
                    onClick={() => onDeleteProject(project)}
                    title="刪除專案"
                    aria-label={`刪除專案：${project.name}`}
                  >
                    🗑
                  </button>
                </span>
              </div>
            );
          })}
        </div>

        <div className="nav-group">
          <div className="nav-group-head">
            <span>備份與還原</span>
          </div>
          <button className="nav-item nav-action" onClick={onExport}>
            <span className="nav-label">⭳ 匯出全部資料</span>
          </button>
          <button className="nav-item nav-action" onClick={onImport}>
            <span className="nav-label">⭱ 匯入資料</span>
          </button>
          <p className="muted small pad">
            資料存在此瀏覽器的 LocalStorage，換電腦時請先匯出 JSON。
          </p>
        </div>
      </aside>
    </>
  );
}
