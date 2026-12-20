import { mount } from '@vue/test-utils';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import CodeEditor from './index.vue';

beforeAll(() => {
  if (!('ResizeObserver' in globalThis)) {
    (globalThis as unknown as Record<string, unknown>).ResizeObserver = class {
      observe() {}

      unobserve() {}

      disconnect() {}
    };
  }
});

let wrapper: ReturnType<typeof mount> | null = null;

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
});

describe('CodeEditor（CodeMirror 6）', () => {
  it('mounts with value and shell content', async () => {
    wrapper = mount(CodeEditor, {
      props: { value: 'echo hello', readOnly: false },
      attachTo: document.body,
    });
    await nextTick();
    expect(wrapper.find('.cm-editor').exists()).toBe(true);
    expect(wrapper.find('.cm-content').text()).toContain('echo hello');
  });

  it('updateContent replaces document and highlights {variables}', async () => {
    wrapper = mount(CodeEditor, {
      props: { value: 'echo old', readOnly: false, scrollToBottom: false },
      attachTo: document.body,
    });
    await nextTick();
    (wrapper.vm as unknown as { updateContent: (v: string) => void }).updateContent('echo {host} {port}');
    await nextTick();
    expect(wrapper.find('.cm-content').text()).toContain('echo {host} {port}');
    const marks = wrapper.findAll('.cm-content span').filter((el) => {
      const style = el.attributes('style') ?? '';
      return style.includes('255, 0, 0') && style.includes('font-weight: bold');
    });
    expect(marks.map((el) => el.text())).toEqual(['host', 'port']);
  });

  it('syncs external value prop changes', async () => {
    wrapper = mount(CodeEditor, {
      props: { value: 'first', readOnly: true, scrollToBottom: false },
      attachTo: document.body,
    });
    await nextTick();
    await wrapper.setProps({ value: 'second command' });
    await nextTick();
    expect(wrapper.find('.cm-content').text()).toContain('second command');
  });
});
