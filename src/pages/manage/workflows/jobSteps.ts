import { type JobTemplateStep } from '@/manage/api/jobs';
import { parseFields, requestKey } from './shared';

export type StepDraft = JobTemplateStep & { key: string; params: string };
export function newStep(): StepDraft {
  return {
    id: 0,
    key: requestKey(),
    step_type: 'script',
    name: '',
    script_id: 0,
    script_version: 1,
    artifact_id: 0,
    target_path: '',
    timeout_sec: 0,
    continue_on_error: false,
    params: '{}',
  };
}
export function serializeSteps(steps: StepDraft[]) {
  if (!steps.length) throw new Error('至少添加一个步骤');
  if (steps.length > 32) throw new Error('最多添加 32 个步骤');
  return steps.map((s) => {
    const { name, step_type, timeout_sec, continue_on_error } = s;
    const base = { name, step_type, timeout_sec, continue_on_error };
    if (s.step_type === 'file') {
      if (!s.artifact_id || !s.target_path.startsWith('/')) throw new Error('请指定物料编号和目标绝对路径');
      return { ...base, artifact_id: s.artifact_id, target_path: s.target_path };
    }
    if (!['script', 'check'].includes(step_type)) throw new Error('步骤类型不支持');
    if (!s.script_id || !s.script_version) throw new Error('请选择脚本并固定版本');
    return { ...base, script_id: s.script_id, script_version: s.script_version, params: parseFields(s.params) };
  });
}
