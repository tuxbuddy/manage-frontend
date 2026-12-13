// 内核事件展示辅助（issue #5/#6）。
//
// kind 命名表必须与 manage-service internal/app/bpfevent 的共享命名表
// （bpf-event/v1，与 manage-agent 同序同文）保持一致；本测试锁住
// kind 名单、固定单位与文案映射，防止前端擅自改名或发明 kind。
import { describe, expect, it } from 'vitest';
import {
  KERNEL_KIND_CATALOG,
  KERNEL_KIND_LABEL,
  KERNEL_QUALITY_HINT,
  KERNEL_QUALITY_LABEL,
  KERNEL_SEVERITY_LABEL,
  kindIcon,
  kernelKindLabel,
  parseJSONObject,
  qualityTagTheme,
  severityIcon,
  severityTagTheme,
} from './kernel-events';

describe('kind 命名表（manage-service bpfevent.EventKinds 同序同文）', () => {
  it('共 15 类，kind 与固定单位逐一锚定', () => {
    expect(KERNEL_KIND_CATALOG.map((item) => item.kind)).toEqual([
      'sched.runqlat',
      'blockio.latency',
      'net.tcp_retrans',
      'memory.oom',
      'vfs.read',
      'vfs.write',
      'vfs.open',
      'vfs.fsync',
      'memory.major_fault',
      'memory.direct_reclaim',
      'net.skb_drop',
      'irq.hardirq',
      'irq.softirq',
      'sched.wakeup_latency',
      'sched.migrations',
    ]);
    expect(KERNEL_KIND_CATALOG.find((item) => item.kind === 'sched.runqlat')?.unit).toBe('nanoseconds');
    expect(KERNEL_KIND_CATALOG.find((item) => item.kind === 'blockio.latency')?.unit).toBe('microseconds');
    expect(KERNEL_KIND_CATALOG.find((item) => item.kind === 'net.tcp_retrans')?.unit).toBe('count');
  });

  it('每类都有非空中文名，未知 kind 原样返回', () => {
    expect(KERNEL_KIND_CATALOG.every((item) => item.label.length > 0)).toBe(true);
    expect(kernelKindLabel('memory.oom')).toBe('OOM Kill');
    expect(kernelKindLabel('custom.unknown')).toBe('custom.unknown');
  });

  it('标签映射与命名表一致', () => {
    expect(Object.keys(KERNEL_KIND_LABEL).length).toBe(KERNEL_KIND_CATALOG.length);
    expect(KERNEL_KIND_LABEL['vfs.fsync']).toBeTruthy();
  });
});

describe('级别 / 质量文案与主题', () => {
  it('级别主题：critical→danger、warning→warning、其余 default', () => {
    expect(severityTagTheme('critical')).toBe('danger');
    expect(severityTagTheme('warning')).toBe('warning');
    expect(severityTagTheme('info')).toBe('default');
    expect(severityTagTheme('')).toBe('default');
  });

  it('质量主题：valid→success、stale→warning、error→danger、unsupported→default', () => {
    expect(qualityTagTheme('valid')).toBe('success');
    expect(qualityTagTheme('stale')).toBe('warning');
    expect(qualityTagTheme('error')).toBe('danger');
    expect(qualityTagTheme('unsupported')).toBe('default');
  });

  it('stale / unsupported 文案明确标注，不能当作 0 值', () => {
    expect(KERNEL_QUALITY_LABEL.stale).toContain('补发');
    expect(KERNEL_QUALITY_LABEL.unsupported).toContain('不支持');
    expect(KERNEL_QUALITY_HINT.stale).toContain('observed_at');
    expect(KERNEL_QUALITY_HINT.unsupported).toContain('0 值');
    expect(KERNEL_SEVERITY_LABEL.critical).toBe('严重');
  });
});

describe('图标映射', () => {
  it('级别图标（tdesign-icons 实际存在的名称）', () => {
    expect(severityIcon('critical')).toBe('error-circle');
    expect(severityIcon('warning')).toBe('alarm');
    expect(severityIcon('info')).toBe('info-circle');
  });

  it('kind 大类图标按前缀分类', () => {
    expect(kindIcon('net.tcp_retrans')).toBe('internet');
    expect(kindIcon('vfs.fsync')).toBe('save');
    expect(kindIcon('blockio.latency')).toBe('save');
    expect(kindIcon('memory.oom')).toBe('cpu');
    expect(kindIcon('irq.softirq')).toBe('layers');
    expect(kindIcon('sched.runqlat')).toBe('time');
  });
});

describe('parseJSONObject', () => {
  it('labels / payload_json 字符串安全解析', () => {
    expect(parseJSONObject('{"pid":31024}')).toEqual({ pid: 31024 });
    expect(parseJSONObject('not json')).toBeNull();
    expect(parseJSONObject('[1,2]')).toBeNull();
    expect(parseJSONObject('')).toBeNull();
    expect(parseJSONObject(undefined)).toBeNull();
  });
});

describe('展示辅助不发明接口地址', () => {
  it('文案与目录数据中不含 API 路径或 URL', () => {
    const serialized = JSON.stringify({
      catalog: KERNEL_KIND_CATALOG,
      kinds: KERNEL_KIND_LABEL,
      severity: KERNEL_SEVERITY_LABEL,
      quality: KERNEL_QUALITY_LABEL,
      hints: KERNEL_QUALITY_HINT,
    });
    expect(serialized).not.toMatch(/\/api\//);
    expect(serialized).not.toMatch(/https?:\/\//);
  });
});
