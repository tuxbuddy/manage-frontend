import { describe, expect, it } from 'vitest';
import type { AlertInstance } from '@/manage/api/alerts';
import type { VerificationTask } from '@/manage/api/verify';
import type { Plot } from '@/manage/api/incident';
import { positiveId, caseQuery, drawPlot, relatesToAlert } from './incident';

describe('故障交接与证据范围', () => {
  const alert = { id: 2, project_id: 4, agent_id: 16, resource_id: 'uuid-1', incident_id: 35 } as AlertInstance;
  it('拒绝缺失、复数、负数和不精确的路由标识', () => {
    expect(positiveId('516')).toBe(516);
    expect(positiveId(2)).toBe(2);
    [undefined, null, true, 0, -1, '01', '1.1', '1e1', ['1'], '9007199254740993', ' 1'].forEach(id => {
      expect(positiveId(id)).toBe(0);
    });
    expect(caseQuery(alert)).toEqual({ project_id: 4, alert_id: 2, incident_id: 35 });
    expect(caseQuery({ ...alert, incident_id: 0 }).incident_id).toBeUndefined();
  });

  it('同一节点上的另一条告警、迁移前的对象及跨项目任务不可复用', () => {
    const task = { project_id: 4, agent_id: 16, resource_id: 'uuid-1', case_ref: 'alert:2' } as VerificationTask;
    expect(relatesToAlert(alert, task)).toBe(true);
    [{ project_id: 19 }, { agent_id: 21 }, { resource_id: 'Uuid-1' }, { case_ref: 'alert:21' }, { case_ref: undefined }]
      .forEach(diff => expect(relatesToAlert(alert, { ...task, ...diff })).toBe(false));
  });

  it('空白分钟断开曲线，0 和断点前的峰值保留', () => {
    const point = (value: number) => ({ value, unix: 100, count: 1 });
    const row: Plot = {
      name: 'CPU', label: 'container_id', target: 'A', metric: 'container_cpu_throttled', unit: '%', status: 'ok',
      points: [point(60), point(45), null, point(0), point(Number.NaN), point(22)],
    };
    const { path, dots, min, max } = drawPlot(row);
    expect(dots.map(p => p.slot)).toEqual([0, 1, 3, 5]);
    expect(path.match(/M/g)).toHaveLength(3);
    expect(path.match(/L/g)).toHaveLength(1);
    expect([min, max]).toEqual([0, 100]);
    expect(drawPlot({ ...row, points: [null, null] }).path).toBe('');
  });
});
