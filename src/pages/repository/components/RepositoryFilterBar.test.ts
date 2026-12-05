import { defineComponent, nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import { Button, Form, FormItem, Input, InputAdornment } from 'tdesign-vue-next';
import { describe, expect, it, vi } from 'vitest';
import SearchBox from '@/components/table-list/components/search-box.vue';
import RepositoryFilterBar from './RepositoryFilterBar.vue';

vi.mock('@/store/modules/setting', () => ({
  getSettingStore: () => ({ isSidebarCompact: false }),
}));

const components = {
  TButton: Button,
  TForm: Form,
  TFormItem: FormItem,
  TInput: Input,
  TInputAdornment: InputAdornment,
};

const Harness = defineComponent({
  components: { RepositoryFilterBar },
  /** data：初始化组件需要的响应式数据。 */
  data: () => ({ submits: 0, resets: 0, keyword: '' }),
  template: `
    <repository-filter-bar @submit="submits += 1" @reset="resets += 1">
      <t-form layout="inline" :label-width="0" :prevent-submit-default="true" @submit="submits += 1">
        <t-form-item name="keyword">
          <t-input-adornment prepend="关键字：">
            <t-input v-model="keyword" />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="created_at_range" class="filter-wide"><span>创建时间</span></t-form-item>
        <button type="submit" hidden aria-hidden="true" tabindex="-1" />
      </t-form>
    </repository-filter-bar>`,
});

/** mountHarness：为当前契约测试准备数据或验证结果，保留原有断言。 */
function mountHarness() {
  return mount(Harness, { global: { components } });
}

describe('repository filter bar', () => {
  it('reuses the product SearchBox and leaves every named filter visible', async () => {
    const wrapper = mountHarness();
    await nextTick();
    expect(wrapper.getComponent(SearchBox).props()).toMatchObject({ showSearch: false, autoShowMore: false });
    expect(wrapper.find('.collapsed').exists()).toBe(false);
    expect(wrapper.findAll('.t-form__item')).toHaveLength(2);
    expect(wrapper.get('.filter-wide').text()).toBe('创建时间');
    wrapper.unmount();
  });

  it('submits and clears exactly once from the shared action buttons', async () => {
    const wrapper = mountHarness();
    const buttons = wrapper.findAll('.repository-filter-actions button');
    expect(buttons.map((button) => button.text())).toEqual(['查询', '清空']);
    expect(buttons.map((button) => button.attributes('type'))).toEqual(['button', 'button']);
    await buttons[0].trigger('click');
    await buttons[1].trigger('click');
    expect(wrapper.vm.submits).toBe(1);
    expect(wrapper.vm.resets).toBe(1);
    wrapper.unmount();
  });

  it('preserves real TDesign form submit handling without .prevent on its custom payload', async () => {
    const wrapper = mountHarness();
    const event = new Event('submit', { bubbles: true, cancelable: true });
    wrapper.get('form').element.dispatchEvent(event);
    await vi.waitFor(() => expect(wrapper.vm.submits).toBe(1));
    expect(event.defaultPrevented).toBe(true);
    expect(wrapper.get('button[type="submit"]').attributes('hidden')).toBeDefined();
    wrapper.unmount();
  });

  it('disables reset while a query is loading and forwards the loading state to query', async () => {
    const wrapper = mount(RepositoryFilterBar, {
      props: { loading: true },
      slots: { default: '<div class="t-form__item">查询条件</div>' },
      global: { components },
    });
    const buttons = wrapper.findAllComponents(Button);
    expect(buttons[0].props('loading')).toBe(true);
    expect(buttons[1].props('disabled')).toBe(true);
    await buttons[1].trigger('click');
    expect(wrapper.emitted('reset')).toBeUndefined();
    wrapper.unmount();
  });
});
