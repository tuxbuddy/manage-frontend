import { describe, expect, it } from 'vitest';
import type { VerificationTask, VerifyMetricEvidence, VerifySummary } from '@/manage/api';
import { deltaText, evidenceWarning, reasonText, sampleText, thresholdText } from './verification-evidence';

const gauge = (n: number): VerifySummary => ({ count: 2, avg: n, p95: n, p99: n, p50: n, max: n, min: n });
function reading(values: Partial<VerifyMetricEvidence> = {}): VerifyMetricEvidence {
  return {
    selector: 'metric:service:margin:avg', before: gauge(-10), after: gauge(-17), delta_pct: 70,
    threshold: 20, direction: 'increase', verdict: 'pass', ...values,
  };
}
function entry(metric?: VerifyMetricEvidence) {
  return {
    status: 'succeeded', evidence_id: 'v-7',
    evidence: { evidence_id: 'v-7', metrics: metric ? [metric] : [] },
  } as VerificationTask;
}

describe('复测数值与判据', () => {
  it('新旧服务器都提示旧负基线，原始结论不变', () => {
    const old = entry(reading());
    expect(evidenceWarning(old)).toContain('方向可能相反');
    expect(old.status).toBe('succeeded');
    expect(old.evidence!.metrics[0].delta_pct).toBe(70);
    expect(evidenceWarning({ ...old, review_reason: 'legacy_signed_baseline' })).toContain('方向可能相反');
    expect(evidenceWarning(entry(reading({ delta_basis: 'absolute_baseline', delta_pct: -70, verdict: 'fail' })))).toBe('');
    expect(evidenceWarning(entry(reading({ verdict: 'inconclusive' })))).toBe('');
    expect(evidenceWarning(entry(reading({ selector: 'metric:signed:margin:p95', before: { ...gauge(10), p95: -4 } }))))
      .toContain('方向可能相反');
  });

  it('不将缺证据、引用冲突、未覆盖的判据视为改善', () => {
    const task = entry(reading({ before: gauge(10) }));
    expect(evidenceWarning(entry())).toContain('证据缺失');
    expect(evidenceWarning({ ...task, evidence_id: 'v-8' })).toContain('证据缺失');
    expect(evidenceWarning({ ...task, review_reason: 'incomplete_criteria' })).toContain('未一一对应');
    expect(evidenceWarning({ ...task, review_reason: 'future_reason' })).not.toBe('');
    expect(evidenceWarning({ ...task, status: 'running', evidence: undefined })).toBe('');
  });

  it('保留小量级与相近数值的不同读数', () => {
    [true, false].forEach((compact) => {
      [[0.002, 0.001], [500.002, 500.001], [0.12345671, 0.12345672]].forEach(([before, after]) => {
        const row = reading({ before: gauge(before), after: gauge(after) });
        expect(sampleText(row, 'before', compact)).not.toBe(sampleText(row, 'after', compact));
      });
    });
    expect(sampleText(reading({ before: { ...gauge(0), count: 0 } }), 'before')).toBe('无样本');
    expect(sampleText(reading({ after: { ...gauge(1), incomplete: true } }), 'after')).toContain('覆盖不足');
    expect(sampleText(reading({ before: gauge(NaN) }), 'before')).toBe('无可用值');
  });

  it('不把略低于阈值的数值舍入到达标的一边', () => {
    expect(deltaText(reading({ delta_pct: 19.989999999999995, verdict: 'fail' }))).toBe('+19.99%');
    expect(deltaText(reading({ delta_pct: 19.999999999, verdict: 'fail' }))).toBe('+19.999999999%');
    expect(deltaText(reading({ delta_pct: 20.017, threshold: 20.01 }))).toBe('+20.017%');
    expect(deltaText(reading({ delta_pct: -0.003, verdict: 'fail' }))).toBe('-0.003%');
    expect(deltaText(reading({ delta_pct: 20 }))).toBe('+20.0%');
    expect(deltaText(reading({ verdict: 'inconclusive' }))).toBe('-');
    expect(deltaText(reading({ delta_pct: Infinity }))).toBe('-');
    expect(thresholdText(reading())).toBe('上升 ≥20%');
    expect(thresholdText(reading({ direction: 'decrease' }))).toBe('下降 ≥20%');
    expect(reasonText('relative improvement out of range')).toContain('超出可计算范围');
  });
});
