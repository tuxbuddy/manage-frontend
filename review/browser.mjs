import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

export async function fixture(url, hash) {
  const script = await readFile(new URL('./fixture.js', url), 'utf8');
  const header = 'const fixture = ';
  assert.ok(script.startsWith(header) && script.endsWith(';\n'));
  const data = script.slice(header.length, -2) + '\n';
  assert.equal(createHash('sha256').update(data).digest('hex'), hash);
  return JSON.parse(data);
}

// Files only. No Vite server, cookies, storage state or external dependencies at runtime.
export async function review(url, check) {
  const target = new URL('./index.html', url).href;
  const output = process.env.REVIEW_OUT;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined });
  try {
    const context = await browser.newContext({ locale: 'zh-CN', offline: true,
      serviceWorkers: 'block', viewport: { width: 1360, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    page.setDefaultNavigationTimeout(90_000);
    const errors = [];
    page.on('request', r => { if (!r.url().startsWith('file:')) errors.push('external request'); });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(target);
    const shot = async (name) => {
      assert.equal(page.url(), target);
      assert.deepEqual(errors, []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow: ' + name);
      if (output) {
        await mkdir(output, { recursive: true });
        await page.screenshot({ path: join(output, name + '.png'), fullPage: true, animations: 'disabled' });
      }
    };
    const result = await check(page, shot);
    assert.equal(page.url(), target);
    assert.equal(context.pages().length, 1);
    assert.deepEqual(await context.cookies(), []);
    assert.equal(await page.evaluate(() => sessionStorage.length + localStorage.length), 0);
    assert.deepEqual(errors, []);
    const report = JSON.stringify({ browser: browser.version(), ...result }, null, 2) + '\n';
    if (output) await writeFile(join(output, 'report.json'), report);
    console.log(report);
  } finally {
    await browser.close();
  }
}
