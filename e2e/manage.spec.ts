import { expect, test, type APIRequestContext, type Route } from '@playwright/test';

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

test('统一登录和本地登录在窄屏下均可用，空表单不会发出密码请求', async ({ page }) => {
  let submitted = false;
  await page.setViewportSize({ width: 375, height: 730 });
  await page.route('**/api/v1/auth/oidc/status', (route) =>
    route.fulfill({ json: { code: 0, data: { enabled: true } }, headers: { 'Access-Control-Allow-Origin': '*' } }),
  );
  await page.route('**/api/v1/auth/login', (route) => {
    submitted = true;
    return route.abort();
  });
  await page.goto('/#/manage/login');
  await expect(page.getByRole('button', { name: /统一身份登录/ })).toBeVisible();
  await page.getByRole('button', { name: '本地账号登录' }).click();
  await expect(page.getByText('请输入账号', { exact: true })).toBeVisible();
  await expect(page.getByText('请输入登录密码', { exact: true })).toBeVisible();
  expect(submitted).toBeFalsy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('首次登录区分部门加载失败与未分配，刷新后只加载授权部门', async ({ page }) => {
  await loginAsSeededUser(page, {
    token: 'fixture-only',
    user: { id: 777, username: 'ordinary-member' },
    projectId: 0,
    agentId: 0,
  });
  let state: 'failed' | 'empty' | 'member' = 'failed';
  const seen: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    seen.push(url.pathname + url.search);
    if (url.pathname === '/api/v1/projects' && state === 'failed') {
      return route.fulfill({ status: 503, headers, json: { code: 1, message: 'unavailable' } });
    }
    const list = state === 'member' ? [{ id: 13, name: '开发部门', my_role: 'member' }] : [];
    let data: unknown = { list: [], total: 0 };
    if (url.pathname === '/api/v1/projects') data = { list, total: list.length };
    if (url.pathname === '/api/v1/auth/oidc/status') data = { enabled: true };
    return route.fulfill({ headers, json: { code: 0, data } });
  });
  await page.goto('/#/manage/workbench?project_id=888');
  await expect(page.getByRole('heading', { name: '暂时无法读取部门' })).toBeVisible();
  state = 'empty';
  await page.getByRole('button', { name: '重新加载' }).click();
  await expect(page.getByRole('heading', { name: '当前账号尚未加入部门' })).toBeVisible();
  await expect(page.locator('.department-access')).toContainText('ordinary-member');
  await expect(page.locator('.ark-console-link, .workbench-stats, .global-search-input-wrap')).toHaveCount(0);
  expect(seen.every((path) => /^\/api\/v1\/(projects\?|auth\/oidc\/status)/.test(path))).toBeTruthy();
  state = 'member';
  await page.getByRole('button', { name: '刷新部门权限' }).click();
  await expect(page).toHaveURL(/#\/manage\/workbench\?project_id=13/);
  await expect(page.getByText('当前部门：开发部门')).toBeVisible();
  await expect(page.locator('.ark-console-link')).toHaveAttribute('href', 'https://ark.example.test:30743/#/sso/redirect?project_id=13');
  await expect(page.getByText('触发中告警', { exact: true })).toBeVisible();
  expect(seen.some((path) => path.includes('/audit/logs') || path.includes('888'))).toBeFalsy();
});

test('超管的 Ark 入口只携带已选部门和固定的 SSO 路径', async ({ page, request }) => {
  const seed = await seedConsole(request);
  await loginAsSeededUser(page, seed);
  await page.route('**/api/v1/auth/oidc/status', (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    return route.fulfill({ headers, json: { code: 0, data: { enabled: true } } });
  });
  await page.goto(`/#/manage/workbench?project_id=${seed.projectId}`);
  const link = page.getByRole('link', { name: /打开 Ark CMDB/ });
  await expect(link).toHaveAttribute('href', `https://ark.example.test:30743/#/sso/redirect?project_id=${seed.projectId}`);
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(link).toBeInViewport();
});

test('admin 登录到工作台，兼容旧主机书签并可访问插件与整机监控', async ({ page }) => {
  await page.goto('/#/manage/login');
  await expect(page.getByPlaceholder('请输入登录密码')).toBeVisible();
  await page.getByPlaceholder('请输入账号').fill('admin');
  await page.getByPlaceholder('请输入登录密码').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/#\/manage\/workbench/);
  await expect(page.getByText('触发中告警', { exact: true })).toBeVisible();

  await page.goto('/#/overview/dashboard?keyword=web');
  await expect(page).toHaveURL(/#\/manage\/instances\?.*keyword=web/);
  await expect(page.getByText('主机总数', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'TuxBuddy 控制台，返回工作台' }).click();
  await expect(page).toHaveURL(/#\/manage\/workbench/);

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
  await page.locator('.el-tabs__item', { hasText: '整机监控' }).click();
  await expect(page.getByText('cpu_usage').first()).toBeVisible();

  // 命令助手页签：执行记录 + 运维任务
  await page.locator('.el-tabs__item', { hasText: '命令助手' }).click();
  const commands = page.getByRole('tabpanel', { name: '命令助手' });
  await expect(commands.getByText('执行记录', { exact: true })).toBeVisible();
  await expect(commands.getByText('运维任务', { exact: true })).toBeVisible();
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
  await page.locator('.el-tabs__item', { hasText: '成员' }).click();
  await expect(page.getByText('添加成员')).toBeVisible();
  await page.locator('.el-tabs__item', { hasText: '集群' }).click();
  await expect(page.getByText('detail-cluster-', { exact: false }).first()).toBeVisible();
  await page.locator('.el-tabs__item', { hasText: '仓库' }).click();
  await expect(page.getByText('detail-repo-', { exact: false }).first()).toBeVisible();
});

// 中继页只需要一台可绑定的主机，不依赖 agent 上报：走「手工导入」避免占用
// agent 注册的按 IP 限流配额（全套用例连续 seed 时不至于触发 429）。
async function seedRelayConsole(request: APIRequestContext, agentCount = 1): Promise<Seed & { agentIds: number[] }> {
  const login = await request.post(`${API}/api/v1/auth/login`, {
    data: { username: 'admin', password: ADMIN_PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  const loginBody = await login.json();
  const token = loginBody.data.token as string;
  const user = loginBody.data.user as Record<string, unknown>;
  const auth = { Authorization: `Bearer ${token}` };
  const suffix = Date.now().toString(36);
  const agents = Array.from({ length: agentCount }, (_, idx) => {
    const rand = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
    const mac = `02:${rand.slice(0, 2)}:${rand.slice(2, 4)}:${rand.slice(4, 6)}:${String(idx + 10).padStart(2, '0')}:dd`;
    return {
      hostname: `e2e-relay-${suffix}-${idx + 1}`,
      ip: `10.9.9.${10 + idx}`,
      mac,
      server_sub_type: 'physical',
      maintainer: 'e2e',
    };
  });
  const projectResp = await request.post(`${API}/api/v1/projects`, {
    headers: auth,
    data: { name: `E2E 中继项目 ${suffix}` },
  });
  expect(projectResp.ok()).toBeTruthy();
  const projectId = (await projectResp.json()).data.project.id as number;
  const importResp = await request.post(`${API}/api/v1/projects/${projectId}/agents/import`, {
    headers: auth,
    data: { agents },
  });
  expect(importResp.ok()).toBeTruthy();
  const imported = await importResp.json();
  const agentIds = (imported.data.list as Array<{ id: number }>).map((item) => item.id);
  return { token, user, projectId, agentId: agentIds[0], agentIds };
}

test('中继管理页支持新建、下发与清单预览（关闭指标无轮询）', async ({ page, request }) => {
  const seed = await seedRelayConsole(request);
  const metricRequests: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (/\/api\/v1\/projects\/\d+\/metrics(\?|$)/.test(url) && url.includes('relay.')) {
      metricRequests.push(url);
    }
  });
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

  // telemetry 关闭：无轮询提示、无 relay.* 指标请求；详情抽屉提示未开启指标。
  await expect(page.getByText('运行态指标每', { exact: false })).toHaveCount(0);
  const topologyRow = page.locator('.relay-topology__row', { hasText: nodeName });
  await topologyRow.getByText('详情', { exact: true }).click();
  await expect(page.getByText('该节点未开启运行态指标', { exact: false })).toBeVisible();
  await page.locator('.relay-detail-close').click();
  await expect(page.getByText('该节点未开启运行态指标', { exact: false })).toBeHidden();
  expect(metricRequests).toHaveLength(0);

  // 打开编辑弹窗确认配置回填，再关闭（用例项目内只有这一条节点）。
  await page.locator('main').getByText('编辑', { exact: true }).first().click();
  await expect(page.getByText(`编辑中继节点 · ${nodeName}`)).toBeVisible();
  // 证书签发开关关闭：页面只保留手工路径模式，不展示控制面签发来源选项。
  await expect(page.getByText('控制面签发（推荐）', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '取消' }).click();

  // YAML 预览：与下发同源的插件清单。
  await page.locator('main').getByText('YAML', { exact: true }).first().click();
  await expect(page.locator('.relay-yaml')).toContainText('name: relay');
  await expect(page.locator('.relay-yaml')).toContainText(`node_id: ${nodeId}`);
  await page.getByRole('button', { name: '关闭', exact: true }).click();

  // 下发：生成 plugin_action configure 运维任务。
  await page.locator('main').getByText('下发', { exact: true }).first().click();
  await expect(page.getByText('已下发（运维任务 #', { exact: false }).first()).toBeVisible();
  expect(metricRequests).toHaveLength(0);
});

test('中继管理页开启指标后展示运行态、下发失败原因与 YAML 差异', async ({ page, request }) => {
  const seed = await seedRelayConsole(request, 2);
  const auth = { Authorization: `Bearer ${seed.token}` };
  const suffix = Date.now().toString(36);
  const rootPrefix = `/e2e-${suffix}/root`;
  const childPrefix = `${rootPrefix}/child`;
  const rootName = `E2E 根中继 ${suffix}`;
  const childName = `E2E 子中继 ${suffix}`;
  const nodeInput = (agentId: number, name: string, nodeId: string, links: Array<Record<string, string>>) => ({
    agent_id: agentId,
    name,
    node_id: nodeId,
    enabled: false,
    listen: '127.0.0.1:19443',
    links,
    expose: [],
    ingress: [],
    limits: { max_streams: 1024, hop_limit: 16, open_timeout_ms: 5000 },
    tls: { ca_file: '', cert_file: '', key_file: '', server_name: '' },
    telemetry: { enabled: true, push_interval: '10s' },
  });
  const rootResp = await request.post(`${API}/api/v1/projects/${seed.projectId}/relay/nodes`, {
    headers: auth,
    data: nodeInput(seed.agentIds[0], rootName, rootPrefix, []),
  });
  expect(rootResp.ok()).toBeTruthy();
  const rootId = (await rootResp.json()).data.node.id as number;
  const childResp = await request.post(`${API}/api/v1/projects/${seed.projectId}/relay/nodes`, {
    headers: auth,
    data: nodeInput(seed.agentIds[1], childName, childPrefix, [
      { peer_id: rootPrefix, addr: '127.0.0.1:19443', dial: 'self' },
    ]),
  });
  expect(childResp.ok()).toBeTruthy();

  const corsHeaders = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'access-control-allow-headers': '*',
  };
  const fulfillJson = (route: Route, data: unknown) =>
    route.fulfill({
      status: 200,
      headers: { ...corsHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ code: 0, message: 'ok', data }),
    });
  const handlePreflight = async (route: Route) => {
    await route.fulfill({ status: 204, headers: corsHeaders });
  };

  const now = Math.floor(Date.now() / 1000);
  const currentYaml = [
    'name: relay',
    'version: "1.0"',
    'config:',
    `  node_id: ${rootPrefix}`,
    '  telemetry:',
    '    enabled: true',
    '    push_interval: 10s',
    '',
  ].join('\n');
  let appliedYaml = currentYaml.replace('push_interval: 10s', 'push_interval: 30s');
  let childParentConnected: number | null = null;
  let taskStatus: 'failed' | 'success' = 'failed';
  let trackedTaskId = 0;
  const metricRequests: string[] = [];

  // 指标 mock：根节点持续上报；子节点初始无样本（降级「未上报」），可通过刷新切换断链/在线。
  await page.route(/\/api\/v1\/projects\/\d+\/metrics(\?|$)/, async (route, req) => {
    if (req.method() === 'OPTIONS') return handlePreflight(route);
    const metric = new URL(req.url()).searchParams.get('metric') || '';
    metricRequests.push(metric);
    const samples: Array<Record<string, unknown>> = [];
    const push = (agentId: number, value: number, tags = '') => samples.push({
      id: samples.length + 1,
      agent_id: agentId,
      metric,
      value,
      tags,
      ts: now - 5,
    });
    const childReported = childParentConnected !== null;
    switch (metric) {
    case 'relay.parent_connected':
      push(seed.agentIds[0], 0);
      if (childReported) push(seed.agentIds[1], childParentConnected as number);
      break;
    case 'relay.children':
      push(seed.agentIds[0], 2);
      if (childReported) push(seed.agentIds[1], 0);
      break;
    case 'relay.streams_active':
      push(seed.agentIds[0], 1);
      if (childReported) push(seed.agentIds[1], 1);
      break;
    case 'relay.streams_total':
      push(seed.agentIds[0], 5);
      if (childReported) push(seed.agentIds[1], 3);
      break;
    case 'relay.reconnects_total':
      push(seed.agentIds[0], 1);
      if (childReported) push(seed.agentIds[1], 0);
      break;
    case 'relay.dial_failures_total':
      push(seed.agentIds[0], 0);
      if (childReported) push(seed.agentIds[1], 0);
      break;
    case 'relay.open_total':
      push(seed.agentIds[0], 3, 'result=ok');
      push(seed.agentIds[0], 1, 'result=denied');
      if (childReported) push(seed.agentIds[1], 2, 'result=ok');
      break;
    default:
      break;
    }
    await fulfillJson(route, { list: samples });
  });

  // YAML mock：当前配置固定；最近成功下发内容随用例切换（待下发 → 一致）。
  await page.route(new RegExp(`/api/v1/relay/nodes/${rootId}/yaml$`), async (route, req) => {
    if (req.method() === 'OPTIONS') return handlePreflight(route);
    await fulfillJson(route, { yaml: currentYaml });
  });

  // 运维任务 mock：下发后先返回失败原因，随后切成功并携带最近下发 YAML。
  await page.route(/\/api\/v1\/ops-tasks\/\d+(\?|$)/, async (route, req) => {
    if (req.method() === 'OPTIONS') return handlePreflight(route);
    const match = new URL(req.url()).pathname.match(/\/api\/v1\/ops-tasks\/(\d+)$/);
    const taskId = match ? Number(match[1]) : trackedTaskId;
    if (req.method() !== 'GET') return route.continue();
    await fulfillJson(route, {
      task: {
        id: taskId,
        project_id: seed.projectId,
        action: 'plugin_action',
        status: taskStatus,
        summary: 'plugin_action configure relay',
        payload: { plugin: 'relay', action: 'configure', config: appliedYaml },
        creator_id: 1,
        creator_name: 'e2e',
        created_at: now,
        reason: taskStatus === 'failed' ? 'relay 配置校验失败' : '',
        targets: [{
          id: taskId * 100,
          task_id: taskId,
          agent_id: seed.agentIds[0],
          hostname: 'e2e-relay',
          ip: '10.9.9.10',
          status: taskStatus,
          message: taskStatus === 'failed' ? 'relay 配置校验失败' : 'ok',
        }],
      },
    });
  });

  await loginAsSeededUser(page, seed);
  const relayUrl = `/#/manage/relay?project_id=${seed.projectId}`;
  await page.goto(relayUrl);
  const rootRow = page.locator('.relay-topology__row', { hasText: rootName });
  const childRow = page.locator('.relay-topology__row', { hasText: childName });
  await expect(rootRow).toBeVisible();
  await expect(childRow).toBeVisible();

  // 开启指标后自动轮询 7 个 relay.* 指标；根节点在线，子节点暂无样本显示「未上报」。
  await expect(page.getByText('运行态指标每 15s 刷新', { exact: false })).toBeVisible();
  await expect(rootRow).toContainText('根节点在线');
  await expect(rootRow).toContainText('子会话 2 · 活跃流 1 · 累计流 5');
  await expect(rootRow).toContainText('重连 1 / 拨号失败 0');
  await expect(childRow).toContainText('未上报');
  await expect.poll(() => metricRequests.length).toBeGreaterThanOrEqual(7);

  // 无数据降级：子节点详情抽屉提示未上报，不报错。
  await childRow.getByText('详情', { exact: true }).click();
  await expect(page.getByText('未上报：节点尚未上报 relay.* 指标', { exact: false })).toBeVisible();
  await page.locator('.relay-detail-close').click();
  await expect(page.getByText('未上报：节点尚未上报 relay.* 指标', { exact: false })).toBeHidden();

  // 断链 → 在线状态更新。
  childParentConnected = 0;
  await page.getByText('刷新状态', { exact: true }).click();
  await expect(childRow).toContainText('上游断开');
  childParentConnected = 1;
  await page.getByText('刷新状态', { exact: true }).click();
  await expect(childRow).toContainText('上游在线');
  await expect(childRow).toContainText('子会话 0 · 活跃流 1 · 累计流 3');

  // 根节点详情：指标格与最近 OPEN 结果分布。
  await rootRow.getByText('详情', { exact: true }).click();
  await expect(page.getByText('最近 OPEN 结果分布')).toBeVisible();
  await expect(page.locator('.relay-detail-grid')).toContainText('无上游（根节点）');
  await expect(page.locator('.relay-open-results')).toContainText('ok 3');
  await expect(page.locator('.relay-open-results')).toContainText('denied 1');
  await page.locator('.relay-detail-close').click();
  await expect(page.getByText('最近 OPEN 结果分布')).toBeHidden();

  // 下发失败：行内展示任务状态、失败原因，并可跳转运维任务详情。
  const rootTableRow = page.locator('tbody tr', { hasText: rootName });
  const applyRespPromise = page.waitForResponse(
    (resp) => resp.url().includes(`/api/v1/relay/nodes/${rootId}/apply`) && resp.request().method() === 'POST',
  );
  await rootTableRow.getByText('下发', { exact: true }).click();
  const applyResp = await applyRespPromise;
  expect(applyResp.ok()).toBeTruthy();
  trackedTaskId = (await applyResp.json()).data.task.id as number;
  await expect(rootTableRow).toContainText(`任务 #${trackedTaskId}`);
  await expect(rootTableRow).toContainText('下发失败');
  await expect(rootTableRow).toContainText('relay 配置校验失败');
  await rootTableRow.getByText('运维任务详情', { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`task_id=${trackedTaskId}`));
  await expect(page.getByText(`任务详情 · #${trackedTaskId}`, { exact: false })).toBeVisible();

  // YAML 差异：待下发（+1 / -1，行级高亮）与一致两种状态。
  taskStatus = 'success';
  await page.goto(relayUrl);
  const rootTableRow2 = page.locator('tbody tr', { hasText: rootName });
  await expect(rootTableRow2).toBeVisible();
  await rootTableRow2.getByText('YAML', { exact: true }).click();
  await expect(page.locator('.relay-yaml')).toContainText(`node_id: ${rootPrefix}`);
  await expect(page.getByText('待下发（+1 / -1）')).toBeVisible();
  await expect(page.locator('.relay-diff-line.is-del')).toContainText('push_interval: 30s');
  await expect(page.locator('.relay-diff-line.is-add')).toContainText('push_interval: 10s');
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.getByText('待下发（+1 / -1）')).toBeHidden();

  appliedYaml = currentYaml;
  await rootTableRow2.getByText('YAML', { exact: true }).click();
  await expect(page.getByText('一致', { exact: true })).toBeVisible();
  await expect(page.getByText('当前配置与最近成功下发内容一致。', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
});

test('中继管理页控制面签发证书来源、状态展示与一键签发', async ({ page, request }) => {
  const seed = await seedRelayConsole(request);
  const nowIso = new Date().toISOString();
  const nodeId = 901;
  const baseNode = {
    id: nodeId,
    project_id: seed.projectId,
    agent_id: seed.agentId,
    agent_hostname: 'e2e-relay-cert',
    agent_ip: '10.9.9.10',
    name: '控制面中继证书节点',
    node_id: '/dc9/cert-a',
    enabled: true,
    listen: '0.0.0.0:9443',
    links: [],
    expose: [{ name: 'http', addr: '127.0.0.1:18081', allow_from: [] }],
    ingress: [],
    limits: { max_streams: 1024, hop_limit: 16, open_timeout_ms: 5000 },
    tls: {
      cert_source: 'control_plane',
      ca_file: '',
      cert_file: '',
      key_file: '',
      server_name: '',
      verify_identity: true,
      crl_file: '',
    },
    telemetry: { enabled: false, push_interval: '60s' },
    last_apply_task_id: 0,
    created_at: nowIso,
    updated_at: nowIso,
    plugin: { reported: true, status: 'running', running: true, enabled: true },
  };
  const certState = {
    issuance_enabled: true,
    ca_configured: true,
    cert_source: 'control_plane',
    node_id: '/dc9/cert-a',
    serial: 'abcdef123456',
    fingerprint: 'a'.repeat(64),
    not_before: nowIso,
    not_after: new Date(Date.now() + 7 * 86400000).toISOString(),
    revoked: false,
    active: true,
    renewal_due: false,
    renew_before: new Date(Date.now() + 2 * 86400000).toISOString(),
  };
  const corsHeaders = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'access-control-allow-headers': '*',
  };
  const fulfill = (route, data) =>
    route.fulfill({
      status: 200,
      headers: { ...corsHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ code: 0, message: 'ok', data }),
    });
  const regexList = new RegExp(`/api/v1/projects/${seed.projectId}/relay/nodes$`);
  await page.route(regexList, async (route, req) => {
    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    await fulfill(route, { list: [baseNode], cert_issuance_enabled: true });
  });
  await page.route(new RegExp(`/api/v1/relay/nodes/${nodeId}/certificate$`), async (route, req) => {
    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    await fulfill(route, { certificate: certState });
  });
  await page.route(new RegExp(`/api/v1/relay/nodes/${nodeId}/certificate/issue$`), async (route, req) => {
    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    const issued = { ...certState, serial: 'fresh999serial' };
    await fulfill(route, {
      certificate: issued,
      task: {
        id: 555, project_id: seed.projectId, action: 'plugin_action', status: 'pending',
        summary: 'plugin_action to 1 agents', payload: { plugin: 'relay', action: 'configure', certificate_id: 1 },
        creator_id: 1, creator_name: 'e2e', created_at: Math.floor(Date.now() / 1000),
      },
      node: baseNode,
    });
  });
  await page.route('**/api/v1/ops-tasks/555', async (route, req) => {
    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    await fulfill(route, {
      task: {
        id: 555, project_id: seed.projectId, action: 'plugin_action', status: 'success',
        summary: 'plugin_action to 1 agents', payload: { plugin: 'relay', action: 'configure', certificate_id: 1 },
        creator_id: 1, creator_name: 'e2e', created_at: Math.floor(Date.now() / 1000),
        targets: [{ id: 1, task_id: 555, agent_id: seed.agentId, status: 'success', message: 'ok' }],
      },
    });
  });

  await loginAsSeededUser(page, seed);
  await page.goto(`/#/manage/relay?project_id=${seed.projectId}`);
  await expect(page.getByText('控制面中继证书节点').first()).toBeVisible();
  await page.locator('main').getByText('编辑', { exact: true }).first().click();
  await expect(page.getByText('控制面签发（推荐）', { exact: true })).toBeVisible();

  // 证书状态/过期时间/指纹展示（来自 GET /certificate）。
  await expect(page.getByText('签发状态')).toBeVisible();
  await expect(page.getByText('abcdef123456')).toBeVisible();
  await expect(page.getByText('a'.repeat(64))).toBeVisible();
  await expect(page.getByText('有效期至')).toBeVisible();

  // 切到手工路径模式显示路径输入，再切回控制面模式。
  await page.getByText('本机路径手工配置', { exact: true }).click();
  await expect(page.getByPlaceholder('/etc/manage-agent/relay/ca.crt')).toBeVisible();
  await page.getByText('控制面签发（推荐）', { exact: true }).click();
  await expect(page.getByText('abcdef123456')).toBeVisible();

  // 一键签发并下发：状态更新为新序列号并跟踪任务。
  await page.getByRole('button', { name: '一键签发并下发' }).click();
  await expect(page.getByText('fresh999serial')).toBeVisible();
  await expect(page.getByText('签发并下发（运维任务 #555）', { exact: false }).first()).toBeVisible();
});

test('AI 智能助手欢迎页及历史会话切换使用最后选择的内容', async ({ page, request }) => {
  const seed = await seedConsole(request);
  await loginAsSeededUser(page, seed);
  // 独立 AI 服务不随临时 Manage 启动。控制两个详情响应的顺序，复现快速切换会话。
  const waiting = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  const unexpected: string[] = [];
  const sessions = [{ session_id: 'first', title: '集群监控' }, { session_id: 'second', title: '发布验证' }];
  await page.route('**/api/v2/ai/**', async (route) => {
    const url = new URL(route.request().url());
    const ok = (data: object) => route.fulfill({ json: { code: 0, data } });
    if (url.pathname.endsWith('/models')) return ok({ models: [{ id: 'test', name: '测试模型' }] });
    if (url.pathname.endsWith('/suggested-questions')) return ok({ questions: [] });
    if (url.pathname.endsWith('/sessions')) return ok({ sessions });
    if (url.pathname.endsWith('/sessions/detail')) {
      const id = url.searchParams.get('session_id');
      if (id === 'first') {
        requested.resolve();
        await waiting.promise;
        return ok({ title: '旧记录', history: [] });
      }
      if (id === 'second') return ok({ session: { title: '联调验收' }, messages: [{ role: 'user', content: '检查研发环境' }] });
    }
    unexpected.push(url.pathname);
    return route.fulfill({ status: 404 });
  });
  await page.goto('/#/manage/ai');
  await expect(page.getByText('欢迎使用 AI 智能助手', { exact: false }).first()).toBeVisible({ timeout: 20000 });
  await page.getByText('历史记录', { exact: true }).click();
  const rows = page.locator('.history-item');
  await expect(rows).toHaveCount(2);
  try {
    await rows.filter({ hasText: '集群监控' }).click();
    await expect(page.locator('.history-item.active')).toContainText('集群监控');
    await requested.promise;
    await rows.filter({ hasText: '发布验证' }).click();
    await expect(page.locator('.header-title-text')).toHaveText('联调验收');
  } finally {
    waiting.resolve();
  }
  await expect(page.locator('.history-item.active')).toContainText('发布验证');
  await expect(page.getByText('检查研发环境', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.header-title-text')).toHaveText('联调验收');
  const actions = page.getByRole('button', { name: '会话操作 集群监控' });
  await actions.click();
  await expect(page.getByRole('button', { name: '重命名', exact: true })).toBeVisible();
  await expect(page.locator('.history-item.active')).toContainText('发布验证');
  await actions.press('Escape');
  await expect(actions).toHaveAttribute('aria-expanded', 'false');
  await page.getByText('新增会话', { exact: true }).click();
  await expect(page.locator('.history-item.active')).toHaveCount(0);
  await expect(page.locator('.header-title-text')).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test('业务归属只统计当前页，翻页更新批次，异常可重试且停用后回到主机', async ({ page }) => {
  await loginAsSeededUser(page, {
    token: 'fixture-only', user: { id: 711, username: 'member' }, projectId: 21, agentId: 1,
  });
  let mode: 'enabled' | 'disabled' | 'unavailable' = 'enabled';
  let listFailed = false;
  const pages: number[] = [];
  const batches: number[][] = [];
  let overviews = 0;
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const send = (data: unknown) => route.fulfill({ headers, json: { code: 0, data } });
    if (url.pathname === '/api/v1/projects') return send({ list: [{ id: 21, name: '部门 A', my_role: 'read' }], total: 1 });
    if (url.pathname.endsWith('/overview')) overviews += 1;
    if (url.pathname.endsWith('/clusters')) return send({ list: [{ id: 1, name: '开发' }] });
    if (url.pathname.endsWith('/instances')) {
      const n = Number(url.searchParams.get('page'));
      pages.push(n);
      if (listFailed) return route.fulfill({ headers, status: 503, json: { code: 1, message: 'unavailable' } });
      const first = (n - 1) * 50;
      const list = Array.from({ length: n === 1 ? 50 : 1 }, (_, i) => ({
        id: first + i + 1, ip: `192.0.2.${first + i + 1}`, project_id: 21, cluster_id: 1,
      }));
      return send({ list, total: 51 });
    }
    if (url.pathname.endsWith('/asset-context/batch')) {
      const ids = route.request().postDataJSON().agent_ids as number[];
      batches.push(ids);
      if (mode === 'unavailable') return route.fulfill({ headers, status: 503, json: { code: 1, message: 'unavailable' } });
      const states: Record<number, string> = { 2: 'stale', 3: 'restricted' };
      const list = ids.map(id => ({
        agent_id: String(id), state: mode === 'disabled' ? 'disabled' : states[id] || 'linked',
        host_owners: id === 1 ? [] : ['负责人'], applications: id === 1 ? [] : [{ name: `应用-${id}`, owners: ['应用负责人'] }],
      }));
      return send({ list });
    }
    return send({ list: [], total: 0 });
  });
  await page.goto('/#/manage/instances?project_id=21&view=ownership');
  const summary = page.locator('.ownership-summary');
  const pending = summary.getByRole('button', { name: /资料待确认/ });
  const all = summary.getByRole('button', { name: /本页主机/ });
  await expect(all).toContainText('已关联 48 台');
  await expect(pending.locator('b')).toHaveText('1');
  await expect(page.getByText('应用-3', { exact: true })).toHaveCount(0);
  await expect(page.locator('.host-stats')).toHaveCount(0);
  await pending.click();
  await expect(page.locator('tbody tr:visible')).toHaveCount(1);
  await all.click();
  await page.locator('.el-pagination .btn-next').click();
  await expect(page.getByText('192.0.2.51', { exact: true })).toBeVisible({ timeout: 4500 });
  await expect(all).toContainText('已关联 1 台');
  expect(pages).toEqual([1, 2]);
  expect(batches.map(ids => ids.length)).toEqual([50, 1]);
  expect(batches[1]).toEqual([51]);
  expect(overviews).toBe(0);
  mode = 'unavailable';
  await page.getByRole('button', { name: '刷新归属' }).click();
  await expect(summary.getByRole('alert')).toContainText('暂时无法读取台账');
  await expect(page.getByText('应用-51', { exact: true })).toHaveCount(0);
  await expect(pending.locator('b')).toHaveText('0');
  mode = 'enabled';
  await page.getByRole('button', { name: '刷新归属' }).click();
  await expect(page.getByText('应用-51', { exact: true })).toBeVisible();
  expect(pages).toEqual([1, 2]);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText('应用-51', { exact: true })).toBeInViewport();
  expect(await page.locator('.console-content').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: '筛选主机' }).click();
  await page.getByRole('button', { name: '更多筛选' }).click();
  await expect(page.getByPlaceholder('固资编号')).toBeVisible();
  listFailed = true;
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect(summary.getByRole('alert')).toContainText('主机列表加载失败');
  await expect(page.getByText('应用-51', { exact: true })).toHaveCount(0);
  listFailed = false;
  await summary.getByRole('button', { name: '重试' }).click();
  await expect(all).toContainText('已关联 48 台');
  expect(pages).toEqual([1, 2, 1, 1]);
  await page.setViewportSize({ width: 1440, height: 900 });
  mode = 'disabled';
  await page.getByRole('button', { name: '刷新归属' }).click();
  await expect(page).toHaveURL(/#\/manage\/instances\?project_id=21$/);
  await expect(page.locator('.host-stats')).toBeVisible();
  await expect(summary).toHaveCount(0);
  await expect.poll(() => overviews).toBe(1);
});

test('主机列表切换每页条数并按选中顺序处理准入，单台失败不影响下一台', async ({ page }) => {
  await loginAsSeededUser(page, {
    token: 'fixture-only', user: { id: 712, username: 'test-admin', is_super_admin: true }, projectId: 22, agentId: 1,
  });
  const requests: string[] = [];
  const sizes: number[] = [];
  let outstanding = 0;
  let maxOutstanding = 0;
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const send = (data: unknown) => route.fulfill({ headers, json: { code: 0, data } });
    if (url.pathname === '/api/v1/projects') return send({ list: [{ id: 22, name: '测试', my_role: 'admin' }], total: 1 });
    if (url.pathname.endsWith('/instances')) {
      sizes.push(Number(url.searchParams.get('page_size')));
      const list = [1, 2].map(id => ({ id, ip: `192.0.2.${id}`, project_id: 22, cluster_id: 1 }));
      return send({ list, total: 2 });
    }
    if (route.request().method() === 'PATCH') {
      outstanding += 1;
      maxOutstanding = Math.max(maxOutstanding, outstanding);
      requests.push(url.pathname);
      if (requests.length === 1) await new Promise(resolve => { setTimeout(resolve, 80); });
      outstanding -= 1;
      if (requests.length === 1) return route.fulfill({ headers, status: 403, json: { code: 1, message: '拒绝' } });
      return send({});
    }
    return send({ list: [], total: 0 });
  });
  await page.goto('/#/manage/instances?project_id=22');
  await page.locator('.el-pagination .el-select').click();
  await page.getByRole('option', { name: /^20\s*条/ }).click();
  await expect.poll(() => sizes).toEqual([50, 20]);
  const boxes = page.locator('tbody .el-checkbox');
  await boxes.nth(0).click();
  await boxes.nth(1).click();
  await page.getByRole('button', { name: /批量准入（2）/ }).click();
  await page.getByRole('button', { name: '确认准入', exact: true }).click();
  await expect(page.getByText(/成功 1 台，失败 1 台/)).toBeVisible();
  expect(requests).toEqual(['/api/v1/agents/1/status', '/api/v1/agents/2/status']);
  expect(maxOutstanding).toBe(1);
});
