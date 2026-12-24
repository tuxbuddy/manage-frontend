// 处理效果验证 · 会话级复访缓存（manage-frontend#29 点 2/4）。
//
// 关联只凭 ID：创建验证成功后把 taskId 记到内存 Map（模块级，跨组件实例
// 共享），告警详情抽屉重开/切回同一条告警时按此 ID 调 GET
// /verification-tasks/:id 复访——不遍历全项目任务列表拼关联，也不按主机名/
// 时间猜。仅当前页面会话有效（切项目带 project_id 前缀天然隔离，刷新即清）；
// 服务端未来在告警上回填 alert.verification_task_id 后该字段优先接管。

interface VerificationAlertRef {
  project_id: number | string;
  id: number | string;
}

const revisitTaskByAlert = new Map<string, number>();

function revisitKey(alert: VerificationAlertRef) {
  return `${alert.project_id}:${alert.id}`;
}

/** 创建成功后登记：该告警关联的验证任务 ID（同告警重复创建覆盖为最新）。 */
export function rememberVerificationTask(alert: VerificationAlertRef, taskId: number) {
  if (taskId > 0) revisitTaskByAlert.set(revisitKey(alert), taskId);
}

/** 抽屉重开时召回任务 ID（告警字段优先，会话缓存兜底），0 表示无关联。 */
export function recallVerificationTask(alert: VerificationAlertRef & { verification_task_id?: number }) {
  const fromAlert = Number(alert.verification_task_id || 0);
  if (fromAlert > 0) return fromAlert;
  return revisitTaskByAlert.get(revisitKey(alert)) || 0;
}

/** 任务不存在/已被清理时清掉缓存，避免下次打开重复注定失败的查询。 */
export function forgetVerificationTask(alert: VerificationAlertRef) {
  revisitTaskByAlert.delete(revisitKey(alert));
}
