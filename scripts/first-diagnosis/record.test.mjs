import assert from 'node:assert/strict';
import test from 'node:test';
import './record.js';

const study = globalThis.A09;
const sample = () => ({
  consent: true, setup: 30, start: 1000000, end: 900, marks: { object: 5, time: 20, evidence: 12 },
  waitStart: 100, waitEnd: 800, ratings: { A: 'correct', B: 'wrong', C: 'unsure', D: 'assisted', closed: 'skipped' },
  outcome: 'complete', help: [], misreads: ['metric'],
});

test('exclude practice, unconsented, incomplete and unknown seats', () => {
  const book = {
    demo: sample(), P01: { ...sample(), consent: false }, P02: { ...sample(), end: null },
    P03: { ...sample(), ratings: {} }, P06: sample(),
  };
  assert.equal(study.report(book).recorded, 0);
  book.P04 = sample();
  assert.deepEqual(study.report(book).rows.map((r) => r.seat), ['P04']);
});

test('measure the last correct marker, preserve help ordering and split waiting from work', () => {
  const row = sample();
  row.help.push({ at: 21, reason: 'result', step: 'explain' });
  const [data] = study.report({ install: 120, P01: row }).rows;
  assert.equal(data.markers_s.evidence, 12);
  assert.equal(data.all_three_s, 20);
  assert.equal(data.wait_s, 700);
  assert.equal(data.active_s, 200);
  assert.equal(data.independent_within_10m, true);
  row.help.push({ at: 10, reason: 'where', step: 'list' });
  assert.equal(study.report({ P01: row }).rows[0].independent, false);
});

test('time boundary uses all three observations and includes exactly ten minutes', () => {
  const row = sample();
  row.waitStart = 620;
  row.marks.time = 600;
  assert.equal(study.report({ P01: row }).independent_within_10m, 1);
  row.marks.time = 600.001;
  assert.equal(study.report({ P01: row }).independent_within_10m, 0);
  delete row.marks.object;
  assert.equal(study.report({ P01: row }).rows[0].all_three_s, null);
});

test('keep an early exit in the denominator and do not invent a verdict or end time', () => {
  const row = { ...sample(), outcome: 'left', exit: 'wait', ratings: {}, waitEnd: null, marks: {} };
  const result = study.report({ P05: row });
  assert.equal(result.recorded, 1);
  assert.equal(result.independent_within_10m, 0);
  assert.equal(result.rows[0].wait_end_s, null);
  assert.equal(result.rows[0].wait_s, 800);
  assert.equal(result.rows[0].explanations.closed, 'skipped');
  assert.equal(result.rows[0].exit_step, 'wait');
  delete row.exit;
  assert.equal(study.report({ P05: row }).recorded, 0);
});

test('never export a free-text value or a wall clock', () => {
  const row = sample();
  row.memo = 'test-private';
  row.marks.raw = 'test-private';
  row.ratings.extra = 'test-private';
  row.misreads.push('test-private');
  row.help.push({ at: 10, reason: 'test-private', step: 'list' });
  const text = JSON.stringify(study.report({ install: 'test-private', P01: row }));
  assert.doesNotMatch(text, /test-private|1000000/);
  assert.equal(study.elapsed({ start: 1000 }, 1500), 0.5);
  assert.equal(study.elapsed({ start: 1000 }, 500), 0);
});
