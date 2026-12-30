// Run with npm run test:e2e:alerts. Playwright owns a disposable local SQLite
// backend, its real evaluators, and Vite. No route interception or fake clock.
import { expect, test } from '@playwright/test';
import type { AlertInstance, AlertRule, VerificationTask } from '../src/manage/api';

const origin = process.env.E2E_SERVICE_URL || `http://127.0.0.1:${process.env.E2E_SERVICE_PORT || '18080'}`;
const metric = 'container_cpu_throttled';
const now = () => Math.floor(Date.now() / 1000);
const options = { timeout: 40_000, intervals: [1000, 2000, 3000] };

test('告警实测 · 全量评估、诊断独立、容器复测与人工关闭', async ({ page, request }, info) => {
  test.skip(process.env.E2E_ALERT_TRUST !== '1', '通过 npm run test:e2e:alerts 启用独立的本地评估器');
  test.setTimeout(240_000);
  expect(['127.0.0.1', 'localhost']).toContain(new URL(origin).hostname);
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const url = (path: string) => `${origin}/api/v1/${path}`;
  const auth: Record<string, string> = {};
  async function api(path: string, data?: unknown, headers = auth) {
    const res = await request.fetch(url(path), {
      method: data === undefined ? 'GET' : 'POST',
      headers,
      data,
    });
    const body = await res.json();
    expect(res.ok() && body.code === 0, `${path} HTTP ${res.status()} ${body.message || body.msg || ''}`).toBeTruthy();
    return body.data;
  }
  const login = await api('auth/login', { username: 'admin', password: process.env.ADMIN_INITIAL_PASSWORD || 'e2e-admin-pass' });
  auth.Authorization = `Bearer ${login.token}`;
  if (process.env.E2E_COOKIE === '1') {
    const session = await page.request.post(url('auth/login'), {
      data: { username: 'admin', password: process.env.ADMIN_INITIAL_PASSWORD || 'e2e-admin-pass' },
    });
    expect(session.ok()).toBeTruthy();
    const cookies = await page.context().cookies(origin);
    expect(cookies.some(c => c.httpOnly)).toBeTruthy();
    expect(cookies.some(c => c.name === 'csrf_token')).toBeTruthy();
  } else {
    await page.addInitScript(({ token, user }) => {
      localStorage.setItem('manage_token', token);
      localStorage.setItem('manage_user', JSON.stringify(user));
    }, { token: login.token, user: login.user });
  }
  const suffix = Date.now().toString(36);
  const projectId = (await api('projects', { name: `告警实测-${suffix}` })).project.id;
  const project = `projects/${projectId}`;
  const machine = { mac: '02:86:44:01:07:81', hostname: 'scope-e2e', ip: '10.88.0.7' };
  await api(`${project}/agents/import`, { agents: [{ ...machine, server_sub_type: 'physical', maintainer: 'e2e' }] });
  const registration = await api('agent-register-tokens', { description: 'local-alert-e2e', ttl_hours: 1 });
  const registered = await api('agents/register', {
    ...machine, agent_uuid: `alert-${suffix}`, os_name: 'E2E Linux', os_family: 'linux', arch: 'x86_64', agent_version: 'e2e',
  }, { 'X-Register-Token': registration.token_value });
  const agentId = Number(registered.agent.id);
  const agent = `agents/${agentId}`;
  const agentHeaders = { 'X-Agent-Token': registered.agent_token };
  const heartbeat = () => api(`${agent}/heartbeat`, { agent_id: String(agentId), agent_version: 'e2e' }, agentHeaders);
  const postSamples = (samples: unknown[]) => api(`${agent}/metrics`, { samples }, agentHeaders);
  const sample = (id: string, value: number, ts = now()) => ({
    metric, value, tags: { container_id: id, pod_uid: 'pod-shared' }, ts,
  });
  const rules = `${project}/alert-rules`;
  const alerts = async (): Promise<AlertInstance[]> => (await api(`${project}/alerts?page_size=100`)).list || [];
  const detail = async (id: number): Promise<AlertInstance> => (await api(`alerts/${id}`)).alert;
  const task = async (id: number): Promise<VerificationTask> => (await api(`verification-tasks/${id}`)).task;
  const base = { source: 'metric', kind: 'cpu_usage', comparator: 'above', threshold: 90,
    duration_sec: 300, severity: 'warning', cooldown_sec: 600, enabled: true };
  // Keep HTTP writes sequential so IDs and the boundary at #501 are deterministic.
  for (let i = 1; i <= 500; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await api(rules, { ...base, name: `静默规则-${i}` });
  }
  const tail: AlertRule = (await api(rules, {
    ...base, name: '第 501 条 · 节点 CPU', threshold: 20, auto_diagnose: true, template: 'sched_offcpu', diagnosis_duration_sec: 30,
  })).rule;
  const scoped: AlertRule = (await api(rules, {
    ...base, name: '容器限流', kind: metric, duration_sec: 60, threshold: 20,
  })).rule;
  expect(scoped.group_by).toBe('container_id');
  await heartbeat();
  await postSamples([{ metric: 'cpu_usage', ts: now(), value: 60 }, sample('ctr-A', 60), sample('ctr-B', 40), sample('ctr-C', 60)]);
  await expect.poll(async () => (await alerts()).length, options).toBe(4);
  const list = await alerts();
  const node = list.find(row => row.rule_id === tail.id)!;
  expect(node).toMatchObject({ state: 'diagnosing', evaluation_status: 'breached' });
  const a = list.find(row => row.target_value === 'ctr-A')!;
  const b = list.find(row => row.target_value === 'ctr-B')!;
  const c = list.find(row => row.target_value === 'ctr-C')!;
  expect(a.value).toBe(60);
  expect(b.value).toBe(40);
  expect(a.evidence).toContain('ctr-A');
  expect(a.evidence).not.toContain('ctr-B');
  await expect.poll(async () => (await api(rules)).coverage, options).toMatchObject({ enabled: 502, recent: 502, failed: 0, pending: 0 });
  const leased = (await api(`${agent}/diagnosis-tasks?limit=5`, undefined, agentHeaders)).list;
  expect(leased.some((row: { id?: number; task_id?: number }) => (row.task_id || row.id) === node.diagnosis_task_id)).toBeTruthy();
  await api(`${agent}/diagnosis-tasks/${node.diagnosis_task_id}/result`, {
    status: 'succeeded', message: '本地回放完成', actual_runtime_ms: 10000, unload_confirmed: true, evidence: { source: 'e2e' },
  }, agentHeaders);
  await expect.poll(async () => (await detail(node.id)).diagnosis_status, options).toBe('succeeded');
  expect(await detail(node.id)).toMatchObject({ state: 'firing', evaluation_status: 'breached' });

  await page.setViewportSize({ width: 1520, height: 1040 });
  await page.goto(`/#/manage/alerts?project_id=${projectId}`);
  const drawer = page.locator('.el-drawer__body');
  const open = async (text: string) => {
    await page.locator('.el-table__row', { hasText: text }).getByText('查看详情').click();
    await expect(drawer.getByRole('heading', { name: '处理效果验证' })).toBeVisible();
  };
  const dismiss = async () => {
    await page.locator('.el-drawer__close-btn').click();
    await expect(drawer).toBeHidden();
    await expect(page).not.toHaveURL(/[?&](?:incident|alert)_id=/);
  };
  const shot = async (name: string) => {
    await page.mouse.move(5, 700);
    await page.evaluate(() => Promise.all(document.getAnimations().filter(animation =>
      animation.effect?.getComputedTiming().iterations === 1).map(animation => animation.finished.catch(() => undefined))));
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
  };
  await open('第 501 条');
  await expect(drawer.getByText('诊断执行成功，告警仍未恢复。', { exact: false })).toBeVisible();
  await shot('diagnosed-still-firing');
  await dismiss();
  await open('ctr-A');
  const panel = drawer.locator('.alert-verify');
  await expect(panel.getByTestId('verification-scope')).toContainText('ctr-A');
  const setField = async (i: number, value: string) => {
    const field = panel.getByRole('spinbutton').nth(i);
    await field.fill(value);
    await field.press('Tab');
  };
  await setField(1, '60');
  await setField(2, '60');
  await setField(3, '2');
  // Include both halves in the real 60 s baseline at the next worker tick.
  await postSamples([50, 35, 20, 5].flatMap(d => [
    sample('ctr-A', 60, now() - d), sample('ctr-B', 40, now() - d), sample('ctr-C', 60, now() - d),
  ]));
  const response = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/verification-tasks'));
  await panel.getByRole('button', { name: '创建验证' }).click();
  const created: VerificationTask = (await (await response).json()).data.task;
  expect(created.selectors[0]).toMatchObject({ name: metric, target_label: 'container_id', target_value: 'ctr-A' });
  expect(created.verify_after_sec).toBe(2);
  const verifyBody = {
    agent_id: agentId, case_ref: `alert:${c.id}`, baseline_window_sec: 60, verify_after_sec: 2, verify_window_sec: 60,
    selectors: [{ source: 'metric', name: metric, agg: 'avg', target_label: 'container_id', target_value: 'ctr-C' }],
    thresholds: [{ selector: `metric:${metric}:container_id=ctr-C:avg`, direction: 'decrease', min_pct: 20 }],
  };
  const bad = await request.post(url(`${project}/verification-tasks`), {
    headers: auth, data: { ...verifyBody, case_ref: `alert:${a.id}` },
  });
  expect(bad.status()).toBe(400);
  const missing = (await api(`${project}/verification-tasks`, verifyBody)).task;
  await expect.poll(async () => (await task(created.id)).status, options).toBe('running');
  // A shared link must restore the exact alert and its verification without
  // another click on the list, even when other containers are firing.
  await expect(page).toHaveURL(new RegExp(`[?&]alert_id=${a.id}(?:&|$)`));
  const revisit = page.url();
  await page.reload();
  await expect(page).toHaveURL(revisit);
  await expect(drawer.getByRole('heading', { name: '处理效果验证' })).toBeVisible();
  await expect(panel).toContainText(`#${created.id}`);
  await expect(panel.getByTestId('verification-scope')).toContainText('ctr-A');

  const lastSample = drawer.getByTestId('last-signal-sample');
  const initialSample = await lastSample.innerText();
  // A stays high, B improves, C disappears while its node keeps heartbeating.
  await expect.poll(async () => {
    await heartbeat();
    await postSamples([sample('ctr-A', 60), sample('ctr-B', 0)]);
    return [(await task(created.id)).status, (await task(missing.id)).status,
      (await detail(b.id)).state, (await detail(c.id)).evaluation_status];
  }, { timeout: 118_000, intervals: [4000] }).toEqual(['failed', 'inconclusive', 'resolved', 'no_data']);
  expect((await task(created.id)).evidence?.metrics[0]).toMatchObject({ before: { avg: 60 }, after: { avg: 60 } });
  expect((await task(missing.id)).evidence?.metrics[0].after.count).toBe(0);
  expect(await detail(a.id)).toMatchObject({ state: 'firing', verification_task_id: created.id });
  expect(await detail(b.id)).toMatchObject({ resolution_reason: 'observed' });
  expect(await detail(c.id)).toMatchObject({ state: 'firing' });
  await expect(panel).toContainText('未改善');
  await expect(lastSample).not.toHaveText(initialSample);
  await expect(panel).toContainText(`#${created.id}`);
  await panel.scrollIntoViewIfNeeded();
  const results = panel.getByTestId('verification-results');
  const viewport = page.viewportSize()!;
  async function checkResults(width: number) {
    await page.setViewportSize({ width, height: viewport.height });
    await expect(results).toContainText('改善幅度');
    await expect(results).toContainText('下降 ≥20%');
    const decision = results.getByText('未达标', { exact: true });
    await decision.scrollIntoViewIfNeeded();
    await expect(decision).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => results.evaluate(el => {
      const cells = [...el.querySelectorAll('tbody th, tbody td')];
      return cells.length === 6 && cells.every(cell => {
        const box = cell.getBoundingClientRect();
        return box.width > 0 && box.left >= -1 && box.right <= window.innerWidth + 1
          && cell.scrollWidth <= cell.clientWidth + 1;
      });
    })).toBeTruthy();
  }
  await checkResults(viewport.width);
  await checkResults(390);
  await checkResults(320);
  await page.setViewportSize(viewport);
  await shot('unchanged-A');
  await dismiss();
  await page.reload();
  await open('ctr-C');
  await expect(drawer).toContainText('窗口内缺测');
  await expect(panel).toContainText('证据不足');
  await shot('missing-C');

  // A later sample in the original window can change the displayed
  // statistics. It must not change or replace the missing-data verdict.
  const saved = await task(missing.id);
  const windowStart = Date.parse(saved.evidence!.verify_window.from);
  const windowEnd = Date.parse(saved.evidence!.verify_window.to);
  // The current attempt and its collapsed history both have a comparison.
  const current = panel.locator(':scope > div').filter({ has: page.getByTestId('verification-results') });
  const comparison = current.getByTestId('sample-comparison');
  await expect(comparison).toHaveCount(1);
  const history = panel.getByTestId('attempt').filter({ hasText: `#${missing.id} · 第 ${saved.attempt_id} 轮` });
  const historyComparison = history.getByTestId('sample-comparison');
  await expect(historyComparison).toHaveCount(1);
  await expect(historyComparison).toBeHidden();
  await comparison.getByTestId('compare-samples').click();
  await expect(comparison).toContainText('两次查询的统计值一致');
  await postSamples([sample('ctr-C', 60, Math.floor((windowStart + windowEnd) / 2000))]);
  await comparison.getByTestId('compare-samples').click();
  await expect(comparison.locator('[data-window="after"]')).toContainText('样本数 0 → 1');
  await expect(comparison).toContainText('原判定保留');
  expect((await task(missing.id)).evidence).toEqual(saved.evidence);
  expect((await task(missing.id)).status).toBe('inconclusive');
  await comparison.scrollIntoViewIfNeeded();
  await shot('late-C');
  await history.locator(':scope > summary').click();
  await expect(historyComparison).toBeVisible();
  await expect(historyComparison.locator('[data-window="after"]')).toHaveCount(0);
  await historyComparison.getByTestId('compare-samples').click();
  await expect(historyComparison.locator('[data-window="after"]')).toContainText('样本数 0 → 1');
  await expect(historyComparison).toContainText('原判定保留');
  expect((await task(missing.id)).evidence).toEqual(saved.evidence);
  expect((await task(missing.id)).status).toBe('inconclusive');
  await dismiss();
  await open('ctr-A');
  await drawer.getByRole('button', { name: '关闭告警' }).click();
  await page.getByRole('textbox', { name: '关闭原因' }).fill('交由业务值班处理');
  await page.getByRole('button', { name: '确认关闭' }).click();
  await expect(drawer).toContainText('交由业务值班处理');
  const closed = await detail(a.id);
  expect(closed).toMatchObject({ state: 'closed', resolution_reason: 'manual', close_reason: '交由业务值班处理' });
  expect(closed.resolved_at).toBeFalsy();
  expect(closed.closed_by_id).toBeGreaterThan(0);
  await shot('manual-closure');
  await dismiss();
  await page.getByRole('tab', { name: '告警规则' }).click();
  await expect(page.getByTestId('rule-coverage')).toContainText('502 / 502');
  await expect(page.getByText('已记录人工关闭')).toBeHidden();
  await shot('coverage');
  // Revisit both tables at a narrower width. Hidden tab panes must not
  // lay out zero-width tables or trigger a ResizeObserver loop.
  await page.setViewportSize({ width: 1060, height: 920 });
  await page.getByRole('tab', { name: '告警实例' }).click();
  await expect(page.locator('.el-table__row', { hasText: 'ctr-A' })).toContainText('人工关闭');
  await page.getByRole('tab', { name: '告警规则' }).click();
  await expect(page.getByTestId('rule-coverage')).toContainText('502 / 502');
  await expect(page.locator('.el-table__row', { hasText: '第 501 条' })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
