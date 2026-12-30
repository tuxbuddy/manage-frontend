// Server totals are JSON integers. Never render a ratio based on a
// rounded number, a partial partition, or an impossible UTC timestamp.
export default function validReplicaCounts(total: number, parts: number[], dated: number, at?: string) {
  if (![total, ...parts, dated].every((n) => Number.isSafeInteger(n) && n >= 0)
    || parts.reduce((sum, n) => sum + n, 0) !== total || dated > total) return false;
  if (!dated) return at === undefined;
  return typeof at === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(at)
    && Number.isFinite(Date.parse(at)) && new Date(at).toISOString().slice(0, 19) === at.slice(0, 19);
}
