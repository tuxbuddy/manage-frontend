import { describe, expect, it } from 'vitest';
import type { AlertInstance } from '@/manage/api/alerts';
import type { VerificationTask } from '@/manage/api/verify';
import type { IncidentDetail, Plot } from '@/manage/api/incident';
import { positiveId, caseQuery, drawPlot, relatesToAlert, incidentCandidates, matchesMergeSource } from './incident';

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

  it('每个故障保留服务端给出的首条匹配告警，忽略重复、无效和不同范围的候选', () => {
    const row = { ...alert, id: 10, incident_id: 36 };
    const other = { ...row, id: 11, incident_id: 37 };
    const detail = {
      incident: { id: 35, project_id: 4, status: 'open' }, alerts: [alert],
      candidates: [alert, { ...row, project_id: 2 }, { ...row, agent_id: 18 }, { ...row, resource_id: 'different' },
        { ...row, incident_id: 0 }, { ...row, id: 0 }, { ...row, incident_id: 2 ** 54 },
        row, other, { ...row, id: 15 }],
    } as IncidentDetail;
    expect(incidentCandidates(detail)).toEqual([row, other]);
    expect(incidentCandidates(detail, 2)).toEqual([row, other]);
    expect(incidentCandidates(detail, 999)).toEqual([]);
    expect(incidentCandidates({ ...detail, alerts: [] })).toEqual([]);
    expect(incidentCandidates({ ...detail, incident: { ...detail.incident, status: 'closed' } })).toEqual([]);
    expect(incidentCandidates(undefined)).toEqual([]);
  });

  it('合并前重新核对项目、开放状态、故障版本、成员归属及原资源', () => {
    const incident = { id: 35, project_id: 4, status: 'open', version: 2 };
    const source = { incident, alerts: [alert] } as IncidentDetail;
    expect(matchesMergeSource(alert, source)).toBe(true);
    [{ project_id: 5 }, { id: 36 }, { version: 0 }, { status: 'closed' as const }, { status: 'merged' as const }]
      .forEach(change => expect(matchesMergeSource(alert, { ...source, incident: { ...source.incident, ...change } })).toBe(false));
    [{ project_id: 5 }, { incident_id: 36 }, { id: 3 }, { resource_id: 'new' }, { agent_id: 77 }]
      .forEach(change => expect(matchesMergeSource(alert, { ...source, alerts: [{ ...alert, ...change }] })).toBe(false));
    expect(matchesMergeSource(alert, { ...source, alerts: [] })).toBe(false);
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
