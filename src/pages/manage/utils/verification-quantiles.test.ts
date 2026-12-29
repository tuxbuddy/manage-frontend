import { describe, expect, it } from 'vitest';
import type { VerificationTask, VerifyMetricEvidence, VerifySelector } from '@/manage/api';
import { selectorKey } from './alert-signal';
import { quantileForRow, reportedQuantile, reportedScope, summaryVerdict } from './verification-evidence';

describe('采集端分位数', () => {
  const sel: VerifySelector = { source: 'metric', name: 'custom', agg: 'p99', target_label: 'name', target_value: 'ledger:1' };
  const key = selectorKey(sel);
  const task = { status: 'succeeded', selectors: [sel], reported_quantiles: { [key]: 'p95' } } as VerificationTask;

  it('按标签和聚合方式读取服务端说明，区分输入与再聚合', () => {
    expect(reportedScope(sel, task)).toContain('分段 P95，本轮比较这些点的 P99');
    expect(summaryVerdict(task)).toBe('采样统计达标');
    expect(summaryVerdict(task, 'failed')).toBe('采样统计未达标');
    expect(summaryVerdict(task, 'inconclusive')).toBe('');
    expect(quantileForRow(task, { selector: key } as VerifyMetricEvidence)).toBe('p95');
    expect(reportedQuantile({ ...sel, target_value: 'ledger:2' }, task)).toBe('');
    expect(reportedQuantile({ ...sel, agg: 'avg' }, task)).toBe('');
    expect(quantileForRow(task, { selector: 'other' } as VerifyMetricEvidence)).toBe('');
    expect(reportedQuantile(sel, { ...task, reported_quantiles: { [key]: 'garbage' } })).toBe('');
  });

  it.each(['db_write_p99_ms', 'db_lock_wait_p99_ms', 'db_remote_ack_p99_ms', 'sched.runqlat_p99_ms'])('旧服务的 %s 和直方图查询使用不同口径', name => {
    const gauge = { ...sel, name, agg: 'max' };
    expect(reportedScope(gauge)).toContain('分段 P99，本轮比较这些点的最大值');
    expect(reportedScope({ ...gauge, source: 'bpf', agg: 'p99' })).toBe('');
    expect(reportedQuantile({ ...gauge, name: `${name}_sample` })).toBe('');
    expect(reportedQuantile({ ...gauge, name: 'cpu_usage', agg: 'p99' })).toBe('');
  });
});
