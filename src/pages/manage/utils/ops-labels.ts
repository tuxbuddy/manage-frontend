/**
 * 运维任务的展示用标签。
 *
 * 后端 task.action 与 summary 都是英文机器值（summary 形如 "restart to 2 agents"），
 * 直接渲染会让中文控制台出现半截英文；这里统一做展示层本地化，
 * 历史任务也一并受益（不改库存数据）。
 */

/** 8 种运维动作的中文名（含旧控制面未暴露的 file_pull / plugin_action）。 */
export const ACTION_LABEL: Record<string, string> = {
  upgrade: '升级',
  config_push: '配置下发',
  config_fetch: '配置回取',
  restart: '重启',
  run_artifact: '物料执行',
  package_install: '包安装',
  file_pull: '文件拉取',
  plugin_action: '插件操作',
};

/** 动作展示：优先中文名，未知动作回落到原始 code。 */
export function actionLabel(action?: string | null): string {
  const code = (action || '').trim();
  if (!code) return '-';
  const label = ACTION_LABEL[code];
  return label ? `${label}（${code}）` : code;
}

/**
 * 摘要展示：把后端的 "restart to 2 agents" 换成「N 台主机」。
 *
 * 后端 summary 是入库快照，历史任务不会因改动而变，所以在展示层解析；
 * 解析不出来时原样展示，避免丢信息。
 */
export function summaryLabel(summary?: string | null): string {
  const text = (summary || '').trim();
  if (!text) return '-';
  const matched = text.match(/^(\S+)\s+to\s+(\d+)\s+agents?$/i);
  if (!matched) return text;
  const label = ACTION_LABEL[matched[1]] || matched[1];
  return `${label} → ${matched[2]} 台主机`;
}
