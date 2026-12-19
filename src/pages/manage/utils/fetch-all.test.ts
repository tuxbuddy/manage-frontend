// fetchAllPages 分页循环回归（issue #24）：
// 服务端 page_size 上限 100，取全量必须按 100/页循环；cap 封顶 + capped
// 标志供调用方提示「数据不完整」。
import { describe, expect, it, vi } from 'vitest';
import { fetchAllPages } from '@/manage/fetchAll';
import { fetchAllAgents } from './agent-version';

function pageServer(total: number, pageSize = 100) {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    fetch: vi.fn(async (page: number, size: number) => {
      calls += 1;
      expect(size).toBe(pageSize);
      const start = (page - 1) * size;
      const list = Array.from({ length: Math.max(0, Math.min(size, total - start)) }, (_, i) => ({
        id: start + i + 1,
      }));
      return { list, total };
    }),
  };
}

describe('fetchAllPages', () => {
  it('150 条数据按 100/页拉两页，不丢第 101 条', async () => {
    const server = pageServer(150);
    const result = await fetchAllPages(server.fetch);
    expect(result.items.map((item) => item.id)).toEqual(Array.from({ length: 150 }, (_, i) => i + 1));
    expect(result.capped).toBe(false);
    expect(server.fetch).toHaveBeenCalledTimes(2);
  });

  it('空列表只拉一页', async () => {
    const server = pageServer(0);
    const result = await fetchAllPages(server.fetch);
    expect(result.items).toEqual([]);
    expect(result.capped).toBe(false);
    expect(server.fetch).toHaveBeenCalledTimes(1);
  });

  it('超过 cap 截断并置 capped 标志', async () => {
    const server = pageServer(1200);
    const result = await fetchAllPages(server.fetch, { cap: 1000 });
    expect(result.items.length).toBe(1000);
    expect(result.items[999].id).toBe(1000);
    expect(result.capped).toBe(true);
  });

  it('total 缺失时拉满 maxPages 停止；capped 维持 total>cap 口径（不臆测）', async () => {
    const fetch = vi.fn(async (page: number) => ({
      list: Array.from({ length: 100 }, (_, i) => ({ id: (page - 1) * 100 + i + 1 })),
    }));
    const result = await fetchAllPages(fetch, { cap: 300 });
    // 3 页拉满 cap，第 4 页被 maxPages 挡住；total 缺失时无法确认是否还有更多，
    // capped 与 fetchAllAgents 原口径一致：只有明确的 total > cap 才置位。
    expect(result.items.length).toBe(300);
    expect(result.capped).toBe(false);
  });
});

describe('fetchAllAgents（节点特化入口保持既有返回形态）', () => {
  it('返回 { agents, capped } 且保留原始行为', async () => {
    const server = pageServer(150);
    const result = await fetchAllAgents<{ id: number; agent_version?: string }>(server.fetch);
    expect(result.agents.length).toBe(150);
    expect(result.agents[100].id).toBe(101);
    expect(result.capped).toBe(false);
  });
});
