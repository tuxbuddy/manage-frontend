import { describe, expect, it, vi } from 'vitest';
import {
  changeRepositoryColumns,
  normalizeRepositoryColumns,
  readRepositoryColumns,
  saveRepositoryColumns,
  useRepositoryColumns,
} from './table-columns';
import type { RepositoryColumnOption } from './table-columns';

const options: RepositoryColumnOption[] = [
  { value: 'name', label: '名称', required: true },
  { value: 'summary', label: '系统/版本', conflicts: ['system', 'version'] },
  { value: 'system', label: '系统', conflicts: ['summary'] },
  { value: 'version', label: '版本', conflicts: ['summary'] },
  { value: 'status', label: '状态' },
  { value: 'op', label: '操作', required: true },
];
const defaults = ['name', 'summary', 'status', 'op'];

describe('repository table column preferences', () => {
  it('keeps identity and actions while filtering unknown and duplicated keys', () => {
    expect(normalizeRepositoryColumns(['system', 'system', 'unknown'], options, defaults)).toEqual([
      'name',
      'system',
      'op',
    ]);
    expect(normalizeRepositoryColumns([], options, defaults)).toEqual(['name', 'op']);
  });

  it('replaces a combined column when an individual field is selected', () => {
    expect(changeRepositoryColumns(defaults, [...defaults, 'system'], options, defaults)).toEqual([
      'name',
      'system',
      'status',
      'op',
    ]);
    expect(
      changeRepositoryColumns(
        ['name', 'system', 'version', 'op'],
        ['name', 'system', 'version', 'summary', 'op'],
        options,
        defaults,
      ),
    ).toEqual(['name', 'summary', 'op']);
  });

  it('falls back for malformed, old-version and unrecognized preferences', () => {
    [
      'invalid json',
      '{"version":0,"columns":["name"]}',
      '{"version":1,"columns":[false]}',
      '{"version":1,"columns":["removed-column"]}',
    ].forEach((value) => {
      expect(readRepositoryColumns('test', options, defaults, { getItem: () => value, setItem: vi.fn() })).toEqual(
        defaults,
      );
    });
  });

  it('persists only versioned column IDs and tolerates unavailable storage', () => {
    const setItem = vi.fn();
    saveRepositoryColumns('test', defaults, { getItem: vi.fn(), setItem });
    expect(setItem).toHaveBeenCalledWith('test', JSON.stringify({ version: 1, columns: defaults }));
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readRepositoryColumns('test', options, defaults, blocked)).toEqual(defaults);
    expect(() => saveRepositoryColumns('test', defaults, blocked)).not.toThrow();
  });

  it('separates repository and task preferences without API state', () => {
    window.localStorage.clear();
    const repositories = useRepositoryColumns('repositories', options, defaults);
    const tasks = useRepositoryColumns('tasks', options, defaults);
    repositories.setSelectedColumns(['system']);
    expect(repositories.selectedColumnKeys.value).toEqual(['name', 'system', 'op']);
    expect(tasks.selectedColumnKeys.value).toEqual(defaults);
    expect(useRepositoryColumns('repositories', options, defaults).selectedColumnKeys.value).toEqual([
      'name',
      'system',
      'op',
    ]);
    window.localStorage.clear();
  });
});
