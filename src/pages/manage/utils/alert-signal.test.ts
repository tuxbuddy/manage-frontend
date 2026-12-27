import { describe, expect, it } from 'vitest';
import type { AlertInstance } from '@/manage/api';
import { containerMetric, diagnosisText, evaluationText, stateLabel, stateTheme, targetText } from './alert-signal';

describe('告警生命周期', () => {
  it.each([
    ['closed', 'manual', '人工关闭', 'info'],
    ['resolved', undefined, '历史结案，恢复未核实', 'info'],
    ['resolved', 'observed', '已恢复', 'success'],
    ['resolved', 'upstream', '上游已恢复', 'success'],
    ['firing', undefined, '告警触发', 'danger'],
  ])('%s / %s 分类与颜色独立于诊断', (state, reason, label, theme) => {
    const row = { state, resolution_reason: reason, diagnosis_status: 'succeeded' } as AlertInstance;
    expect(stateLabel(row)).toBe(label);
    expect(stateTheme(row)).toBe(theme);
    expect(diagnosisText(row.diagnosis_status)).toBe('执行成功');
  });
  it('信号缺失与评估错误单独呈现', () => {
    expect(evaluationText('not_evaluated')).toBe('未评估');
    expect(evaluationText('no_data')).toBe('窗口内缺测');
    expect(evaluationText('error')).toBe('评估失败');
    expect(evaluationText('stale')).toBe('无新样本');
    expect(evaluationText('insufficient')).toBe('证据不足');
  });
  it('区分节点指标和容器指标', () => {
    expect(containerMetric('container_series_dropped')).toBe(false);
    expect(containerMetric('container_cpu_throttled')).toBe(true);
    expect(containerMetric('CONTAINER_CPU_THROTTLED')).toBe(true);
    expect(containerMetric(' container_series_dropped ')).toBe(false);
    expect(targetText()).toBe('节点范围');
    expect(targetText('container_id')).toContain('无法确认对象');
    expect(targetText('device', 'sda')).toBe('设备 · sda');
  });
});
