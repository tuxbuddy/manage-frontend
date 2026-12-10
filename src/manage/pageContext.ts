/**
 * 页面上下文总线：让 AI 知道"用户刚才在哪个页面、选中了什么"。
 *
 * 路由器在每次导航后记录最近一个业务页面（AI 页自身不记录），
 * 页面可以通过 publishPageSelection 登记选中对象（主机/仓库/监控目标）。
 * 对话请求把它们作为 page_name/page_data 发给后端（后端会包成防注入数据区）。
 */
import type { RouteLocationNormalized } from 'vue-router';

export interface PageContext {
  name: string;
  title: string;
  path: string;
  projectId?: number;
  query: Record<string, string>;
  selection?: Record<string, unknown>;
  updatedAt: number;
}

const AI_PATH = '/manage/ai';
const LOGIN_PATH = '/manage/login';
/** 只保留对 AI 有用的查询参数，避免把分页/排序等噪音塞进提示词。 */
const CONTEXT_QUERY_KEYS = ['project_id', 'repository_id', 'instance_id', 'cluster_id', 'ip'];
const MAX_PAYLOAD = 2000;

let current: PageContext | null = null;

function pickQuery(query: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  CONTEXT_QUERY_KEYS.forEach((key) => {
    const value = query[key];
    if (value != null && String(value).trim() !== '') out[key] = String(value);
  });
  return out;
}

/** recordPageContext 由 router.afterEach 调用；AI 页/登录页不入栈。 */
export function recordPageContext(route: RouteLocationNormalized): void {
  if (!route || route.path.startsWith(AI_PATH) || route.path === LOGIN_PATH) return;
  const query = pickQuery(route.query as Record<string, unknown>);
  current = {
    name: String(route.name || route.path),
    title: String((route.meta?.title as string) || route.name || ''),
    path: route.path,
    projectId: query.project_id ? Number(query.project_id) : undefined,
    query,
    updatedAt: Date.now(),
  };
}

/** publishPageSelection 页面主动登记选中对象；path 用于防止已离开的页面覆盖上下文。 */
export function publishPageSelection(
  selection: Record<string, unknown> | null,
  path?: string,
): void {
  if (!current) return;
  if (path && current.path !== path) return;
  current = {
    ...current,
    selection: selection ? { ...selection } : undefined,
    updatedAt: Date.now(),
  };
}

export function getPageContext(): PageContext | null {
  return current ? { ...current } : null;
}

/** chatPageContext 组装对话请求字段；无上下文返回 null。 */
export function chatPageContext(): { pageName: string; pageData: string } | null {
  const ctx = current;
  if (!ctx) return null;
  const data: Record<string, unknown> = { path: ctx.path };
  if (Object.keys(ctx.query).length > 0) data.query = ctx.query;
  if (ctx.selection) data.selection = ctx.selection;
  let payload = JSON.stringify(data);
  if (payload.length > MAX_PAYLOAD) payload = `${payload.slice(0, MAX_PAYLOAD)}…`;
  return { pageName: ctx.title || ctx.name, pageData: payload };
}
