import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';

import { commandApi, opsApi } from '@/manage/api';
import { DialogPlugin } from '@/manage/confirm';
import { useHistoryCleanup } from '@/manage/useHistoryCleanup';

vi.mock('@/manage/api', () => ({
  commandApi: { cleanupActions: vi.fn() },
  opsApi: { cleanup: vi.fn() },
}));
vi.mock('@/manage/confirm', () => ({
  DialogPlugin: { confirm: vi.fn() },
}));
vi.mock('element-plus', () => ({ ElMessage: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }));

const preview = { matched: 2, deleted: 0, dry_run: true, statuses: [] };
const destroy = vi.fn();

function setup() {
  const id = ref(1);
  const refresh = vi.fn().mockResolvedValue(undefined);
  const wrapper = mount(defineComponent({
    setup: () => ({ cleanup: useHistoryCleanup(id, ref('研发部'), refresh) }),
    render: () => null,
  }));
  return { id, refresh, cleanup: wrapper.vm.cleanup, wrapper };
}

describe('历史清理', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(DialogPlugin.confirm).mockReturnValue({ destroy, hide: vi.fn() });
    vi.mocked(commandApi.cleanupActions).mockResolvedValue(preview);
    vi.mocked(opsApi.cleanup).mockResolvedValue(preview);
  });

  it.each(['command', 'ops'] as const)('丢弃跨部门返回的 %s 预览，即使随后切回原部门', async (domain) => {
    const { id, cleanup, wrapper } = setup();
    const request = cleanup(domain, 'all');
    id.value = 3;
    id.value = 1;
    await request;
    expect(DialogPlugin.confirm).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it.each(['switch', 'unmount'])('%s 后旧确认回调不能删除记录', async (event) => {
    const { id, cleanup, wrapper } = setup();
    await cleanup('command', 'failed');
    const dialog = vi.mocked(DialogPlugin.confirm).mock.calls[0][0];
    if (event === 'switch') id.value = 3;
    else wrapper.unmount();
    expect(destroy).toHaveBeenCalledOnce();
    await dialog.onConfirm?.();
    expect(commandApi.cleanupActions).toHaveBeenCalledTimes(1);
    if (event === 'switch') wrapper.unmount();
  });

  it.each([
    ['command', 'failed', ['failed', 'timeout']],
    ['command', 'all', ['success', 'failed', 'timeout']],
    ['ops', 'failed', ['failed', 'partial_success']],
    ['ops', 'all', ['success', 'partial_success', 'failed', 'canceled']],
  ] as const)('%s %s 预览与删除范围一致，重复确认只提交一次', async (domain, range, statuses) => {
    const { cleanup, refresh, wrapper } = setup();
    const api = domain === 'command' ? commandApi.cleanupActions : opsApi.cleanup;
    await cleanup(domain, range);
    await cleanup(domain, range);
    const dialog = vi.mocked(DialogPlugin.confirm).mock.calls[0][0];
    expect(dialog.body).toContain('研发部');
    expect(dialog.body).toContain('结果未知');
    await Promise.all([dialog.onConfirm?.(), dialog.onConfirm?.()]);
    expect(api).toHaveBeenCalledTimes(2);
    expect(api).toHaveBeenNthCalledWith(1, 1, { statuses, dry_run: true });
    expect(api).toHaveBeenNthCalledWith(2, 1, { statuses, dry_run: false });
    expect(refresh).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
});
