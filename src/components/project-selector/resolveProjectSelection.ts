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

  return {
    id: currentProjectId,
    name: projects.find(project => project.id === currentProjectId)?.name || defaultSelection.name,
  };
};

export default resolveProjectSelection;
