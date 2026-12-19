// 统一任务接口 → 页面行映射回归（issue #21）：
// Workbench / RepositoryTasks 改用 GET /api/v1/tasks?domain=repository 后，
// 行映射的键、状态口径、时间换算与降级行为在此锁定。
import { describe, expect, it } from 'vitest';
import {
  fromUnifiedRepositoryTask,
  parseTimestampSec,
  toRepositoryTaskRow,
  type RepositoryTaskRow,
} from './unified-task-rows';
import type { UnifiedTaskItem } from '@/manage/api';

function makeItem(overrides: Partial<UnifiedTaskItem> = {}): UnifiedTaskItem {
  return {
    domain: 'repository',
    task_id: 42,
    project_id: 7,
    kind: 'sync',
    state: 'succeeded',
    raw_status: 'success',
    summary: '同步 base 仓库',
    created_at: '2026-01-02T03:04:05Z',
    started_at: '2026-01-02T03:04:06Z',
    finished_at: '2026-01-02T03:05:06Z',
    ...overrides,
  };
}

describe('parseTimestampSec', () => {
  it('解析 RFC3339 字符串为秒级时间戳', () => {
    expect(parseTimestampSec('2026-01-02T03:04:05Z')).toBe(1767323045);
    expect(parseTimestampSec('2026-01-02T03:04:05Z')).toBe(Math.floor(Date.parse('2026-01-02T03:04:05Z') / 1000));
  });

  it('秒与毫秒数字都归一为秒', () => {
    expect(parseTimestampSec(1767323045)).toBe(1767323045);
    expect(parseTimestampSec(1767323045000)).toBe(1767323045);
  });

  it('空值与非法输入返回 0', () => {
    expect(parseTimestampSec(undefined)).toBe(0);
    expect(parseTimestampSec(null)).toBe(0);
    expect(parseTimestampSec('')).toBe(0);
    expect(parseTimestampSec('not-a-time')).toBe(0);
  });
});

describe('fromUnifiedRepositoryTask（工作台行）', () => {
  it('映射 id/状态/标题/耗时；状态保留域内 raw_status 口径', () => {
    const row = fromUnifiedRepositoryTask(makeItem());
    expect(row.key).toBe('repo-42');
    expect(row.source).toBe('repository');
    expect(row.id).toBe(42);
    expect(row.status).toBe('success');
    expect(row.statusText).toBe('已完成');
    expect(row.title).toBe('同步 base 仓库');
    expect(row.target).toBe('同步 base 仓库');
    expect(row.createdAt).toBe(1767323045);
    expect(row.finishedAt).toBe(1767323106);
    expect(row.durationSec).toBe(61);
  });

  it('summary 缺失时以任务 id 兜底标题与目标', () => {
    const row = fromUnifiedRepositoryTask(makeItem({ summary: undefined }));
    expect(row.title).toBe('仓库任务 #42');
    expect(row.target).toBe('仓库任务 #42');
  });

  it('raw_status 缺失时回落统一 state', () => {
    const row = fromUnifiedRepositoryTask(makeItem({ raw_status: '', state: 'failed' }));
    expect(row.status).toBe('failed');
    expect(row.statusText).toBe('失败');
  });

  it('投影缺 repository_id：重试/取消禁用、原因为空（服务端补字段后恢复）', () => {
    const row = fromUnifiedRepositoryTask(makeItem());
    expect(row.repositoryId).toBeUndefined();
    expect(row.canRetry).toBe(false);
    expect(row.canCancel).toBe(false);
    expect(row.reason).toBe('');
    expect(row.nodeDeleted).toBe(false);
  });
});

describe('toRepositoryTaskRow（任务总览行）', () => {
  it('映射 type/status/summary 并预计算秒级排序键', () => {
    const row = toRepositoryTaskRow(makeItem());
    expect(row.key).toBe('42');
    expect(row.id).toBe(42);
    expect(row.type).toBe('sync');
    expect(row.status).toBe('success');
    expect(row.summary).toBe('同步 base 仓库');
    expect(row.created_at).toBe(1767323045);
    expect(row.started_at).toBe(1767323046);
    expect(row.finished_at).toBe(1767323106);
    // 进度字段未投影：按无进度处理（total=0 → 进度列显示 '-'）
    expect(row.total).toBe(0);
    expect(row.succeeded).toBe(0);
    expect(row.failed).toBe(0);
  });

  it('未投影字段置空，操作依赖字段缺省', (): void => {
    const row: RepositoryTaskRow = toRepositoryTaskRow(makeItem());
    expect(row.repository_id).toBeUndefined();
    expect(row.repository_name).toBe('');
    expect(row.trigger).toBeUndefined();
    expect(row.storage_node_name).toBeUndefined();
    expect(row.failure_summary).toBeUndefined();
  });

  it('排序键可直接比较（映射后为数字，不再比较器里 new Date）', () => {
    const a = toRepositoryTaskRow(makeItem({ task_id: 1, created_at: '2026-01-02T00:00:00Z' }));
    const b = toRepositoryTaskRow(makeItem({ task_id: 2, created_at: '2026-01-03T00:00:00Z' }));
    expect(b.created_at - a.created_at).toBeGreaterThan(0);
  });
});
