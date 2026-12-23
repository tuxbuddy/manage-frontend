// counter 分片规划回归（issue #22）：
// 分片边界锚定固定栅格——自动刷新窗口前移时除尾片外边界不变（缓存命中，
// 只重取尾部）；覆盖区间始终 ⊇ 查询窗口（起点不缩水）；片数有上界。
import { describe, expect, it } from 'vitest';
import { planCounterChunks } from './metric-chunks';

const CHUNK = 7200;
const MAX = 12;

describe('planCounterChunks', () => {
  it.each([
    ['1h', 3600],
    ['6h', 6 * 3600],
    ['24h', 86_400],
    ['3d', 3 * 86_400],
    ['7d', 7 * 86_400],
  ])('%s 窗口：片数 ≤ maxChunks+1，完整覆盖 [from, to]，中间片在栅格上', (_, span) => {
    const to = 1_800_000_123; // 非对齐终点，模拟真实时间戳
    const from = to - span;
    const plans = planCounterChunks(from, to, CHUNK, MAX);
    expect(plans.length).toBeLessThanOrEqual(MAX + 1);
    expect(plans[0].start).toBeLessThanOrEqual(from);
    expect(plans[plans.length - 1].end).toBe(to);
    for (let i = 1; i < plans.length; i += 1) {
      // 首尾衔接无空洞
      expect(plans[i].start).toBe(plans[i - 1].end);
    }
    // 除尾片外每片长度都是栅格对齐的 chunkLength
    const chunkLength = plans.length > 1 ? plans[0].end - plans[0].start : CHUNK;
    plans.slice(0, -1).forEach((plan) => {
      expect(plan.end - plan.start).toBe(chunkLength);
      expect(chunkLength % CHUNK).toBe(0);
    });
  });

  it('窗口小幅前移（自动刷新 +30s）时除尾片外边界不变——缓存可命中', () => {
    const to1 = 1_800_000_000;
    const to2 = to1 + 30;
    ['24h', '7d'].forEach((label) => {
      const span = label === '24h' ? 86_400 : 7 * 86_400;
      const plans1 = planCounterChunks(to1 - span, to1, CHUNK, MAX);
      const plans2 = planCounterChunks(to2 - span, to2, CHUNK, MAX);
      // 旧计划里除尾片外的分片键全部保留（缓存命中）；to 恰好跨栅格时
      // 会多出一个新尾片，长度可能 +1，但既有分片键不变。
      for (let i = 0; i < plans1.length - 1; i += 1) {
        expect(`${plans2[i].start}-${plans2[i].end}`).toBe(`${plans1[i].start}-${plans1[i].end}`);
      }
      expect(plans2.length).toBeLessThanOrEqual(plans1.length + 1);
      expect(plans2[plans2.length - 1].end).toBe(to2);
    });
  });

  it('窗口前移跨过栅格时边界整体迁移一次（缓存由淘汰兜底），结构仍完整', () => {
    const to1 = 1_800_000_000;
    const to2 = to1 + CHUNK;
    const plans1 = planCounterChunks(to1 - 86_400, to1, CHUNK, MAX);
    const plans2 = planCounterChunks(to2 - 86_400, to2, CHUNK, MAX);
    expect(plans2[0].start - plans1[0].start).toBe(CHUNK);
    expect(plans2[plans2.length - 1].end).toBe(to2);
    expect(plans2[0].start).toBeLessThanOrEqual(to2 - 86_400);
  });

  it('超短窗口（< 一片）只返回一片且完整覆盖', () => {
    const to = 1_800_000_000;
    const plans = planCounterChunks(to - 600, to, CHUNK, MAX);
    expect(plans.length).toBe(1);
    expect(plans[0].start).toBeLessThanOrEqual(to - 600);
    expect(plans[0].end).toBe(to);
  });
});
