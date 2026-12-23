import { describe, expect, it } from 'vitest';
import { ConcurrencyQueue } from './concurrencyQueue';

describe('ConcurrencyQueue', () => {
  it('限制并发数，失败时也会按入队顺序释放名额', async () => {
    const queue = new ConcurrencyQueue(2);
    const order: number[] = [];
    const tasks = Array.from({ length: 4 }, () => Promise.withResolvers<number>());
    const results = tasks.map((task, index) => queue.run(() => {
      order.push(index);
      return task.promise;
    }));
    expect(order).toEqual([0, 1]);
    tasks[1].reject(new Error('failed'));
    await expect(results[1]).rejects.toThrow('failed');
    expect(order).toEqual([0, 1, 2]);
    tasks[0].resolve(0);
    expect(await results[0]).toBe(0);
    expect(order).toEqual([0, 1, 2, 3]);
    tasks[2].resolve(2);
    tasks[3].resolve(3);
    expect(await Promise.all(results.slice(2))).toEqual([2, 3]);
  });
});
