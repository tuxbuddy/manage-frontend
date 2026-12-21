interface ProjectItem {
  id: string;
  name: string;
}

interface ProjectSelection {
  id: string;
  name: string;
}

const defaultSelection: ProjectSelection = {
  id: 'all',
  name: '全部项目',
};

const parseSearchQuery = (value: unknown): Record<string, unknown> | null => {
  if (typeof value !== 'string') return null;

  try {
    const parsed: unknown = JSON.parse(value);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
};

const resolveProjectSelection = (
  query: Record<string, unknown>,
  projects: ProjectItem[],
): ProjectSelection => {
  const searchQuery = parseSearchQuery(query.searchQuery);
  let currentProjectId = '';
  if (typeof query.cur_project_id === 'string' && query.cur_project_id) {
    currentProjectId = query.cur_project_id;
  } else if (searchQuery && typeof searchQuery.project_id === 'string') {
    currentProjectId = searchQuery.project_id;
  }

  if (!currentProjectId) return defaultSelection;
  // 失效/不可见项目 id（项目被删、无权访问或本地缓存过期）必须回退到
  // 默认选择：此前会返回「生效 id + 全部项目名称」，界面显示全部项目却
  // 带着旧 id 过滤，列表恒为空且用户难以察觉。
  const matched = projects.find((project) => project.id === currentProjectId);
  if (!matched) return defaultSelection;

  return { id: matched.id, name: matched.name };
};

export default resolveProjectSelection;
