// Run only against a disposable local server. Both users and all evidence
// are created through the public HTTP contract. No intercepted responses.
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test, type Page } from '@playwright/test';
import type { AlertInstance } from '../src/manage/api';

const origin = process.env.E2E_SERVICE_URL || `http://127.0.0.1:${process.env.E2E_SERVICE_PORT || '18080'}`;
const url = (path: string) => `${origin}/api/v1/${path}`;
const metric = 'container_cpu_throttled';
const cookie = process.env.E2E_COOKIE === '1';

test('两个值班人独立登录，共享同一故障和完整复测历史', async ({ browser, page, request }, info) => {
  test.skip(process.env.E2E_DUTY !== '1', '需要本地隔离环境');
  test.setTimeout(360_000);
  expect(['127.0.0.1', 'localhost']).toContain(new URL(origin).hostname);
  const started = Date.now();
  const failures: string[] = [];
  const auth: Record<string, string> = {};
  const suffix = Date.now().toString(36);
  const operator = `ops-${suffix}`;
  const password = process.env.ADMIN_INITIAL_PASSWORD || 'e2e-admin-pass';
  const memberPass = `Local-${suffix}-7Y#${Math.random().toString(36).slice(2)}`;
  async function api(path: string, data?: unknown, headers = auth) {
    const response = await request.fetch(url(path), { method: data === undefined ? 'GET' : 'POST', data, headers });
    const body = await response.json();
    expect(response.ok() && body.code === 0, `${path} HTTP ${response.status()} ${body.message || ''}`).toBeTruthy();
    return body.data;
  }
  async function enter(tab: Page, name: string, pass: string) {
    tab.on('pageerror', (err) => failures.push(err.message));
    const response = await tab.request.post(url('auth/login'), { data: { username: name, password: pass } });
    expect(response.ok()).toBeTruthy();
    if (cookie) {
      const cookies = await tab.context().cookies(origin);
      expect(cookies.some(c => c.httpOnly)).toBeTruthy();
      expect(cookies.some(c => c.name === 'csrf_token')).toBeTruthy();
    } else {
      const { token, user } = (await response.json()).data;
      await tab.addInitScript((credentials) => {
        localStorage.setItem('manage_token', credentials.token);
        localStorage.setItem('manage_user', JSON.stringify(credentials.user));
      }, { token, user });
    }
  }
  const shot = async (tab: Page, name: string) => {
    await tab.mouse.move(1, 1);
    await expect(tab.locator('.el-message:visible, .user-pop-dark:visible')).toHaveCount(0);
    await tab.screenshot({ path: info.outputPath(`${name}.png`), animations: 'disabled' });
  };

  const initial = await api('auth/login', { username: 'admin', password });
  auth.Authorization = `Bearer ${initial.token}`;
  const pid = (await api('projects', { name: `订单服务-${suffix}` })).project.id;
  const project = `projects/${pid}`;
  const member = (await api('users', { username: operator, display_name: '接班同事', password: memberPass })).user;
  await api(`${project}/members`, { user_id: member.id, role: 'member' });
  const machine = { mac: '02:8a:58:21:10:72', hostname: 'checkout-01', ip: '192.0.2.4' };
  await api(`${project}/agents/import`, { agents: [{ ...machine, server_sub_type: 'physical', maintainer: 'ops' }] });
  const reg = await api('agent-register-tokens', { description: 'local-only', ttl_hours: 1 });
  const registered = await api('agents/register', {
    ...machine, agent_uuid: `pilot-${suffix}`, os_name: 'Linux', os_family: 'linux', arch: 'aarch64', agent_version: 'e2e',
  }, { 'X-Register-Token': reg.token_value });
  const agentId = registered.agent.id;
  const headers = { 'X-Agent-Token': registered.agent_token };
  await api(`agents/${agentId}/heartbeat`, { agent_id: String(agentId), agent_version: 'e2e' }, headers);
  await api(`${project}/alert-rules`, {
    source: 'metric', kind: metric, name: '订单容器 CPU 节流', comparator: 'above',
    threshold: 20, duration_sec: 60, severity: 'warning', cooldown_sec: 600, enabled: true,
  });
  const rows: unknown[] = [];
  const now = Math.floor(Date.now() / 1000);
  // Agent v0.6 sends one JSON PlanResult in PluginData.data(11).
  // Send it twice, as when the connection drops after commit and before ACK.
  const field = (tag: number, text: string) => {
    const b = Buffer.from(text);
    expect(b.length).toBeLessThan(128);
    return Buffer.concat([Buffer.from([tag, b.length]), b]);
  };
  const observation = JSON.stringify({
    plan: 'duty', kind: 'diag_snapshot', ts: now - 810, ok: true, output: 'PRIVATE-SNAPSHOT',
  });
  const packet = Buffer.concat([
    field(10, 'edge-local-plan:duty'), field(18, '1'), Buffer.from([80, 3]), field(90, observation),
  ]);
  const postPlan = () => request.post(url(`agents/${agentId}/plugin-data`), { headers, data: packet });
  (await Promise.all([postPlan(), postPlan()])).forEach(receipt => expect(receipt.ok()).toBeTruthy());
  for (let minute = 24; minute >= 0; minute -= 1) {
    const ts = now - minute * 60;
    if (minute !== 14) {
      rows.push({ metric, value: minute > 18 ? 5 : 58 + (minute % 6), tags: { container_id: 'ctr-A' }, ts });
      rows.push({ metric: 'container_cpu_usage', value: 66 + (minute % 4) * 7, tags: { container_id: 'ctr-A' }, ts });
      rows.push({ metric: 'cpu_usage', value: 8 + (minute % 5), tags: { cpu_id: 'all' }, ts });
      rows.push({ metric: 'container_checkout_rps', value: 4, tags: { container_id: 'ctr-A' }, ts });
      if (minute >= 5) {
        rows.push({ metric: 'container_checkout_p95_ms', value: 185, tags: { container_id: 'ctr-A' }, ts });
      }
      rows.push({ metric: 'container_checkout_p95_ms', value: 34, tags: { container_id: 'ctr-B' }, ts });
    }
    rows.push({ metric, value: 99, tags: { container_id: 'ctr-B' }, ts });
  }
  await api(`agents/${agentId}/metrics`, { samples: rows }, headers);
  const list = async (): Promise<AlertInstance[]> => (await api(`${project}/alerts`)).list;
  await expect.poll(async () => (await list()).length, { timeout: 120_000, intervals: [1000, 2000] }).toBe(2);
  const selected = (await list()).find(a => a.target_value === 'ctr-A')!;
  const path = `${project}/incidents/${selected.incident_id}`;
  const history = `alerts/${selected.id}/verifications`;
  await enter(page, 'admin', password);
  await page.goto(`/#/manage/alerts?project_id=${pid}`);
  const row = page.locator('.el-table__row', { hasText: 'ctr-A' });
  await row.getByText('查看详情').click();
  const panel = page.getByTestId('incident-panel');
  const investigation = page.getByTestId('investigation');
  await expect(investigation.locator('svg')).toHaveCount(3);
  await expect(investigation.locator('[data-metric="container_cpu_throttled"]')).toContainText('58%');
  await expect(investigation.locator('[data-metric="cpu_usage"]')).toContainText('8%');
  await expect(page.getByTestId('telemetry-status')).toContainText('OTel');
  const receipts = investigation.getByTestId('edge-receipts');
  await expect(receipts).toContainText('窗口内最近 1 条');
  // A duty operator should see the judgment and all three plots on first open,
  // before scrolling to the edge receipt or focusing any input in the drawer.
  await expect(investigation.locator('h3')).toBeInViewport();
  const plots = await investigation.locator('svg').all();
  await Promise.all(plots.map(plot => expect(plot).toBeInViewport()));
  console.info(`duty_evidence_ms=${Date.now() - started}`);
  await shot(page, 'incident-evidence');
  const cursor = investigation.getByRole('slider', { name: '同步查看各分钟峰值' });
  const latest = await cursor.inputValue();
  const context = investigation.getByTestId('comparison-signals');
  const p95 = context.locator('[data-comparison="container_checkout_p95_ms"]');
  await expect(p95).toContainText('缺测');
  await expect(context).toContainText('4次/秒');
  await expect(context).toContainText('不能据此确认业务恢复');
  await cursor.fill(String(Number(latest) - 5));
  await expect(p95).toContainText('185ms');
  await cursor.fill(latest);
  await expect(p95).toContainText('缺测');
  await cursor.press('ArrowLeft');
  const values = investigation.locator('.number b');
  await expect(values).toHaveText(['59%', '73%', '9%']);
  await cursor.fill(String(Number(latest) - 14));
  await expect(values).toHaveText(['缺测', '缺测', '缺测']);
  await cursor.fill(latest);
  await expect(values).toHaveText(['58%', '66%', '8%']);
  await receipts.locator('summary').click();
  await expect(receipts).toContainText('诊断快照');
  await expect(receipts).toContainText('执行成功');
  const detail = await api(`alerts/${selected.id}/investigation`);
  expect(JSON.stringify(detail)).not.toContain('PRIVATE-SNAPSHOT');
  await receipts.locator('summary').click();
  await panel.getByRole('button', { name: '认领故障' }).click();
  await expect(panel).toContainText('处理中');
  await panel.getByText('展开处置与交接', { exact: false }).click();
  await panel.getByText('更新交接').click();
  await panel.getByLabel('影响范围').fill('仅订单容器 A，业务影响待核对');
  await panel.getByLabel('下一步').fill('核对相同容器的流量和请求延迟');
  await panel.getByRole('button', { name: '确认交接' }).click();
  await expect(investigation).toContainText('核对相同容器的流量和请求延迟');
  await panel.getByText('添加处置记录').click();
  await panel.getByLabel('处置说明').fill('已核对配额变更窗口');
  await panel.getByText('确认处置记录').click();
  await expect(panel.getByTestId('incident-timeline')).toContainText('已核对配额变更窗口');
  await expect(panel).toContainText('候选关联');
  await shot(page, 'incident-handoff');

  // Send enough complete, time-stamped packets to displace the first one.
  // Keep the normal collector pace so the replay exercises the ledger.
  const hostPacket = (index: number) => ['cpu_count', 'agent_goroutines', 'agent_uptime_seconds'].map((name, i) => ({
    metric: name, ts: now - 3600 + index * 15, tags: { node: 'checkout-01', boot_id: suffix }, value: i + 1,
  }));
  const upload = async (index: number) => {
    await delay(260);
    return api(`agents/${agentId}/metrics`, { samples: hostPacket(index) }, headers);
  };
  for (let index = 0; index < 17; index += 1) {
    // eslint-disable-next-line no-await-in-loop
    const receipt = await upload(index);
    expect(receipt).toMatchObject({ inserted: 3, deduplicated: 0, replay_protected: true });
  }
  expect(await upload(0)).toMatchObject({ inserted: 0, deduplicated: 3, replay_protected: true });
  const telemetry = page.getByTestId('telemetry-status');
  await telemetry.getByRole('button', { name: '刷新', exact: true }).click();
  const replay = telemetry.getByTestId('host-replay');
  await expect(replay).toContainText('其中 1 批由早期整批回执识别');
  await replay.locator('summary').click();
  await expect(replay).toContainText('更早的批次须整批重放');
  await expect(replay).toContainText('每组最多 384 批');
  await replay.scrollIntoViewIfNeeded();
  await shot(page, 'incident-replay');
  await replay.locator('summary').click();
  const verify = page.locator('.alert-verify');
  await verify.getByLabel('本轮处置动作').fill('调整配额');
  await verify.getByRole('button', { name: '创建验证', exact: true }).click();
  await verify.getByLabel('取消原因').fill('记录调整前的窗口');
  await verify.getByText('取消验证').click();
  await verify.getByLabel('重试处置动作').fill('补采变更后的样本');
  await verify.getByText('重新验证').click();
  await expect(page.getByTestId('attempt')).toHaveCount(2);
  await verify.getByText('取消验证').click();
  await expect(verify.getByText('新建独立验证')).toBeVisible();
  const handoffLink = page.url();
  expect(handoffLink).toContain(`incident_id=${selected.incident_id}`);
  await page.reload();
  await expect(page.getByTestId('attempt')).toHaveCount(2);
  const rowsBefore = (await api(path)).events.length;
  const next = await browser.newPage({ viewport: { width: 1360, height: 960 } });
  await enter(next, operator, memberPass);
  await next.goto(handoffLink);
  await expect(next.getByTestId('investigation')).toContainText('仅订单容器 A');
  await expect(next.getByTestId('verification-history')).toContainText('补采变更后的样本');
  const archived = next.getByTestId('attempt').filter({ hasText: '第 1 轮' });
  await archived.locator(':scope > summary').click();
  await expect(archived).toContainText('已归档');
  await expect(archived).toContainText('记录调整前的窗口');
  await expect(archived.getByTestId('compare-samples')).toHaveCount(0);
  await expect(next.getByTestId('telemetry-status')).toContainText('OTel');
  await expect(next.getByTestId('host-replay')).toHaveCount(0);
  await archived.scrollIntoViewIfNeeded();
  await shot(next, 'incident-revisit');
  expect((await api(history)).total).toBe(2);
  expect((await api(path)).events.length).toBe(rowsBefore);
  if (cookie) expect(await next.evaluate(() => localStorage.getItem('manage_token'))).toBeNull();
  await next.setViewportSize({ width: 390, height: 844 });
  await next.reload();
  await expect(next.getByTestId('investigation').locator('svg')).toHaveCount(3);
  await shot(next, 'incident-mobile');
  await next.close();
  await panel.getByText('展开处置与交接', { exact: false }).click();
  const submit = async (label: string, note: string) => {
    await panel.getByLabel('处置说明').fill(note);
    await panel.getByRole('button', { name: `确认${label}`, exact: true }).click();
    await expect(panel.getByTestId('incident-timeline')).toContainText(note);
  };
  const sibling = (await list()).find(a => a.target_value === 'ctr-B')!;
  // The other operator ends the source while the drawer is checking it.
  // Delay only the outgoing GET. Both writes and the response are real.
  const peers = panel.getByTestId('candidate-incident');
  const sourcePath = `${project}/incidents/${sibling.incident_id}`;
  const source = (await api(sourcePath)).incident;
  const login = await api('auth/login', { username: operator, password: memberPass }, {});
  const peerAuth = { Authorization: `Bearer ${login.token}` };
  const claim = await api(`${sourcePath}/actions`, { action: 'claim', version: source.version }, peerAuth);
  expect(claim.owner_id).toBe(member.id);
  await expect(peers).toHaveCount(1);
  await expect(peers).toContainText(`告警 #${sibling.id}`);
  const sourceURL = new URL(url(sourcePath));
  let closedVersion = 0;
  await page.route(u => u.pathname === sourceURL.pathname, async route => {
    try {
      const closed = await api(`${sourcePath}/actions`, {
        action: 'close', version: claim.version, note: '其他值班同事先结束了候选故障',
      }, peerAuth);
      closedVersion = closed.version;
    } finally {
      await route.continue();
    }
  }, { times: 1 });
  const sourceCheck = page.waitForResponse(r => new URL(r.url()).pathname === sourceURL.pathname && r.ok());
  await peers.getByRole('button', { name: `合并故障 #${sibling.incident_id}` }).click();
  const snapshot = (await (await sourceCheck).json()).data.incident;
  expect(snapshot.status).toBe('closed');
  expect(snapshot.version).toBe(closedVersion);
  await expect(peers).toHaveCount(0);
  await expect(panel.getByRole('button', { name: '确认合并' })).toHaveCount(0);
  expect((await api(path)).alerts).toHaveLength(1);
  await api(`${sourcePath}/actions`, { action: 'reopen', version: closedVersion, note: '复查关联证据' }, peerAuth);
  await panel.getByRole('button', { name: '刷新记录' }).click();
  await expect(peers).toHaveCount(1);
  await panel.getByRole('button', { name: `合并故障 #${sibling.incident_id}` }).click();
  await submit('合并', '同一节点，先合并调查');
  await expect(panel.getByTestId('member-alert')).toHaveCount(2);
  await shot(page, 'incident-merge');
  await panel.getByTestId('member-alert').filter({ hasText: 'ctr-B' }).getByRole('button', { name: '拆分' }).click();
  await submit('拆分', '不同发布批次，拆分跟进');
  await expect(panel.getByTestId('member-alert')).toHaveCount(1);
  expect((await api(path)).alerts[0].id).toBe(selected.id);
  await panel.getByRole('button', { name: '结束故障', exact: true }).click();
  await submit('结束故障', '完成本轮排查');
  expect((await api(path)).incident.status).toBe('closed');
  expect((await api(`alerts/${selected.id}`)).alert.state).toBe('firing');
  await panel.getByRole('button', { name: '重开故障', exact: true }).click();
  await submit('重开故障', '观察窗口需要延长');
  expect((await api(path)).incident.status).toBe('open');
  expect((await api(history)).total).toBe(2);
  await shot(page, 'incident-reopen');
  await page.locator('.el-drawer__close-btn').click();
  await page.getByRole('tab', { name: '故障队列' }).click();
  await expect(page.getByTestId('incident-queue')).toContainText('仅订单容器 A');
  const queue = page.getByTestId('incident-queue');
  const current = queue.locator(`[data-incident="${selected.incident_id}"]`);
  await expect(current.getByTestId('signal-scope')).toContainText('ctr-A');
  await expect(current).toContainText('共 1 条告警 · 1 条告警中');
  const neighbors = current.getByTestId('nearby-cases');
  await expect(neighbors).toContainText('ctr-B');
  const related = (await list()).find(a => a.id === sibling.id)!;
  expect(related.incident_id).not.toBe(sibling.incident_id);
  await expect(neighbors).toContainText(`#${related.incident_id} `);
  await page.getByRole('tab', { name: '故障队列' }).hover();
  await expect(page.locator('.user-pop-dark:visible')).toHaveCount(0);
  await queue.getByRole('button', { name: '刷新队列' }).click();
  await expect(neighbors).toContainText('ctr-B');
  await shot(page, 'incident-queue');
  await neighbors.getByRole('button', { name: /ctr-B/ }).click();
  await expect(page.getByTestId('incident-panel')).toContainText(`故障 #${related.incident_id}`);
  await expect(page).toHaveURL(new RegExp(`alert_id=${sibling.id}(&|$)`));
  // Read the original signal's disposition across both the split and the
  // earlier merge. Following the inverse edge must not open an endless loop.
  const toggle = panel.getByRole('button', { name: /处置.*条告警/ });
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  const timeline = panel.getByTestId('incident-timeline');
  const linkTo = (id?: number) => timeline.getByRole('button', { name: `故障 #${id} 的记录`, exact: true });
  const reference = timeline.getByTestId('related-history');
  await linkTo(selected.incident_id).click();
  await expect(reference).toContainText('只读');
  await expect(linkTo(related.incident_id)).toHaveCount(0);
  await linkTo(sibling.incident_id).click();
  await expect(timeline).toContainText('其他值班同事先结束了候选故障');
  await expect(linkTo(selected.incident_id)).toHaveCount(0);
  await reference.getByRole('button', { name: `返回故障 #${selected.incident_id}` }).click();
  await expect(linkTo(sibling.incident_id)).toHaveCount(1);
  await reference.getByRole('button', { name: '收起记录' }).click();
  await expect(timeline).toContainText('不同发布批次，拆分跟进');
  await expect(linkTo(selected.incident_id)).toHaveCount(1);
  await expect(page).toHaveURL(new RegExp(`alert_id=${sibling.id}(&|$)`));
  await page.locator('.el-drawer__close-btn').click();
  await page.getByRole('tab', { name: '值班策略' }).click();
  await page.getByLabel('项目值班组').fill('应用值班');
  await page.getByRole('button', { name: '保存值班策略' }).click();
  await expect.poll(async () => (await api(`${project}/alert-duty`)).policy.default_group).toBe('应用值班');
  await page.getByRole('button', { name: '新增维护期' }).click();
  await page.getByLabel('维护原因').fill('发布维护');
  await expect(page.getByRole('button', { name: '创建静默' })).toBeDisabled();
  await page.getByText('确认对本项目全部告警静默').click();
  await page.getByRole('button', { name: '创建静默' }).click();
  await expect(page.getByTestId('duty-settings')).toContainText('发布维护');
  await shot(page, 'incident-policy');
  await page.getByRole('tab', { name: '通知渠道' }).click();
  await page.getByRole('button', { name: '新建渠道' }).click();
  const dialog = page.getByRole('dialog', { name: '新建通知渠道' });
  await dialog.getByPlaceholder('例如：运维告警群').fill('隔离演练接收组');
  await dialog.getByPlaceholder('留空跟随项目值班组').fill('应用值班');
  await dialog.getByPlaceholder('留空为所有环境').fill('模拟环境');
  await dialog.getByPlaceholder('http(s)://...').fill('http://127.0.0.1:1/disabled');
  const enabled = dialog.locator('.el-switch').last();
  await expect(enabled).toHaveClass(/is-checked/);
  await enabled.click();
  await expect(enabled).not.toHaveClass(/is-checked/);
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog).toBeHidden();
  const channel = page.locator('.el-table__row', { hasText: '隔离演练接收组' });
  await expect(channel).toContainText('应用值班');
  expect((await api('alert-channels')).list.find((c: { name: string }) => c.name === '隔离演练接收组'))
    .toMatchObject({ project_id: pid, group_name: '应用值班', environment: '模拟环境', enabled: false });
  await channel.getByText('修改').click();
  const edit = page.getByRole('dialog', { name: '编辑通知渠道' });
  await expect(edit).toBeVisible();
  await expect(edit.getByRole('combobox', { name: '绑定项目' })).toBeDisabled();
  await expect(edit.getByPlaceholder('留空跟随项目值班组')).toHaveValue('应用值班');
  await edit.getByPlaceholder('留空为所有环境').fill('隔离环境');
  await shot(page, 'incident-channel');
  await edit.getByRole('button', { name: '保存' }).click();
  await expect(edit).toBeHidden();
  await expect(channel).toContainText('隔离环境');
  const updated = (await api('alert-channels')).list.filter((c: { name: string }) => c.name === '隔离演练接收组');
  expect(updated).toHaveLength(1);
  expect(updated[0]).toMatchObject({ project_id: pid, group_name: '应用值班', environment: '隔离环境', enabled: false });

  // An invalid label must never broaden a query or leave stale evidence on screen.
  await page.setViewportSize({ width: 320, height: 780 });
  const waitForHistogram = (label: string | null) => page.waitForResponse(response => {
    const target = new URL(response.url());
    return target.pathname.endsWith(`/${project}/bpf/histograms`) &&
      target.searchParams.get('label') === label && response.ok();
  });
  const firstHistogram = waitForHistogram(null);
  await page.goto(`/#/manage/monitoring?project_id=${pid}`);
  await firstHistogram;
  const filter = page.getByTestId('histogram-filter');
  const labelInput = filter.getByRole('textbox');
  const applyLabels = filter.getByRole('button', { name: '筛选' });
  const feedback = page.getByTestId('histogram-filter-notice');
  await labelInput.fill('comm=orders,invalid');
  await labelInput.press('Enter');
  await expect(applyLabels).toBeDisabled();
  await expect(feedback).toContainText('请填写键=值');
  const filterBox = await filter.boundingBox();
  expect(filterBox && filterBox.x >= 0 && filterBox.x + filterBox.width <= 321 && filterBox.width >= 180).toBeTruthy();
  await labelInput.fill('comm=orders');
  await expect(feedback).toContainText('条件已更改');
  const narrowed = waitForHistogram('comm=orders');
  await labelInput.press('Enter');
  await narrowed;
  await expect(feedback).toHaveCount(0);
  await labelInput.clear();
  const clearResponse = waitForHistogram(null);
  await applyLabels.click();
  await clearResponse;
  await expect(feedback).toHaveCount(0);
  expect(failures).toEqual([]);
});
