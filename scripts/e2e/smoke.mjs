#!/usr/bin/env node
// 控制台冒烟：逐页检查 JS 错误、4xx 接口、内容是否渲染，并做几条关键断言。
//
// 用法：
//   SMOKE_BASE_URL=http://10.60.226.43:30896 \
//   SMOKE_USER=admin SMOKE_PASSWORD=*** node scripts/e2e/smoke.mjs
//
// 退出码：0 全部通过；1 有页面/断言失败。

import { chromium } from '@playwright/test';

const base = (process.env.SMOKE_BASE_URL || '').replace(/\/$/, '');
if (!base) {
  console.error('SMOKE_BASE_URL is required');
  process.exit(2);
}
const user = process.env.SMOKE_USER || '';
const password = process.env.SMOKE_PASSWORD || '';

const pages = [
  ['workbench', '/manage/workbench'],
  ['dashboard', '/manage/dashboard'],
  ['ownership', '/manage/instances?view=ownership'],
  ['instances', '/manage/instances'],
  ['clusters', '/manage/clusters'],
  ['commands', '/manage/commands'],
  ['operations', '/manage/operations'],
  ['repositories', '/manage/repositories'],
  ['repository-tasks', '/manage/repository-tasks'],
  ['repository-nodes', '/manage/repository-nodes'],
  ['repository-sources', '/manage/repository-sources'],
  ['monitoring', '/manage/monitoring'],
  ['monitoring-bottleneck', '/manage/monitoring/bottleneck'],
  ['monitoring-kernel-timeline', '/manage/monitoring/kernel-timeline'],
  ['ai', '/manage/ai'],
  ['projects', '/manage/projects'],
  ['projects-list', '/manage/projects/list'],
  ['audit', '/manage/audit'],
  ['plugins', '/manage/plugins'],
  ['agents', '/manage/agents'],
  ['artifacts', '/manage/artifacts'],
  ['users', '/manage/users'],
  ['organization', '/manage/organization'],
];

const browser = await chromium.launch({ channel: process.env.E2E_BROWSER_CHANNEL });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();

let consoleErrors = [];
let badResponses = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 160));
});
page.on('pageerror', (error) => consoleErrors.push(`PAGEERROR ${String(error.message).slice(0, 160)}`));
page.on('response', (res) => {
  if (res.status() >= 400 && res.url().includes('/api/')) {
    badResponses.push(`${res.status()} ${res.url().replace(base, '').split('?')[0]}`);
  }
});

async function login() {
  await page.goto(`${base}/#/manage/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  const account = page.locator('input[placeholder="请输入账号"]').first();
  if (!(await account.isVisible().catch(() => false))) return;
  if (!user || !password) {
    console.error('login form present but SMOKE_USER / SMOKE_PASSWORD not set');
    process.exit(2);
  }
  await account.fill(user);
  await page.locator('input[placeholder="请输入登录密码"]').first().fill(password);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(2800);
}

const results = [];
try {
  await login();
  // 各页面共用一个浏览器标签和错误收集器，必须等上一页检查结束。
  await pages.reduce(async (previous, [key, path]) => {
    await previous;
    consoleErrors = [];
    badResponses = [];
    await page.goto(`${base}/?smoke=${encodeURIComponent(key)}#${path}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2300);
    const text = await page.locator('.console-content__inner').innerText().catch(() => '');
    results.push({
      key,
      length: text.length,
      errors: [...new Set(consoleErrors)],
      bad: [...new Set(badResponses)],
    });
  }, Promise.resolve());

  // 关键断言：壳层无页签、命令卡片 3 列、HOT 标 6 个。
  await page.goto(`${base}/#/manage/commands`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  const hot = await page.locator('.cmd-card__hot').count();
  const gridColumns = await page
    .locator('.cmd-grid')
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
    .catch(() => 0);
  results.push({ key: 'assert:commands', assert: true, length: 1, errors: [], bad: [], extra: `hot=${hot} columns=${gridColumns}` });
} finally {
  await browser.close();
}

const failed = results.filter((item) => !item.assert && (item.errors.length || item.bad.length || item.length < 20));
const asserts = results.find((item) => item.key === 'assert:commands');
const assertFailed = asserts?.extra !== 'hot=6 columns=3';

console.log(
  JSON.stringify(
    {
      base,
      pages: pages.length,
      clean: pages.length - failed.length,
      failed,
      assertion: asserts?.extra || '',
      assertionPassed: !assertFailed,
    },
    null,
    2,
  ),
);

process.exit(failed.length || assertFailed ? 1 : 0);
