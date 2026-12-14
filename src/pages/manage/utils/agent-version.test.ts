// Agent 版本漂移视图的纯逻辑（issue #13）。
import { describe, expect, it, vi } from 'vitest';
import {
  COMMAND_CHANNEL_MIN_VERSION,
  UNKNOWN_VERSION,
  compareVersions,
  emptyAgentVersionSummary,
  fetchAllAgents,
  isVersionBelow,
  manifestLatestVersion,
  maxVersion,
  summarizeAgentVersions,
} from './agent-version';

describe('版本比较（含 -srctags 后缀）', () => {
  it('逐段数字比较，短的补 0', () => {
    expect(compareVersions('0.2.5', '0.2.2')).toBe(1);
    expect(compareVersions('0.2.1', '0.2.2')).toBe(-1);
    expect(compareVersions('0.2', '0.2.0')).toBe(0);
    expect(compareVersions('1.0.0', '0.9.9')).toBe(1);
  });

  it('后缀不参与核心比较（0.2.5-srctags 视作 0.2.5）', () => {
    expect(compareVersions('0.2.5-srctags', '0.2.5')).toBe(0);
    expect(compareVersions('0.2.5-srctags', '0.2.2-srctags')).toBe(1);
    expect(compareVersions('0.1.1', '0.2.1')).toBe(-1);
  });

  it('空版本按 0 处理，比较不抛错', () => {
    expect(compareVersions('', '0.1.0')).toBe(-1);
    expect(compareVersions(undefined, undefined)).toBe(0);
  });

  it('isVersionBelow：空/未知一律按低于处理', () => {
    expect(isVersionBelow('0.1.1', COMMAND_CHANNEL_MIN_VERSION)).toBe(true);
    expect(isVersionBelow('0.2.1', COMMAND_CHANNEL_MIN_VERSION)).toBe(true);
    expect(isVersionBelow('0.2.2-srctags', COMMAND_CHANNEL_MIN_VERSION)).toBe(false);
    expect(isVersionBelow('0.2.5-srctags', COMMAND_CHANNEL_MIN_VERSION)).toBe(false);
    expect(isVersionBelow('', COMMAND_CHANNEL_MIN_VERSION)).toBe(true);
    expect(isVersionBelow(UNKNOWN_VERSION, COMMAND_CHANNEL_MIN_VERSION)).toBe(true);
  });

  it('maxVersion 跳过空值与未知桶', () => {
    expect(maxVersion(['0.1.1', '', '0.2.5-srctags', UNKNOWN_VERSION, '0.2.2-srctags'])).toBe('0.2.5-srctags');
    expect(maxVersion(['', UNKNOWN_VERSION])).toBe('');
  });

  it('manifestLatestVersion 取各平台最新版本的最大值', () => {
    expect(
      manifestLatestVersion({
        latest: [
          { os: 'linux', arch: 'amd64', version: '0.2.5' },
          { os: 'linux', arch: 'arm64', version: '0.3.0' },
        ],
      }),
    ).toBe('0.3.0');
    expect(manifestLatestVersion(undefined)).toBe('');
    expect(manifestLatestVersion({ latest: [] })).toBe('');
  });
});

describe('版本分布 summarizeAgentVersions（43 环境口径）', () => {
  const fleet = [
    ...Array.from({ length: 20 }, () => ({ agent_version: '0.2.5-srctags' })),
    { agent_version: '0.2.2-srctags' },
    { agent_version: '0.2.1' },
    { agent_version: '0.1.1' },
  ];

  it('按数量倒序给出分布，机群最高版本为参照（无清单时）', () => {
    const summary = summarizeAgentVersions(fleet);
    expect(summary.total).toBe(23);
    expect(summary.stats.map((stat) => [stat.version, stat.count])).toEqual([
      ['0.2.5-srctags', 20],
      ['0.2.2-srctags', 1],
      ['0.2.1', 1],
      ['0.1.1', 1],
    ]);
    expect(summary.recommended).toBe('0.2.5-srctags');
    expect(summary.recommendedSource).toBe('fleet');
    // 低于机群最高 = 3 台（0.2.2 / 0.2.1 / 0.1.1）。
    expect(summary.lagging).toBe(3);
    // 低于命令通道下限 0.2.2 = 2 台（0.2.1 / 0.1.1，manage-service#62 实证）。
    expect(summary.lowCommand).toBe(2);
  });

  it('最新版本打 latest 标，命令通道按 0.2.2 下限分界', () => {
    const summary = summarizeAgentVersions(fleet);
    const byVersion = Object.fromEntries(summary.stats.map((stat) => [stat.version, stat]));
    expect(byVersion['0.2.5-srctags'].latest).toBe(true);
    expect(byVersion['0.2.5-srctags'].commandChannelOk).toBe(true);
    expect(byVersion['0.2.2-srctags'].latest).toBe(false);
    expect(byVersion['0.2.2-srctags'].commandChannelOk).toBe(true);
    expect(byVersion['0.2.1'].commandChannelOk).toBe(false);
    expect(byVersion['0.1.1'].commandChannelOk).toBe(false);
  });

  it('清单推荐优先于机群最高；清单更高时整机群都算落后', () => {
    const summary = summarizeAgentVersions(fleet, '0.3.0');
    expect(summary.recommended).toBe('0.3.0');
    expect(summary.recommendedSource).toBe('manifest');
    expect(summary.lagging).toBe(23);
    expect(summary.stats.every((stat) => !stat.latest)).toBe(true);
  });

  it('未上报版本归入「未知」桶：算落后、算低版本，不参与最高版本', () => {
    const summary = summarizeAgentVersions([{ agent_version: '' }, { agent_version: '0.2.5' }]);
    const unknown = summary.stats.find((stat) => stat.version === UNKNOWN_VERSION);
    expect(unknown?.count).toBe(1);
    expect(unknown?.commandChannelOk).toBe(false);
    expect(summary.recommended).toBe('0.2.5');
    expect(summary.lagging).toBe(1);
    expect(summary.lowCommand).toBe(1);
  });

  it('空机群给空摘要（模板免判空）', () => {
    expect(summarizeAgentVersions([])).toEqual(emptyAgentVersionSummary());
  });
});

describe('fetchAllAgents 分页循环', () => {
  it('按 100/页循环拉全，total 小于页大小时提前停', async () => {
    const pages = [
      { list: Array.from({ length: 100 }, (_, i) => ({ agent_version: `0.2.${i % 3}` })), total: 130 },
      { list: Array.from({ length: 30 }, () => ({ agent_version: '0.1.1' })), total: 130 },
    ];
    const fetchPage = vi.fn(async (page: number) => pages[page - 1]);
    const { agents, capped } = await fetchAllAgents(fetchPage);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(agents).toHaveLength(130);
    expect(capped).toBe(false);
  });

  it('超过 cap 封顶并标记 capped', async () => {
    const fetchPage = vi.fn(async () => ({
      list: Array.from({ length: 100 }, () => ({ agent_version: '0.2.5' })),
      total: 500,
    }));
    const { agents, capped } = await fetchAllAgents(fetchPage, 200);
    expect(agents).toHaveLength(200);
    expect(capped).toBe(true);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('空列表立即返回，不空转分页', async () => {
    const fetchPage = vi.fn(async () => ({ list: [], total: 0 }));
    const { agents, capped } = await fetchAllAgents(fetchPage);
    expect(agents).toEqual([]);
    expect(capped).toBe(false);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });
});
