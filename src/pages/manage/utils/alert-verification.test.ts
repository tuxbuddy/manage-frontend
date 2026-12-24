// 会话级验证任务复访缓存（manage-frontend#29 点 2/4）单元回归。
import { describe, expect, it } from 'vitest';
import {
  forgetVerificationTask,
  recallVerificationTask,
  rememberVerificationTask,
} from './alert-verification';

describe('alert verification revisit cache', () => {
  it('告警字段优先，会话缓存兜底；project 维度天然隔离', () => {
    const alert = { project_id: 1, id: 100 };
    expect(recallVerificationTask(alert)).toBe(0); // 无关联

    rememberVerificationTask(alert, 77);
    expect(recallVerificationTask(alert)).toBe(77);
    expect(recallVerificationTask({ ...alert, verification_task_id: 88 })).toBe(88); // 字段优先

    expect(recallVerificationTask({ project_id: 2, id: 100 })).toBe(0); // 切项目不串
    expect(recallVerificationTask({ project_id: 1, id: 101 })).toBe(0); // 切告警不串

    forgetVerificationTask(alert);
    expect(recallVerificationTask(alert)).toBe(0); // 任务清理后不再召回
  });

  it('非法 taskId 不写入缓存', () => {
    const alert = { project_id: 3, id: 200 };
    rememberVerificationTask(alert, 0);
    expect(recallVerificationTask(alert)).toBe(0);
  });
});
