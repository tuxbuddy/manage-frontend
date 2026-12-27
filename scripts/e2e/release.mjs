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
  const handled = state.api?.(url, route.request(), ok, route);
  if (handled) return handled;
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
  page.setDefaultTimeout(20000);
  if (state.clock) await page.clock.install();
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

// 使用发布包中的真实 Element Plus 组件和路由，所有外部请求仍由 openRelease 拦截。
async function checkView(view, api, check, { clock = false } = {}) {
  const browser = await chromium.launch({ channel: process.env.E2E_BROWSER_CHANNEL });
  const state = { prompts: [], reads: 0, errors: [], visits: 0, api, clock };
  try {
    const page = await openRelease(browser, `${view}?project_id=1`, state);
    await check(page, state);
    assert.deepEqual(state.errors, []);
  } finally {
    await browser.close();
  }
}

const empty = { list: [], total: 0 };
const emptyPaths = new Set([
  '/api/v1/alert-rule-presets', '/api/v1/alert-template-mappings', '/api/v1/diagnosis-templates',
  '/api/v1/projects/1/instances', '/api/v1/projects/1/commands', '/api/v1/audit/logs',
  '/api/v1/projects/1/ops-tasks', '/api/v1/projects/1/command-actions', '/api/v1/projects/1/alerts',
  '/api/v1/projects/1/bpf/kernel-events', '/api/v1/tasks',
]);

function emptyRead(pathname, request, ok) {
  if (request.method() === 'GET' && emptyPaths.has(pathname)) return ok(empty);
}

async function selectOption(page, selector, label) {
  await page.locator(selector).click();
  await page.locator('.el-select-dropdown__item:visible').getByText(label, { exact: true }).click();
}

// 让晚到的响应有机会触发组件更新，再检查画面是否保留了最新状态。
async function afterRender(page) {
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
}

test('告警翻页和筛选以最新请求为准，规则和渠道开关能双向保存', async () => {
  const states = { '/api/v1/alert-rules/11': true, '/api/v1/alert-channels/21': true };
  const writes = [];
  const slow = Promise.withResolvers();
  let rejectToggle = '';
  function api(pathname, request, ok, route) {
    if (pathname === '/api/v1/projects/1/alerts') {
      const params = new URL(request.url()).searchParams;
      const state = params.get('state') || 'firing';
      const id = (Number(params.get('page')) - 1) * 20 + 1;
      const row = { id, state, summary: `告警-${state}-${id}`, severity: 'warning' };
      const send = () => {
        if (state === 'resolved') {
          return ok({ list: [
            { ...row, resolution_reason: 'observed' },
            { ...row, id: id + 1, summary: `历史告警-${id + 1}` },
          ], total: 2 });
        }
        if (state === 'closed') return ok({ list: [{ ...row, resolution_reason: 'manual' }], total: 1 });
        return ok({ list: [row], total: 42 });
      };
      if (params.get('state') === 'firing') {
        return slow.promise.then(send);
      }
      return send();
    }
    if (pathname === '/api/v1/projects/1/alert-rules') {
      return ok({ total: 1, list: [{ id: 11, name: '负载过高', enabled: states['/api/v1/alert-rules/11'],
        source: 'metric', kind: 'cpu', threshold: 90, comparator: 'above', severity: 'warning' }] });
    }
    if (pathname === '/api/v1/alert-channels') {
      return ok({ total: 1, list: [{ id: 21, name: '值班通知', type: 'webhook',
        enabled: states['/api/v1/alert-channels/21'], config: {} }] });
    }
    if (request.method() === 'PUT' && Object.hasOwn(states, pathname)) {
      if (rejectToggle) return route.fulfill({ json: { code: 500, message: rejectToggle } });
      states[pathname] = request.postDataJSON().enabled;
      writes.push([pathname, states[pathname]]);
      return ok({});
    }
    return emptyRead(pathname, request, ok);
  }

  await checkView('alerts', api, async (page) => {
    await page.locator('.el-pagination:visible .el-pager').getByText('2', { exact: true }).click();
    await expect(page.getByText('告警-firing-21')).toBeVisible();
    const started = page.waitForRequest((r) => r.url().includes('state=firing'));
    await selectOption(page, '.alert-toolbar:visible .el-select', '告警触发');
    await started;
    await selectOption(page, '.alert-toolbar:visible .el-select', '恢复记录 / 历史结案');
    await expect(page.getByText('告警-resolved-1')).toBeVisible();
    const response = page.waitForResponse((r) => r.url().includes('state=firing'));
    slow.resolve();
    await (await response).finished();
    await afterRender(page);
    const rowFor = (summary) => page.getByRole('row').filter({ hasText: summary });
    await expect(rowFor('告警-resolved-1').getByText('已恢复', { exact: true })).toBeVisible();
    await expect(rowFor('历史告警-2').getByText('历史结案，恢复未核实', { exact: true })).toBeVisible();
    await selectOption(page, '.alert-toolbar:visible .el-select', '人工关闭');
    await expect(rowFor('告警-closed-1').getByText('人工关闭', { exact: true })).toBeVisible();
    await expect(rowFor('告警-resolved-1')).toHaveCount(0);
    async function checkToggle(label, rowName) {
      await page.getByRole('tab', { name: label }).click();
      const toggle = page.getByRole('row').filter({ hasText: rowName }).locator('.el-switch');
      await expect(toggle).toHaveClass(/is-checked/);
      await toggle.click();
      await expect(toggle).not.toHaveClass(/is-checked/);
      await toggle.click();
      await expect(toggle).toHaveClass(/is-checked/);
      rejectToggle = `${label}保存失败`;
      await toggle.click();
      await expect(page.getByText(rejectToggle, { exact: true })).toBeVisible();
      await expect(toggle).toHaveClass(/is-checked/);
      rejectToggle = '';
    }
    await checkToggle('告警规则', '负载过高');
    await checkToggle('通知渠道', '值班通知');
    assert.deepEqual(writes, Object.keys(states).flatMap((name) => [[name, false], [name, true]]));
  });
});

