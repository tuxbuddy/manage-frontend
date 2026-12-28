// A classic script keeps file:// usable without a server or a package install.
globalThis.A09 = (() => {
  const seats = ['P01', 'P02', 'P03', 'P04', 'P05'];
  const marks = ['object', 'time', 'evidence'];
  const steps = { list: '告警列表', detail: '定位对象和时间', evidence: '查找指标', wait: '等待复测', explain: '解释结果' };
  const reasons = { where: '找不到入口', scope: '不清楚对象', clock: '时间含义', term: '指标或术语', result: '结论含义', system: '操作受阻', other: '其他' };
  const ratings = { A: 'A · 改善', B: 'B · 未改善', C: 'C · 缺测', D: 'D · 曾恢复又限流', closed: 'B · 人工关闭的含义' };
  const grades = { correct: '独立解释正确', assisted: '提示后解释正确', wrong: '误判', unsure: '无法解释', skipped: '未观察' };
  const mistakes = {
    none: '未观察到误读', host: '混淆主机与容器', scope: '看错对象或时间窗',
    metric: '混淆阈值与实测值', recovery: '把告警恢复当成改善', missing: '把缺测当成零或恢复',
    closed: '把人工关闭当成改善', outcome: '混淆复测结论', other: '其他误读',
  };
  const outcomes = { complete: '走完流程', left: '主动退出', blocked: '环境中断', limit: '到约定时限' };
  const pick = (options, val) => (Object.hasOwn(options, val) && typeof val === 'string' ? val : null);
  const number = (n) => (Number.isFinite(n) && n >= 0 && n <= 86400 ? Math.round(n * 1000) / 1000 : null);
  const mapKeys = (keys, get) => Object.fromEntries(keys.map((key) => [key, get(key)]));
  const elapsed = (row, now = Date.now()) => {
    if (row.end != null) return row.end;
    if (!row.start) return 0;
    return Math.max(0, (now - row.start) / 1000);
  };
  function times(row, now = Date.now()) {
    const total = elapsed(row, now);
    const points = marks.map((key) => number(row.marks[key]));
    const found = points.includes(null) ? null : Math.max(...points);
    const waiting = row.waitStart == null ? null : Math.max(0, (row.waitEnd ?? total) - row.waitStart);
    return { total, found, waiting, active: total - (waiting ?? 0) };
  }
  function invalid(row) {
    if (!row.start) return '请先开始观察。';
    if (row.end != null) return '';
    if (!pick(outcomes, row.outcome)) return '请选择结束方式。';
    if (row.outcome !== 'complete' && !pick(steps, row.exit)) return '请记录最后停留的位置。';
    if (row.outcome === 'complete' && row.waitEnd == null) return '请完成复测，或按实际中断位置归档。';
    if (row.outcome === 'complete' && Object.keys(ratings).some((key) => !pick(grades, row.ratings[key]))) {
      return '请逐项记录对复测的解释。未看到的项目选“未观察”。';
    }
    if (!row.misreads.some((key) => pick(mistakes, key))) return '请勾选误读或“未观察到误读”。';
    return '';
  }
  // Only enumerations, anonymous seat numbers and relative durations leave the browser.
  function exportRow(seat, row) {
    const t = times(row);
    const points = mapKeys(marks, (key) => number(row.marks[key]));
    const help = row.help.filter((h) => pick(steps, h.step) && pick(reasons, h.reason) && number(h.at) != null)
      .map((h) => ({ step: h.step, reason: h.reason, at_s: number(h.at) }));
    const independent = t.found != null && !help.some((item) => item.at_s <= t.found);
    return {
      seat, setup_s: number(row.setup), markers_s: points, all_three_s: t.found, independent,
      independent_within_10m: independent && t.found <= 600, help,
      wait_start_s: number(row.waitStart), wait_end_s: number(row.waitEnd),
      wait_s: number(t.waiting), total_s: number(t.total), active_s: number(t.active),
      explanations: mapKeys(Object.keys(ratings), (key) => pick(grades, row.ratings[key]) ?? 'skipped'),
      misreads: Object.keys(mistakes).filter((key) => row.misreads.includes(key)),
      outcome: pick(outcomes, row.outcome), exit_step: row.outcome === 'complete' ? null : pick(steps, row.exit),
    };
  }
  function report(book) {
    const rows = seats.filter((seat) => {
      const row = book[seat];
      return row?.consent === true && row.start > 0 && number(row.end) != null && !invalid({ ...row, end: null });
    }).map((seat) => exportRow(seat, book[seat]));
    return {
      schema: 'tuxbuddy.a09.v1', scenario: 'cgroup-cpu-throttling', source: 'replay', ai: false,
      frontend: 'v0.7.0', service: '59c28163dfc64295c74b9efa56780a615668dee0',
      install_s: number(book.install), target: seats.length, recorded: rows.length,
      independent_within_10m: rows.filter((r) => r.independent_within_10m).length, rows,
    };
  }
  return { seats, marks, steps, reasons, ratings, grades, mistakes, outcomes, elapsed, times, number, invalid, report };
})();
