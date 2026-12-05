import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const readComponent = (relativePath: string) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');

describe('monitor agent event listener cleanup', () => {
  it('removes the window resize listener when the drawer unmounts', () => {
    const source = readComponent('./index.vue');

    expect(source).toContain("onBeforeUnmount(() => window.removeEventListener('resize', resizeHandler))");
  });

  it('uses a Vue-managed scroll listener for the chart container', () => {
    const source = readComponent('./components/chart.vue');

    expect(source).toContain('@scroll="handleContainerScroll"');
    expect(source).not.toContain("addEventListener('scroll', handleIsBottom)");
  });
});
