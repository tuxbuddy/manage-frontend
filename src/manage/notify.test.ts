// 全局错误提示：英文错误中文化、中文原因透传、未知英文带兜底动作、1.5s 内同文案去重。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const errorMock = vi.hoisted(() => vi.fn());
vi.mock('element-plus', () => ({ ElMessage: { error: errorMock } }));

import { notifyError, resolveErrorMessage } from './notify';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-15T10:00:00Z'));
  errorMock.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('resolveErrorMessage', () => {
  it('兼容旧服务的 msg 和非标准异常', () => {
    expect(resolveErrorMessage({ msg: '没有权限' })).toBe('没有权限');
    expect(resolveErrorMessage(null, '重试')).toBe('重试');
    expect(resolveErrorMessage({ msg: 'constructor' })).toBe('操作失败：constructor');
  });

  it('常见后端英文错误映射为中文', () => {
    expect(resolveErrorMessage(new Error('repository not found'), '加载失败')).toBe('仓库不存在或已被删除');
    expect(resolveErrorMessage(new Error('agent not found'), '加载失败')).toBe('主机不存在或已被删除');
    expect(resolveErrorMessage(new Error('missing bearer token'), '加载失败')).toBe('登录已失效，请重新登录');
  });

  it('页面自定义映射优先于全局映射', () => {
    expect(resolveErrorMessage(new Error('not found'), '加载失败', { 'not found': '节点已离线' })).toBe('节点已离线');
  });

  it('后端中文原因原样保留', () => {
    expect(resolveErrorMessage(new Error('同步任务正在进行中'), '操作失败')).toBe('同步任务正在进行中');
  });

  it('未知英文错误附带页面兜底动作', () => {
    expect(resolveErrorMessage(new Error('unexpected state'), '保存失败')).toBe('保存失败：unexpected state');
    expect(resolveErrorMessage(null, '保存失败')).toBe('保存失败');
  });
});

describe('notifyError', () => {
  it('1.5 秒内相同提示只弹一次，窗口过后恢复提示', () => {
    notifyError(new Error('repository not found'), '加载失败');
    notifyError(new Error('repository not found'), '加载失败');
    expect(errorMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1600);
    notifyError(new Error('repository not found'), '加载失败');
    expect(errorMock).toHaveBeenCalledTimes(2);
  });

  it('拦截器已提示过（notified）时不再重复弹', () => {
    const err = Object.assign(new Error('internal server error'), { notified: true });
    notifyError(err, '保存失败');
    expect(errorMock).not.toHaveBeenCalled();
  });
});
