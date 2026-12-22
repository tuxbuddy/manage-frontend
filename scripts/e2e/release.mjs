// Vite 的开发服务器不会执行生产分包。用真实 dist 和离线接口检查冷启动、流式对话及部门切换。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

const root = path.resolve('dist');
const origin = 'https://console.example.test';
const projects = [
  { id: 1, name: '运维部', my_role: 'admin' },
  { id: 3, name: '研发部', my_role: 'member' },
];

function mockApi(route, url, state) {
  const ok = (data) => route.fulfill({ json: { code: 0, data } });
  switch (url) {
  case '/api/v1/auth/me':
    return ok({ user: { id: 1, username: 'qa', is_super_admin: true } });
  case '/api/v1/auth/oidc/status':
    return ok({ enabled: true, session_source: 'oidc' });
  case '/api/v1/projects':
    return ok({ list: projects, total: projects.length });
  case '/api/v1/agents':
    return ok({ list: [], total: 0 });
  case '/api/v1/repositories/1':
    return ok({ repository: null });
  case '/api/v1/projects/1/instances/7/asset-context':
    state.reads += 1;
    return ok({
      state: 'linked', agent_id: '7', resource_id: 'h7', environment: '测试环境',
      host_owners: ['主机联系人'], applications: [{ name: '采集服务', owners: ['应用联系人'] }],
    });
  case '/api/v2/ai/models':
    return ok({ models: [{ id: 'test', name: '离线模型' }] });
  case '/api/v2/ai/suggested-questions':
    return ok({ questions: [] });
  case '/api/v2/ai/sessions':
    return ok({ sessions: [{ session_id: 'qa', title: '测试会话' }] });
  case '/api/v2/ai/sessions/summary':
    return ok({ summary: '测试' });
  case '/api/v2/ai/chat': {
    state.prompts.push(route.request().postDataJSON());
    const id = state.prompts.length;
    return route.fulfill({
      contentType: 'text/event-stream',
      body: `event: data\ndata: {"session_id":"s${id}"}\n\nevent: text\ndata: {"delta":"本机回答${id}"}\n\nevent: done\ndata: {"finish_reason":"stop"}\n\n`,
    });
  }
  default:
    state.errors.push(`意外接口 ${url}`);
    return route.abort();
  }
}

async function openRelease(browser, view, state) {
  const page = await browser.newPage({ locale: 'zh-CN', serviceWorkers: 'block' });
  page.setDefaultTimeout(12000);
  page.on('pageerror', (error) => state.errors.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') state.errors.push(msg.text());
  });
  await page.addInitScript(() => {
    window.addEventListener('vite:preloadError', (event) => {
      console.error('发布包无法加载', event.payload?.stack || String(event.payload));
    }, true);
  });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) {
      state.errors.push(`外部请求 ${url.origin}`);
      return route.abort();
    }
    if (url.pathname.startsWith('/api/')) return mockApi(route, url.pathname, state);
    const file = path.resolve(root, url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
    if (!file.startsWith(root + path.sep) || !existsSync(file)) {
      state.errors.push(`静态文件缺失 ${url.pathname}`);
      return route.abort();
    }
    if (route.request().isNavigationRequest()) state.visits += 1;
    return route.fulfill({ path: file });
  });
  await page.goto(`${origin}/#/manage/${view}`);
  return page;
}

async function send(page, id) {
  await page.getByPlaceholder('请输入消息...').fill(`本机问题${id}`);
  await page.getByRole('button', { name: '发送消息' }).click();
  await expect(page.getByText(`本机回答${id}`, { exact: false }).first()).toBeVisible();
}

test('Cookie 发布包可以离线打开 AI 和仓库详情，切换部门不继承资产或上一会话', async () => {
  assert.ok(existsSync(path.join(root, 'index.html')), '请先执行 npm run build');
  const browser = await chromium.launch({ channel: process.env.E2E_BROWSER_CHANNEL });
  const state = { prompts: [], reads: 0, errors: [], visits: 0 };
  try {
    const page = await openRelease(browser, 'ai?project_id=1&asset_agent=7&asset_resource=h7&alert_id=9', state);
    await expect(page.getByText('欢迎使用 AI 智能助手', { exact: false }).first()).toBeVisible();
    await send(page, 1);
    const [first] = state.prompts;
    assert.equal(state.reads, 1);
    assert.equal(first.project_id, '1');
    assert.equal(first.page_name, '主机业务归属');
    assert.deepEqual(JSON.parse(first.page_data), {
      asset: { project_id: 1, agent_id: 7, resource_id: 'h7', environment: '测试环境', applications: ['采集服务'] },
      alert_id: 9,
    });
    await page.locator('.header-project-select').click();
    await page.getByText('研发部', { exact: true }).filter({ visible: true }).last().click();
    await expect(page).toHaveURL(`${origin}/#/manage/ai?project_id=3`);
    await expect(page.locator('.asset-intent')).toHaveCount(0);
    await expect(page.getByText('本机回答1', { exact: false })).toHaveCount(0);
    await send(page, 2);
    const second = state.prompts[1];
    assert.equal(second.project_id, '3');
    assert.ok(!second.page_data && !second.page_name && !second.session_id);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('AI_PAGE_CONTEXT')), null);
    await page.close();

    const detail = await openRelease(browser, 'repositories/1?project_id=1', state);
    await expect(detail.getByText('仓库不存在或已被删除')).toBeVisible();
    assert.equal(state.visits, 2, '打开两个路由不应发生额外的错误刷新');
  } finally {
    await browser.close();
    assert.deepEqual(state.errors, []);
  }
});
