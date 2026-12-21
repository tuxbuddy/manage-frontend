import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import Progress from './progress.vue';

const wrappers: ReturnType<typeof mount>[] = [];

function mountProgress(output: string) {
  const wrapper = mount(Progress, {
    props: { output, visible: true },
    attachTo: document.body,
    global: {
      stubs: { 't-tag': true, 't-icon': true },
      directives: { loading: {} },
    },
  });
  wrappers.push(wrapper);
  return wrapper;
}

describe('monitor agent progress component', () => {
  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  });

  it('keeps shadow DOM isolated across multiple instances', async () => {
    const first = mountProgress('first-content');
    const second = mountProgress('second-content');
    await nextTick();

    const firstEl = first.find('.monitorMarkDownText').element as HTMLElement;
    const secondEl = second.find('.monitorMarkDownText').element as HTMLElement;
    expect(firstEl.shadowRoot?.innerHTML).toContain('first-content');
    expect(secondEl.shadowRoot?.innerHTML).toContain('second-content');
    expect(document.querySelectorAll('#markDownText')).toHaveLength(0);

    await first.setProps({ output: 'updated-first' });
    await nextTick();
    expect(firstEl.shadowRoot?.innerHTML).toContain('updated-first');
    expect(secondEl.shadowRoot?.innerHTML).toContain('second-content');
  });
});
