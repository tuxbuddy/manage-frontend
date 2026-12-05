import { defineComponent } from 'vue';
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import RepositoryColumnSettings from './RepositoryColumnSettings.vue';

const Dialog = defineComponent({
  props: ['visible'],
  emits: ['confirm', 'update:visible'],
  template:
    '<div v-if="visible"><slot /><button data-action="apply" @click="$emit(\'confirm\')">应用</button>' +
    '<button data-action="cancel" @click="$emit(\'update:visible\', false)">取消</button></div>',
});
const CheckboxGroup = defineComponent({
  props: ['value', 'options'],
  emits: ['change'],
  template: '<div />',
});

/** mountSettings：为当前契约测试准备数据或验证结果，保留原有断言。 */
function mountSettings() {
  return mount(RepositoryColumnSettings, {
    props: {
      modelValue: ['name', 'summary', 'op'],
      defaults: ['name', 'summary', 'op'],
      fullFields: ['name', 'system', 'version', 'op'],
      options: [
        { value: 'name', label: '名称', required: true },
        { value: 'summary', label: '系统/版本', conflicts: ['system', 'version'] },
        { value: 'system', label: '系统', conflicts: ['summary'] },
        { value: 'version', label: '版本', conflicts: ['summary'] },
        { value: 'op', label: '操作', required: true },
      ],
    },
    global: {
      stubs: {
        TTooltip: { template: '<span><slot /></span>' },
        TButton: { template: '<button><slot /></button>' },
        TDialog: Dialog,
        TCheckboxGroup: CheckboxGroup,
        SettingIcon: true,
      },
    },
  });
}

describe('repository column settings', () => {
  it('keeps changes in a draft until apply and preserves mandatory columns', async () => {
    const wrapper = mountSettings();
    await wrapper.get('[aria-label="显示列"]').trigger('click');
    wrapper.getComponent(CheckboxGroup).vm.$emit('change', ['system']);
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    await wrapper.get('[data-action="apply"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')).toEqual([[['name', 'system', 'op']]]);
  });

  it('does not apply cancelled selections and reopens from the current model', async () => {
    const wrapper = mountSettings();
    await wrapper.get('[aria-label="显示列"]').trigger('click');
    wrapper.getComponent(CheckboxGroup).vm.$emit('change', ['system']);
    await wrapper.get('[data-action="cancel"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    await wrapper.get('[aria-label="显示列"]').trigger('click');
    expect(wrapper.getComponent(CheckboxGroup).props('value')).toEqual(['name', 'summary', 'op']);
  });

  it('offers all original fields and restores the compact defaults', async () => {
    const wrapper = mountSettings();
    await wrapper.get('[aria-label="显示列"]').trigger('click');
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '全部字段')!
      .trigger('click');
    expect(wrapper.getComponent(CheckboxGroup).props('value')).toEqual(['name', 'system', 'version', 'op']);
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '恢复默认')!
      .trigger('click');
    expect(wrapper.getComponent(CheckboxGroup).props('value')).toEqual(['name', 'summary', 'op']);
  });
});
