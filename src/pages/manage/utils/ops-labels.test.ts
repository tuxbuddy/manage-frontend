import { describe, expect, it } from 'vitest';
import {
  ACTION_LABEL,
  actionLabel,
  auditActionLabel,
  deniedByPolicyLabel,
  failureReason,
  moduleStatusLabel,
  nicStateLabel,
  pciDeviceClassLabel,
  pluginResultLabel,
  statusLabel,
  summaryLabel,
} from './ops-labels';

describe('actionLabel', () => {
  it('已知动作展示中文名与 code', () => {
    expect(actionLabel('restart')).toBe('重启（restart）');
    expect(actionLabel('config_fetch')).toBe('配置回取（config_fetch）');
    expect(actionLabel('plugin_action')).toBe('插件操作（plugin_action）');
  });

  it('未知动作原样展示', () => {
    expect(actionLabel('brand_new')).toBe('brand_new');
  });

  it('空值展示占位符', () => {
    expect(actionLabel('')).toBe('-');
    expect(actionLabel(undefined)).toBe('-');
    expect(actionLabel(null)).toBe('-');
  });
});

describe('auditActionLabel（审计动作类型）', () => {
  it('写操作/浏览翻成中文', () => {
    expect(auditActionLabel('write')).toBe('写操作');
    expect(auditActionLabel('browse')).toBe('浏览');
  });

  it('未知动作原样返回，空值展示占位符', () => {
    expect(auditActionLabel('brand_new')).toBe('brand_new');
    expect(auditActionLabel('')).toBe('-');
  });
});

describe('nicStateLabel（网卡链路状态）', () => {
  it('up/down 翻成中文', () => {
    expect(nicStateLabel('up')).toBe('已连接');
    expect(nicStateLabel('down')).toBe('已断开');
    expect(nicStateLabel('unknown')).toBe('未知');
  });

  it('空值展示占位符，未知值原样返回', () => {
    expect(nicStateLabel('')).toBe('-');
    expect(nicStateLabel(undefined)).toBe('-');
    expect(nicStateLabel('testing')).toBe('testing');
  });
});

describe('moduleStatusLabel（内核模块状态）', () => {
  it('installed 翻成中文', () => {
    expect(moduleStatusLabel('installed')).toBe('已安装');
    expect(moduleStatusLabel('builtin')).toBe('内置模块');
  });

  it('空值展示占位符', () => {
    expect(moduleStatusLabel('')).toBe('-');
    expect(moduleStatusLabel(null)).toBe('-');
  });
});

describe('pciDeviceClassLabel（PCI 设备类别）', () => {
  it('常见类别给中文并保留原文', () => {
    expect(pciDeviceClassLabel('Bridge')).toBe('网桥（Bridge）');
    expect(pciDeviceClassLabel('Ethernet controller')).toBe('以太网卡（Ethernet controller）');
  });

  it('未知类别原样返回，空值展示占位符', () => {
    expect(pciDeviceClassLabel('Something else')).toBe('Something else');
    expect(pciDeviceClassLabel('')).toBe('-');
  });
});

describe('pluginResultLabel（插件最近运行结果）', () => {
  it('节点侧英文结果翻成中文', () => {
    expect(pluginResultLabel('exit status 1')).toBe('退出码 1');
    expect(pluginResultLabel('exited normally')).toBe('正常退出');
    expect(pluginResultLabel('killed')).toBe('进程被终止');
  });

  it('认不出来的原文照旧展示，空值展示占位符', () => {
    expect(pluginResultLabel('plugin crashed unexpectedly')).toBe('plugin crashed unexpectedly');
    expect(pluginResultLabel('')).toBe('-');
    expect(pluginResultLabel(undefined)).toBe('-');
  });
});

