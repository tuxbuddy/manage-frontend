import { expect, test } from '@playwright/test';

const origin = process.env.E2E_SERVICE_URL || `http://127.0.0.1:${process.env.E2E_SERVICE_PORT || '18080'}`;
const url = (path: string) => `${origin}/api/v1/${path}`;

// Build both histories through the real agent API. Only delay one already-fetched
// reply so a slow node cannot repaint the selected node's latest readings.
test('补传时间、当前速率、切换节点与手选来源保持一致', async ({ page, request }) => {
  test.skip(process.env.E2E_DUTY !== '1', '使用独立本地数据库');
  test.setTimeout(180000);
  expect(['127.0.0.1', 'localhost']).toContain(new URL(origin).hostname);
  const suffix = Date.now().toString(36);
  const login = await page.request.post(url('auth/login'), {
    data: { username: 'admin', password: process.env.ADMIN_INITIAL_PASSWORD || 'e2e-admin-pass' },
  });
  expect(login.ok()).toBeTruthy();
  const { token, user } = (await login.json()).data;
  if (process.env.E2E_COOKIE !== '1') {
    await page.addInitScript((credentials) => {
      localStorage.setItem('manage_token', credentials.token);
      localStorage.setItem('manage_user', JSON.stringify(credentials.user));
    }, { token, user });
  }
  const auth: Record<string, string> = { Authorization: `Bearer ${token}` };
  async function post(path: string, data: unknown, headers = auth) {
    const response = await request.post(url(path), { data, headers });
    expect(response.ok(), path).toBeTruthy();
    const result = await response.json();
    expect(result.code).toBe(0);
    return result.data;
  }

  const pid = (await post('projects', { name: `监控核对-${suffix}` })).project.id;
  async function register(index: number) {
    const machine = { mac: `02:91:54:18:24:0${index}`, hostname: `snap-${index}-${suffix}`, ip: `192.0.2.${50 + index}` };
    await post(`projects/${pid}/agents/import`, { agents: [{ ...machine, server_sub_type: 'physical', maintainer: 'ops' }] });
    const reg = await post('agent-register-tokens', { description: 'monitor-e2e', ttl_hours: 1 });
    const { agent, agent_token: key } = await post('agents/register', {
      ...machine, agent_uuid: `snapshot-${index}-${suffix}`, os_name: 'Linux', os_family: 'linux', arch: 'aarch64', agent_version: 'e2e',
    }, { 'X-Register-Token': reg.token_value });
    const headers = { 'X-Agent-Token': key };
    await post(`agents/${agent.id}/heartbeat`, { agent_id: String(agent.id), agent_version: 'e2e' }, headers);
    return { id: agent.id as number, label: machine.hostname, headers };
  }
  const alpha = await register(1);
  const beta = await register(2);
  const now = Math.floor(Date.now() / 1000) - 120;
  const packet = (node: string, cpu: number, ts: number) => {
    const tags = { node, boot_id: `test-${node}` };
    return Object.entries({ cpu_count: 2, agent_goroutines: 30, agent_uptime_seconds: 600, cpu_usage: cpu })
      .map(([metric, value]) => ({ metric, value, ts, tags }));
  };
  const old = packet('source-two', 87.5, now - 35);
  old.push({ ...old[0], metric: 'mem_usage', value: 43.75 });
  const first = packet('source-one', 12.5, now);
  first.push({ ...first[0], metric: 'net_rx_bytes', value: 16777216 },
    { ...first[0], metric: 'net_tx_bytes', value: 4096 },
    { ...first[0], metric: 'net_tx_bytes', value: 4096, ts: now + 20 });
  const send = (node: typeof alpha, samples: typeof first) => post(`agents/${node.id}/metrics`, { samples }, node.headers);
  expect(await send(alpha, first)).toMatchObject({ replay_protected: true, inserted: first.length });
  expect(await send(alpha, first)).toMatchObject({ inserted: 0, deduplicated: first.length });
  await send(alpha, old);
  await send(beta, packet('beta', 73.25, now));
  const choose = async (node: typeof alpha) => {
    await page.getByTestId('monitor-node').click();
    await page.locator('.el-select-dropdown__item:visible').filter({ hasText: node.label }).click();
  };
  await page.setViewportSize({ width: 1360, height: 960 });
  await page.goto(`/#/manage/monitoring?project_id=${pid}`);
  const table = page.getByTestId('monitor-snapshot');
  const row = (metric: string) => table.locator('tbody tr').filter({ has: page.getByText(metric, { exact: true }) });
  const latest = `agents/${alpha.id}/metrics/latest`;
  const initial = page.waitForResponse(r => r.url() === url(latest) && r.ok());
  await choose(alpha);
  const rows = (await (await initial).json()).data.list;
  const cpu = rows.find((r: { metric: string }) => r.metric === 'cpu_usage');
  expect(Date.parse(cpu.ts)).toBe(now * 1000);
  await expect(row('cpu_usage')).toContainText('12.50');
  await expect(row('net_rx_bytes').locator('td').nth(3)).toHaveText('-');
  await expect(row('net_rx_bytes')).toContainText('16777216 B');
  await expect(row('net_tx_bytes').locator('td').nth(3)).toHaveText('0.00');
  await expect(table).not.toContainText('1970-');

  await choose(beta);
  await expect(row('cpu_usage')).toContainText('73.25');
  let release = () => {};
  let captured = () => {};
  const held = new Promise<void>((resolve) => { captured = resolve; });
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(url(latest), async (route) => {
    const reply = await route.fetch();
    captured();
    await gate;
    await route.fulfill({ response: reply });
  }, { times: 1 });
  try {
    await choose(alpha);
    await held;
    await expect(table).not.toContainText('73.25');
    await choose(beta);
    await expect(row('cpu_usage')).toContainText('73.25');
    const late = page.waitForResponse(r => r.url() === url(latest) && r.ok());
    release();
    await (await late).finished();
    await page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
    await expect(row('cpu_usage')).toContainText('73.25');
    await expect(table).not.toContainText('16777216');
  } finally {
    release();
  }

  const next = page.waitForResponse(r => r.url() === url(latest) && r.ok());
  await page.goto(`/#/manage/instances/${alpha.id}?project_id=${pid}&tab=1`);
  await next;
  const panel = page.getByTestId('instance-monitor');
  await expect(panel).toHaveAttribute('aria-busy', 'false');
  await page.getByTestId('monitor-source').click();
  await page.locator('.el-select-dropdown__item:visible').filter({ hasText: 'source-one' }).click();
  await expect(panel).toHaveAttribute('aria-busy', 'false');
  await expect(panel).not.toContainText('43.75');
  async function inspectWidth(width: number) {
    await page.setViewportSize({ width, height: 780 });
    const compact = panel.locator('article[data-metric="net_tx_bytes"]');
    await expect(compact).toContainText('0.00 B/s');
    await expect(panel.locator('article[data-metric="net_rx_bytes"] .current')).toHaveText('-');
    expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    await panel.locator('article[data-metric="cpu_usage"]').getByRole('button').click();
    const dialog = page.locator('.el-dialog:visible').last();
    await expect(dialog).toContainText('source-one');
    await expect(dialog).not.toContainText('source-two');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
  await inspectWidth(390);
  await inspectWidth(320);
});
