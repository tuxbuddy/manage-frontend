import { describe, expect, it } from 'vitest';
import { ACTION_LABEL, actionLabel, summaryLabel } from './ops-labels';

describe('actionLabel', () => {
  it('已知动作展示中文名与 code', () => {
    expect(actionLabel('restart')).toBe('重启（restart）');
    expect(actionLabel('config_fetch')).toBe('配置回取（config_fetch）');
    expect(actionLabel('plugin_action')).toBe('插件操作（plugin_action）');
  });

  it('未知动作原样展示', () => {
    expect(actionLabel('brand_new')).toBe('brand_new');
  });

  it('空值展示占位符', () => {
    expect(actionLabel('')).toBe('-');
    expect(actionLabel(undefined)).toBe('-');
    expect(actionLabel(null)).toBe('-');
  });
});

describe('summaryLabel', () => {
  it('把英文摘要换成中文计数', () => {
    expect(summaryLabel('restart to 2 agents')).toBe('重启 → 2 台主机');
    expect(summaryLabel('config_fetch to 1 agents')).toBe('配置回取 → 1 台主机');
    expect(summaryLabel('plugin_action to 3 agents')).toBe('插件操作 → 3 台主机');
  });

  it('单数 agent 也能解析', () => {
    expect(summaryLabel('restart to 1 agent')).toBe('重启 → 1 台主机');
  });

  it('未知动作保留原始 code', () => {
    expect(summaryLabel('mystery to 4 agents')).toBe('mystery → 4 台主机');
  });

  it('不符合模式的摘要原样返回', () => {
    expect(summaryLabel('自定义摘要')).toBe('自定义摘要');
    expect(summaryLabel('restart to two agents')).toBe('restart to two agents');
  });

  it('空值展示占位符', () => {
    expect(summaryLabel('')).toBe('-');
    expect(summaryLabel(undefined)).toBe('-');
  });

  it('覆盖全部已知动作', () => {
    Object.keys(ACTION_LABEL).forEach((code) => {
      expect(summaryLabel(code + ' to 2 agents')).toContain('→ 2 台主机');
    });
  });
});
