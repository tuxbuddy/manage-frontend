/** 顺序解码 UTF-8 分片。结束时冲刷不完整字符，取消后不再向页面派发数据。 */
export default function readTextStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onChunk: (text: string, done: boolean) => void,
  signal?: AbortSignal,
): Promise<void> {
  const decoder = new TextDecoder();
  return new Promise<void>((resolve, reject) => {
    // 每次仅保留一个未完成的 read，长对话也不会积累等待返回的 Promise 链。
    function readNext() {
      if (signal?.aborted) {
        resolve();
        return;
      }
      reader.read().then(({ done, value }) => {
        if (signal?.aborted) {
          resolve();
          return;
        }
        onChunk(done ? decoder.decode() : decoder.decode(value, { stream: true }), done);
        if (done) resolve();
        else readNext();
      }).catch(reject);
    }
    readNext();
  }).finally(() => reader.releaseLock?.());
}
