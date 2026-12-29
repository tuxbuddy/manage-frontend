import { mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import { describe, expect, it } from 'vitest';
import { provideChatDrafts, useChatDraft } from './chatDraft';

describe('AI text drafts', () => {
  it('restores only the current project while staying in the same page and account', async () => {
    const project = ref(1);
    const path = ref('/manage/ai');
    const user = ref(9);
    const ready = ref(true);
    const projects = ref([1, 2]);
    const sender = defineComponent({
      setup() {
        const draft = useChatDraft(() => project.value);
        return () => h('input', {
          value: draft.value,
          onInput: (e: Event) => { draft.value = (e.target as HTMLInputElement).value; },
        });
      },
    });
    const wrapper = mount(defineComponent({
      setup() {
        provideChatDrafts(() => path.value, () => user.value, ready, () => projects.value);
        return () => h(sender, { key: project.value });
      },
    }));
    const input = () => wrapper.get('input');
    await input().setValue('对象一');
    project.value = 2;
    await wrapper.vm.$nextTick();
    expect(input().element.value).toBe('');
    await input().setValue('对象二');
    project.value = 1;
    await wrapper.vm.$nextTick();
    expect(input().element.value).toBe('对象一');
    projects.value = [1];
    project.value = 2;
    await wrapper.vm.$nextTick();
    expect(input().element.value).toBe('');
    project.value = 1;
    await wrapper.vm.$nextTick();
    expect(input().element.value).toBe('对象一');
    user.value = 20;
    await wrapper.vm.$nextTick();
    expect(input().element.value).toBe('');
    await input().setValue('退出');
    ready.value = false;
    await wrapper.vm.$nextTick();
    expect(input().element.value).toBe('');
    ready.value = true;
    await input().setValue('离开');
    path.value = '/manage/alerts';
    await wrapper.vm.$nextTick();
    expect(input().element.value).toBe('');
    wrapper.unmount();
  });
});
