import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// Real HTTP and a disposable local agent. No shell, package manager or reboot
// is invoked by these tests.
const API = process.env.E2E_SERVICE_URL || `http://127.0.0.1:${process.env.E2E_SERVICE_PORT || '8080'}`;
const ADMIN_PASSWORD = process.env.ADMIN_INITIAL_PASSWORD || 'e2e-admin-pass';
const AGENT_TOKEN = process.env.AGENT_REGISTER_TOKEN || 'e2e-agent-token';

interface Seed {
  token: string;
  user: Record<string, unknown>;
  projectId: number;
  hostname: string;
  agentId: number;
}

async function seedConsole(request: APIRequestContext): Promise<Seed> {
  expect(new URL(API).hostname).toMatch(/^(127[.]0[.]0[.]1|localhost)$/);
  const login = await request.post(`${API}/api/v1/auth/login`, {
    data: { username: 'admin', password: ADMIN_PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  const loginBody = await login.json();
  const token = loginBody.data.token as string;
  const user = loginBody.data.user as Record<string, unknown>;
  const auth = { Authorization: `Bearer ${token}` };

  const suffix = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0xffffff)
    .toString(16)
    .padStart(6, '0');
  const mac = `02:${rand.slice(0, 2)}:${rand.slice(2, 4)}:${rand.slice(4, 6)}:aa:bb`;
  const hostname = `e2e-node-${suffix}`;
  const projectResp = await request.post(`${API}/api/v1/projects`, {
    headers: auth,
    data: { name: `E2E 项目 ${suffix}` },
  });
  expect(projectResp.ok()).toBeTruthy();
  const projectId = (await projectResp.json()).data.project.id as number;

  const importResp = await request.post(`${API}/api/v1/projects/${projectId}/agents/import`, {
    headers: auth,
    data: {
      agents: [
        {
          hostname,
          ip: '10.9.9.9',
          mac,
          server_sub_type: 'physical',
          maintainer: 'e2e',
        },
      ],
    },
  });
  expect(importResp.ok()).toBeTruthy();

  // 一次性注册令牌（而非共享令牌）：共享令牌注册按来源 IP 限流（burst 5 /
  // 12s），整套用例连续 seed 六台主机会在第 6 次触发 429；一次性令牌不受限。
  const regTokenResp = await request.post(`${API}/api/v1/agent-register-tokens`, {
    headers: auth,
    data: { description: `e2e-${suffix}`, ttl_hours: 1 },
  });
  expect(regTokenResp.ok()).toBeTruthy();
  const regToken = (await regTokenResp.json()).data.token_value as string;

  // 手工资产随后被真实 agent 注册按 MAC 认领，agent_installed 置为 true 后才能上报指标。
  const registerResp = await request.post(`${API}/api/v1/agents/register`, {
    headers: { 'X-Register-Token': regToken },
    data: {
      agent_uuid: `e2e-${suffix}`,
      hostname,
      ip: '10.9.9.9',
      mac,
      os_name: 'Rocky Linux',
      os_family: 'rocky',
      arch: 'x86_64',
      agent_version: '0.8.0',
    },
  });
  expect(registerResp.ok(), `register HTTP ${registerResp.status()}`).toBeTruthy();
  const registered = await registerResp.json();
  const agentId = registered.data.agent.id as number;

  const inventoryResp = await request.post(`${API}/api/v1/agents/${agentId}/inventory`, {
    headers: { 'X-Agent-Token': AGENT_TOKEN },
    data: {
      os_kernel: '6.6.0-e2e',
      cpu_count: 4,
      memory_kb: 8 * 1024 * 1024,
      disk_kb: 100 * 1024 * 1024,
      workflow_capabilities: { 'patch.assess': true, 'patch.apply': true },
      packages: [{ name: 'nginx', version: '1.24', release: '1.el9', arch: 'x86_64', source: 'rpm' }],
      plugins: [
        {
          name: 'sysinfo-collector',
          version: '1.0',
          status: 'running',
          description: 'collect system info',
          enabled: true,
          cron: '0 */5 * * * *',
          running: true,
          last_message: 'ok',
        },
      ],
      system_args: [{ name: 'quiet', value: '' }],
    },
  });
  expect(inventoryResp.ok()).toBeTruthy();

  return { token, user, projectId, agentId, hostname };
}

async function loginAsSeededUser(page: Page, seed: Seed) {
  await page.addInitScript(
    (payload) => {
      localStorage.setItem('manage_token', payload.token);
      localStorage.setItem('manage_user', JSON.stringify(payload.user));
    },
    { token: seed.token, user: seed.user },
  );
}

const drawer = (page: Page) => page.locator('.el-drawer:visible').last();
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click();
const field = (page: Page, label: string) =>
  drawer(page).locator('.el-form-item').filter({ hasText: label }).locator('input,textarea').first();
const btn = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).filter({ visible: true }).last();
async function shot(page: Page, file: string) {
  if (process.env.E2E_SCREEN)
    await page.screenshot({ path: `${process.env.E2E_SCREEN}-${file}.png`, animations: 'disabled' });
}
async function pickHost(page: Page, s: Seed) {
  await drawer(page).getByText('按主机名、IP 或编号选择').click();
  await page.getByRole('option').filter({ hasText: s.hostname }).click();
  await page.keyboard.press('Escape');
  await expect(drawer(page).getByText(/已选 1 台/)).toBeVisible();
}
async function receipt(
  request: APIRequestContext,
  s: Seed,
  action: string,
  result: Record<string, unknown>,
  status: 'success' | 'failed' = 'success',
) {
  const agent = `${API}/api/v1/agents/${s.agentId}`;
  const headers = { 'X-Agent-Token': AGENT_TOKEN };
  const tasks = await request.get(`${agent}/ops-tasks?workflow_capabilities=patch.apply`, { headers });
  expect(tasks.ok()).toBeTruthy();
  const targets = (await tasks.json()).data.list;
  expect(targets).toHaveLength(1);
  expect(targets[0].action).toBe(action);
  const posted = await request.post(`${agent}/ops-tasks/${targets[0].target_id}/result`, {
    headers,
    data: { status, message: status === 'success' ? 'ok' : 'install error', result },
  });
  expect(posted.ok()).toBeTruthy();
}
async function visit(page: Page, request: APIRequestContext, path: string) {
  const s = await seedConsole(request);
  await loginAsSeededUser(page, s);
  page.on('pageerror', (e) => {
    throw e;
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && res.url().startsWith(API))
      console.warn('HTTP', res.status(), new URL(res.url()).pathname);
  });
  await page.goto(`/#/manage/${path}?project_id=${s.projectId}`);
  return s;
}
test('作业在预览和审批后下发，回执可复核', async ({ page, request }) => {
  const s = await visit(page, request, 'jobs');
  await tab(page, '脚本库');
  await btn(page, '新建脚本').click();
  await field(page, '名称').fill('核对运行时间');
  await field(page, '脚本内容').fill('uptime');
  await drawer(page).locator('.el-form-item').filter({ hasText: '声明风险' }).locator('.el-select').click();
  await page.getByRole('option', { name: 'L2' }).click();
  await btn(page, '创建并发布').click();
  await expect(page.getByText('核对运行时间', { exact: true })).toBeVisible();
  await btn(page, '执行').click();
  await pickHost(page, s);
  await btn(page, '预览作业').click();
  await expect(drawer(page).getByText('审批本次执行')).toBeVisible();
  await btn(page, '核对脚本').click();
  await expect(
    drawer(page)
      .locator('pre.wf-code')
      .filter({ hasText: /^uptime$/ }),
  ).toBeVisible();
  await shot(page, 'job-preview');
  await btn(page, '审批本次执行').click();
  await btn(page, '确认审批').click();
  await btn(page, '确认执行').click();
  await btn(page, '立即执行').click();
  await expect(drawer(page).getByText(/执行详情/)).toBeVisible();
  await receipt(request, s, 'run_artifact', { exit_code: 0, stdout: 'up 12 days' });
  await expect(drawer(page).locator('.wf-bar .el-tag').getByText('成功', { exact: true })).toBeVisible({
    timeout: 45000,
  });
  await shot(page, 'job-complete');
});

