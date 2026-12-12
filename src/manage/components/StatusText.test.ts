import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';

import StatusText from './StatusText.vue';

// StatusText：Agent 状态着色文本（manage 控制台通用小组件）。
// 组件是纯 props 驱动，挂载断言覆盖状态映射与兜底渲染。
// 注意：模板根节点带注释，组件渲染为 fragment，需用 find() 定位到 span。
function mountStatus(status: number) {
  const wrapper = mount(StatusText, { props: { status } });
  return wrapper.find('span.manage-status-text');
}

describe('StatusText.vue', () => {
  it('renders status text and brand color for the initializing status (1)', () => {
    const span = mountStatus(1);
    expect(span.text()).toBe('初始化');
    // jsdom 会把 hex 色值序列化为 rgb()
    expect(span.attributes('style')).toContain('rgb(0, 82, 217)');
  });

  it('renders online (2) and offline (3) statuses', () => {
    expect(mountStatus(2).text()).toBe('在线');
    const offline = mountStatus(3);
    expect(offline.text()).toBe('离线');
    expect(offline.attributes('style')).toContain('rgb(213, 73, 65)');
  });

  it('falls back to "-" with inherit color for unknown status', () => {
    const span = mountStatus(99);
    expect(span.text()).toBe('-');
    expect(span.attributes('style')).toContain('inherit');
  });
});
