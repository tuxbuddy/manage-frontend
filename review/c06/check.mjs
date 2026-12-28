import assert from 'node:assert/strict';
import { fixture, review } from '../browser.mjs';

const sample = await fixture(import.meta.url, '46cabcf29cf3ae43dbb46d866c4ad66306bdcd81e0b1f2059043cd1fc7266568');
await review(import.meta.url, async (p, shot) => {
  const scene = mode => p.selectOption('#scenario', mode);
  const body = () => p.locator('body').innerText();
  const ids = () => p.locator('tr[data-id]').evaluateAll(list => list.map(row => row.dataset.id));
  const clean = async () => {
    assert.doesNotMatch(await p.locator('#content').textContent(), /S10\d|sample-|node-[abc]|fixture\.|security-event/);
    assert.equal(await p.locator('aside,pre,table').count(), 0);
  };
  await clean();
  assert.match(await body(), /尚未启用/);
  await shot('off');
  await p.click('#explore');
  const all = await ids();
  await p.click('#next');
  all.push(...await ids());
  assert.deepEqual(all, sample.rows.map(row => row.event_id));
  assert.equal(new Set(all).size, 4);
  assert.match(await body(), /node-d/);
  await p.click('.open');
  assert.match(await p.innerText('#detail'), /\+60 秒/);
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('#detail').textContent(), '');
  await p.click('#prev');
  await shot('ledger');
  for (const [field, filter, want] of [
    ['node', 'node-b', ['S103']], ['severity', 'high', ['S101']],
    ['period', 'before', ['S104']], ['period', 'after', ['S103', 'S102', 'S101']],
  ]) {
    await p.selectOption('#' + field, filter);
    assert.deepEqual(await ids(), want);
    await p.click('#reset');
  }
  await p.fill('#query', 'alpha');
  assert.deepEqual(await ids(), ['S101', 'S104']);
  await p.fill('#query', 'S105');
  assert.deepEqual(await ids(), []);
  assert.match(await body(), /没有符合/);
  const links = [];
  for (const row of sample.rows) {
    await p.fill('#query', row.event_id);
    await p.click('.open');
    assert.deepEqual(JSON.parse(await p.innerText('pre')), row.event);
    if (row.alert_ref) {
      await p.click('#action button');
      assert.ok((await p.innerText('#detail')).includes(row.alert_ref));
      assert.ok((await p.innerText('#detail')).includes(row.external_severity));
      await p.click('#action button');
      assert.equal(await p.innerText('#detail .detail-title h2'), row.event_id);
      links.push(row.event_id);
    } else {
      assert.equal(await p.locator('#action button,.alert').count(), 0);
    }
    await p.click('#close');
    assert.deepEqual(await ids(), [row.event_id]);
  }
  assert.deepEqual(links, ['S101', 'S104']);
  await scene('noalerts');
  assert.equal(await p.locator('.alert').count(), 0);
  await p.click('[data-id="S101"] .open');
  assert.match(await p.innerText('#detail'), /已关闭告警联动/);
  assert.equal(await p.locator('#action button').count(), 0);
  await scene('denied');
  await clean();
  await shot('denied');
  for (const mode of ['off', 'denied', 'empty', 'unavailable', 'degraded']) {
    await scene('ops');
    await p.click('[data-id="S101"] .alert');
    await scene(mode);
    await clean();
    if (mode === 'degraded') assert.match(await body(), /缺少检测引擎/);
  }
  await scene('pending');
  await scene('denied');
  await p.waitForTimeout(550);
  await clean();
  await p.setViewportSize({ width: 390, height: 844 });
  await scene('ops');
  await shot('mobile');
  await p.click('[data-id="S101"] .open');
  await shot('detail');
  await p.click('#action button');
  await p.click('#action button');
  await p.click('#close');
  return { ids: all, links, mobile: true, lateDisclosure: 0, externalRequests: 0 };
});
