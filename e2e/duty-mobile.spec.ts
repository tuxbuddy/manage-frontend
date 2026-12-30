// A fresh local control plane and real sessions only. Do not intercept requests.
import { expect, test, type Page } from '@playwright/test';

const origin = process.env.E2E_SERVICE_URL || `http://127.0.0.1:${process.env.E2E_SERVICE_PORT || '18080'}`;
const endpoint = (path: string) => `${origin}/api/v1/${path}`;

test('小屏值班能完整确认静默范围，菜单保留项目和权限', async ({ browser, page, request }, info) => {
  test.skip(process.env.E2E_DUTY !== '1', '需要本地隔离环境');
  test.setTimeout(240_000);
  expect(['127.0.0.1', 'localhost']).toContain(new URL(origin).hostname);
  const adminPassword = process.env.ADMIN_INITIAL_PASSWORD || 'e2e-admin-pass';
  const suffix = Date.now().toString(36);
  const name = `reader-${suffix}`;
  const pass = `Local-${suffix}-A7#${Math.random().toString(36).slice(2)}`;
  const failures: string[] = [];
  const login = await request.post(endpoint('auth/login'), { data: { username: 'admin', password: adminPassword } });
  const headers = { Authorization: `Bearer ${(await login.json()).data.token}` };
  async function create(path: string, data: object) {
    const response = await request.post(endpoint(path), { data, headers });
    expect(response.ok()).toBe(true);
    const body = await response.json();
    expect(body.code).toBe(0);
    return body.data;
  }
  const project = (await create('projects', { name: `订单服务-${suffix}` })).project.id;
  const reader = (await create('users', { username: name, display_name: '项目成员', password: pass })).user;
  await create(`projects/${project}/members`, { user_id: reader.id, role: 'member' });

  async function enter(tab: Page, username: string, password: string) {
    tab.on('pageerror', e => failures.push(e.name));
    const response = await tab.request.post(endpoint('auth/login'), { data: { username, password } });
    expect(response.ok()).toBeTruthy();
    if (process.env.E2E_COOKIE === '1') {
      const cookies = await tab.context().cookies(origin);
      expect(cookies.some(c => c.httpOnly) && cookies.some(c => c.name === 'csrf_token')).toBeTruthy();
    } else {
      const { token, user } = (await response.json()).data;
      await tab.addInitScript(credentials => {
        localStorage.setItem('manage_token', credentials.token);
        localStorage.setItem('manage_user', JSON.stringify(credentials.user));
      }, { token, user });
    }
    await tab.setViewportSize({ width: 320, height: 844 });
    await tab.goto(`${origin}/#/manage/alerts?project_id=${project}`);
    await tab.getByRole('tab', { name: '值班策略' }).click();
    await expect(tab.getByTestId('duty-settings')).toBeVisible();
  }
  await enter(page, 'admin', adminPassword);
  const duty = page.getByTestId('duty-settings');
  await duty.getByRole('button', { name: '新增维护期' }).click();
  await duty.getByLabel('维护原因').fill('升级计划');
  const submit = duty.getByRole('button', { name: '创建静默' });
  await expect(submit).toBeDisabled();
  const confirm = duty.getByText('确认对本项目全部告警静默');
  await expect(confirm).toBeVisible();
  async function fits(width: number) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => duty.evaluate(el => {
      const row = el.getBoundingClientRect();
      const items = el.querySelectorAll('form, .el-checkbox__label, .el-input-number, .el-date-editor, button');
      return row.width >= window.innerWidth - 48 && el.scrollWidth <= el.clientWidth + 1
        && Array.from(items).every(item => {
          const box = item.getBoundingClientRect();
          const parent = item.closest('form')?.getBoundingClientRect() || row;
          return !box.width || (box.left >= parent.left - 1 && box.right <= parent.right + 1
            && item.scrollWidth <= item.clientWidth + 1);
        });
    })).toBe(true);
    const active = page.getByRole('tab', { name: '值班策略' });
    await expect(active).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => active.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const frame = el.closest('.el-tabs__nav-scroll')!.getBoundingClientRect();
      return rect.left >= frame.left - 1 && rect.right <= frame.right + 1;
    })).toBe(true);
  }
  await fits(320);
  await confirm.click();
  await expect(submit).toBeEnabled();
  // A prior all-project confirmation must not survive scope changes.
  const kind = duty.getByPlaceholder('全部指标和事件');
  await kind.fill('cpu_usage');
  await expect(confirm).toHaveCount(0);
  await expect(submit).toBeEnabled();
  await kind.fill('   ');
  await expect(confirm).toBeVisible();
  await expect(submit).toBeDisabled();
  await confirm.click();
  await expect(submit).toBeEnabled();
  await duty.getByLabel('维护原因').fill('升级计划变更');
  await expect(submit).toBeDisabled();
  await duty.getByLabel('维护原因').fill('升级计划');
  await expect(submit).toBeDisabled();
  await confirm.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('mobile-mute.png'), animations: 'disabled' });
  await fits(390);
  await page.setViewportSize({ width: 1360, height: 900 });
  await expect(page.locator('.console-sidebar')).toBeVisible();
  await fits(320);

  const trigger = page.getByTestId('open-navigation');
  const menu = page.getByRole('dialog', { name: '控制台导航' });
  await trigger.focus();
  await trigger.press('Enter');
  await expect(menu).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(menu.getByText('告警中心', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('mobile-nav.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(duty.getByLabel('维护原因')).toHaveValue('升级计划');
  await trigger.click();
  await expect(menu).toBeVisible();
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(menu).toBeHidden();
  await expect(trigger).toHaveCount(0);
  await expect(page.locator('.console-sidebar')).toBeVisible();
  await fits(360);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(submit).toBeDisabled();
  await confirm.click();
  const posted = page.waitForResponse(r => r.url().endsWith(`/projects/${project}/alert-silences`)
    && r.request().method() === 'POST');
  await submit.click();
  const response = await posted;
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON()).toMatchObject({ confirm_all: true, reason: '升级计划' });
  await expect(duty.locator('article')).toContainText('升级计划');
  await expect(duty.locator('article')).toContainText('全部指标');
  await trigger.click();
  await menu.getByRole('menuitem', { name: '工作台', exact: true }).click();
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/manage/workbench[?]project_id=${project}(?:&|$)`));

  const member = await browser.newPage();
  await enter(member, name, pass);
  const settings = member.getByTestId('duty-settings');
  await expect(settings).toContainText('当前账号可以查看策略');
  await expect(settings.getByRole('button', { name: '新增维护期' })).toHaveCount(0);
  await expect(settings.getByTestId('event-watch')).toHaveCount(0);
  await member.getByTestId('open-navigation').click();
  const dialog = member.getByRole('dialog', { name: '控制台导航' });
  await expect(dialog).toBeVisible();
  await dialog.getByText('系统管理', { exact: true }).click();
  await expect(dialog.getByText('组织架构', { exact: true })).toBeVisible();
  await expect(dialog.getByText('用户管理', { exact: true })).toHaveCount(0);
  await member.close();
  expect(failures).toEqual([]);
});
