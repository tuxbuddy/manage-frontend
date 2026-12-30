// npm run test:e2e:alerts starts the local service. The optional lock harness
// holds the real SQLite writer on the first POST. Other runs inject only the
// refusal envelope. Lost and delayed acknowledgements always follow real commits.
import { expect, test } from '@playwright/test';

const origin = process.env.E2E_SERVICE_URL || `http://127.0.0.1:${process.env.E2E_SERVICE_PORT || '18080'}`;
const lock = process.env.E2E_SQLITE_LOCK === '1';

test('告警规则 · 未写入、回执丢失与切换项目', async ({ page, request }, info) => {
  test.skip(process.env.E2E_ALERT_TRUST !== '1', '需要独立本地评估器');
  test.setTimeout(240_000);
  expect(['127.0.0.1', 'localhost']).toContain(new URL(origin).hostname);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const login = { username: 'admin', password: process.env.ADMIN_INITIAL_PASSWORD || 'e2e-admin-pass' };
  const auth = await request.post(`${origin}/api/v1/auth/login`, { data: login });
  expect(auth.ok()).toBeTruthy();
  const credentials = (await auth.json()).data;
  const headers = { Authorization: `Bearer ${credentials.token}` };
  const project = async (name: string) => {
    const response = await request.post(`${origin}/api/v1/projects`, { headers, data: { name: `${name}-${Date.now()}` } });
    expect(response.ok()).toBeTruthy();
    return Number((await response.json()).data.project.id);
  };
  const a = await project('规则核对');
  const b = await project('切换核对');
  if (process.env.E2E_COOKIE === '1') {
    const session = await page.request.post(`${origin}/api/v1/auth/login`, { data: login });
    expect(session.ok()).toBeTruthy();
    expect((await page.context().cookies(origin)).some(c => c.httpOnly)).toBeTruthy();
  } else {
    await page.addInitScript(({ token, user }) => {
      localStorage.setItem('manage_token', token);
      localStorage.setItem('manage_user', JSON.stringify(user));
    }, credentials);
  }

  const list = async (id: number) => {
    const response = await request.get(`${origin}/api/v1/projects/${id}/alert-rules`, { headers });
    expect(response.ok()).toBeTruthy();
    return (await response.json()).data;
  };
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  const calls: string[] = [];
  const url = `${origin}/api/v1/projects/${a}/alert-rules`;
  let dropRead = false;
  let committed = false;
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`${url}**`, async (route) => {
    const req = route.request();
    if (req.method() === 'GET' && dropRead) {
      dropRead = false;
      return route.fulfill({ status: 503, json: { code: 1007, message: 'service unavailable' } });
    }
    if (req.method() !== 'POST') return route.continue();
    const name = String(req.postDataJSON().name);
    calls.push(name);
    if (calls.length === 1 && !lock) {
      return route.fulfill({ status: 503, headers: { 'Retry-After': '1' }, json: { code: 1012, message: 'database busy' } });
    }
    if (name !== '回执丢失' && name !== '回执延迟') return route.continue();
    const response = await route.fetch({ maxRetries: 0 });
    expect(response.status()).toBe(200);
    expect((await response.json()).data.rule.project_id).toBe(a);
    if (name === '回执丢失') return route.abort('connectionclosed');
    committed = true;
    await held;
    return route.fulfill({ response });
  });

  await page.goto(`/#/manage/alerts?project_id=${a}`);
  const rulesTab = page.getByRole('tab', { name: '告警规则' });
  await rulesTab.click();
  const dialog = page.getByRole('dialog', { name: '新建告警规则' });
  const ruleName = dialog.getByPlaceholder('例如：CPU 使用率过高');
  const save = dialog.getByRole('button', { name: '保存' });
  async function draft(name: string) {
    await page.getByRole('button', { name: '新建规则' }).click();
    await expect(ruleName).toHaveValue('');
    await ruleName.fill(name);
    await dialog.getByPlaceholder('如 cpu_usage / mem_usage / disk_usage / load1').fill('cpu_usage');
  }
  await draft('短时繁忙');
  const refusal = page.waitForResponse(r => r.url() === url && r.request().method() === 'POST');
  await save.click();
  const first = await refusal;
  expect(first.status()).toBe(503);
  expect(first.headers()['retry-after']).toBe('1');
  expect((await first.json()).code).toBe(1012);
  await expect(dialog).toContainText('规则未创建');
  await expect(ruleName).toHaveValue('短时繁忙');
  await expect(page.getByText(/服务暂时不可用/)).toHaveCount(0);
  await expect(save).toBeEnabled();
  await shot('refused');
  expect((await list(a)).total).toBe(0);
  expect(calls).toEqual(['短时繁忙']);
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.el-table__row', { hasText: '短时繁忙' })).toHaveCount(1);

  await expect(page.getByRole('status', { name: '规则保存结果' })).toContainText('已创建规则「短时繁忙」');
  await draft('回执丢失');
  await expect(page.getByRole('status', { name: '规则保存结果' })).toHaveCount(0);
  await expect(page.locator('.el-message--success')).toHaveCount(0);
  await save.click();
  await expect(dialog).toContainText('未能确认创建结果');
  await expect(save).toHaveCount(0);
  await expect(page.getByText(/检查网络后重试/)).toHaveCount(0);
  await ruleName.press('Enter');
  await expect(dialog).toContainText('未能确认创建结果');
  await shot('uncertain');
  const viewport = page.viewportSize()!;
  const checkFooter = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    const check = dialog.getByRole('button', { name: '核对规则列表' });
    await expect(check).toBeVisible();
    await expect.poll(() => dialog.evaluate((root) => {
      const blocks = Array.from(root.querySelectorAll('.el-alert, .dialog-actions, .dialog-actions button'));
      const form = root.querySelector('form')!;
      return blocks.length >= 4 && form.scrollWidth <= form.clientWidth + 1 && blocks.every((el) => {
        const rect = el.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= window.innerWidth + 1
          && rect.top >= 0 && rect.bottom <= window.innerHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
      });
    })).toBeTruthy();
    await shot(`uncertain-${width}`);
  };
  await checkFooter(320, 640);
  await checkFooter(375, 812);
  await checkFooter(667, 375);
  await page.setViewportSize(viewport);
  expect((await list(a)).total).toBe(2);
  dropRead = true;
  await dialog.getByRole('button', { name: '核对规则列表' }).click();
  await expect(page.getByText(/未能核对最新规则/)).toBeVisible();
  await expect(page.getByText('暂无告警规则')).toHaveCount(0);
  await shot('read-failed');
  await page.getByRole('button', { name: '刷新', exact: true }).click();
  await expect(page.locator('.el-table__row', { hasText: '回执丢失' })).toHaveCount(1);
  await shot('confirmed');

  await draft('回执延迟');
  await save.click();
  await expect.poll(() => committed).toBe(true);
  await expect(ruleName).toBeDisabled();
  const late = page.waitForResponse(r => r.url() === url && r.request().method() === 'POST');
  try {
    await page.goto(`/#/manage/alerts?project_id=${b}`);
    await expect(dialog).toBeHidden();
    await rulesTab.click();
    await expect(page.getByText('暂无告警规则')).toBeVisible();
    await expect(page.getByText('回执丢失')).toHaveCount(0);
    await draft('新项目草稿');
  } finally {
    release();
  }
  expect((await late).ok()).toBe(true);
  await expect(ruleName).toHaveValue('新项目草稿');
  await expect(save).toBeEnabled();
  await expect(page.getByRole('status', { name: '规则保存结果' })).toHaveCount(0);
  await shot('new-project');
  expect(calls).toEqual(['短时繁忙', '短时繁忙', '回执丢失', '回执延迟']);
  expect((await list(a)).list.map((r: { name: string }) => r.name)).toEqual(['回执延迟', '回执丢失', '短时繁忙']);
  expect((await list(b)).total).toBe(0);
  expect(errors).toEqual([]);
});
