// 告警详情 · 处理效果验证（manage-frontend#29 验收点 5 浏览器用例）。
//
// 全程路由拦截 mock（不依赖真实后端数据，也未启用 AI）：一次成功对比、
// 无新样本（证据不足）、任务被取消、快速切换两条告警四类场景；断言
// 仅浏览详情零写入、验证通过不触发关告警/修复命令、切告警不串台。
// 附带截图：E2E_CAPTURE_SHOTS=1 时写 docs/screenshots/issue-29/
// （接口数据为 mock，非真实环境）。
import { expect, test, type Page, type Route } from '@playwright/test';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

interface VerifyPhaseState {
  // pending（采基线）→ running（已采基线等验证窗）→ 终态。
  phase: 'idle' | 'pending' | 'running' | 'succeeded' | 'inconclusive' | 'canceled';
  holdCreate: boolean;
  releaseCreate: (() => void) | null;
}

function nowIso(offsetSec = 0) {
  return new Date(Date.now() + offsetSec * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function summary(count: number, avg: number) {
  return { count, avg, min: avg * 0.8, max: avg * 1.2, p50: avg, p95: avg * 1.15, p99: avg * 1.2 };
}

function makeAlerts() {
  return [
    {
      id: 501, rule_id: 9, rule_name: 'CPU 使用率过高', project_id: 1, agent_id: 33,
      resource_id: 'agent-e2e-1', kind: 'cpu_usage', source: 'metric', severity: 'critical',
      value: 88, threshold: 80, state: 'firing', diagnosis_task_id: 901,
      fired_at: nowIso(-3600), summary: '节点 cpu_usage 连续 5 分钟超过 80%。',
      evidence: '{"rule":"cpu_usage>80"}',
      created_at: nowIso(-3600), updated_at: nowIso(-60),
    },
    {
      id: 502, rule_id: 10, rule_name: '内存使用率过高', project_id: 1, agent_id: 33,
      resource_id: 'agent-e2e-1', kind: 'memory_usage', source: 'metric', severity: 'warning',
      value: 91, threshold: 90, state: 'firing', diagnosis_task_id: 0,
      fired_at: nowIso(-1800), summary: '节点 memory_usage 连续 5 分钟超过 90%。',
      evidence: '{"rule":"memory_usage>90"}',
      created_at: nowIso(-1800), updated_at: nowIso(-60),
    },
  ];
}

function verifyTaskView(state: VerifyPhaseState) {
  const base: Record<string, unknown> = {
    id: 77,
    project_id: 1,
    agent_id: 33,
    resource_id: 'agent-e2e-1',
    case_ref: 'alert:501',
    diagnosis_task_id: 901,
    status: state.phase === 'idle' ? 'pending' : state.phase,
    baseline_window_sec: 600,
    verify_window_sec: 600,
    verify_after_sec: 300,
    selectors: [{ source: 'metric', name: 'cpu_usage', agg: 'avg' }],
    thresholds: [{ selector: 'metric:cpu_usage:avg', direction: 'decrease', min_pct: 20 }],
    attempt_id: 1,
    operator_name: 'e2e-verifier',
    created_at: nowIso(-1200),
    updated_at: nowIso(-30),
    message: '',
  };
  const pastBaseline = ['running', 'succeeded', 'inconclusive', 'canceled'].includes(state.phase);
  if (pastBaseline) {
    base.baseline_at = nowIso(-900);
    base.verify_at = nowIso(-60);
    base.message = '基线已采集，等待验证窗结束。';
  }
  if (state.phase === 'succeeded') {
    base.evidence_id = 'ev-77-e2e';
    base.finished_at = nowIso(-10);
    base.message = '';
    base.evidence = {
      evidence_id: 'ev-77-e2e',
      generated_at: nowIso(-10),
      verdict: 'succeeded',
      baseline_window: { from: nowIso(-1200), to: nowIso(-900) },
      verify_window: { from: nowIso(-60), to: nowIso(540) },
      metrics: [{
        selector: 'metric:cpu_usage:avg',
        before: summary(60, 88),
        after: summary(58, 50.6),
        delta_pct: 42.5,
        threshold: 20,
        direction: 'decrease',
        verdict: 'pass',
        reason: '',
      }],
    };
  }
  if (state.phase === 'inconclusive') {
    base.evidence_id = 'ev-78-e2e';
    base.finished_at = nowIso(-10);
    base.message = '验证窗无样本，无法判定。';
    base.evidence = {
      evidence_id: 'ev-78-e2e',
      generated_at: nowIso(-10),
      verdict: 'inconclusive',
      baseline_window: { from: nowIso(-1200), to: nowIso(-900) },
      verify_window: { from: nowIso(-60), to: nowIso(540) },
      metrics: [{
        selector: 'metric:cpu_usage:avg',
        before: summary(60, 88),
        after: summary(0, 0),
        delta_pct: 0,
        threshold: 20,
        direction: 'decrease',
        verdict: 'inconclusive',
        reason: 'no samples in verify window',
      }],
    };
  }
  if (state.phase === 'canceled') {
    base.message = '已被操作员取消';
    base.finished_at = nowIso(-10);
  }
  return base;
}

/** 全量 mock 服务：告警页 + 详情抽屉 + 验证任务全生命周期。 */
async function installMockServer(page: Page, state: VerifyPhaseState) {
  const writes: string[] = [];
  const alerts = makeAlerts();

  await page.route('**/api/v1/**', async (route: Route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();
    if (method !== 'GET') writes.push(`${method} ${path}`);

    const ok = (data: unknown) => route.fulfill({ headers: CORS, json: { code: 0, data } });
    const pageData = (list: unknown[]) => ok({ list, total: list.length });

    if (path === '/api/v1/auth/oidc/status') return ok({ enabled: false });
    if (path === '/api/v1/projects') {
      return pageData([{ id: 1, name: 'E2E 部门', my_role: 'admin' }]);
    }
    if (path === '/api/v1/projects/1/alerts') return pageData(alerts);
    if (path === '/api/v1/projects/1/alert-rules') return pageData([]);
    if (path === '/api/v1/alert-rule-presets') return pageData([]);
    if (path === '/api/v1/alert-template-mappings') return pageData([]);
    if (path === '/api/v1/alert-channels') return ok({ list: [] });
    if (path === '/api/v1/projects/1/instances/33/asset-context') {
      return ok({
        agent_id: '33', resource_id: 'agent-e2e-1', cluster_id: '', state: 'unlinked',
        applications: [], host_owners: [], environment_owners: [], recent_changes: [],
      });
    }
    if (path === '/api/v1/alerts/501' || path === '/api/v1/alerts/502') {
      const id = Number(path.split('/').pop());
      return ok({ alert: alerts.find((item) => item.id === id) });
    }
    // 关联诊断下钻（只读一期）：告警 501 带 diagnosis_task_id=901。
    if (path === '/api/v1/diagnosis-tasks/901') {
      return ok({
        task: {
          id: 901, project_id: 1, agent_id: 33, resource_id: 'agent-e2e-1',
          status: 'succeeded', template: 'cpu-saturated', summary: 'CPU 饱和：8 核负载接近 1。',
          created_at: nowIso(-3500), finished_at: nowIso(-3400),
        },
      });
    }
    // 指标目录（验收点 2：候选来自接口，不硬编码清单）。
    if (path === '/api/v1/projects/1/metrics/names') {
      return ok({ list: ['cpu_usage', 'memory_usage', 'load1', 'disk_io_wait'] });
    }
    if (path === '/api/v1/projects/1/bpf/kinds') {
      return pageData([{ kind: 'syscall_latency', unit: 'us' }]);
    }
    if (path === '/api/v1/projects/1/verification-tasks' && method === 'POST') {
      expect(req.postDataJSON()).toEqual(expect.objectContaining({
        agent_id: 33,
        diagnosis_task_id: 901,
        case_ref: 'alert:501',
        selectors: [{ source: 'metric', name: 'cpu_usage', agg: 'avg' }],
        thresholds: [{ selector: 'metric:cpu_usage:avg', direction: 'decrease', min_pct: 20 }],
      }));
      state.phase = 'pending';
      if (state.holdCreate) {
        // 挂起创建响应，模拟「响应迟到」：测试调用 releaseCreate 放行。
        await new Promise<void>((resolve) => { state.releaseCreate = resolve; });
      }
      return ok({ task: verifyTaskView(state) });
    }
    if (/^\/api\/v1\/verification-tasks\/\d+$/.test(path)) {
      return ok({ task: verifyTaskView(state) });
    }
    if (/^\/api\/v1\/verification-tasks\/\d+\/cancel$/.test(path)) {
      state.phase = 'canceled';
      return ok({ task: verifyTaskView(state) });
    }
    if (/^\/api\/v1\/verification-tasks\/\d+\/retry$/.test(path)) {
      state.phase = 'pending';
      return ok({ task: verifyTaskView(state) });
    }
    // 其余只读端点统一空数据兜底（与 manage.spec.ts 全 mock 用例同口径）。
    if (method === 'GET') return pageData([]);
    return ok({});
  });

  return { writes, state };
}

async function loginAsVerifier(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('manage_token', 'e2e-mock-token');
    localStorage.setItem('manage_user', JSON.stringify({
      id: 777, username: 'e2e-verifier', is_super_admin: false,
    }));
  });
}

