// 项目(部门)作用域：复刻原版侧栏项目选择器 + LAST_PROJECT_ID 记忆。
// 所有项目域页面统一从路由 query.project_id 解析作用域，缺省时回填 query，
// 切换项目 = 记忆 LAST_PROJECT_ID 并跳转工作台（与原版「切项目回第一个菜单」一致）。
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { manageApi, manageSession, type Project } from '@/manage/api';
import { fetchAllPages } from '@/manage/fetchAll';

const LAST_PROJECT_KEY = 'LAST_PROJECT_ID';

const projects = ref<Project[]>([]);
const loaded = ref(false);
let loadPromise: Promise<Project[]> | null = null;
// cacheOwner 记录缓存归属的登录身份；身份变化必须让缓存的可见部门列表失效，
// 否则同一标签页内换账号登录会沿用上一个账号的列表与作用域
// （实测：admin 的 22 个部门被普通用户复用，落地到无权部门，整屏 0 台主机）。
let cacheOwner = '';

function sessionKey(): string {
  const user = manageSession.user();
  return user ? String(user.id) : '';
}

/** resetProjectScope：清空部门列表缓存与记忆，登录/登出时必须调用。 */
export function resetProjectScope(): void {
  cacheOwner = sessionKey();
  projects.value = [];
  loaded.value = false;
  loadPromise = null;
  localStorage.removeItem(LAST_PROJECT_KEY);
}

function ensureOwner(): void {
  if (cacheOwner === sessionKey()) return;
  cacheOwner = sessionKey();
  projects.value = [];
  loaded.value = false;
  loadPromise = null;
}

export function lastProjectId(): number {
  return Number(localStorage.getItem(LAST_PROJECT_KEY) || 0);
}

export function useProjectScope() {
  const route = useRoute();
  const router = useRouter();

  async function ensureProjects(): Promise<Project[]> {
    ensureOwner();
    // 空列表不缓存：新部门创建后下次拉取能拿到。
    if (loaded.value && projects.value.length > 0) return projects.value;
    if (!loadPromise) {
      const owner = cacheOwner;
      // 服务端分页上限 100（issue #24）：按 100/页循环取全量，
      // 不再 page_size:200 静默截断（超 100 部门时选择器缺部门）。
      loadPromise = fetchAllPages<Project>((page, pageSize) =>
        manageApi.listProjects({ page, page_size: pageSize }),
      )
        .then((result) => {
          if (owner !== cacheOwner) return [];
          projects.value = result.items;
          loaded.value = true;
          return projects.value;
        })
        .finally(() => {
          if (owner === cacheOwner) loadPromise = null;
        });
    }
    return loadPromise;
  }

  // 当前生效的项目 id：query > 记忆 > 最早创建的项目；不在可见列表内的值会被丢弃。
  // 冷启动不能用接口返回的顺序（id DESC，最新创建的集群扫描项目会排在最前，
  // 点进来常常是一个还没有主机的空部门），因此回落到 id 最小的项目。
  const projectId = computed(() => {
    const fromQuery = Number(route.query.project_id || 0);
    if (fromQuery && projects.value.some((item) => item.id === fromQuery)) return fromQuery;
    const remembered = lastProjectId();
    if (remembered && projects.value.some((item) => item.id === remembered)) return remembered;
    const oldest = projects.value.reduce<Project | null>(
      (acc, item) => (!acc || item.id < acc.id ? item : acc),
      null,
    );
    return oldest?.id || 0;
  });

  const projectName = computed(
    () => projects.value.find((item) => item.id === projectId.value)?.name || '',
  );

  // 页面加载时调用：拉列表、必要时把解析出的 project_id 回填进 query。
  async function bindScope(): Promise<number> {
    await ensureProjects();
    const id = projectId.value;
    if (!id) return 0;
    if (Number(route.query.project_id || 0) !== id) {
      router.replace({ path: route.path, query: { ...route.query, project_id: id } });
    }
    // 访问即记住：下次登录/刷新回到同一个部门，而不是回落到接口顺序的第一个。
    localStorage.setItem(LAST_PROJECT_KEY, String(id));
    return id;
  }

  function switchProject(id: number) {
    if (!projects.value.some((item) => item.id === id)) return;
    localStorage.setItem(LAST_PROJECT_KEY, String(id));
    // 原版语义：切项目后清页签并跳第一个菜单（工作台）。
    router.push({ path: '/manage/workbench', query: { project_id: id } });
  }

  return { projects, projectId, projectName, ensureProjects, bindScope, switchProject };
}