test('未配置模型时保留草稿，重新加载后才能发送', async () => {
  let ready = false;
  await checkView('ai', (pathname, request, ok) => {
    if (pathname === '/api/v2/ai/models' && !ready) return ok({ models: [] });
  }, async (page, state) => {
    await expect(page.getByText('尚未配置可用模型', { exact: false })).toBeVisible();
    const input = page.getByPlaceholder('请输入消息...');
    await input.fill('保留草稿');
    await input.press('Enter');
    const send = page.getByRole('button', { name: '发送消息' });
    await expect(send).toBeDisabled();
    await expect(input).toHaveValue('保留草稿');
    assert.deepEqual(state.prompts, []);
    ready = true;
    await page.getByRole('button', { name: '重新加载模型' }).click();
    await expect(send).toBeEnabled();
    await send.click();
    await expect(page.getByText('本机回答1', { exact: false }).first()).toBeVisible();
    assert.equal(state.prompts[0].model, 'test');
    assert.equal(state.prompts[0].messages[0].content, '保留草稿');
  });
});

const unknownCommand = {
  id: 81, command_id: 110, project_id: 1, agent_id: 41, command_title: '待核实命令',
  agent_hostname: 'node-41', status: 'unknown', created_at: 1755000001, params: {},
};

function workbenchRead(pathname, request, ok) {
  switch (pathname) {
  case '/api/v1/projects/1/overview':
    return ok({ machine_count: 2, offline_count: 0 });
  case '/api/v1/agents':
    return ok({ total: 1, list: [{ id: 41, project_id: 1, agent_version: '0.1.0' }] });
  case '/api/v1/agent-releases/status':
    return ok({ manifest: { latest: [{ version: '1.0.0' }] } });
  case '/api/v1/projects/1/command-actions':
  case '/api/v1/projects/3/command-actions':
    return ok({ total: 1, list: [unknownCommand] });
  case '/api/v1/command-actions/81':
    return ok({ action: { ...unknownCommand, command_line: 'hostname', batch_id: 'batch-81' } });
  case '/api/v1/projects/3/overview':
  case '/api/v1/projects/3/ops-tasks':
  case '/api/v1/projects/3/bpf/kernel-events':
  case '/api/v1/projects/3/alerts':
  case '/api/v1/projects/3/commands':
  case '/api/v1/projects/3/instances':
    return ok(empty);
  default:
    return emptyRead(pathname, request, ok);
  }
}

