import { describe, expect, it } from 'vitest';

import resolveProjectSelection from './resolveProjectSelection';

const projects = [
  { id: 'project-1', name: 'Project One' },
  { id: 'project-2', name: 'Project Two' },
];

describe('resolveProjectSelection', () => {
  it('falls back to the default selection for malformed JSON', () => {
    expect(resolveProjectSelection({ searchQuery: '{invalid' }, projects)).toEqual({
      id: 'all',
      name: '全部项目',
    });
  });

  it('falls back to the default selection for a string array', () => {
    expect(resolveProjectSelection({ searchQuery: ['{"project_id":"project-1"}'] }, projects)).toEqual({
      id: 'all',
      name: '全部项目',
    });
  });

  it('selects a project from a valid JSON object', () => {
    expect(resolveProjectSelection({ searchQuery: '{"project_id":"project-2"}' }, projects)).toEqual({
      id: 'project-2',
      name: 'Project Two',
    });
  });

  it('prefers cur_project_id to the search query project', () => {
    expect(
      resolveProjectSelection(
        { cur_project_id: 'project-1', searchQuery: '{"project_id":"project-2"}' },
        projects,
      ),
    ).toEqual({ id: 'project-1', name: 'Project One' });
  });

  it('uses cur_project_id when the search query is malformed', () => {
    expect(resolveProjectSelection({ cur_project_id: 'project-1', searchQuery: '{invalid' }, projects)).toEqual({
      id: 'project-1',
      name: 'Project One',
    });
  });

  it('falls back to the default selection without a project id', () => {
    expect(resolveProjectSelection({ searchQuery: '{"keyword":"test"}' }, projects)).toEqual({
      id: 'all',
      name: '全部项目',
    });
  });

  it('falls back to the default selection for an unknown cur_project_id', () => {
    expect(resolveProjectSelection({ cur_project_id: 'deleted-project' }, projects)).toEqual({
      id: 'all',
      name: '全部项目',
    });
  });

  it('falls back to the default selection for an unknown search query project', () => {
    expect(resolveProjectSelection({ searchQuery: '{"project_id":"missing"}' }, projects)).toEqual({
      id: 'all',
      name: '全部项目',
    });
  });
});
