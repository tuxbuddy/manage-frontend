// 内核事件区：规划契约与功能开关（issue #6，依赖 manage-service#8）。
//
// 约束：后端查询接口就绪前，前端【不允许】出现内核事件的真实请求路径。
// 这个测试把「示例/契约数据里没有接口地址」锁下来，防止实现时顺手编一个假地址。
import { describe, expect, it } from 'vitest';
import {
  KERNEL_EVENT_CONTRACT_ROWS,
  KERNEL_EVENT_KIND_LABEL,
  KERNEL_EVENT_PLACEHOLDER_ROWS,
  KERNEL_EVENT_QUALITY_LABEL,
  KERNEL_EVENT_SEVERITY_LABEL,
  KERNEL_EVENTS_FLAG_KEY,
  kernelEventsEnabled,
} from './kernel-events';

describe('内核事件规划契约（manage-service#8）', () => {
  it('占位区说明覆盖存储模型的关键字段（event_id 幂等/observed_at/quality）', () => {
    const fields = KERNEL_EVENT_CONTRACT_ROWS.map((row) => row.field);
    expect(fields).toContain('event_id');
    expect(fields).toContain('observed_at');
    expect(fields).toContain('ingested_at');
    expect(fields).toContain('quality');
  });

  it('事件类型/级别/质量标记都有中文文案', () => {
    expect(KERNEL_EVENT_KIND_LABEL.oom_kill).toBe('OOM Kill');
    expect(KERNEL_EVENT_KIND_LABEL.process_exit).toBe('进程异常退出');
    expect(KERNEL_EVENT_SEVERITY_LABEL.critical).toBe('严重');
    expect(KERNEL_EVENT_QUALITY_LABEL.stale).toContain('补发');
    expect(KERNEL_EVENT_QUALITY_LABEL.unsupported).toContain('不支持');
  });

  it('占位示例行区分「补发过期」与「正常」，演示数据不冒充真实事件', () => {
    expect(KERNEL_EVENT_PLACEHOLDER_ROWS.length).toBeGreaterThan(0);
    expect(KERNEL_EVENT_PLACEHOLDER_ROWS.every((row) => /^demo-/.test(row.event_id))).toBe(true);
    expect(
      KERNEL_EVENT_PLACEHOLDER_ROWS.every((row) => row.observed_at <= row.ingested_at),
    ).toBe(true);
    expect(KERNEL_EVENT_PLACEHOLDER_ROWS.some((row) => row.quality === 'stale')).toBe(true);
  });

  it('契约/示例数据中不含接口路径或 URL（后端 #8 未定路径，禁止发明）', () => {
    const serialized = JSON.stringify({
      contract: KERNEL_EVENT_CONTRACT_ROWS,
      demo: KERNEL_EVENT_PLACEHOLDER_ROWS,
    });
    expect(serialized).not.toMatch(/\/api\//);
    expect(serialized).not.toMatch(/https?:\/\//);
  });
});

describe('功能开关 kernelEventsEnabled', () => {
  it('读取 VITE_KERNEL_EVENTS，非 "1" 一律关闭', () => {
    expect(KERNEL_EVENTS_FLAG_KEY).toBe('VITE_KERNEL_EVENTS');
    // 单测环境未注入该变量 → 关闭（占位区可见，不发请求）。
    expect(kernelEventsEnabled()).toBe(false);
  });
});
