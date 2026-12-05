import type { RepositoryTaskTarget } from './types';
import { RepositoryTaskStatus } from './types';
import { repositoryTaskErrorText, taskStatusLabel } from './utils';

/** 优先使用权威目标状态和错误目录信息，再读取可选执行摘要。 */
export default function targetResult(target: RepositoryTaskTarget) {
  const error = repositoryTaskErrorText(target);
  if (target.status !== RepositoryTaskStatus.Success) {
    const status = taskStatusLabel(target.status);
    return error === '-' ? status : `${status}：${error}`;
  }
  if (error !== '-') return error;
  if (!target.result_json) return taskStatusLabel(target.status);
  try {
    const result = JSON.parse(target.result_json);
    return [result?.message, result?.summary, result?.step].find(
      (value) => typeof value === 'string' && value.trim(),
    ) || taskStatusLabel(target.status);
  } catch {
    return target.result_json;
  }
}
