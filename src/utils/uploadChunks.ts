/** 两种上传接口共用服务端确认的分片边界。只有旧会话未返回配置时才用发起值。 */
export function uploadLayout(bytes: number, requestedSize: number, reportedSize?: number, reportedCount?: number) {
  const size = Number(reportedSize ?? requestedSize);
  if (!Number.isSafeInteger(size) || size <= 0 || !Number.isSafeInteger(bytes) || bytes <= 0) {
    throw new Error('文件长度或上传分片大小无效');
  }
  const count = Math.ceil(bytes / size);
  // 和 manage-service 的上传会话上限保持一致，防止按损坏的会话分配超大数组。
  if (count > 100000 || (reportedCount != null && Number(reportedCount) !== count)) {
    throw new Error('上传分片数量与文件大小不一致');
  }
  return { size, count };
}

/** 已保存分片必须和缺片列表互补。旧版服务只返回已保存的索引时，在本地补齐。 */
export function missingIndexes(count: number, saved: number[], missing?: number[]) {
  const present = new Set(saved);
  const expected = Array.from({ length: count }, (_, index) => index).filter((index) => !present.has(index));
  if (present.size !== saved.length || expected.length + present.size !== count) {
    throw new Error('已上传分片索引重复或越界');
  }
  if (missing != null) {
    const requested = new Set(missing);
    if (missing.length !== expected.length || expected.some((index) => !requested.has(index))) {
      throw new Error('缺失分片列表与上传进度不一致');
    }
  }
  return expected;
}
