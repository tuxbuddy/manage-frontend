// 项目(部门)作用域：复刻原版侧栏项目选择器 + LAST_PROJECT_ID 记忆。
// 所有项目域页面统一从路由 query.project_id 解析作用域，缺省时回填 query，
// 切换项目 = 记忆 LAST_PROJECT_ID 并跳转部门总览（与原版「切项目回第一个菜单」一致）。
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { manageApi, type Project } from '@/manage/api';

const LAST_PROJECT_KEY = 'LAST_PROJECT_ID';

const projects = ref<Project[]>([]);
const loaded = ref(false);
let loadPromise: Promise<Project[]> | null = null;

export function lastProjectId(): number {
  return Number(localStorage.getItem(LAST_PROJECT_KEY) || 0);
}

export function useProjectScope() {
  const route = useRoute();
  const router = useRouter();

  async function ensureProjects(): Promise<Project[]> {
    // 空列表不缓存：新部门创建后下次拉取能拿到。
    if (loaded.value && projects.value.length > 0) return projects.value;
    if (!loadPromise) {
      loadPromise = manageApi
        .listProjects({ page: 1, page_size: 200 })
        .then((data) => {
          projects.value = data.list || [];
          loaded.value = true;
          return projects.value;
        })
        .finally(() => {
          loadPromise = null;
        });
    }
    return loadPromise;
  }

  // 当前生效的项目 id：query > 记忆 > 列表第一个；不在可见列表内的记忆值会被丢弃。
  const projectId = computed(() => {
    const fromQuery = Number(route.query.project_id || 0);
    if (fromQuery && projects.value.some((item) => item.id === fromQuery)) return fromQuery;
    const remembered = lastProjectId();
    if (remembered && projects.value.some((item) => item.id === remembered)) return remembered;
    return projects.value[0]?.id || 0;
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
    return id;
  }

  function switchProject(id: number) {
    if (!id) return;
    localStorage.setItem(LAST_PROJECT_KEY, String(id));
    // 原版语义：切项目后清页签并跳第一个菜单（部门总览）。
    router.push({ path: '/manage/dashboard', query: { project_id: id } });
  }

  return { projects, projectId, projectName, ensureProjects, bindScope, switchProject };
}
