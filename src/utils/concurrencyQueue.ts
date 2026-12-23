export class ConcurrencyQueue {
  private max: number;

  private running = 0;

  private queue: Array<() => void> = [];

  constructor(max: number) {
    this.max = max;
  }

  run<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const execute = async () => {
        this.running += 1;
        try {
          resolve(await fn());
        } catch (e) {
          reject(e);
        } finally {
          this.running -= 1;
          if (this.queue.length > 0) {
            this.queue.shift()!();
          }
        }
      };

      if (this.running < this.max) {
        execute();
      } else {
        this.queue.push(execute);
      }
    });
  }
}

// 图片请求队列，最大并发 10
export const imageRequestQueue = new ConcurrencyQueue(10);