async function shot(page: Page, name: string) {
  if (process.env.E2E_CAPTURE_SHOTS !== '1') return;
  // 抽屉内容超出一屏：滚到底部让证据表/操作区入镜。
  const body = page.locator('.el-drawer__body');
  if (await body.count()) {
    await body.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.waitForTimeout(200);
  }
  await page.screenshot({ path: `docs/screenshots/issue-29/${name}.png` });
}

async function openAlertDetail(page: Page, ruleName: string) {
  const row = page.locator('.el-table__row', { hasText: ruleName }); // 表格无规则名列，按指标 kind 定位
  await row.getByText('查看详情').click();
  await expect(page.getByRole('heading', { name: '处理效果验证' })).toBeVisible();
}

async function closeDrawer(page: Page) {
  await page.locator('.el-drawer__close-btn').click();
  await expect(page.getByRole('heading', { name: '处理效果验证' })).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('创建验证 → 已采基线 → 前后对比成功；浏览零写入，通过不触发关告警', async ({ page }) => {
  const state: VerifyPhaseState = { phase: 'idle', holdCreate: false, releaseCreate: null };
  const mock = await installMockServer(page, state);
  await loginAsVerifier(page);
  await page.goto('/#/manage/alerts?project_id=1');
  await expect(page.locator('.el-table__row', { hasText: 'cpu_usage' })).toBeVisible();

  // 仅浏览详情零写入：开抽屉、看诊断与验证区块都没有任何写请求。
  await openAlertDetail(page, 'cpu_usage');
  await expect(page.getByRole('heading', { name: '关联诊断' })).toBeVisible();
  expect(mock.writes).toEqual([]);
  await expect(page.getByText('cpu_usage').first()).toBeVisible();

  // 显式创建：body 关联 diagnosis_task_id/case_ref（在路由处理器内断言）。
  await page.getByRole('button', { name: '创建验证' }).click();
  await expect(page.getByText('#77').first()).toBeVisible();
  expect(mock.writes).toEqual(['POST /api/v1/projects/1/verification-tasks']);
  await expect(page.getByText('基线采集中')).toBeVisible();
  await expect(page.getByText('进行中（约 600 秒）')).toBeVisible();
  await shot(page, '01-create-verification-baseline-collecting');

  // 基线已采集（running）：显示验证窗起点与预计完成（verify_at + verify_window）。
  state.phase = 'running';
  await expect(page.getByText('验证采样中')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('已采集').first()).toBeVisible();
  await expect(page.getByText(/分钟后出结果/)).toBeVisible();
  await shot(page, '02-baseline-captured-verify-window');

  // 终态：前后对比（样本量/变化幅度/阈值/证据编号/判定）。
  state.phase = 'succeeded';
  await expect(page.getByText('已改善').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('ev-77-e2e').first()).toBeVisible();
  await expect(page.getByText('60 样本')).toBeVisible();
  await expect(page.getByText('58 样本')).toBeVisible();
  await expect(page.getByText('+42.5%')).toBeVisible();
  await expect(page.getByText(/≥20%/)).toBeVisible();
  // 验证通过也不自动关闭告警：除创建外仍零写入（无 ack/resolve/命令下发）。
  expect(mock.writes).toEqual(['POST /api/v1/projects/1/verification-tasks']);
  await shot(page, '03-verify-compare-succeeded');

  // 可重新访问：退出抽屉后重开同一告警，按会话内任务 ID 复访，不重建表单。
  await closeDrawer(page);
  await openAlertDetail(page, 'cpu_usage');
  await expect(page.getByText('已改善').first()).toBeVisible();
  expect(mock.writes).toEqual(['POST /api/v1/projects/1/verification-tasks']);
});

test('无新样本（证据不足）按服务端 verdict 呈现，不臆造结论', async ({ page }) => {
  const state: VerifyPhaseState = { phase: 'idle', holdCreate: false, releaseCreate: null };
  await installMockServer(page, state);
  await loginAsVerifier(page);
  await page.goto('/#/manage/alerts?project_id=1');
  await openAlertDetail(page, 'cpu_usage');
  await page.getByRole('button', { name: '创建验证' }).click();
  await expect(page.getByText('#77').first()).toBeVisible();

  state.phase = 'inconclusive';
  await expect(page.getByText('证据不足').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('no samples in verify window')).toBeVisible();
  await expect(page.getByText('无样本').first()).toBeVisible();
  await expect(page.getByRole('button', { name: '重新验证' })).toBeVisible();
  await shot(page, '04-verify-inconclusive');
});

test('任务被取消：呈现已取消并可重新验证', async ({ page }) => {
  const state: VerifyPhaseState = { phase: 'idle', holdCreate: false, releaseCreate: null };
  const mock = await installMockServer(page, state);
  await loginAsVerifier(page);
  await page.goto('/#/manage/alerts?project_id=1');
  await openAlertDetail(page, 'cpu_usage');
  await page.getByRole('button', { name: '创建验证' }).click();
  await expect(page.getByText('#77').first()).toBeVisible();

  state.phase = 'running';
  await expect(page.getByText('验证采样中')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '取消验证' }).click();
  await expect(page.getByText('已取消').first()).toBeVisible();
  await expect(page.getByText('已被操作员取消')).toBeVisible();
  await expect(page.getByRole('button', { name: '重新验证' })).toBeVisible();
  expect(mock.writes).toEqual([
    'POST /api/v1/projects/1/verification-tasks',
    'POST /api/v1/verification-tasks/77/cancel',
  ]);
  await shot(page, '05-verify-canceled');
});