describe('summaryLabel', () => {
  it('把英文摘要换成中文计数', () => {
    expect(summaryLabel('restart to 2 agents')).toBe('重启 → 2 台主机');
    expect(summaryLabel('config_fetch to 1 agents')).toBe('配置回取 → 1 台主机');
    expect(summaryLabel('plugin_action to 3 agents')).toBe('插件操作 → 3 台主机');
  });

  it('单数 agent 也能解析', () => {
    expect(summaryLabel('restart to 1 agent')).toBe('重启 → 1 台主机');
  });

  it('未知动作保留原始 code', () => {
    expect(summaryLabel('mystery to 4 agents')).toBe('mystery → 4 台主机');
  });

  it('不符合模式的摘要原样返回', () => {
    expect(summaryLabel('自定义摘要')).toBe('自定义摘要');
    expect(summaryLabel('restart to two agents')).toBe('restart to two agents');
  });

  it('空值展示占位符', () => {
    expect(summaryLabel('')).toBe('-');
    expect(summaryLabel(undefined)).toBe('-');
  });

  it('覆盖全部已知动作', () => {
    Object.keys(ACTION_LABEL).forEach((code) => {
      expect(summaryLabel(code + ' to 2 agents')).toContain('→ 2 台主机');
    });
  });
});

describe('statusLabel', () => {
  it('覆盖 target 的 sent / timeout / canceled', () => {
    expect(statusLabel('sent')).toBe('已下发');
    expect(statusLabel('timeout')).toBe('超时');
    expect(statusLabel('canceled')).toBe('已取消');
    expect(statusLabel('failed')).toBe('失败');
  });

  it('未知状态原样返回，空值占位', () => {
    expect(statusLabel('weird')).toBe('weird');
    expect(statusLabel('')).toBe('-');
    expect(statusLabel(undefined)).toBe('-');
  });
});

describe('failureReason', () => {
  it('开关类原因翻成中文并指出开关名', () => {
    expect(failureReason('restart is disabled by control_plane.allow_restart'))
      .toBe('重启被节点开关禁用（control_plane.allow_restart=false）');
    expect(failureReason('plugin_action is disabled by control_plane.allow_plugin_management'))
      .toBe('插件操作被节点开关禁用（control_plane.allow_plugin_management=false）');
  });

  it('缺参数的已知原因给出可操作提示', () => {
    expect(failureReason('config_fetch requires paths')).toContain('任务缺少 paths');
    expect(failureReason('plugin_action requires plugin')).toContain('缺少插件名');
  });

  it('命令侧超时原因翻成中文', () => {
    expect(failureReason('timed out waiting for an agent to pick up the command')).toContain('等待超时');
    expect(failureReason('execution timed out (agent did not report a result)')).toContain('执行超时');
  });

  it('中文原因原样返回', () => {
    const zh = 'agent 未在超时内领取任务（可能离线，或未开启 control_plane.enable_ops）';
    expect(failureReason(zh)).toBe(zh);
  });

  it('未知英文原因原样返回，不隐藏信息', () => {
    expect(failureReason('something odd happened')).toBe('something odd happened');
  });

  it('空值返回空串', () => {
    expect(failureReason('')).toBe('');
    expect(failureReason(undefined)).toBe('');
  });
});

describe('deniedByPolicyLabel（manage-agent#29 拒绝执行回执）', () => {
  const HOST_DENIED =
    'DENIED_BY_HOST_WHITELIST: command contains shell metacharacters, which are never allowed in the privileged plane: out=$(ausearch';

  it('特权面白名单拒绝给出中文结论并保留原文细节', () => {
    const label = deniedByPolicyLabel(HOST_DENIED);
    expect(label).toContain('节点特权执行面白名单拒绝执行');
    expect(label).toContain('shell metacharacters');
    expect(label).toContain('命令没有执行');
  });

  it('本地策略拒绝同样本地化', () => {
    expect(deniedByPolicyLabel('DENIED_BY_LOCAL_POLICY: df is disabled'))
      .toContain('节点本地策略拒绝执行');
  });

  it('缺详情时仍给出可读文案', () => {
    expect(deniedByPolicyLabel('DENIED_BY_LOCAL_POLICY:')).toContain('未给出原因');
  });

  it('非拒绝形态返回空串，交给调用方原样展示', () => {
    expect(deniedByPolicyLabel('something odd happened')).toBe('');
    expect(deniedByPolicyLabel('')).toBe('');
    expect(deniedByPolicyLabel(undefined)).toBe('');
  });

  it('failureReason 走同一条本地化路径', () => {
    expect(failureReason(HOST_DENIED)).toBe(deniedByPolicyLabel(HOST_DENIED));
  });

  it('状态标签覆盖 unknown / denied 两个新增取值', () => {
    expect(statusLabel('unknown')).toBe('结果未知');
    expect(statusLabel('denied')).toBe('被节点拒绝');
  });
});
