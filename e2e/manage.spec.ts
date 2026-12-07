import { expect, test, type APIRequestContext } from '@playwright/test';

const API = process.env.E2E_SERVICE_URL || `http://127.0.0.1:${process.env.E2E_SERVICE_PORT || '18080'}`;
const ADMIN_PASSWORD = process.env.ADMIN_INITIAL_PASSWORD || 'e2e-admin-pass';
const AGENT_TOKEN = process.env.AGENT_REGISTER_TOKEN || 'e2e-agent-token';

interface Seed {
  token: string;
  user: Record<string, unknown>;
  projectId: number;
  agentId: number;
}

async function seedConsole(request: APIRequestContext): Promise<Seed> {
  const login = await request.post(`${API}/api/v1/auth/login`, {
    data: { username: 'admin', password: ADMIN_PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  const loginBody = await login.json();
  const token = loginBody.data.token as string;
  const user = loginBody.data.user as Record<string, unknown>;
  const auth = { Authorization: `Bearer ${token}` };

  const suffix = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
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

  // 手工资产随后被真实 agent 注册按 MAC 认领，agent_installed 置为 true 后才能上报指标。
  const registerResp = await request.post(`${API}/api/v1/agents/register`, {
    headers: { 'X-Agent-Token': AGENT_TOKEN },
    data: {
      agent_uuid: `e2e-${suffix}`,
      hostname,
      ip: '10.9.9.9',
      mac,
      os_name: 'E2E Linux',
      os_family: 'linux',
      arch: 'x86_64',
      agent_version: 'e2e',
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

  const now = Math.floor(Date.now() / 1000);
  const metricResp = await request.post(`${API}/api/v1/agents/${agentId}/metrics`, {
    headers: { 'X-Agent-Token': AGENT_TOKEN },
    data: {
      samples: [
        { metric: 'cpu_usage', value: 12.5, ts: now - 120 },
        { metric: 'cpu_usage', value: 18.2, ts: now - 60 },
        { metric: 'cpu_usage', value: 15.1, ts: now },
      ],
    },
  });
  expect(metricResp.ok()).toBeTruthy();

  return { token, user, projectId, agentId };
}

async function loginAsSeededUser(page: import('@playwright/test').Page, seed: Seed) {
  await page.addInitScript(
    (payload) => {
      localStorage.setItem('manage_token', payload.token);
      localStorage.setItem('manage_user', JSON.stringify(payload.user));
    },
    { token: seed.token, user: seed.user },
  );
}

test('admin 登录后可以访问实例、插件与监控页面', async ({ page }) => {
  await page.goto('/#/manage/login');
  await expect(page.getByText('manage-service 控制台')).toBeVisible();
  await page.getByPlaceholder('请输入密码').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/#\/manage\/projects/);

  await page.locator('.manage-nav-link', { hasText: '实例' }).click();
  await expect(page.getByText('实例与集群')).toBeVisible();

  await page.locator('.manage-nav-link', { hasText: '插件' }).click();
  await expect(page.getByText('Agent 插件')).toBeVisible();

  await page.locator('.manage-nav-link', { hasText: '监控' }).click();
  await expect(page.getByText('整机指标')).toBeVisible();
});

test('实例详情页签展示资产、清单、插件与监控数据', async ({ page, request }) => {
  const seed = await seedConsole(request);
  await loginAsSeededUser(page, seed);
  await page.goto(`/#/manage/instances/${seed.agentId}`);

  await expect(page.locator('.detail-host')).toContainText('e2e-node-');
  await expect(page.locator('.t-tabs__nav-item', { hasText: '概览' })).toBeVisible();
  await expect(page.getByText('6.6.0-e2e')).toBeVisible();
  await expect(page.locator('.manage-stat', { hasText: '最后心跳' }))
    .toContainText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);

  await page.locator('.t-tabs__nav-item', { hasText: '软件清单' }).click();
  await expect(page.getByText('nginx', { exact: true }).first()).toBeVisible();

  await page.locator('.t-tabs__nav-item', { hasText: '插件' }).click();
  await expect(page.getByText('sysinfo-collector').first()).toBeVisible();
  await expect(page.getByText('运行中').first()).toBeVisible();
  await expect(page.getByText('0 */5 * * * *').first()).toBeVisible();

  await page.locator('.t-tabs__nav-item', { hasText: '监控' }).click();
  await expect(page.getByText('cpu_usage').first()).toBeVisible();

  await page.locator('.t-tabs__nav-item', { hasText: '运维任务' }).click();
  await expect(page.getByText('动作').first()).toBeVisible();

  await page.locator('.t-tabs__nav-item', { hasText: '命令记录' }).click();
  await expect(page.getByText('命令行').first()).toBeVisible();
});

test('插件页聚合展示节点插件并暴露控制入口', async ({ page, request }) => {
  const seed = await seedConsole(request);
  await loginAsSeededUser(page, seed);
  await page.goto('/#/manage/plugins');

  await expect(page.getByText('Agent 插件')).toBeVisible();
  await expect(page.getByText('sysinfo-collector').first()).toBeVisible();
  await expect(page.getByText('e2e-node-').first()).toBeVisible();
  await expect(page.getByRole('button', { name: '禁用' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '运行' }).first()).toBeVisible();
});
test('plugin_action 回传快照后实例详情立即更新', async ({ page, request }) => {
  const seed = await seedConsole(request);
  const auth = { Authorization: `Bearer ${seed.token}` };
  const actionResp = await request.post(`${API}/api/v1/agents/${seed.agentId}/plugins/actions`, {
    headers: auth,
    data: { plugin: '', action: 'list' },
  });
  expect(actionResp.ok()).toBeTruthy();
  const action = await actionResp.json();
  const taskId = action.data.task.id as number;

  const pullResp = await request.get(`${API}/api/v1/agents/${seed.agentId}/ops-tasks?limit=5`, {
    headers: { 'X-Agent-Token': AGENT_TOKEN },
  });
  expect(pullResp.ok()).toBeTruthy();
  const pulled = await pullResp.json();
  const target = (pulled.data.list as Array<Record<string, unknown>>)[0];
  expect(target).toBeTruthy();
  const reportResp = await request.post(
    `${API}/api/v1/agents/${seed.agentId}/ops-tasks/${target.target_id}/result`,
    {
      headers: { 'X-Agent-Token': AGENT_TOKEN },
      data: {
        status: 'success',
        message: 'ok',
        result: {
          plugins: [{
            name: 'e2e-updated-plugin', version: '2.0', status: 'running',
            enabled: true, cron: '0 */10 * * * *', running: true,
          }],
        },
      },
    },
  );
  expect(reportResp.ok()).toBeTruthy();
  expect(taskId).toBeGreaterThan(0);

  await loginAsSeededUser(page, seed);
  await page.goto(`/#/manage/instances/${seed.agentId}`);
  await page.locator('.t-tabs__nav-item', { hasText: '插件' }).click();
  await expect(page.getByText('e2e-updated-plugin').first()).toBeVisible();
  await expect(page.getByText('0 */10 * * * *').first()).toBeVisible();
});

test('集群页面支持创建、改名与映射导入入口', async ({ page, request }) => {
  const seed = await seedConsole(request);
  const auth = { Authorization: `Bearer ${seed.token}` };
  const clusterName = `e2e-cluster-${Date.now().toString(36)}`;
  const createResp = await request.post(`${API}/api/v1/projects/${seed.projectId}/clusters`, {
    headers: auth,
    data: { name: clusterName, description: 'e2e' },
  });
  expect(createResp.ok()).toBeTruthy();

  await loginAsSeededUser(page, seed);
  await page.goto(`/#/manage/clusters?project_id=${seed.projectId}`);
  await expect(page.getByText('集群管理')).toBeVisible();
  await expect(page.getByText(clusterName).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '新建集群' })).toBeVisible();
  await expect(page.getByRole('button', { name: '修改名称' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '映射导入' }).first()).toBeVisible();
});

test('项目详情页展示信息、成员、集群与仓库', async ({ page, request }) => {
  const seed = await seedConsole(request);
  const auth = { Authorization: `Bearer ${seed.token}` };
  const suffix = Date.now().toString(36);
  const clusterResp = await request.post(`${API}/api/v1/projects/${seed.projectId}/clusters`, {
    headers: auth,
    data: { name: `detail-cluster-${suffix}` },
  });
  expect(clusterResp.ok()).toBeTruthy();
  const repoResp = await request.post(`${API}/api/v1/projects/${seed.projectId}/repositories`, {
    headers: auth,
    data: {
      name: `detail-repo-${suffix}`,
      package_format: 'rpm',
      arch: 'x86_64',
      mirror_path: `/e2e-${suffix}`,
    },
  });
  expect(repoResp.ok()).toBeTruthy();

  await loginAsSeededUser(page, seed);
  await page.goto(`/#/manage/projects/${seed.projectId}`);
  await expect(page.getByText('项目详情', { exact: false })).toBeVisible();
  await expect(page.getByText('项目统计')).toBeVisible();
  await page.locator('.t-tabs__nav-item', { hasText: '成员' }).click();
  await expect(page.getByText('添加成员')).toBeVisible();
  await page.locator('.t-tabs__nav-item', { hasText: '集群' }).click();
  await expect(page.getByText('detail-cluster-', { exact: false }).first()).toBeVisible();
  await page.locator('.t-tabs__nav-item', { hasText: '仓库' }).click();
  await expect(page.getByText('detail-repo-', { exact: false }).first()).toBeVisible();
});

test('AI 会话附件在控制台可见', async ({ page, request }) => {
  const seed = await seedConsole(request);
  const auth = { Authorization: `Bearer ${seed.token}` };
  const sessionResp = await request.post(`${API}/api/v1/ai/sessions`, {
    headers: auth,
    data: { project_id: seed.projectId, title: `E2E 附件会话 ${Date.now()}` },
  });
  expect(sessionResp.ok()).toBeTruthy();
  const sessionId = (await sessionResp.json()).data.session.id as number;
  const uploadResp = await request.post(`${API}/api/v1/ai/sessions/${sessionId}/attachments`, {
    headers: auth,
    multipart: {
      file: {
        name: 'e2e-notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('nginx upstream timeout'),
      },
    },
  });
  expect(uploadResp.ok()).toBeTruthy();

  await loginAsSeededUser(page, seed);
  await page.goto('/#/manage/ai');
  await page.getByText('E2E 附件会话', { exact: false }).first().click();
  await expect(page.getByText('e2e-notes.txt', { exact: false }).first()).toBeVisible();
});
