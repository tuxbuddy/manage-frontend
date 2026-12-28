import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium } from '@playwright/test';

test('local observation form keeps practice out of the study and exports anonymous decisions', async () => {
  const browser = await chromium.launch({ channel: process.env.E2E_BROWSER_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 780 } });
    const external = [];
    await page.route(/^https?:/, (route) => {
      external.push(route.request().url());
      return route.abort();
    });
    const at = (selector) => page.locator(selector);
    const click = (selector) => at(selector).click();
    const exit = async () => {
      await at('#outcome').selectOption('left');
      await at('#exit').selectOption('detail');
      await click('[data-mistake="none"]');
      await click('#archive');
    };
    await page.goto(new URL('./index.html', import.meta.url).href);
    assert.equal(await at('[data-seat]').count(), 6);
    await click('#begin');
    await exit();
    assert(await at('#download').isDisabled());
    await click('[data-seat="P01"]');
    await at('#install').fill('120');
    await at('#setup').fill('75');
    assert(await at('#begin').isDisabled());
    await click('#consent');
    await click('#begin');
    await click('[data-mark="object"]');
    await page.reload();
    assert(await at('[data-seat="P02"]').isDisabled());
    assert.equal(await at('[data-mark="object"]').getAttribute('aria-pressed'), 'true');
    await exit();
    const [download] = await Promise.all([page.waitForEvent('download'), click('#download')]);
    const report = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(report.recorded, 1);
    assert.equal(report.rows[0].seat, 'P01');
    assert.equal(report.rows[0].exit_step, 'detail');
    assert.equal(report.rows[0].all_three_s, null);
    assert.equal(report.rows[0].setup_s, 75);
    assert.equal(report.independent_within_10m, 0);
    await download.delete();
    await click('#erase');
    await click('#confirm');
    assert(await at('#download').isDisabled());
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    await page.goto(new URL('./participant.html', import.meta.url).href);
    assert.equal(await at('input, button, script').count(), 0);
    assert.doesNotMatch(await at('body').innerText(), /缺测|限流|节流|证据不足|已改善|未改善|人工关闭/);
    assert.deepEqual(external, []);
  } finally {
    await browser.close();
  }
});
