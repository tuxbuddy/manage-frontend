// 全局主机搜索：IP / 主机名 / MAC / 部分 IP 均可触发搜索与直达主机详情。
// r48 Element Plus 迁移后组件用 el-popover + el-input 受控组合，测试改操作真实输入框。
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GlobalSearch from './GlobalSearch.vue';

const mocks = vi.hoisted(() => ({ quickSearch: vi.fn(), push: vi.fn() }));

vi.mock('@/manage/api', () => ({ instanceApi: { quickSearch: mocks.quickSearch } }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }));

function mountSearch() {
  return mount(GlobalSearch, {
    global: {
      // teleport 内容留在 wrapper 内，便于断言下拉列表
      stubs: { teleport: true, MIcon: true },
    },
  });
}

async function emitInput(wrapper: ReturnType<typeof mountSearch>, value: string) {
  await wrapper.find('input').setValue(value);
}

async function pressEnter(wrapper: ReturnType<typeof mountSearch>) {
  await wrapper.find('input').trigger('keyup.enter');
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mocks.quickSearch.mockResolvedValue({
    list: [
      { id: 355, hostname: 'kylin-v11-host181', ip: '172.30.16.181', project_id: 1, project_name: '43集群' },
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('GlobalSearch 全局主机搜索', () => {
  it('输入主机名触发快速搜索，展示主机名/IP/部门，点击结果直达详情', async () => {
    const wrapper = mountSearch();
    await emitInput(wrapper, 'host181');
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();

    expect(mocks.quickSearch).toHaveBeenCalledWith('host181');
    expect(wrapper.text()).toContain('kylin-v11-host181');
    expect(wrapper.text()).toContain('172.30.16.181');
    expect(wrapper.text()).toContain('43集群');

    await wrapper.find('.global-search-li').trigger('click');
    expect(mocks.push).toHaveBeenCalledWith({ path: '/manage/instances/355', query: { project_id: '1' } });
  });

  it('输入部分 IP / MAC 同样触发搜索，不再被 IPv4 正则拦截', async () => {
    const wrapper = mountSearch();
    await emitInput(wrapper, '172.30.16');
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();
    await emitInput(wrapper, '34:73:79');
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();

    expect(mocks.quickSearch).toHaveBeenNthCalledWith(1, '172.30.16');
    expect(mocks.quickSearch).toHaveBeenNthCalledWith(2, '34:73:79');
  });

  it('完整 IPv4 按回车仍走原 IP 查询页（保留同 IP 多主机选择）', async () => {
    const wrapper = mountSearch();
    await emitInput(wrapper, '172.30.16.181');
    await pressEnter(wrapper);
    await flushPromises();

    expect(mocks.push).toHaveBeenCalledWith({
      path: '/manage/instances/by-ip/172.30.16.181',
      query: { project_id: undefined },
    });
  });

  it('主机名按回车且唯一命中时直接进入主机详情', async () => {
    const wrapper = mountSearch();
    await emitInput(wrapper, 'host181');
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();
    await pressEnter(wrapper);
    await flushPromises();

    expect(mocks.push).toHaveBeenCalledWith({ path: '/manage/instances/355', query: { project_id: '1' } });
  });

  it('无结果时按回车展示「未找到匹配的主机」且不重复请求', async () => {
    mocks.quickSearch.mockResolvedValue({ list: [] });
    const wrapper = mountSearch();
    await emitInput(wrapper, 'no-such-host');
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();
    expect(mocks.quickSearch).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('未找到匹配的主机');

    await pressEnter(wrapper);
    await flushPromises();
    expect(mocks.quickSearch).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('未找到匹配的主机');
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('空白关键字不发起请求', async () => {
    const wrapper = mountSearch();
    await emitInput(wrapper, '   ');
    await vi.advanceTimersByTimeAsync(500);
    expect(mocks.quickSearch).not.toHaveBeenCalled();
  });
});
