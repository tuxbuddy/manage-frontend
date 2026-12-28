// Local comparison only. No participant linkage or remote data collection.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import './record.js';

const study = globalThis.A09;
const base = study.report({});
const seats = ['R01', 'R02', 'R03', 'R04', 'R05'];
const fields = ['frontend', 'service', 'guide'];
const mapKeys = (keys, fn) => Object.fromEntries(keys.map((key) => [key, fn(key)]));
const codes = (options, value) => typeof value === 'string' && Object.hasOwn(options, value);
const time = (value) => value != null && study.number(value) === value;
const close = (a, b) => time(a) && Math.abs(a - b) < 0.0011;
const version = (v) => typeof v === 'string' && /^(?:v\d{1,4}\.\d{1,4}\.\d{1,4}|[0-9a-f]{40})$/.test(v);

function requireValue(ok, error) {
  if (!ok) throw new Error(error);
}

function exact(obj, keys) {
  requireValue(obj && typeof obj === 'object' && !Array.isArray(obj)
    && Object.keys(obj).length === keys.length && keys.every((key) => Object.hasOwn(obj, key)),
  '字段有缺失或包含表外内容，停止汇总。');
}

function validateRow(row) {
  exact(row, ['seat', 'setup_s', 'markers_s', 'all_three_s', 'independent', 'independent_within_10m',
    'help', 'wait_start_s', 'wait_end_s', 'wait_s', 'total_s', 'active_s', 'explanations',
    'misreads', 'outcome', 'exit_step']);
  const { wait_start_s: start, wait_end_s: end, total_s: total, wait_s: wait } = row;
  requireValue(time(total) && time(row.setup_s) && codes(study.outcomes, row.outcome)
    && (row.outcome === 'complete' ? row.exit_step === null && end !== null : codes(study.steps, row.exit_step)),
  '结束方式、退出步骤或用时缺失。');
  const inRun = (t) => time(t) && t <= total;
  requireValue(start === null ? end === null && wait === null
    : inRun(start) && (end === null || (inRun(end) && end >= start)) && close(wait, (end ?? total) - start),
  '等待时间不一致。');
  requireValue(close(row.active_s, total - (wait ?? 0)), '操作时间不一致。');
  exact(row.markers_s, study.marks);
  const points = Object.values(row.markers_s);
  requireValue(points.every((t) => t === null || (inRun(t) && t <= (start ?? total))), '打点超出观察区间。');
  const found = points.includes(null) ? null : Math.max(...points);
  requireValue(Array.isArray(row.help), '求助记录缺失。');
  row.help.forEach((item, i) => {
    exact(item, ['step', 'reason', 'at_s']);
    requireValue(codes(study.steps, item.step) && codes(study.reasons, item.reason)
      && inRun(item.at_s) && (!i || item.at_s >= row.help[i - 1].at_s), '求助记录不一致。');
  });
  const independent = found !== null && !row.help.some((item) => item.at_s <= found);
  requireValue(found === row.all_three_s && row.independent === independent
    && row.independent_within_10m === (independent && found <= 600), '独立完成结果与打点不符。');
  exact(row.explanations, Object.keys(study.ratings));
  requireValue(Object.values(row.explanations).every((v) => codes(study.grades, v)
    && (end !== null || v === 'skipped')), '未观察到复测结果或解释选项无效。');
  const choices = row.misreads;
  requireValue(Array.isArray(choices) && choices.length > 0 && new Set(choices).size === choices.length
    && choices.every((v) => codes(study.mistakes, v)) && (choices.length === 1 || !choices.includes('none')),
  '误读记录不一致。');
}

function validate(data, repeat) {
  exact(data, [...Object.keys(base), ...(repeat ? ['guide', 'baseline_guide', 'new_cohort', 'same_task'] : [])]);
  const allowed = repeat ? seats : study.seats;
  requireValue(data.schema === (repeat ? 'tuxbuddy.b10.v1' : base.schema) && data.target === 5
    && data.ai === false && data.source === base.source && data.scenario === base.scenario,
  '轮次或任务条件不同。');
  if (repeat) {
    requireValue(data.new_cohort === true && data.same_task === true && version(data.baseline_guide)
      && fields.every((k) => version(data[k]))
      && (base.frontend !== data.frontend || base.service !== data.service || data.baseline_guide !== data.guide),
    '请确认新用户、相同任务以及至少一项已改进版本。');
  } else {
    requireValue(data.frontend === base.frontend && data.service === base.service, '首轮版本不匹配。');
  }
  const { rows } = data;
  requireValue(Array.isArray(rows) && rows.length === data.recorded && rows.length <= allowed.length
    && new Set(rows.map((r) => r.seat)).size === rows.length && rows.every((r) => allowed.includes(r.seat))
    && (time(data.install_s) || (!rows.length && data.install_s === null)), '席位重复或归档不完整。');
  rows.forEach(validateRow);
  requireValue(data.independent_within_10m === rows.filter((r) => r.independent_within_10m).length,
    '人数与记录不符。');
}

