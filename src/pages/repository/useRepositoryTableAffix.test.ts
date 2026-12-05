import { mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { repositoryTableVisibility, useRepositoryTableAffix } from './useRepositoryTableAffix';

describe('repository native table affix boundaries', () => {
  const viewport = { top: 56, bottom: 900 };

  it('enables a horizontal scrollbar for a long table within the product scroll container', () => {
    expect(repositoryTableVisibility({ top: 450, bottom: 1700, width: 1100 }, viewport, 48, 1100, 1662)).toEqual({
      visible: true,
      horizontalOverflow: true,
    });
    expect(
      repositoryTableVisibility({ top: -300, bottom: 950, width: 1100 }, viewport, 48, 1100, 1662).horizontalOverflow,
    ).toBe(true);
  });

  it('hides affixes before and after the table and avoids a scrollbar without overflow', () => {
    expect(repositoryTableVisibility({ top: 920, bottom: 1700, width: 1100 }, viewport, 48, 1100, 1662).visible).toBe(
      false,
    );
    expect(repositoryTableVisibility({ top: -900, bottom: 56, width: 1100 }, viewport, 48, 1100, 1662).visible).toBe(
      false,
    );
    expect(repositoryTableVisibility({ top: 450, bottom: 700, width: 1100 }, viewport, 48, 1100, 1100)).toEqual({
      visible: true,
      horizontalOverflow: false,
    });
    expect(repositoryTableVisibility({ top: 450, bottom: 700, width: 0 }, viewport, 48, 0, 0).visible).toBe(false);
  });

  it('places both native affixes above fixed body cells without covering product overlays', () => {
    const host = document.createElement('div');
    host.innerHTML = '<div class="t-table__content"><table><thead></thead></table></div>';
    const content = host.querySelector<HTMLElement>('.t-table__content')!;
    Object.defineProperty(host, 'clientWidth', { value: 1100 });
    Object.defineProperties(content, { clientWidth: { value: 1100 }, scrollWidth: { value: 1662 } });
    vi.spyOn(content, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 1700, width: 1100 } as DOMRect);
    vi.spyOn(content.querySelector('thead')!, 'getBoundingClientRect').mockReturnValue({ height: 48 } as DOMRect);
    let measure: FrameRequestCallback | undefined;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      measure = callback;
      return 1;
    });
    let affixes: ReturnType<typeof useRepositoryTableAffix> | undefined;
    const wrapper = mount(
      defineComponent({
        /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
        setup() {
          affixes = useRepositoryTableAffix(ref(host));
          return () => h('div');
        },
      }),
    );
    try {
      measure!(0);
      expect(affixes!.headerAffixedTop.value).toMatchObject({ offsetTop: 0, zIndex: 60 });
      expect(affixes!.horizontalScrollAffixedBottom.value).toMatchObject({ offsetBottom: 0, zIndex: 60 });
    } finally {
      wrapper.unmount();
      vi.restoreAllMocks();
    }
  });
});
