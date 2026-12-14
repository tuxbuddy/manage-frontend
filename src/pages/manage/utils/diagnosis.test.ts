// 诊断任务辅助函数测试（issue #11）：状态口径、模板白名单校验、时长归一、
// artifact_ref 解析与 payload_json 结构化视图。
//
// 后端锚点：manage-service internal/app/diagnosis/service.go（validateTarget
// 拒绝顺序 / Templates 白名单 / View 契约）+ internal/repo/db/model/diagnosis.go
// （状态集）+ internal/app/bpfevent（artifact_ref 允许自由字符串）。
import { describe, expect, it } from 'vitest';
import type { DiagnosisTemplate } from '@/manage/api';
import {
  diagnosisApprovalRejectReason,
  diagnosisApprovalRejectText,
  diagnosisEvidenceText,
  diagnosisStatusLabel,
  diagnosisStatusTheme,
  isTerminalDiagnosisStatus,
  normalizeDiagnosisDuration,
  pickDiagnosisTemplate,
  resolveKernelArtifactRef,
  structuredPayloadRows,
  validateDiagnosisCreate,
} from './diagnosis';

// 形状对齐 GET /api/v1/diagnosis-templates 的条目（字段名是 Go 结构体字段）。
const TEMPLATES: DiagnosisTemplate[] = [
  {
    Name: 'cpu_profile',
    Description: 'On-CPU 采样并产出火焰图制品',
    RiskLevel: 'medium',
    RequiredCapability: 'ebpf.oncpu',
    DefaultDurationSec: 0,
    MaxDurationSec: 0,
    ProducesArtifact: true,
  },
  {
    Name: 'net_path',
    Description: '网络路径丢包/重传专项追踪',
    RiskLevel: 'high',
    RequiredCapability: 'ebpf.net',
    DefaultDurationSec: 30,
    MaxDurationSec: 120,
    ProducesArtifact: false,
  },
];

describe('诊断任务状态口径', () => {
  it('终态集合与后端 IsTerminal 一致', () => {
    expect(isTerminalDiagnosisStatus('succeeded')).toBe(true);
    expect(isTerminalDiagnosisStatus('failed')).toBe(true);
    expect(isTerminalDiagnosisStatus('canceled')).toBe(true);
    expect(isTerminalDiagnosisStatus('unknown')).toBe(true);
    expect(isTerminalDiagnosisStatus('pending')).toBe(false);
    expect(isTerminalDiagnosisStatus('leased')).toBe(false);
    expect(isTerminalDiagnosisStatus('running')).toBe(false);
  });

  it('状态文案与主题覆盖全状态集', () => {
    expect(diagnosisStatusLabel('pending')).toBe('待下发');
    expect(diagnosisStatusLabel('running')).toBe('采集中');
    expect(diagnosisStatusLabel('succeeded')).toBe('已完成');
    expect(diagnosisStatusLabel('未知状态')).toBe('未知状态');
    expect(diagnosisStatusTheme('succeeded')).toBe('success');
    expect(diagnosisStatusTheme('failed')).toBe('danger');
    expect(diagnosisStatusTheme('running')).toBe('primary');
    expect(diagnosisStatusTheme('canceled')).toBe('default');
  });
});

describe('模板白名单校验（与后端拒绝顺序同构）', () => {
  it('pickDiagnosisTemplate：大小写不敏感，未命中返回 null', () => {
    expect(pickDiagnosisTemplate(TEMPLATES, 'CPU_Profile')?.Name).toBe('cpu_profile');
    expect(pickDiagnosisTemplate(TEMPLATES, '  net_path ')?.Name).toBe('net_path');
    expect(pickDiagnosisTemplate(TEMPLATES, 'shell_exec')).toBeNull();
    expect(pickDiagnosisTemplate(TEMPLATES, '')).toBeNull();
  });

  it('validateDiagnosisCreate：白名单 → 显式审批 → 高危超管，顺序与后端一致', () => {
    // 1) 模板不在白名单最先拒绝（即使已勾选审批）
    expect(
      validateDiagnosisCreate({
        template: 'shell_exec',
        templates: TEMPLATES,
        approved: true,
        isSuperAdmin: true,
      }),
    ).toContain('白名单');
    // 2) 未勾选审批
    expect(
      validateDiagnosisCreate({
        template: 'cpu_profile',
        templates: TEMPLATES,
        approved: false,
        isSuperAdmin: false,
      }),
    ).toContain('审批');
    // 3) high 风险模板需要超管
    expect(
      validateDiagnosisCreate({
        template: 'net_path',
        templates: TEMPLATES,
        approved: true,
        isSuperAdmin: false,
      }),
    ).toContain('超级管理员');
    // 全部通过
    expect(
      validateDiagnosisCreate({
        template: 'net_path',
        templates: TEMPLATES,
        approved: true,
        isSuperAdmin: true,
      }),
    ).toBeNull();
    expect(
      validateDiagnosisCreate({
        template: 'cpu_profile',
        templates: TEMPLATES,
        approved: true,
        isSuperAdmin: false,
      }),
    ).toBeNull();
  });
});