test('工作台点击、跨页勾选、轮询失败与恢复', async () => {
  let offline = false;
  let attempts = 0;
  const cleanups = [];
  const tasks = Array.from({ length: 34 }, (_, index) => ({
    id: index + 1, project_id: 1, action: 'restart', status: 'failed',
    created_at: 1755000000 - index, summary: `机器-${index + 1}`,
  }));
  function api(pathname, request, ok, route) {
    if (pathname === '/api/v1/projects/1/ops-tasks/cleanup') {
      const body = request.postDataJSON();
      cleanups.push(body);
      return ok({ matched: 2, deleted: body.dry_run ? 0 : 2 });
    }
    if (offline && /\/(ops-tasks|command-actions|kernel-events)$/.test(pathname)) {
      return route.fulfill({ json: { code: 500, message: '暂不可用' } });
    }
    if (offline && pathname === '/api/v1/tasks') {
      return ok({ list: [{ task_id: 91, project_id: 1, domain: 'repository', kind: 'sync',
        state: 'failed', raw_status: 'failed', repository_id: 19, summary: '仍可查看的仓库任务' }] });
    }
    if (pathname.endsWith('/ops-tasks')) {
      attempts += 1;
      return ok({ total: tasks.length, list: tasks });
    }
    if (pathname.endsWith('/kernel-events')) {
      return ok({ list: [{ id: 99, event_id: 'event-evidence-99', resource_id: 'resource-7',
        agent_id: 7, kind: 'oom_kill', quality: 'ok', severity: 'warning' }] });
    }
    return workbenchRead(pathname, request, ok);
  }
  await checkView('workbench', api, async (page) => {
    const grid = page.locator('.el-table').first();
    const first = grid.getByRole('row').filter({ hasText: '待核实命令' });
    await expect(first).toBeVisible();
    await expect(first.getByText('重跑')).toHaveCount(0);
    await expect(page.locator('.workbench-agent-alert')).toContainText('查看版本漂移');
    await page.locator('.workbench-stats').getByText('失败待处理', { exact: true }).click();
    await expect(page.locator('.workbench-failed-alert')).toContainText('运维任务 34 条');
    await first.getByText('待核实命令').click();
    await expect(first).toHaveClass(/workbench-row--selected/);
    await first.locator('.el-checkbox').click();
    await expect(first).toHaveClass(/workbench-row--selected/);
    await expect(page.getByRole('button', { name: /批量重试/ })).toBeDisabled();
    await page.locator('.el-pager').getByText('2', { exact: true }).click();
    await expect(grid.getByText('机器-20', { exact: true })).toBeVisible();
    await grid.locator('.el-table__body .el-checkbox').first().click();
    await expect(page.locator('.workbench-bulk__hint')).toContainText('已选 2 条');
    const before = attempts;
    await page.clock.fastForward(16000);
    await expect.poll(() => attempts).toBeGreaterThan(before);
    await page.locator('.workbench-toolbar').getByRole('button', { name: '刷新' }).click();
    await expect(first.locator('.el-checkbox')).toHaveClass(/is-checked/);
    await expect(page.locator('.workbench-bulk__hint')).toContainText('已选 2 条');
    await page.getByRole('button', { name: /批量重试/ }).click();
    const dialog = page.locator('.el-message-box');
    await expect(dialog).toContainText('将对 1 条记录');
    tasks[19].status = 'success';
    await page.clock.fastForward(16000);
    await expect(page.getByRole('button', { name: /批量重试/ })).toBeDisabled();
    await dialog.getByRole('button', { name: '重试' }).click();
    await expect(page.getByText('任务状态或部门已变化，请重新选择')).toBeVisible();
    tasks[19].status = 'failed';
    await page.getByText('resource-7', { exact: true }).click();
    await expect(page.locator('.el-drawer')).toContainText('event-evidence-99');
    await page.keyboard.press('Escape');
    await expect(page.locator('.el-drawer')).not.toBeVisible();
    offline = true;
    await page.clock.fastForward(16000);
    await expect(page.getByText('任务统计暂不可用', { exact: false })).toBeVisible();
    await expect(page.locator('.workbench-stats .manage-stat-card__num')).toHaveText(['—', '—', '—', '—']);
    await expect(page.locator('.workbench-failed-alert')).toHaveCount(0);
    await expect(grid.getByText('仍可查看的仓库任务', { exact: true })).toBeVisible();
    await expect(page.getByText('内核事件加载失败', { exact: false })).toBeVisible();
    await expect(page.locator('.workbench-bulk__hint')).toHaveCount(0);
    offline = false;
    await page.getByText('重新加载', { exact: true }).click();
    await expect(page.locator('.workbench-stats .manage-stat-card__num')).toHaveText(['0', '35', '0', '35']);
    await expect(page.getByText('任务统计暂不可用', { exact: false })).toHaveCount(0);
    await page.locator('.workbench-failed-alert').getByText('清理运维任务').click();
    await expect(dialog).toContainText('部门「运维部」（ID 1）');
    await expect(dialog).toContainText('结果未知的记录会保留');
    await dialog.getByRole('button', { name: '删除' }).click();
    await expect(page.getByText('已清理 2 条运维任务')).toBeVisible();
    assert.deepEqual(cleanups, [true, false].map((dry_run) => ({ statuses: ['failed', 'partial_success'], dry_run })));
    const filtered = page.waitForRequest((r) => r.url().includes('command-actions?') && r.url().includes('status=unknown'));
    await first.getByText('前往处理').click();
    await filtered;
    await expect(page.getByRole('tab', { name: '执行记录' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('row').filter({ hasText: '待核实命令' }).getByText('查看详情').click();
    await expect(page.locator('.el-drawer')).toContainText('batch-81');
    await expect(page.locator('.el-drawer')).toContainText('结果未知');
  }, { clock: true });
});

test('仓库任务展示实际进度和日志，操作关联正确仓库', async () => {
  const reads = [];
  function api(pathname, request, ok) {
    if (pathname === '/api/v1/tasks') {
      return ok({ list: [{ task_id: 73, project_id: 1, domain: 'repository', kind: 'sync',
        state: 'running', raw_status: 'running', repository_id: 19, repository_name: '研发镜像',
        storage_node_name: '节点甲', total: 6, succeeded: 4, failed: 1, trigger: 'schedule' }] });
    }
    if (pathname === '/api/v1/repositories/19/tasks/73/logs') {
      reads.push(pathname);
      return ok({ list: [{ created_at: 1755000000, level: 'info', message: '已同步四项' }] });
    }
  }
  await checkView('repository-tasks', api, async (page) => {
    await expect(page.getByText('研发镜像', { exact: true }).first()).toBeVisible();
    await page.getByRole('row').filter({ hasText: '研发镜像' }).getByText('查看详情', { exact: true }).click();
    const drawer = page.locator('.el-drawer');
    const details = ['研发镜像', '节点甲', '定时', '4 成功 / 1 失败 / 共 6', '取消任务', '下载日志', '已同步四项'];
    await Promise.all(details.map((text) => expect(drawer).toContainText(text)));
    assert.equal(reads.length, 1);
  });
});

['workbench', 'commands', 'operations'].forEach((view) => {
  test(`${view} 切换部门后废弃旧清理预览，并保留结果未知的记录`, async () => {
    const preview = Promise.withResolvers();
    const cleanup = [];
    const path = view === 'operations' ? '/ops-tasks/cleanup' : '/command-actions/cleanup';
    function api(pathname, request, ok) {
      if (pathname.endsWith('/cleanup')) {
        const body = request.postDataJSON();
        cleanup.push([pathname, body]);
        return preview.promise.then(() => ok({ matched: 4, deleted: 0, dry_run: true, statuses: body.statuses }));
      }
      return workbenchRead(pathname, request, ok);
    }
    await checkView(view, api, async (page) => {
      if (view === 'commands') {
        await page.getByRole('tab', { name: '执行记录' }).click();
        const filtered = page.waitForRequest((r) => r.url().includes('status=unknown'));
        await selectOption(page, '.cmd-toolbar:visible .el-select', '结果未知');
        await filtered;
        const row = page.getByRole('row').filter({ hasText: '待核实命令' });
        await expect(row).toBeVisible();
        await expect(row.getByText('重跑')).toHaveCount(0);
      }
      const sent = page.waitForRequest((r) => r.url().endsWith(path));
      await page.getByRole('button', { name: '清理历史' }).click();
      if (view === 'workbench') await page.getByText('清理命令执行记录（失败类终态）', { exact: true }).click();
      await sent;
      await page.locator('.scope-picker').click();
      await page.getByText('研发部', { exact: true }).filter({ visible: true }).last().click();
      await expect(page).toHaveURL(/project_id=3/);
      const response = page.waitForResponse((r) => r.url().endsWith(path));
      preview.resolve();
      await (await response).finished();
      await afterRender(page);
      await expect(page.locator('.el-message-box')).toHaveCount(0);
      assert.equal(cleanup.length, 1);
      assert.equal(cleanup[0][0], `/api/v1/projects/1${path}`);
      assert.equal(cleanup[0][1].dry_run, true);
      assert.ok(!cleanup[0][1].statuses.includes('unknown'));
    });
  });
});
