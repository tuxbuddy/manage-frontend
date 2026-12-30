import { expect, test } from '@playwright/test';

test('值班策略在窄屏完整显示本副本巡检时间、耗时和结果', async ({ request, page }) => {
  test.skip(process.env.E2E_DUTY !== '1', '仅限隔离的本地服务');
  test.setTimeout(300_000);
  const origin = process.env.E2E_SERVICE_URL || `http://127.0.0.1:${process.env.E2E_SERVICE_PORT || '18080'}`;
  expect(origin).toMatch(/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/);
  const api = `${origin}/api/v1`;
  const login = await page.request.post(`${api}/auth/login`, {
    data: { username: 'admin', password: process.env.ADMIN_INITIAL_PASSWORD || 'e2e-admin-pass' },
  });
  expect(login.ok()).toBeTruthy();
  const { token, user } = (await login.json()).data;
  if (process.env.E2E_COOKIE === '1') {
    expect((await page.context().cookies(origin)).some(c => c.httpOnly)).toBeTruthy();
  } else {
    await page.addInitScript((credentials) => {
      localStorage.setItem('manage_token', credentials.token);
      localStorage.setItem('manage_user', JSON.stringify(credentials.user));
    }, { token, user });
  }
  const headers = { Authorization: `Bearer ${token}` };
  const response = await request.post(`${api}/projects`, { data: { name: `rollup-${Date.now()}` }, headers });
  expect(response.ok()).toBeTruthy();
  const pid = (await response.json()).data.project.id;
  // Require the real timer to finish. A placeholder cannot expose time overflow.
  await expect.poll(async () => {
    const status = await request.get(`${api}/projects/${pid}/telemetry-status`, { headers });
    expect(status.ok()).toBeTruthy();
    return (await status.json()).data.rollup_worker?.last?.outcome;
  }, { timeout: 140_000, intervals: [500, 2_000, 4_000] }).toBe('completed');
  await page.goto(`/#/manage/alerts?project_id=${pid}`);
  await page.getByRole('tab', { name: '值班策略', exact: true }).click();
  const worker = page.getByTestId('rollup-worker');
  const row = worker.getByTestId('rollup-last');
  await expect(row).toContainText('最近一次巡检完成');
  await expect(row.locator('time')).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  await expect(row).toContainText(/\d+ ms/);
  for (const width of [1360, 390, 320]) {
    await page.setViewportSize({ width, height: 980 });
    await worker.scrollIntoViewIfNeeded();
    const excess = await worker.evaluate(async (panel) => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = panel.getBoundingClientRect();
      const parts = [panel, ...panel.querySelectorAll('p, time, strong, .counts > span, .heading')];
      return Math.max(-rect.left, rect.right - window.innerWidth, ...parts.map(el => el.scrollWidth - el.clientWidth));
    });
    expect(excess, `巡检区在宽度 ${width} px 时溢出`).toBeLessThanOrEqual(1);
  }
});
