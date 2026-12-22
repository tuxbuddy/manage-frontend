import type { RouteLocationNormalized } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chatPageContext, clearPageSelection, getPageContext, pageContextLabel, publishPageSelection, recordPageContext,
} from './pageContext';

const { user, mode } = vi.hoisted(() => ({ user: vi.fn(), mode: { current: 'storage' } }));
vi.mock('./auth', () => ({
  get AUTH_MODE() { return mode.current; },
  manageSession: { user },
}));

function visit(path: string, query: Record<string, string> = {}) {
  recordPageContext({ path, name: 'Hosts', query, meta: { title: '主机列表' } } as unknown as RouteLocationNormalized);
}

describe('AI page context boundaries', () => {
  beforeEach(() => {
    mode.current = 'storage';
    user.mockReturnValue({ id: 101 });
    visit('/manage/instances', { project_id: '1', keyword: 'node', irrelevant: 'ignored' });
    publishPageSelection({ name: 'worker-3' });
    visit('/manage/ai');
  });
  afterEach(() => {
    visit('/manage/login');
    vi.useRealTimers();
  });

  it('presents and submits the same selection in the matching department', () => {
    expect(pageContextLabel(1)).toContain('worker-3');
    expect(JSON.parse(chatPageContext(1)!.pageData)).toEqual({
      path: '/manage/instances',
      query: { project_id: '1', keyword: 'node' },
      selection: { name: 'worker-3' },
    });
    clearPageSelection();
    expect(pageContextLabel(1)).toBe('');
    expect(chatPageContext(1)).toBeNull();
  });

  it('does not carry host selection across departments, even without a route project', () => {
    expect(pageContextLabel(3)).toBe('');
    expect(chatPageContext(3)).toBeNull();
    expect(chatPageContext(0)).toBeNull();
    visit('/manage/instances');
    publishPageSelection({ project_id: 1, name: 'worker-3' });
    expect(chatPageContext(3)).toBeNull();
  });

  it('keeps cookie mode context in memory only and removes legacy persisted data', () => {
    expect(sessionStorage.getItem('AI_PAGE_CONTEXT')).not.toBeNull();
    mode.current = 'cookie';
    visit('/manage/instances', { project_id: '1' });
    publishPageSelection({ name: 'in-memory' });
    expect(pageContextLabel(1)).toContain('in-memory');
    expect(sessionStorage.getItem('AI_PAGE_CONTEXT')).toBeNull();
  });

  it('drops the previous account from memory and session storage before use', () => {
    user.mockReturnValue({ id: 102 });
    expect(pageContextLabel(1)).toBe('');
    expect(getPageContext()).toBeNull();
    expect(sessionStorage.getItem('AI_PAGE_CONTEXT')).toBeNull();
    user.mockReturnValue({ id: 101 });
    expect(chatPageContext(1)).toBeNull();
  });

  it.each(['/manage/login', '/manage/sso/redirect', '/manage/sso/callback'])('clears the selection on %s', (path) => {
    visit(path);
    expect(sessionStorage.getItem('AI_PAGE_CONTEXT')).toBeNull();
    expect(chatPageContext(1)).toBeNull();
  });

  it('expires after half an hour in an open tab, including late selection notifications', () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 30 * 60_000);
    publishPageSelection({ name: 'late' });
    expect(pageContextLabel(1)).toBe('');
    expect(chatPageContext(1)).toBeNull();
  });
});