describe('时长归一', () => {
  it('缺省 60s；模板缺省优先；按模板 MaxDurationSec 封顶（全局缺省 600s）', () => {
    expect(normalizeDiagnosisDuration(null, 0)).toBe(60);
    expect(normalizeDiagnosisDuration(null, 30)).toBe(30);
    // 模板 DefaultDurationSec=0 → 回落 60
    expect(normalizeDiagnosisDuration(TEMPLATES[0], 0)).toBe(60);
    // 模板自带缺省 30
    expect(normalizeDiagnosisDuration(TEMPLATES[1], 0)).toBe(30);
    // 超模板上限封顶
    expect(normalizeDiagnosisDuration(TEMPLATES[1], 999)).toBe(120);
    // 无模板上限 → 全局 600
    expect(normalizeDiagnosisDuration(TEMPLATES[0], 9999)).toBe(600);
    // 非法输入回落缺省
    expect(normalizeDiagnosisDuration(TEMPLATES[0], Number.NaN)).toBe(60);
    expect(normalizeDiagnosisDuration(TEMPLATES[0], -5)).toBe(60);
  });
});

describe('内核事件 artifact_ref 解析（证据下钻）', () => {
  it('纯数字视为物料库 id，可走 /artifacts/:id/download', () => {
    expect(resolveKernelArtifactRef('123')).toEqual({ kind: 'download', artifactId: 123 });
    expect(resolveKernelArtifactRef(' 42 ')).toEqual({ kind: 'download', artifactId: 42 });
  });

  it('节点侧引用标识诚实降级为 ref-only（bpfevent 允许自由字符串）', () => {
    expect(resolveKernelArtifactRef('artifact_blk_001')).toEqual({
      kind: 'ref-only',
      ref: 'artifact_blk_001',
    });
    expect(resolveKernelArtifactRef('md5:abc')).toEqual({ kind: 'ref-only', ref: 'md5:abc' });
  });

  it('空值返回 null（渲染为 -）', () => {
    expect(resolveKernelArtifactRef('')).toBeNull();
    expect(resolveKernelArtifactRef(undefined)).toBeNull();
    expect(resolveKernelArtifactRef('   ')).toBeNull();
  });
});

describe('payload_json 结构化视图', () => {
  it('对象载荷展开为顶层键值对（嵌套值序列化）', () => {
    const rows = structuredPayloadRows('{"pid":31024,"comm":"java","stack":["a","b"]}');
    expect(rows).toEqual([
      { key: 'pid', value: '31024' },
      { key: 'comm', value: 'java' },
      { key: 'stack', value: '["a","b"]' },
    ]);
  });

  it('解析失败/非对象/空值返回 null（调用方回落原始文本，不吞数据）', () => {
    expect(structuredPayloadRows('not-json')).toBeNull();
    expect(structuredPayloadRows('[1,2]')).toBeNull();
    expect(structuredPayloadRows('"plain"')).toBeNull();
    expect(structuredPayloadRows('')).toBeNull();
    expect(structuredPayloadRows(undefined)).toBeNull();
  });
});

describe('诊断任务 evidence 渲染', () => {
  it('合法 JSON 美化输出；非法 JSON 按原文返回；空值返回空串', () => {
    expect(diagnosisEvidenceText('{"top_stacks":[{"stack":"a","count":10}]}')).toContain('"count": 10');
    expect(diagnosisEvidenceText('raw-text')).toBe('raw-text');
    expect(diagnosisEvidenceText('')).toBe('');
    expect(diagnosisEvidenceText(undefined)).toBe('');
  });
});

describe('高危审批拒绝 reason 解析（manage-service#48）', () => {
  it('提取后端稳定 reason 码（approval rejected: <reason>: …）', () => {
    expect(
      diagnosisApprovalRejectReason(
        'approval rejected: params_mismatch: execution params differ from the approved params hash',
      ),
    ).toBe('params_mismatch');
    expect(diagnosisApprovalRejectReason('approval rejected: consumed: approval credential already used')).toBe(
      'consumed',
    );
    expect(diagnosisApprovalRejectReason('approval rejected: expired')).toBe('expired');
    expect(
      diagnosisApprovalRejectReason(
        'approval rejected: missing: high-risk diagnosis requires a one-time approval credential',
      ),
    ).toBe('missing');
  });

  it('非审批拒绝/空消息返回 null（不当成凭证错误展示）', () => {
    expect(diagnosisApprovalRejectReason('agent 42 does not belong to this project')).toBeNull();
    expect(diagnosisApprovalRejectReason('')).toBeNull();
    expect(diagnosisApprovalRejectReason(undefined)).toBeNull();
  });

  it('展示文案 = 中文说明 + reason 码 + 后端原文（不吞 detail）', () => {
    const text = diagnosisApprovalRejectText(
      'approval rejected: consumed: approval credential already used',
    );
    expect(text).toContain('审批凭证已被使用');
    expect(text).toContain('consumed');
    expect(text).toContain('approval rejected: consumed: approval credential already used');
  });

  it('未知 reason 与普通错误按原文展示（不编造文案）', () => {
    expect(diagnosisApprovalRejectText('approval rejected: brand_new_reason: x')).toContain(
      'approval rejected: brand_new_reason',
    );
    expect(diagnosisApprovalRejectText('HTTP 500')).toBe('HTTP 500');
    expect(diagnosisApprovalRejectText('')).toBe('');
  });
});
