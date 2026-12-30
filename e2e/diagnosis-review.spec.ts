import { expect, test } from '@playwright/test';

const base = process.env.E2E_SERVICE_URL || `http://127.0.0.1:${process.env.E2E_SERVICE_PORT || '18080'}`;
const tool = 'manage_get_diagnosis_session';

[320, 390, 1360].forEach((width) => {
  test(`诊断冲突不作为成功建议，${width}px 可回看、关闭并恢复键盘焦点`, async ({ page }) => {
    expect(['127.0.0.1', 'localhost']).toContain(new URL(base).hostname);
    await page.setViewportSize({ width, height: 845 });
    const response = await page.request.post(`${base}/api/v1/auth/login`, {
      data: { username: 'admin', password: process.env.ADMIN_INITIAL_PASSWORD || 'e2e-admin-pass' },
    });
    expect(response.ok()).toBeTruthy();
    if (process.env.E2E_COOKIE === '1') {
      expect((await page.context().cookies(base)).some(c => c.httpOnly)).toBe(true);
    } else {
      const { token, user } = (await response.json()).data;
      await page.addInitScript((entry) => {
        localStorage.setItem('manage_token', entry.token);
        localStorage.setItem('manage_user', JSON.stringify(entry.user));
      }, { token, user });
    }
    // A previous server stored the entire diagnostic trace in chat history.
    // Stub only AI history so the old format stays covered after upgrades.
    const raw = '时延从九十毫秒升至五毫秒（仅供审计）';
    const output = JSON.stringify({
      id: 'old', status: 'success', report: raw, trace: raw, evidence_ids: ['ev_001'],
      conclusion: { status: 'unverified', valid: false, root_cause: raw, observation_conflict: 'trend_direction' },
    });
    const messages = [
      { role: 'user', content: '请检查时延' },
      { role: 'assistant', parts: [{ type: 'tool_call', id: 'one', name: tool, arguments: {} }] },
      { role: 'tool', content: output, extra: JSON.stringify({ tool_call_id: 'one', name: tool }) },
    ];
    const failures: string[] = [];
    page.on('pageerror', e => failures.push(e.message));
    await page.route('**/api/v2/ai/**', async (route) => {
      const url = new URL(route.request().url());
      const ok = (data: object) => route.fulfill({ json: { code: 0, data } });
      if (url.pathname.endsWith('/models')) return ok({ models: [{ id: 'test', name: '测试' }] });
      if (url.pathname.endsWith('/suggested-questions')) return ok({ questions: [] });
      if (url.pathname.endsWith('/sessions')) return ok({ sessions: [{ session_id: 'review', title: '旧诊断' }] });
      if (url.pathname.endsWith('/sessions/detail')) return ok({ messages, title: '旧诊断' });
      failures.push(url.pathname);
      return route.fulfill({ status: 404 });
    });

    await page.goto('/#/manage/ai');
    const compact = width < 760;
    const history = page.getByText('历史记录', { exact: true });
    await history.click();
    if (compact) {
      await page.getByRole('button', { name: '返回对话' }).click();
      await expect(history).toBeVisible();
      await history.click();
    }
    await page.locator('.history-item').filter({ hasText: '旧诊断' }).click();
    const card = page.locator('.sse-event-row').filter({ hasText: '观测冲突' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('升降方向');
    await expect(card).not.toContainText(/重试本轮|调用成功|仅供审计/);
    await expect(card.locator('.sse-event-row__status-icon--warning')).toBeVisible();
    await expect(card.locator('.sse-event-row__status-icon--success')).toHaveCount(0);
    const title = card.locator('.sse-event__title');
    expect(await title.evaluate(el => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight))).toBeLessThan(1.6);
    const show = card.getByRole('button', { name: '查看详情', exact: true });
    await expect(show).toBeInViewport({ ratio: 0.98 });
    await show.focus();
    await show.press('Enter');
    const panel = page.getByRole('region', { name: '工具详情' });
    await expect(panel).toContainText('ev_001');
    await expect(panel).not.toContainText('仅供审计');
    const close = panel.getByRole('button', { name: '关闭' });
    await expect(close).toBeInViewport({ ratio: 0.98 });
    if (compact) {
      await expect(close).toBeFocused();
      await close.press('Escape');
      await expect(show).toBeFocused();
    } else {
      await close.click();
    }
    await expect(panel).toBeHidden();
    await expect(card).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
    expect(failures).toEqual([]);
  });
});
