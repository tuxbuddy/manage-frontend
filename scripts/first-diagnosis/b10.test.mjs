import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { compare, prepare } from './b10.mjs';

const study = globalThis.A09;
const config = {
  frontend: 'v0.7.1', service: study.report({}).service, guide: 'b'.repeat(40),
  baseline_guide: 'a'.repeat(40), new_cohort: true, same_task: true,
};
const sample = () => ({
  consent: true, setup: 15, start: 100000, end: 760, marks: { object: 10, evidence: 12, time: 600 },
  waitStart: 620, waitEnd: 735, ratings: { A: 'correct', B: 'wrong', C: 'unsure', D: 'assisted', closed: 'skipped' },
  outcome: 'complete', help: [], misreads: ['outcome'],
});
const book = () => ({ install: 10, ...Object.fromEntries(study.seats.map((s) => [s, sample()])) });
const baseline = () => study.report(book());
function repeat(input = book()) {
  const result = study.report(input);
  result.rows.forEach((r) => { r.seat = r.seat.replace('P', 'R'); });
  return { ...result, schema: 'tuxbuddy.b10.v1', ...config };
}
async function folder(t) {
  const path = await mkdtemp(join(tmpdir(), 'b10-test-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

test('count the last mark up to 600 seconds and help up to and including that time', () => {
  const input = book();
  input.P01.help = [{ at: 600, step: 'detail', reason: 'clock' }];
  input.P02.help = [{ at: 601, step: 'explain', reason: 'result' }];
  const summary = compare(baseline(), repeat(input));
  assert.equal(summary.target_met, true);
  assert.equal(summary.b10.independent_within_10m, 4);
  assert.deepEqual(summary.changed, ['frontend', 'guide']);
  assert.equal(summary.b10.asked, 2);
  assert.equal(summary.b10.help_reasons.clock, 1);
  assert.equal(summary.b10.help_steps.explain, 1);
  assert.equal(summary.b10.explanations.B.wrong, 5);
  assert.equal(summary.b10.explanations.C.unsure, 5);
  assert.equal(summary.b10.explanations.closed.skipped, 5);
  assert.equal(summary.b10.durations.wait_s.median_s, 115);
  assert.equal(summary.b10.durations.active_s.median_s, 645);
  assert.doesNotMatch(JSON.stringify(summary), /"rows"|[PR]0[1-5]|"seat"|at_s|markers_s|100000/);
  input.P03.marks.evidence = 600.001;
  assert.equal(compare(baseline(), repeat(input)).target_met, false);
});

test('retain interruptions in denominator and leave incomplete results ungraded', () => {
  const input = book();
  ['left', 'limit', 'blocked'].forEach((outcome, index) => {
    Object.assign(input[study.seats[index]], {
      outcome, exit: 'wait', marks: { object: 40 }, ratings: {}, waitEnd: null,
    });
  });
  const result = compare(baseline(), repeat(input));
  assert.equal(result.b10.recorded, 5);
  assert.equal(result.b10.independent_within_10m, 2);
  assert.equal(result.b10.explanations.C.skipped, 3);
  assert.equal(result.b10.durations.all_three_s.observed, 2);
  assert.equal(result.b10.durations.wait_s.median_s, 140);
  assert.equal(result.b10.exit_steps.wait, 3);
  assert.equal(result.target_met, false);
  delete input.P03;
  assert.equal(compare(baseline(), repeat(input)).target_met, null);
  assert.equal(compare(baseline(), repeat({})).b10.durations.total_s.median_s, null);
  assert.throws(() => compare(study.report(input), repeat()), /首轮尚未/);
});

test('reject swapped cohorts, wrong task, duplicate seat, inconsistent data and free text', () => {
  assert.throws(() => compare(baseline(), baseline()));
  assert.throws(() => compare(repeat(), baseline()));
  [{ service: '../other' }, { ai: true }, { source: 'live' }, { new_cohort: false },
    { same_task: false }, { target: 4 }, { recorded: 3 }, { independent_within_10m: 4 }, { name: 'x' },
    { frontend: baseline().frontend, guide: config.baseline_guide }].forEach((patch) => {
    assert.throws(() => compare(baseline(), { ...repeat(), ...patch }));
  });
  [{ seat: 'P01' }, { seat: 'R02' }, { independent: false }, { setup_s: -1 },
    { help: [{ step: 'detail', reason: 'term', at_s: 550 }] }, { all_three_s: 10 }, { wait_s: 114 },
    { wait_start_s: 14 }, { total_s: null }, { active_s: 100 }, { misreads: ['none', 'scope'] },
    { explanations: { A: 'fine' } }, { notes: 'private' }].forEach((patch) => {
    const after = repeat();
    Object.assign(after.rows[0], patch);
    assert.throws(() => compare(baseline(), after));
  });
});

test('offline CLI outputs aggregates only and never echoes malformed input', async (t) => {
  const root = await folder(t);
  const cmd = fileURLToPath(new URL('./b10.mjs', import.meta.url));
  const a = join(root, 'before.json');
  const b = join(root, 'after.json');
  const args = [cmd, 'compare', a, b];
  await writeFile(a, JSON.stringify(baseline()));
  await writeFile(b, JSON.stringify(repeat()));
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, args)), compare(baseline(), repeat()));
  await writeFile(b, '{private-text');
  const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.doesNotMatch(result.stderr, /private-text/);
});

test('keep the original card and open a blank, consent-gated B10 form with isolated storage', async (t) => {
  const root = await folder(t);
  const out = join(root, 'blank');
  await assert.rejects(prepare(study.report({}), config, out), /首轮尚未/);
  await assert.rejects(prepare(baseline(), { ...config, guide: '<script>' }, out));
  await prepare(baseline(), config, out);
  await assert.rejects(prepare(baseline(), config, out), { code: 'EEXIST' });
  assert.deepEqual(await readFile(join(out, 'participant.html')), await readFile(new URL('./participant.html', import.meta.url)));
  const browser = await chromium.launch({ channel: process.env.E2E_BROWSER_CHANNEL || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 780 } });
  const external = [];
  await page.route(/^https?:/, (route) => {
    external.push(route.request().url());
    return route.abort();
  });
  const at = (selector) => page.locator(selector);
  await page.goto(pathToFileURL(join(out, 'index.html')).href);
  await page.evaluate(() => localStorage.setItem('tuxbuddy.a09.v1', 'do-not-touch'));
  await page.reload();
  assert.match(await at('body').innerText(), /B10/);
  assert.match(await at('footer').innerText(), /v0\.7\.1/);
  assert.equal(await at('[data-seat]').count(), 6);
  assert.equal(await at('#download').isDisabled(), true);
  await at('[data-seat="R01"]').click();
  await at('#install').fill('10');
  await at('#setup').fill('15');
  assert(await at('#begin').isDisabled());
  await at('#consent').click();
  await at('#begin').click();
  await page.reload();
  await at('#outcome').selectOption('left');
  await at('#exit').selectOption('detail');
  await at('[data-mistake="none"]').click();
  await at('#archive').click();
  const [download] = await Promise.all([page.waitForEvent('download'), at('#download').click()]);
  assert.equal(download.suggestedFilename(), 'tuxbuddy-b10-1.json');
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  await download.delete();
  assert.equal(report.rows[0].seat, 'R01');
  assert.equal(compare(baseline(), report).target_met, null);
  assert.equal(await page.evaluate(() => localStorage.getItem('tuxbuddy.a09.v1')), 'do-not-touch');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  assert.deepEqual(external, []);
});
