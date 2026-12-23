import { describe, expect, it } from 'vitest';
import {
  PENDING_TTL_MINUTES,
  actionExitCodeText,
  actionNotice,
  actionOutputPlaceholder,
  actionStatusLabel,
  isNotPickedUp,
  actionReasonShort,
  commandErrorLabel,
  canRerun,
} from './command-action';

const NOT_PICKED_UP = 'timed out waiting for an agent to pick up the command';
const CREATED_AT = 1_796_807_000;

describe('command-action', () => {
  it('结果未知时既不允许重跑，也不推断执行失败', () => {
    expect(canRerun('unknown')).toBe(false);
    expect(canRerun('running')).toBe(false);
    expect(canRerun('failed')).toBe(true);
    expect(canRerun('success')).toBe(true);
    expect(actionNotice('unknown')?.text).toContain('先到目标节点核实');
    expect(actionStatusLabel('unknown')).toBe('结果未知');
  });

  it('识别「没人领取」与普通超时', () => {
    expect(isNotPickedUp(NOT_PICKED_UP)).toBe(true);
    expect(isNotPickedUp('context deadline exceeded')).toBe(false);
    expect(isNotPickedUp(undefined)).toBe(false);
  });

  it('没人领取的 timeout 记录显示「未执行」', () => {
    expect(actionStatusLabel('timeout', NOT_PICKED_UP)).toBe('未执行');
    expect(actionStatusLabel('timeout', 'context deadline exceeded')).toBe('执行超时');
    expect(actionStatusLabel('pending')).toBe('等待执行');
    expect(actionStatusLabel('weird')).toBe('weird');
  });

  it('未开始执行时退出码显示 -', () => {
    expect(actionExitCodeText(0, undefined)).toBe('-');
    expect(actionExitCodeText(0, CREATED_AT)).toBe('0');
    expect(actionExitCodeText(127, CREATED_AT)).toBe('127');
  });

  it('输出占位文案区分未领取与无输出', () => {
    expect(actionOutputPlaceholder('pending')).toContain('尚未执行');
    expect(actionOutputPlaceholder('timeout', NOT_PICKED_UP)).toContain('从未');
    expect(actionOutputPlaceholder('success')).toContain('暂无输出');
  });

  it('pending 说明包含已等待时长和剩余时长', () => {
    const now = (CREATED_AT + 15 * 60) * 1000;
    const notice = actionNotice('pending', '', CREATED_AT, now);
    expect(notice?.theme).toBe('info');
    expect(notice?.text).toContain('已等待 15 分钟');
    expect(notice?.text).toContain(`${PENDING_TTL_MINUTES - 15} 分钟`);
  });

  it('刚下发的 pending 记录不显示「已等待 0 分钟」', () => {
    const notice = actionNotice('pending', '', CREATED_AT, CREATED_AT * 1000);
    expect(notice?.text).toContain('刚刚下发');
  });

  it('没人领取的 timeout 说明指出不是命令跑慢了', () => {
    const notice = actionNotice('timeout', NOT_PICKED_UP);
    expect(notice?.theme).toBe('warning');
    expect(notice?.title).toContain('命令未执行');
    expect(notice?.text).toContain('execute_commands');
  });

  it('failed 说明直接给出服务端错误；成功记录不提示', () => {
    expect(actionNotice('failed', 'command exited with code 1')?.text).toContain('exited with code 1');
    expect(actionNotice('success', '')).toBeNull();
  });

  it('中文收割文案同样识别为「没人领取」', () => {
    const zh = '等待超时：节点未在有效期内领取命令（节点可能离线，或未开启 control_plane.execute_commands）';
    expect(isNotPickedUp(zh)).toBe(true);
    expect(actionStatusLabel('timeout', zh)).toBe('未执行');
  });

  it('列表原因列给一句话说明', () => {
    expect(actionReasonShort('timeout', NOT_PICKED_UP)).toContain('节点未领取');
    expect(actionReasonShort('timeout', '等待超时：节点未在有效期内领取命令')).toContain('节点未领取');
    expect(actionReasonShort('failed', 'bash: x: command not found')).toBe('bash: x: command not found');
    expect(actionReasonShort('timeout', '别的错误')).toBe('别的错误');
    expect(actionReasonShort('timeout')).toBe('节点已领取但未回传结果');
    expect(actionReasonShort('pending')).toBe('等待节点领取');
  });

  it('节点侧英文失败原因翻成中文', () => {
    expect(commandErrorLabel('command exited with code 127')).toBe('命令退出码 127');
    expect(actionReasonShort('failed', 'command exited with code 127')).toBe('命令退出码 127');
  });

  it('认不出来的失败原因原样保留，空值返回空串', () => {
    expect(commandErrorLabel('bash: x: command not found')).toBe('bash: x: command not found');
    expect(commandErrorLabel('')).toBe('');
    expect(commandErrorLabel(undefined)).toBe('');
  });
  it('节点拒绝执行翻译成可行动结论，而不是当成普通失败', () => {
    const msg = 'DENIED_BY_HOST_WHITELIST: command contains shell metacharacters';
    expect(commandErrorLabel(msg)).toContain('拒绝执行');
    expect(actionReasonShort('denied', msg)).toContain('拒绝执行');
    expect(actionStatusLabel('denied', msg)).toBe('被节点拒绝');
    // 待对账终态不能显示成英文裸码。
    expect(actionStatusLabel('unknown', '执行结果未知：节点已领取但控制面未在超时内收到回传')).toBe('结果未知');
  });
});
