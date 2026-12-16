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

test('admin 登录后可以访问主机、插件与整机监控页面', async ({ page }) => {
  await page.goto('/#/manage/login');
  await expect(page.getByPlaceholder('请输入登录密码')).toBeVisible();
  await page.getByPlaceholder('请输入账号').fill('admin');
  await page.getByPlaceholder('请输入登录密码').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/#\/manage\/dashboard/);

  // 部门总览 = 主机列表（与原版同组件）；主机/插件/监控三页直达
  await expect(page.getByText('主机总数')).toBeVisible();

  await page.goto('/#/manage/plugins');
  await expect(page.locator('.plugins-title').first()).toBeVisible();

  await page.goto('/#/manage/monitoring');
  await expect(page.getByText('自动刷新').first()).toBeVisible();
});

test('主机详情三页签展示资产、清单、插件与监控数据', async ({ page, request }) => {
  const seed = await seedConsole(request);
  await loginAsSeededUser(page, seed);
  await page.goto(`/#/manage/instances/${seed.agentId}`);

  // 默认「主机信息」页签：锚点分区在同一滚动容器内
  await expect(page.locator('.detail-host')).toContainText('e2e-node-');
  await expect(page.getByText('6.6.0-e2e')).toBeVisible();
  await expect(page.getByText('最近心跳').first()).toBeVisible();
  await expect(page.getByText('nginx', { exact: true }).first()).toBeVisible();
  // 插件管理分区（#plugins）里断言插件与调度，避免命中隐藏空态文案
  await expect(page.locator('#plugins').getByText('sysinfo-collector', { exact: false }).first()).toBeVisible();
  await expect(page.locator('#plugins').getByText('0 */5 * * * *').first()).toBeVisible();

  // 整机监控页签
  await page.locator('.t-tabs__nav-item', { hasText: '整机监控' }).click();
  await expect(page.getByText('cpu_usage').first()).toBeVisible();

  // 命令助手页签：执行记录 + 运维任务
  await page.locator('.t-tabs__nav-item', { hasText: '命令助手' }).click();
  await expect(page.locator('main').getByText('执行记录').first()).toBeVisible();
  await expect(page.locator('main').getByText('运维任务').first()).toBeVisible();
});

test('插件页聚合展示节点插件并暴露控制入口', async ({ page, request }) => {
  const seed = await seedConsole(request);
  await loginAsSeededUser(page, seed);
  await page.goto('/#/manage/plugins');

  await expect(page.locator('.plugins-title').first()).toBeVisible();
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
  // 插件管理分区在「主机信息」页签内，无需切换
  await expect(page.getByText('e2e-updated-plugin').first()).toBeVisible();
  await expect(page.getByText('0 */10 * * * *').first()).toBeVisible();
});

test('环境页面支持创建、改名与映射导入入口', async ({ page, request }) => {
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
  await expect(page.getByRole('button', { name: '创建环境' })).toBeVisible();
  await expect(page.getByText(clusterName).first()).toBeVisible();
  await expect(page.getByText('修改名称').first()).toBeVisible();
  await expect(page.getByText('映射导入').first()).toBeVisible();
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
  await expect(page.getByText('项目统计')).toBeVisible();
  await page.locator('.t-tabs__nav-item', { hasText: '成员' }).click();
  await expect(page.getByText('添加成员')).toBeVisible();
  await page.locator('.t-tabs__nav-item', { hasText: '集群' }).click();
  await expect(page.getByText('detail-cluster-', { exact: false }).first()).toBeVisible();
  await page.locator('.t-tabs__nav-item', { hasText: '仓库' }).click();
  await expect(page.getByText('detail-repo-', { exact: false }).first()).toBeVisible();
});

// 中继页只需要一台可绑定的主机，不依赖 agent 上报：走「手工导入」避免占用
// agent 注册的按 IP 限流配额（全套用例连续 seed 时不至于触发 429）。
async function seedRelayConsole(request: APIRequestContext): Promise<Seed> {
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
  const mac = `02:${rand.slice(0, 2)}:${rand.slice(2, 4)}:${rand.slice(4, 6)}:cc:dd`;
  const projectResp = await request.post(`${API}/api/v1/projects`, {
    headers: auth,
    data: { name: `E2E 中继项目 ${suffix}` },
  });
  expect(projectResp.ok()).toBeTruthy();
  const projectId = (await projectResp.json()).data.project.id as number;
  const importResp = await request.post(`${API}/api/v1/projects/${projectId}/agents/import`, {
    headers: auth,
    data: {
      agents: [
        {
          hostname: `e2e-relay-${suffix}`,
          ip: '10.9.9.10',
          mac,
          server_sub_type: 'physical',
          maintainer: 'e2e',
        },
      ],
    },
  });
  expect(importResp.ok()).toBeTruthy();
  const imported = await importResp.json();
  const agentId = imported.data.list[0].id as number;
  return { token, user, projectId, agentId };
}

test('中继管理页支持新建、下发与清单预览', async ({ page, request }) => {
  const seed = await seedRelayConsole(request);
  await loginAsSeededUser(page, seed);
  const suffix = Date.now().toString(36);
  const nodeName = `E2E 中继 ${suffix}`;
  const nodeId = `/e2e-${suffix}/relay-a`;

  await page.goto(`/#/manage/relay?project_id=${seed.projectId}`);
  await expect(page.locator('.relay-title').first()).toBeVisible();

  // 页面内新建（草稿，默认关）：绑定主机只有一个时自动预选。
  await page.getByRole('button', { name: '新建中继节点' }).click();
  await page.getByPlaceholder('例如 华东入口中继').fill(nodeName);
  await page.getByPlaceholder('/dc1/relay-b').fill(nodeId);
  await page.getByPlaceholder('0.0.0.0:9443').fill('127.0.0.1:19443');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText(nodeName).first()).toBeVisible();
  await expect(page.getByText('拓扑预览')).toBeVisible();

  // 打开编辑弹窗确认配置回填，再关闭（用例项目内只有这一条节点）。
  await page.locator('main').getByText('编辑', { exact: true }).first().click();
  await expect(page.getByText(`编辑中继节点 · ${nodeName}`)).toBeVisible();
  await page.getByRole('button', { name: '取消' }).click();

  // YAML 预览：与下发同源的插件清单。
  await page.locator('main').getByText('YAML', { exact: true }).first().click();
  await expect(page.locator('.relay-yaml')).toContainText('name: relay');
  await expect(page.locator('.relay-yaml')).toContainText(`node_id: ${nodeId}`);
  await page.getByRole('button', { name: '关闭' }).click();

  // 下发：生成 plugin_action configure 运维任务。
  await page.locator('main').getByText('下发', { exact: true }).first().click();
  await expect(page.getByText('已下发（运维任务 #', { exact: false }).first()).toBeVisible();
});

test('AI 智能助手聊天窗渲染欢迎页', async ({ page, request }) => {
  const seed = await seedConsole(request);
  await loginAsSeededUser(page, seed);
  // 旧 AI 入口收敛到 /manage/ai（聊天窗按需加载，稍等异步组件就绪）
  await page.goto('/#/manage/ai');
  await expect(page.getByText('欢迎使用 AI 智能助手', { exact: false }).first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('历史记录')).toBeVisible();
  await expect(page.getByText('新增会话')).toBeVisible();
});