async function approveAndVerify(page: Page, request: APIRequestContext, s: Seed, proof: string) {
  await expect(drawer(page).getByText('审批安装', { exact: true })).toBeVisible();
  await shot(page, `${proof}-review`);
  await btn(page, '审批安装').click();
  await btn(page, '确认审批').click();
  await btn(page, '确认安装').click();
  await btn(page, '下发安装').click();
  await expect(drawer(page).getByText('核对回执', { exact: true })).toBeVisible();
  await receipt(request, s, 'patch_apply', {
    exit_code: 0,
    before: { nginx: '1.24-1.el9' },
    after: { nginx: '1.26-2.el9' },
  });
  await btn(page, '核对回执').click();
  await btn(page, '确认').click();
  await expect(drawer(page).getByText('正在复核', { exact: true })).toBeVisible();
  await expect(drawer(page).getByText('成功', { exact: true })).toHaveCount(0);
  const r = await request.post(`${API}/api/v1/agents/${s.agentId}/inventory`, {
    headers: { 'X-Agent-Token': AGENT_TOKEN },
    data: {
      os_kernel: '6.6.0-e2e',
      workflow_capabilities: { 'patch.assess': true, 'patch.apply': true },
      packages: [{ name: 'nginx', version: '1.26', release: '2.el9', arch: 'x86_64', source: 'rpm' }],
    },
  });
  expect(r.ok()).toBeTruthy();
  await expect(drawer(page).getByText('成功', { exact: true })).toBeVisible({ timeout: 65000 });
  await expect(drawer(page).getByText(/查看评估 #/)).toBeVisible();
  await drawer(page).locator('.el-table__expand-icon').first().click();
  await expect(drawer(page).getByText(/版本证据 patch-verify/)).toBeVisible();
  await shot(page, `${proof}-proof`);
}

async function createDraft(page: Page, request: APIRequestContext) {
  const s = await visit(page, request, 'patches');
  await tab(page, '补丁目录');
  await btn(page, '登记补丁').click();
  await field(page, '软件包').fill('nginx');
  await field(page, '完整修复版本').fill('1.26-2.el9');
  await btn(page, '保存条目').click();
  await expect(page.getByText('nginx', { exact: true })).toBeVisible();
  await tab(page, '基线与评估');
  await btn(page, '新建基线').click();
  await field(page, '基线名称').fill('边缘节点安全更新');
  await pickHost(page, s);
  await btn(page, '保存基线').click();
  await expect(page.getByText(/边缘节点安全更新/)).toBeVisible();
  await btn(page, '评估').click();
  await btn(page, '版本明细').click();
  await expect(drawer(page).getByText('缺失', { exact: true }).last()).toBeVisible();
  await expect(drawer(page).getByText('1.24-1.el9', { exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await btn(page, '导出 CSV').click();
  expect((await download).suggestedFilename()).toMatch(/^patch-.*csv$/);
  await shot(page, 'assessment');
  await drawer(page).locator('.el-drawer__close-btn').click();
  await btn(page, '修复').click();
  await field(page, '计划名称').fill('示例网关修复');
  await pickHost(page, s);
  await btn(page, '保存草稿').click();
  return s;
}

test('基线评估、审批安装和实际清单复核相互独立', async ({ page, request }) => {
  const s = await createDraft(page, request);
  await approveAndVerify(page, request, s, 'patch');
});

test('节点能力缺失时阻止审批，明确失败后按新清单生成需要再次审批的草稿', async ({ page, request }) => {
  const s = await createDraft(page, request);
  const inventory = async (enabled: boolean) => {
    const res = await request.post(`${API}/api/v1/agents/${s.agentId}/inventory`, {
      headers: { 'X-Agent-Token': AGENT_TOKEN },
      data: {
        os_kernel: '6.6.0-e2e',
        workflow_capabilities: { 'patch.assess': true, 'patch.apply': enabled },
        packages: [{ name: 'nginx', version: '1.24', release: '1.el9', arch: 'x86_64', source: 'rpm' }],
      },
    });
    expect(res.ok()).toBeTruthy();
  };
  await expect(btn(page, '审批安装')).toBeVisible();
  await inventory(false);
  await drawer(page).getByRole('button', { name: '刷新', exact: true }).click();
  await expect(drawer(page).getByText(/主机未声明补丁安装能力/)).toBeVisible();
  await expect(btn(page, '审批安装')).toHaveCount(0);
  await shot(page, 'unsupported');
  await inventory(true);
  await drawer(page).getByRole('button', { name: '刷新', exact: true }).click();
  await btn(page, '审批安装').click();
  await btn(page, '确认审批').click();
  await btn(page, '确认安装').click();
  await btn(page, '下发安装').click();
  await expect(btn(page, '核对回执')).toBeVisible();
  await receipt(request, s, 'patch_apply', { exit_code: 1 }, 'failed');
  await inventory(true);
  await btn(page, '核对回执').click();
  await btn(page, '确认').click();
  await expect(btn(page, '生成重试草稿')).toBeVisible({ timeout: 65000 });
  await btn(page, '生成重试草稿').click();
  await btn(page, '创建草稿').click();
  await expect(drawer(page).getByText(/源计划 #/)).toBeVisible();
  await expect(btn(page, '审批安装')).toBeVisible();
  await expect(btn(page, '确认安装')).toHaveCount(0);
  await shot(page, 'retry');
});

// Optional integration with the local AI service. Only insert fixture data
// into the unique project and agent created by this test, in a local SQLite DB.
test('告警关联诊断只修复所选项，复评结果写入项目案例', async ({ page, request }) => {
  const cases = process.env.E2E_CASE_URL;
  const file = process.env.E2E_DB;
  test.skip(!cases || !file, '需要使用共享签名与专用案例凭证的本地 AI 服务及独立 SQLite 数据库');
  expect(new URL(cases!).hostname).toMatch(/^(127[.]0[.]0[.]1|localhost)$/);
  const s = await seedConsole(request);
  await loginAsSeededUser(page, s);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file!);
  db.exec('PRAGMA busy_timeout=10000');
  try {
    const target = [s.projectId, s.agentId];
    const agent = db
      .prepare('select agent_uuid from agents where project_id=? and id=? and hostname=?')
      .get(...target, s.hostname);
    expect(agent?.agent_uuid).toMatch(/^e2e-/);
    const uuid = String(agent?.agent_uuid);
    const diag = Number(
      db
        .prepare(
          `insert into diagnosis_tasks(project_id,agent_id,resource_id,template,status,created_at,updated_at)
 values(?,?,?,'sched_offcpu','succeeded',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
        )
        .run(...target, uuid).lastInsertRowid,
    );
    const alert = Number(
      db
        .prepare(
          `insert into alert_instances(project_id,agent_id,resource_id,rule_id,kind,source,state,fired_at,diagnosis_task_id,diagnosis_status,fingerprint)
 values(?,?,?,0,'host','metrics','firing',CURRENT_TIMESTAMP,?,'succeeded',?)`,
        )
        .run(...target, uuid, diag, uuid).lastInsertRowid,
    );
    const add =
      db.prepare(`insert into vulnerability_findings(project_id,agent_id,vulnerability_id,cve_id,severity,package_name,installed_version,fixed_version,arch,ecosystem,source,status,first_seen_at,last_seen_at)
 values(?,?,?,?,?,'nginx','1.24-1.el9',?,'x86_64','Rocky Linux:9','osv','open',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`);
    add.run(...target, 'OSV-E2E-1', 'CVE-2026-91001', 'CRITICAL', '1.26-2.el9');
    add.run(...target, 'OSV-E2E-2', 'CVE-2026-91002', 'LOW', '1.28-3.el9');
    await page.goto(`/#/manage/patches?project_id=${s.projectId}&alert_id=${alert}`);
    await expect(page.getByText(`诊断 #${diag} · 主机 #${s.agentId}`)).toBeVisible();
    await expect(page.getByText('CVE-2026-91002')).toBeVisible();
    await page.locator('.el-table__body tr').filter({ hasText: 'CVE-2026-91001' }).locator('label.el-checkbox').click();
    await shot(page, 'backlog');
    await btn(page, '创建修复草稿').click();
    await expect(drawer(page).getByText('CVE-2026-91002')).toHaveCount(0);
    await field(page, '计划名称').fill('诊断关联处置');
    await btn(page, '保存草稿').click();
    await approveAndVerify(page, request, s, 'remediation');
    await expect(drawer(page).getByText(`alert:${alert}`)).toBeVisible();
    const chip = drawer(page).getByText(/^案例 /);
    await expect(chip).toBeVisible({ timeout: 60000 });
    const id = (await chip.innerText()).slice(3);
    const findings = db
      .prepare('select status from vulnerability_findings where project_id=? and agent_id=? order by id')
      .all(...target);
    expect(findings.map((v) => v.status)).toEqual(['resolved', 'open']);
    const url = `${cases}/api/v1/incident-cases/${encodeURIComponent(id)}`;
    const headers = { Authorization: `Bearer ${s.token}` };
    const result = await request.get(`${url}?project_id=${s.projectId}`, { headers });
    expect(result.status()).toBe(200);
    const row = (await result.json()).data.case;
    expect(row).toMatchObject({
      project_id: s.projectId,
      source_type: 'remediation',
      verification: { status: 'verified' },
    });
    expect(row.evidence_ids).toContain(`diag-${diag}`);
    expect(JSON.stringify(row)).not.toContain(s.hostname);
    expect((await request.get(url, { headers })).status()).toBe(404);
    expect((await request.get(`${url}?project_id=${s.projectId + 1}`, { headers })).status()).toBe(404);
    await shot(page, 'case');
  } finally {
    db.close();
  }
});

test('模板固定脚本版本，定时巡检保留时区与主机组', async ({ page, request }) => {
  const s = await visit(page, request, 'jobs');
  await tab(page, '脚本库');
  await btn(page, '新建脚本').click();
  await field(page, '名称').fill('节点存活检查');
  await field(page, '脚本内容').fill('uptime');
  await btn(page, '创建并发布').click();
  await page.getByText('节点存活检查', { exact: true }).click();
  await drawer(page).getByText('已发布版本与渲染预演').click();
  await btn(page, '渲染预演').click();
  await expect(drawer(page).locator('pre.wf-code')).toHaveCount(2);
  await btn(page, '关闭').click();
  await tab(page, '处置模板');
  await btn(page, '新建模板').click();
  await field(page, '名称').fill('每日双步检查');
  const step = async (n: number) => {
    const row = drawer(page).locator('.wf-panel').nth(n);
    await row
      .locator('.el-form-item')
      .filter({ hasText: '步骤名称' })
      .locator('input')
      .fill(n === 0 ? '第一步检查' : '第二步确认');
    const script = row.locator('.el-form-item').filter({ hasText: /^脚本/ }).locator('.el-select');
    await script.click();
    const listId = await script.getByRole('combobox').getAttribute('aria-controls');
    await page.locator(`[id="${listId}"]`).getByRole('option', { name: '节点存活检查' }).click();
  };
  await step(0);
  await btn(page, '添加步骤').click();
  await step(1);
  await shot(page, 'steps');
  await btn(page, '创建并发布').click();
  await page.getByText('每日双步检查', { exact: true }).click();
  await btn(page, '校验模板').click();
  await expect(page.getByText(/步骤校验通过/)).toBeVisible();
  await btn(page, '关闭').click();
  await tab(page, '脚本库');
  await page.getByText('节点存活检查', { exact: true }).click();
  await field(page, '脚本内容').fill('df -h');
  await btn(page, '发布新版本').click();
  await btn(page, '发布').click();
  await expect(page.getByText('v2', { exact: true })).toBeVisible();
  await tab(page, '处置模板');
  await btn(page, '执行').click();
  await pickHost(page, s);
  await btn(page, '预览作业').click();
  await expect(drawer(page).getByText(/bash · #\d+ v1/)).toHaveCount(2);
  await btn(page, '核对脚本').click();
  await expect(
    drawer(page)
      .locator('pre.wf-code')
      .filter({ hasText: /^uptime$/ })
      .first(),
  ).toBeVisible();
  await btn(page, '取消').click();
  await tab(page, '定时作业');
  await btn(page, '保存主机组').click();
  const dialog = page.locator('.el-dialog:visible').last();
  await dialog.locator('input').first().fill('巡检范围');
  await dialog.getByText('按主机名、IP 或编号选择').click();
  await page.getByRole('option').filter({ hasText: s.hostname }).click();
  await page.keyboard.press('Escape');
  await btn(page, '保存').click();
  await expect(page.getByText('巡检范围', { exact: true })).toBeVisible();
  await btn(page, '新建定时作业').click();
  await field(page, '名称').fill('每日九点');
  await drawer(page).locator('.el-form-item').filter({ hasText: '固定当前版本' }).locator('.el-select').click();
  await page.getByRole('option').filter({ hasText: '每日双步检查' }).click();
  await drawer(page).locator('.el-form-item').filter({ hasText: '主机组' }).locator('.el-select').click();
  await page.getByRole('option').filter({ hasText: '巡检范围' }).click();
  await field(page, 'Cron（').fill('0 9 * * *');
  await field(page, 'Cron 时区').fill('Asia/Shanghai');
  await drawer(page).getByText('执行失败或结果未知时发出项目告警，成功后解除').click();
  await btn(page, '创建为暂停状态').click();
  await expect(page.getByText(/0 9 \* \* \* · Asia\/Shanghai/)).toBeVisible();
  await expect(page.getByText('已启用告警')).toBeVisible();
  await expect(btn(page, '启用')).toBeVisible();
  await shot(page, 'timers');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(btn(page, '新建定时作业')).toBeVisible();
  await btn(page, '新建定时作业').click();
  await expect(drawer(page)).toBeVisible();
  await expect
    .poll(async () => drawer(page).evaluate((el) => el.getBoundingClientRect().width))
    .toBeLessThanOrEqual(390);
  await shot(page, 'mobile-timer');
});