test('快速切换两条告警：互不串台，迟到的创建响应不写入另一条', async ({ page }) => {
  const state: VerifyPhaseState = { phase: 'idle', holdCreate: true, releaseCreate: null };
  const mock = await installMockServer(page, state);
  await loginAsVerifier(page);
  await page.goto('/#/manage/alerts?project_id=1');
  await openAlertDetail(page, 'cpu_usage');

  // 创建请求被 hold：点击后尚未拿到响应就切到告警 B（组件随 :key 卸载）。
  await page.getByRole('button', { name: '创建验证' }).click();
  await closeDrawer(page);
  await openAlertDetail(page, 'memory_usage');
  // B 未创建过验证：不渲染 A 的任务 #77，仍停在创建表单（不串台、零写入）。
  await expect(page.getByText('#77')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '创建验证' })).toBeVisible();
  expect(mock.writes).toEqual(['POST /api/v1/projects/1/verification-tasks']);

  // 迟到响应放行：A 的组件早已卸载，响应被丢弃，B 的视图不受影响。
  state.releaseCreate?.();
  await page.waitForTimeout(300);
  await expect(page.getByText('#77')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '创建验证' })).toBeVisible();

  // 切回 A：创建响应已在卸载后被丢弃，会话缓存无该任务 → 以重新创建兜底；
  // B 的表单状态不受任何影响。
  await closeDrawer(page);
  await openAlertDetail(page, 'cpu_usage');
  await expect(page.getByRole('button', { name: '创建验证' })).toBeVisible();
});
