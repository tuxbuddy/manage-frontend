import assert from 'node:assert/strict';
import { fixture, review } from '../browser.mjs';

const sample = await fixture(import.meta.url, '6a29948a3b2fb88cac7a5df50a7fd9456e0d68fcc015983b8961733c194b4fd3');
const { original, snapshot, references } = sample.example;
const ids = [...original.claims[0].supporting_ids, ...original.claims[0].opposing_ids];

await review(import.meta.url, async (p, shot) => {
  const get = id => p.locator('#' + id);
  const text = id => get(id).innerText();
  const click = id => get(id).click();
  const change = value => get('scenario').selectOption(value);
  const body = () => p.locator('body').innerText();
  const preview = async mode => {
    await change(mode);
    await click('start');
    assert.deepEqual(JSON.parse(await text('payload')), snapshot);
    assert.ok(await get('confirm').isDisabled());
  };
  const confirm = async () => {
    await get('consent').check();
    await click('confirm');
  };
  const absent = async () => {
    const html = await p.locator('body').innerHTML();
    for (const privateValue of ['alert:1', 'container-A', 'host-A', 'ev_001', 'E71', '并发变更待核对',
      original.conclusion.root_cause, '人工复核标记', '40 → 16', '模拟提交一次']) {
      assert.equal(html.includes(privateValue), false, privateValue);
    }
    assert.equal(await p.locator('#feedback, #retest, #record, #advice, textarea, #payload').count(), 0);
  };
  const variants = ['下降 60%', '未改善', '后窗缺少观测', '处置在后窗开始后才完成'];
  async function manual() {
    assert.equal(await get('start').count(), 0);
    assert.equal(await get('original').count(), 0);
    await click('show-ev_001');
    assert.match(await text('record'), /container-A/);
    assert.match(await text('record'), /40 ms/);
    await click('close-record');
    for (const c of sample.comparisons) {
      await get('retest').selectOption(String(c.attempt));
      const result = await text('comparison');
      assert.ok(result.includes(variants[c.attempt - 1]));
      assert.equal(result.includes('无法判定'), c.verdict === 'inconclusive');
      assert.doesNotMatch(result, /已恢复|已关闭告警/);
    }
    await get('retest').selectOption('1');
    assert.match(await text('comparison'), /40 → 16 ms/);
    assert.match(await text('comparison'), /仍高于 10 ms/);
  }

  assert.equal(await get('scenario').inputValue(), 'off');
  await manual();
  await shot('off');
  await preview('ready');
  await shot('preview');
  await get('consent').check();
  await get('include-ev_003').uncheck();
  assert.equal(await get('consent').isChecked(), false);
  assert.equal(await get('confirm').isDisabled(), true);
  const subset = JSON.parse(await text('payload'));
  assert.deepEqual(subset, { ...snapshot, records: snapshot.records.slice(0, 2) });
  assert.doesNotMatch(await text('payload'), /host-A|E89|ev_003|feedback|project|session|advice/);
  for (const id of ids.slice(0, 2)) await get('include-' + id).uncheck();
  assert.ok(await get('consent').isDisabled());
  await get('include-ev_001').check();
  await get('include-ev_002').check();
  await confirm();
  await get('state').filter({ hasText: '引用未通过' }).waitFor();
  assert.match(await text('advice'), /未在本次确认范围内/);
  assert.equal(await get('original').count(), 0);
  assert.doesNotMatch(await text('advice'), /宿主 CPU|38 %|配额节流/);
  await preview('ready');
  await click('cancel');
  assert.equal(await get('payload').count(), 0);
  assert.equal(await get('confirm').count(), 0);
  await click('start');
  await get('consent').check();
  const start = performance.now();
  // Two events on the same control in the same turn. Observe actual UI transitions.
  await p.evaluate(() => {
    window.submits = 0;
    new MutationObserver(changes => {
      for (const c of changes) for (const n of c.addedNodes) {
        if (n.textContent === 'Q1 已模拟提交一次。') window.submits++;
      }
    }).observe(document.querySelector('#status'), { childList: true });
    const submit = document.querySelector('#confirm');
    submit.click();
    submit.click();
  });
  await get('original').waitFor();
  const readyMs = Math.round(performance.now() - start);
  assert.equal(await p.evaluate(() => window.submits), 1);
  assert.equal(await get('confirm').count(), 0);
  assert.match(await text('status'), /3 \/ 3/);
  assert.ok((await text('original')).includes(original.conclusion.root_cause));
  assert.ok((await text('advice')).includes(original.missing[0]));
  assert.equal(await p.getByText('支持', { exact: true }).count(), 1);
  assert.equal(await p.getByText('反证', { exact: true }).count(), 1);
  const verified = [];
  let firstEvidence;
  for (const id of ids) {
    const r = snapshot.records.find(row => row.evidence_id === id);
    const expectedGroup = id === 'ev_003' ? '反证' : '支持';
    assert.ok((await get('cite-' + id).locator('..').innerText()).includes(expectedGroup));
    await click('cite-' + id);
    const detail = await text('record');
    if (!verified.length) firstEvidence = Math.round(performance.now() - start);
    for (const v of [references[id], r.resource_id, r.kind, String(r.value), 'D / 2', 'S2',
      '2026-12-20', '09:50:00–10:00:00', '09:59:59']) assert.ok(detail.includes(v), v);
    verified.push(references[id]);
    if (verified.length === 1) await shot('advice');
  }
  const preserved = await text('original');
  const verdict = await text('comparison');
  for (const decision of ['accept', 'reject', 'supplement']) {
    await get('decision').selectOption(decision);
    if (decision === 'supplement') {
      await click('save');
      assert.match(await text('feedback-status'), /请填写/);
      await get('correction').fill('人工复核标记 <i>脱敏</i>');
    }
    await click('save');
    await click('save');
    assert.equal(await text('original'), preserved);
    assert.equal(await text('comparison'), verdict);
  }
  assert.equal(await get('history').locator('li').count(), 4);
  assert.equal(await get('history').locator('i').count(), 0);
  assert.match(await text('history'), /F4 · V1/);
  assert.doesNotMatch(await body(), /已恢复|执行修复/);
  await change('off');
  await manual();
  assert.match(await text('history'), /人工复核标记/);
  assert.doesNotMatch(await body(), /低置信度|配额节流/);

  await preview('stale');
  await confirm();
  await get('state').filter({ hasText: '引用未通过' }).waitFor();
  assert.match(await text('advice'), /E75 · 引用已过期/);
  assert.match(await text('status'), /2 \/ 3/);
  assert.doesNotMatch(await body(), /94 次|配额节流/);
  await shot('stale');
  await preview('timeout');
  await confirm();
  await click('query');
  await click('query');
  await p.waitForTimeout(150);
  assert.match(await text('status'), /未重新提交/);
  assert.equal(await get('original').count(), 0);
  await manual();

  // An observation at the exclusive end must no longer authorize confirmation.
  await preview('ready');
  await p.evaluate(() => {
    const { snapshot } = fixture.example;
    snapshot.records[1].observed_at = snapshot.observed_window.end;
  });
  await confirm();
  assert.match(await text('advice'), /超出时间窗/);
  assert.doesNotMatch(await body(), /Q1 已模拟提交|低置信度|94 次/);
  await p.reload();
  await preview('ready');
  await get('consent').check();
  await change('revoked');
  await absent();
  await p.reload();
  await preview('ready');
  await confirm();
  await get('original').waitFor();
  await p.evaluate(() => { fixture.example.snapshot.records[0].resource_id = 'elsewhere'; });
  await click('cite-ev_001');
  assert.match(await text('advice'), /记录与确认快照不一致/);
  assert.equal(await get('original').count(), 0);
  assert.equal(await get('save').count(), 0);
  await p.reload();
  await preview('ready');
  await confirm();
  await get('original').waitFor();
  await p.evaluate(() => { fixture.example.binding.generation = 'A2'; });
  await click('save');
  await absent();

  await p.reload();
  await preview('ready');
  await p.evaluate(() => { fixture.example.original.claims[0].supporting_ids = ['ev_003']; });
  await confirm();
  await get('state').filter({ hasText: '引用未通过' }).waitFor();
  assert.match(await text('status'), /0 \/ 3/);
  assert.equal(await get('original').count(), 0);

  const switches = ['department', 'revoked', 'moved'];
  for (const next of switches) {
    await p.reload();
    await preview('ready');
    await confirm();
    await get('original').waitFor();
    await click('cite-ev_003');
    await get('correction').fill('人工复核标记');
    await change(next);
    await absent();
  }
  await shot('denied');
  await p.reload();
  await p.clock.install();
  await p.clock.pauseAt(new Date(Date.now() + 10000));
  for (const next of switches.concat('off')) {
    await preview('slow');
    await confirm();
    assert.equal(await text('state'), '核对中');
    await change(next);
    await p.clock.fastForward(1500);
    if (next === 'off') await manual();
    else await absent();
  }
  await p.clock.resume();
  await p.setViewportSize({ width: 390, height: 844 });
  await preview('ready');
  await shot('mobile-preview');
  await confirm();
  await get('original').waitFor();
  await click('cite-ev_003');
  await shot('mobile');
  await change('revoked');
  await absent();
  return {
    example: 'C05 / D2 / S2 / V1', cited: ids.length, verified,
    ready_ms: readyMs, first_evidence_ms: firstEvidence,
    simulated_submits_for_double_click: 1, model_calls: 0,
    omitted: 'blocked', expired: 'blocked', at_end: 'blocked', altered_claim: 'blocked',
    feedback: ['F1', 'F2', 'F3', 'F4'],
    comparisons: sample.comparisons.map(c => c.verdict),
    inconclusive: sample.comparisons.filter(c => c.reason).map(c => c.reason),
    context_changes: switches, delayed_ignored: switches.concat('off'),
  };
});
