/**
 * 页面上下文总线：让 AI 知道"用户刚才在哪个页面、选中了什么"。
 *
 * 路由器在每次导航后记录最近一个业务页面（AI 页自身不记录），
 * 页面可以通过 publishPageSelection 登记选中对象（主机/仓库/监控目标）。
 * 对话请求把它们作为 page_name/page_data 发给后端（后端会包成防注入数据区）。
 */
import { onMounted, onUnmounted, watchEffect } from 'vue';
import type { RouteLocationNormalized } from 'vue-router';
import { AUTH_MODE, manageSession } from './auth';

export interface PageContext {
  userId: number;
  name: string;
  title: string;
  path: string;
  projectId?: number;
  query: Record<string, string>;
  selection?: Record<string, unknown>;
  /** 用户手动关掉"参考当前页面"后为 true：本轮不再发送页面上下文。 */
  dismissed?: boolean;
  updatedAt: number;
}

const AI_PATH = '/manage/ai';
const LOGIN_PATH = '/manage/login';
/** 只保留对 AI 有用的查询参数，避免把分页/排序等噪音塞进提示词。 */
const CONTEXT_QUERY_KEYS = [
  'project_id',
  'repository_id',
  'instance_id',
  'cluster_id',
  'task_id',
  'agent_id',
  'user_id',
  'plugin_id',
  'artifact_id',
  'ip',
  'keyword',
  'status',
];
const MAX_PAYLOAD = 2000;

const STORAGE_KEY = 'AI_PAGE_CONTEXT';
/** 上下文只在本标签页有效：跨标签串味比丢失更糟。30 分钟后自动失效。 */
const MAX_AGE_MS = 30 * 60 * 1000;

function persist(ctx: PageContext | null): void {
  try {
    if (!ctx || AUTH_MODE === 'cookie') {
      sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ctx));
  } catch {
    // 无 storage（隐私模式/单测）：退化为内存态，不影响对话。
  }
}

function restore(): PageContext | null {
  if (AUTH_MODE === 'cookie') {
    persist(null);
    return null;
  }
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PageContext;
    if (!parsed?.path || !parsed.query || !parsed.userId || !Number.isFinite(parsed.updatedAt)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Cookie 会话仅使用内存。旧版 storage 模式可在当前标签页刷新后恢复。 */
let current: PageContext | null = restore();

/** 退出或换人后不保留上一位用户的页面选择。 */
function resetContext(): void {
  current = null;
  persist(null);
}

function activeContext(): PageContext | null {
  if (!current) return null;
  const age = Date.now() - current.updatedAt;
  if (current.userId !== manageSession.user()?.id || age < 0 || age >= MAX_AGE_MS) {
    resetContext();
    return null;
  }
  return current;
}

function forProject(projectId: number): PageContext | null {
  const ctx = activeContext();
  if (!ctx || ctx.dismissed) return null;
  if (ctx.projectId !== undefined && ctx.projectId !== projectId) return null;
  const selected = ctx.selection?.project_id;
  if (selected !== undefined && Number(selected) !== projectId) return null;
  return ctx;
}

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
  if (!route || route.path.startsWith(AI_PATH)) return;
  const userId = manageSession.user()?.id;
  if (!userId || route.path === LOGIN_PATH || route.path.startsWith('/manage/sso/')) {
    resetContext();
    return;
  }
  const query = pickQuery(route.query as Record<string, unknown>);
  current = {
    userId,
    name: String(route.name || route.path),
    title: String((route.meta?.title as string) || route.name || ''),
    path: route.path,
    projectId: query.project_id ? Number(query.project_id) : undefined,
    query,
    updatedAt: Date.now(),
  };
  persist(current);
}

/** publishPageSelection 页面主动登记选中对象；path 用于防止已离开的页面覆盖上下文。 */
export function publishPageSelection(
  selection: Record<string, unknown> | null,
  path?: string,
): void {
  const ctx = activeContext();
  if (!ctx || (path && ctx.path !== path)) return;
  current = {
    ...ctx,
    selection: selection ? { ...selection } : undefined,
    updatedAt: Date.now(),
  };
  persist(current);
}

/** usePublishSelection 页面把"当前选中对象"自动登记到上下文总线。
 *
 * 传函数而不是值：页面可以随时替换选中项（点列表另一行、切换 tab），
 * watchEffect 负责同步；页面卸载时清空，避免 AI 看到已离开页面的选择。
 */
export function usePublishSelection(
  getSelection: () => Record<string, unknown> | null,
): void {
  // 必须在 onMounted 里注册：watchEffect 首次执行是同步的，若在 setup 顶层注册，
  // getSelection() 会立刻访问页面里"尚未初始化"的 const，抛
  // "Cannot access 'x' before initialization"（线上环境/命令助手/用户管理三页实测崩溃）。
  onMounted(() => {
    watchEffect(() => {
      const selection = getSelection();
      publishPageSelection(selection ?? null);
    });
  });
  onUnmounted(() => publishPageSelection(null));
}

/** clearPageSelection 用户点掉"参考当前页面"：本轮对话不再带页面上下文。 */
export function clearPageSelection(): void {
  const ctx = activeContext();
  if (!ctx) return;
  current = { ...ctx, selection: undefined, dismissed: true, updatedAt: Date.now() };
  persist(current);
}

/** pageContextLabel 页头展示用的一行摘要；空串 = 没有可参考的页面。 */
export function pageContextLabel(projectId: number): string {
  const ctx = forProject(projectId);
  if (!ctx) return '';
  const sel = ctx.selection || {};
  const parts = [sel.name, sel.ip, sel.status, sel.kind, ctx.query.keyword]
    .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
    .map(String);
  if (parts.length > 0) return `${ctx.title}：${parts.slice(0, 3).join(' / ')}`;
  return ctx.title;
}

export function getPageContext(): PageContext | null {
  const ctx = activeContext();
  return ctx ? { ...ctx } : null;
}

/** chatPageContext 组装对话请求字段；无上下文返回 null。 */
export function chatPageContext(projectId: number): { pageName: string; pageData: string } | null {
  const ctx = forProject(projectId);
  if (!ctx) return null;
  const data: Record<string, unknown> = { path: ctx.path };
  if (Object.keys(ctx.query).length > 0) data.query = ctx.query;
  if (ctx.selection) data.selection = ctx.selection;
  let payload = JSON.stringify(data);
  if (payload.length > MAX_PAYLOAD) payload = `${payload.slice(0, MAX_PAYLOAD)}…`;
  return { pageName: ctx.title || ctx.name, pageData: payload };
}