function histogram(options, items) {
  return mapKeys(Object.keys(options), (key) => items.filter((v) => v === key).length);
}

function median(items) {
  const values = items.filter(time).sort((a, b) => a - b);
  const n = values.length;
  const mid = Math.floor(n / 2);
  return { observed: n, median_s: n ? (values[mid] + values[n - 1 - mid]) / 2 : null };
}

function summary(data, guide) {
  const { rows, frontend, service } = data;
  const help = rows.flatMap((row) => row.help);
  return {
    versions: { frontend, service, guide }, recorded: rows.length, target: 5,
    independent_within_10m: data.independent_within_10m, install_s: data.install_s,
    durations: mapKeys(['setup_s', 'all_three_s', 'wait_s', 'active_s', 'total_s'],
      (k) => median(rows.map((row) => row[k]))),
    outcomes: histogram(study.outcomes, rows.map((row) => row.outcome)),
    exit_steps: histogram(study.steps, rows.map((row) => row.exit_step)),
    asked: rows.filter((row) => row.help.length > 0).length,
    help_steps: histogram(study.steps, help.map((h) => h.step)),
    help_reasons: histogram(study.reasons, help.map((h) => h.reason)),
    explanations: mapKeys(Object.keys(study.ratings),
      (key) => histogram(study.grades, rows.map((row) => row.explanations[key]))),
    misreads: histogram(study.mistakes, rows.flatMap((row) => row.misreads)),
  };
}

function completeBaseline(data) {
  validate(data, false);
  requireValue(data.recorded === 5, '首轮尚未归档五名首次使用者，暂不启动复测。');
}

export function compare(before, after) {
  completeBaseline(before);
  validate(after, true);
  const a09 = summary(before, after.baseline_guide);
  const b10 = summary(after, after.guide);
  return {
    scenario: base.scenario, source: base.source, ai: false, a09, b10,
    changed: fields.filter((k) => a09.versions[k] !== b10.versions[k]),
    target_met: after.recorded === 5 ? b10.independent_within_10m >= 4 : null,
  };
}

// Use the same task card, timer and decision rules. Fail if a template has drifted.
function change(source, from, to) {
  requireValue(source.split(from).length === 2, '观察表模板有变，需复核。');
  return source.replace(from, to);
}

export async function prepare(before, config, out) {
  completeBaseline(before);
  exact(config, ['frontend', 'service', 'guide', 'baseline_guide', 'new_cohort', 'same_task']);
  const empty = { ...base, ...config, schema: 'tuxbuddy.b10.v1' };
  validate(empty, true);
  const files = ['index.html', 'participant.html', 'record.js', 'observer.js', 'sheet.css'];
  const [index, card, record, observer, css] = await Promise.all(files.map((file) =>
    readFile(new URL(file, import.meta.url), 'utf8')));
  const title = change(index, 'A09', 'B10');
  const panel = change(title, 'manage-frontend v0.7.0 · manage-service 59c2816',
    `manage-frontend ${  config.frontend  } · manage-service ${  config.service  } · 指引 ${  config.guide}`);
  const fresh = change(record, "['P01', 'P02', 'P03', 'P04', 'P05']", JSON.stringify(seats));
  const tagged = change(fresh, base.schema, empty.schema);
  const script = change(tagged, `frontend: 'v0.7.0', service: '${  base.service  }',`,
    `...${  JSON.stringify(config)  },`);
  const store = change(observer, base.schema, `${empty.schema  }.${  randomUUID()}`);
  const session = change(store, 'tuxbuddy-a09-', 'tuxbuddy-b10-');
  const output = [panel, card, script, session, css];
  await mkdir(out, { mode: 0o700 });
  await Promise.all(files.map((file, i) => writeFile(join(out, file), output[i], { flag: 'wx', mode: 0o600 })));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , command, baseline, candidate, out, ...rest] = process.argv;
  try {
    requireValue(baseline && candidate && !rest.length && ((command === 'prepare' && out)
      || (command === 'compare' && !out)), '请按 B10.md 的 prepare 或 compare 格式运行。');
    const [before, after] = await Promise.all([baseline, candidate].map(async (file) =>
      JSON.parse(await readFile(file, 'utf8'))));
    if (command === 'prepare') await prepare(before, after, out);
    else process.stdout.write(`${JSON.stringify(compare(before, after), null, 2)  }\n`);
  } catch (err) {
    // JSON parse errors may include fragments from a private input.
    process.stderr.write(`${err.constructor === Error && !err.code ? err.message : '无法读取或写入本地文件。'  }\n`);
    process.exitCode = 1;
  }
}
