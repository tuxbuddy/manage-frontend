import { shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import PaginationTable from './index.vue';

vi.mock('tdesign-vue-next', () => ({
  MessagePlugin: { error: vi.fn() },
}));

const TTableStub = {
  name: 'TTable',
  props: ['data', 'rowKey'],
  template: '<div />',
};

const rows = Array.from({ length: 22 }, (_, position) => ({ name: `row-${position}` }));

const mountTable = () =>
  shallowMount(PaginationTable, {
    props: { data: rows, columns: [] },
    global: { stubs: { TTable: TTableStub } },
  });

const displayedRowKeys = (wrapper: ReturnType<typeof mountTable>) => {
  const table = wrapper.findComponent(TTableStub);
  const rowKey = table.props('rowKey') as string;

  return table.props('data').map((row) => row[rowKey]);
};

describe('cust pagination table row keys', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps row keys unique and stable across pagination and refreshes without index fields', async () => {
    vi.useFakeTimers();
    const wrapper = mountTable();

    await vi.runAllTimersAsync();
    const firstPageKeys = displayedRowKeys(wrapper);

    wrapper.findComponent(TTableStub).vm.$emit('page-change', { current: 2, pageSize: 20 });
    await vi.runAllTimersAsync();
    const secondPageKeys = displayedRowKeys(wrapper);

    wrapper.unmount();
    const refreshedWrapper = mountTable();
    await vi.runAllTimersAsync();
    const refreshedKeys = displayedRowKeys(refreshedWrapper);
    refreshedWrapper.unmount();

    expect(firstPageKeys).toEqual(Array.from({ length: 20 }, (_, index) => index));
    expect(secondPageKeys).toEqual([20, 21]);
    expect(new Set([...firstPageKeys, ...secondPageKeys]).size).toBe(22);
    expect(refreshedKeys).toEqual(firstPageKeys);
  });
});
