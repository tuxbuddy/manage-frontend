import { mount } from '@vue/test-utils';
import { ElButton, ElInput } from 'element-plus';
import { describe, expect, it } from 'vitest';
import { validHistogramLabels } from '@/pages/manage/utils/kernel-observability';
import HistogramFilter from './HistogramFilter.vue';

function filter(value: string) {
  return mount(HistogramFilter, {
    props: { modelValue: value },
    global: { components: { ElInput, ElButton } },
  });
}

describe('直方图标签筛选', () => {
  it('显式应用，输入法确认和长按不重复发请求', async () => {
    const wrapper = filter('comm=orders');
    const input = wrapper.get('input');
    await input.trigger('keydown', { key: 'Enter', isComposing: true });
    await input.trigger('keydown', { key: 'Enter', repeat: true });
    expect(wrapper.emitted('apply')).toBeUndefined();
    await input.trigger('keydown', { key: 'Enter' });
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('apply')).toHaveLength(2);
    wrapper.unmount();
  });

  it('无效条件不允许查询，不能退成项目全量', async () => {
    const wrapper = filter('pid=42,comm');
    expect(wrapper.get('button').attributes('disabled')).toBeDefined();
    await wrapper.get('input').trigger('keydown', { key: 'Enter' });
    expect(wrapper.emitted('apply')).toBeUndefined();
    await wrapper.setProps({ modelValue: 'pid=42,comm=orders' });
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined();
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('apply')).toHaveLength(1);
    wrapper.unmount();
  });

  it('支持多个条件、等号和有意筛选空值', () => {
    ['', ' ', 'env=prod, comm = orders', 'comm=', 'arg=a=b'].forEach((value) => {
      expect(validHistogramLabels(value)).toBe(true);
    });
    ['comm', '=orders', 'comm=orders, ', 'pid=42, =bad', 'pid=42,comm', 'env=a,,pid=3'].forEach((value) => {
      expect(validHistogramLabels(value)).toBe(false);
    });
  });
});
