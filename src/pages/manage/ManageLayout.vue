<template>
  <!-- 复刻原版壳层：深色顶栏(logo/全局 IP 搜索/用户弹出) + 侧边菜单(折叠) +
       面包屑 + 内容区；右下角返回顶部。r48 起组件层为 Element Plus。 -->
  <div class="manage-console">
  <el-config-provider :locale="zhCn">
    <div class="framework-top-nav">
      <button type="button" class="console-logo" aria-label="TuxBuddy 控制台，返回工作台" @click="gotoIndex" />
      <el-select v-if="sessionReady && projects.length" class="scope-picker" filterable
        :model-value="projectId" aria-label="切换部门" placeholder="选择部门" @change="switchProject">
        <el-option v-for="item in projects" :key="item.id" :label="item.name" :value="item.id" />
      </el-select>
      <div class="menu-container">
        <global-search v-if="sessionReady && projectId" :key="projectId" />
      </div>
      <a v-if="arkLink" class="ark-console-link" :href="arkLink" target="_blank" rel="noopener noreferrer"
        aria-label="打开 Ark CMDB（新窗口）" :title="arkTitle">
        <MIcon name="app" />Ark CMDB
      </a>
      <el-popover
        placement="bottom-end"
        :trigger="collapsed ? 'click' : 'hover'"
        :width="160"
        :show-arrow="false"
        popper-class="user-pop-dark"
        popper-style="padding: 0; margin-top: 14px; min-width: 160px"
      >
        <template #reference>
          <button type="button" class="user-entry" :aria-label="'账号菜单 ' + username" :title="username">
            <span class="user-info" />
            <span class="user-name">{{ username }}</span>
          </button>
        </template>
        <ul class="user-pop-list">
          <li class="avatar-wrap">
            <div class="avatar">
              <span class="avatar-img" />
              <span class="name ellipsis" :title="username">{{ username }}</span>
            </div>
          </li>
          <li v-if="user?.is_super_admin" class="header-pop-content" @click="router.push('/manage/audit')">
            <a class="info-list">操作记录</a>
          </li>
          <li class="header-pop-content" @click="passwordVisible = true">
            <a class="info-list">重置密码</a>
          </li>
          <li class="header-pop-content">
            <button type="button" class="info-list sign-out" :disabled="logoutPending" @click="logout"
              :title="unified ? '退出 Manage、Ark 和 Zeus' : '退出当前控制台'">
              {{ logoutPending ? '正在退出…' : unified ? '统一退出' : '退出登录' }}
            </button>
          </li>
        </ul>
      </el-popover>
    </div>

    <div v-if="sessionReady" class="console-body">
      <component
        :is="phone ? ElDrawer : 'aside'" v-if="showSidebar"
        v-bind="phone ? {
          modelValue: menuVisible, title: '控制台导航', direction: 'ltr',
          size: 'min(300px, 90vw)', appendToBody: true, destroyOnClose: true,
        } : { class: 'console-sidebar' }"
        @update:model-value="menuVisible = $event"
      >
        <!-- 侧栏按 nav.ts 的观测域结构渲染（issue #10 + epic TuxBuddy#17 验收①）：
             观测域分组居前（含 §十 四层观测导航），管理域（含软件仓库）收敛进
             「系统管理」；分组/标题/超管过滤的唯一数据源在 nav.ts。 -->
        <el-menu
          ref="menuRef"
          class="console-menu"
          :class="{ 'phone-menu': phone }"
          :default-active="activeMenu"
          :default-openeds="defaultOpeneds"
          :collapse="collapsed && !phone"
          unique-opened
          :collapse-transition="false"
          @select="go"
        >
          <template v-for="entry in navEntries" :key="entry.type === 'leaf' ? entry.path : entry.value">
            <el-menu-item v-if="entry.type === 'leaf'" :index="entry.path">
              <MIcon v-if="entry.icon" :name="entry.icon" />
              <template #title>{{ entry.title }}</template>
            </el-menu-item>
            <el-sub-menu v-else :index="entry.value">
              <template #title>
                <MIcon :name="entry.icon" />
                <span>{{ entry.title }}</span>
              </template>
              <template v-for="(child, i) in entry.children" :key="child.path">
                <div v-if="child.section && child.section !== entry.children[i - 1]?.section" class="nav-section">
                  {{ child.section }}
                </div>
                <el-menu-item :index="child.path">{{ child.title }}</el-menu-item>
              </template>
            </el-sub-menu>
          </template>
          <div v-if="!phone" class="console-menu__foot">
            <button type="button" class="console-menu__collapse" :aria-label="collapsed ? '展开侧栏' : '折叠侧栏'"
              @click="toggleCollapsed">
              <MIcon name="view-list" />
            </button>
          </div>
        </el-menu>
      </component>

      <main class="console-content" :class="{ 'no-sidebar': !showSidebar }">
        <div class="console-content__inner">
          <div class="console-path">
            <button v-if="phone && showSidebar" type="button" class="open-navigation"
              data-testid="open-navigation" aria-haspopup="dialog" :aria-expanded="menuVisible"
              @click="menuVisible = true">
              <MIcon name="view-list" />菜单
            </button>
            <console-breadcrumb />
          </div>
          <department-access v-if="showDepartmentAccess" :username="username" :failed="scopeFailed"
            :loading="scopeLoading" @refresh="loadScope" />
          <router-view v-else :key="`${route.path}-${projectId}`" />
          <!-- target 所在容器须先于 backtop 挂载（EP 在 mounted 时同步查 target，早挂会 throw） -->
          <el-backtop target=".console-content" :visibility-height="360" :right="20" :bottom="144" />
        </div>
      </main>
    </div>

    <el-dialog v-model="passwordVisible" title="重置密码" width="420px" :close-on-click-modal="false" append-to-body>
      <el-form label-position="top" @submit.prevent="submitPassword">
        <el-form-item label="原密码">
          <el-input v-model="passwordForm.old_password" type="password" show-password />
        </el-form-item>
        <el-form-item label="新密码">
          <el-input v-model="passwordForm.new_password" type="password" show-password placeholder="至少 6 位" />
        </el-form-item>
        <div class="console-dialog-actions">
          <el-button @click="passwordVisible = false">取消</el-button>
          <el-button type="primary" :loading="passwordSaving" @click="submitPassword">确认</el-button>
        </div>
      </el-form>
    </el-dialog>
  </el-config-provider>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue';
import { provideChatDrafts } from '@/pages/ai/utils/chatDraft';
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { ElDrawer, ElMessage as MessagePlugin } from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import { manageApi, manageSession, restoreSession } from '@/manage/api';
import { resetProjectScope, useProjectScope } from '@/manage/projectScope';
import { arkConsoleLink } from '@/manage/oidc';
import { AUTH_MODE, readCsrfToken } from '@/manage/auth';
import { activeNavPath, visibleNavEntries, type NavEntry, type NavGroup } from '@/manage/nav';
import GlobalSearch from '@/manage/components/GlobalSearch.vue';
import ConsoleBreadcrumb from '@/manage/components/ConsoleBreadcrumb.vue';
import DepartmentAccess from './components/DepartmentAccess.vue';

const route = useRoute();
const router = useRouter();
const user = computed(() => manageSession.user());
const username = computed(() => user.value?.username || '');
const ownershipEnabled = ref(true);
// 侧栏结构（issue #10 + epic #17）：观测域分组（四层观测导航）+ 系统管理收敛，超管项按身份过滤。
const navEntries = computed<NavEntry[]>(() => visibleNavEntries(user.value?.is_super_admin === true, ownershipEnabled.value));
const passwordVisible = ref(false);
const passwordSaving = ref(false);
const passwordForm = reactive({ old_password: '', new_password: '' });
const { projects, projectId, ensureProjects, switchProject } = useProjectScope();
provide('reportOwnershipStatus', (id: number, enabled: boolean) => {
  if (id === projectId.value) ownershipEnabled.value = enabled;
});
watch(projectId, () => { ownershipEnabled.value = true; });
const collapsed = ref(false);
const phone = ref(false);
const menuVisible = ref(false);
function closeNavigation() {
  menuVisible.value = false;
}
watch(() => route.fullPath, closeNavigation);
// cookie 模式会话恢复异步完成：恢复前不挂载子页面，避免页面 setup 把用户判成未登录。
const sessionReady = ref(false);
watch(sessionReady, closeNavigation);
provideChatDrafts(() => route.path, () => user.value?.id, sessionReady, () => projects.value.map(({ id }) => id));
const oidcEnabled = ref(false);
const logoutPending = ref(false);
const unified = ref(false);
const department = computed(() => projects.value.find((item) => item.id === projectId.value));
const arkLink = computed(() => {
  const role = department.value?.my_role;
  const allowed = user.value?.is_super_admin === true || role === 'admin' || role === 'member';
  return arkConsoleLink(import.meta.env.VITE_ARK_CONSOLE_ORIGIN, oidcEnabled.value, allowed, projectId.value);
});
const arkTitle = computed(() => {
  const scope = department.value?.name || '全部部门';
  const rights = user.value?.is_super_admin || department.value?.my_role === 'admin' ? '可维护' : '只读';
  return unified.value ? `${scope} · ${rights}，在 Ark 中打开` : '通过 Zeus 登录 Ark，权限按统一账号在 Manage 中的角色核对';
});
const scopeLoading = ref(false);
const scopeFailed = ref(false);
// 部门管理、个人设置等全局页面仍然可达。超管可从系统管理创建首个部门。
const showDepartmentAccess = computed(() =>
  !projectId.value && !user.value?.is_super_admin &&
  ['/manage/workbench', '/manage/instances', '/manage/clusters'].includes(route.path),
);

async function loadScope() {
  if (scopeLoading.value) return;
  scopeLoading.value = true;
  try {
    await ensureProjects();
    scopeFailed.value = false;
  } catch {
    scopeFailed.value = true;
  } finally {
    scopeLoading.value = false;
  }
}

// 403 页不带侧栏；AI 助手保留侧栏但隐藏页签（聊天窗自带标题栏、自带会话列表）。
const showSidebar = computed(() => route.path !== '/manage/403');

// 菜单 active：按菜单叶子最长前缀匹配，详情页也保持所属菜单高亮（见 nav.ts activeNavPath）。
const activeMenu = computed(() => activeNavPath(route.path, navEntries.value, route.query.view));

// el-menu 分组展开：EP 的 default-openeds 非响应式，改为「当前路由所属分组
// 始终展开」——路由变化（含刷新/直达子路由）经 menuRef.open() 强制展开，
// unique-opened 保证手风琴互斥，用户手动展开/收起仍由 EP 内部状态承接。
const menuRef = ref<{ open: (index: string) => void } | null>(null);
const defaultOpeneds = ref<string[]>([]);
function groupValueOfMenuPath(menuPath: string): string | undefined {
  const group = navEntries.value.find(
    (entry): entry is NavGroup =>
      entry.type === 'group' && entry.children.some((child) => child.path === menuPath),
  );
  return group?.value;
}
watch(
  activeMenu,
  (menuPath) => {
    const group = groupValueOfMenuPath(menuPath);
    if (!group) return;
    if (defaultOpeneds.value.length === 0) defaultOpeneds.value = [group];
    // 折叠态（窄视口）分组靠 hover 弹出：menu.open() 会把弹出层永久钉住不收起
    if (collapsed.value && !phone.value) return;
    if (menuRef.value?.open) menuRef.value.open(group);
  },
  { immediate: true },
);
watch([menuRef, collapsed, phone], ([menu, isCollapsed, isPhone]) => {
  if ((isCollapsed && !isPhone) || !menu) return;
  const group = groupValueOfMenuPath(activeMenu.value);
  if (group) menu.open(group);
});

const MIN_POINT = 991;
function autoCollapse() {
  const small = window.innerWidth <= 660;
  if (phone.value !== small) closeNavigation();
  phone.value = small;
  collapsed.value = window.innerWidth <= MIN_POINT;
}
let sessionTimer: number | undefined;
let checking = false;
let disposed = false;
let initialCsrf = '';

async function refreshLoginStatus() {
  if (checking || disposed || logoutPending.value || !sessionReady.value) return;
  checking = true;
  try {
    const status = await manageApi.oidcStatus();
    if (disposed || logoutPending.value) return;
    if (AUTH_MODE === 'cookie' && (status?.session_source === 'none' || (initialCsrf && readCsrfToken() !== initialCsrf))) {
      sessionReady.value = false;
      manageSession.clear();
      resetProjectScope();
      if (status?.session_source === 'none') await router.replace('/manage/login');
      else window.location.reload();
      return;
    }
    oidcEnabled.value = !!status?.enabled;
    unified.value = oidcEnabled.value && status?.session_source === 'oidc';
  } catch {
    // 网络错误保留上一次已确认的登录方式，不把断网当成登出。
  } finally {
    checking = false;
  }
}

async function checkVisibleSession() {
  if (!document.hidden) await refreshLoginStatus();
}

onMounted(async () => {
  autoCollapse();
  window.addEventListener('resize', autoCollapse);
  // 刷新后恢复会话（issue #3）：storage 模式同步读 localStorage；cookie 模式
  // HttpOnly 会话前端不可读，由 restoreSession 调 GET /api/v1/auth/me 恢复
  // 内存用户，401/会话失效在其内部统一清理并跳登录页。
  // 恢复失败时已经跳往登录页。不要挂载子页面或继续发起需要登录的请求。
  if (!manageSession.isAuthenticated() && !(await restoreSession())) return;
  await loadScope();
  if (!manageSession.isAuthenticated()) return;
  if (disposed) return;
  sessionReady.value = true;
  initialCsrf = readCsrfToken();
  if (AUTH_MODE === 'cookie') {
    // 只读会话状态，不续期。退出另一个控制台后，原页面不再保留资产信息。
    window.addEventListener('focus', checkVisibleSession);
    window.addEventListener('pageshow', checkVisibleSession);
    document.addEventListener('visibilitychange', checkVisibleSession);
    sessionTimer = window.setInterval(checkVisibleSession, 30000);
  }
  await refreshLoginStatus();
});
onBeforeUnmount(() => {
  disposed = true;
  window.removeEventListener('resize', autoCollapse);
  window.removeEventListener('focus', checkVisibleSession);
  window.removeEventListener('pageshow', checkVisibleSession);
  document.removeEventListener('visibilitychange', checkVisibleSession);
  window.clearInterval(sessionTimer);
});

function toggleCollapsed() {
  collapsed.value = !collapsed.value;
}

// 跳转保留当前部门：AI/主机/仓库共用 project_id，丢掉 query 会落到"默认部门"。
function go(path: string) {
  closeNavigation();
  const query = projectId.value ? { project_id: projectId.value } : {};
  if (route.path === '/manage/instances' && (path === '/manage/ownership' || path === '/manage/instances')) {
    router.push({ path: route.path, query: { ...route.query, ...query, view: path === '/manage/ownership' ? 'ownership' : undefined } });
    return;
  }
  router.push({ path, query });
}

function gotoIndex() {
  go('/manage/workbench');
}

async function submitPassword() {
  if (passwordForm.new_password.length < 6) {
    MessagePlugin.warning('新密码至少 6 位');
    return;
  }
  passwordSaving.value = true;
  try {
    await manageApi.changePassword(passwordForm.old_password, passwordForm.new_password);
    MessagePlugin.success('密码已修改，请重新登录');
    passwordVisible.value = false;
    passwordForm.old_password = '';
    passwordForm.new_password = '';
    manageSession.clear();
    router.replace('/manage/login');
  } catch (error: any) {
    notifyError(error, '修改失败');
  } finally {
    passwordSaving.value = false;
  }
}

async function logout() {
  if (logoutPending.value) return;
  logoutPending.value = true;
  if (unified.value) {
    manageSession.clear();
    resetProjectScope();
    sessionReady.value = false;
    window.location.replace(manageApi.oidcLogoutUrl());
    return;
  }
  // Cookie 会话要等服务端确认吊销后再显示成功，避免离开页面时取消请求。
  try {
    await manageApi.logout();
  } catch {
    if (manageSession.isAuthenticated()) {
      MessagePlugin.error('未能确认退出，请检查网络后重试');
      return;
    }
    // 请求已返回未登录，拦截器会跳转登录页。
    resetProjectScope();
    return;
  } finally {
    logoutPending.value = false;
  }
  manageSession.clear();
  // 退出时一并清掉部门列表缓存与 LAST_PROJECT_ID，避免下一个账号继承作用域。
  resetProjectScope();
  MessagePlugin.success('已退出登录');
  router.replace('/manage/login');
}

provide('consoleLogout', logout);
provide('unifiedLogout', unified);
</script>

<style lang="less">
.user-pop-dark .sign-out {
  width: 100%;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  text-align: inherit;
  font: inherit;
}

@nav-bg-color: #111e48;
@nav-height: 48px;

// r48 Element Plus 迁移：顶栏自绘（原 t-head-menu 仅承载 logo/搜索/用户弹出，
// 无菜单项），用户弹出为 el-popover（popper 挂 body，样式经 popper-class 定制）。
.manage-console {
  min-width: 0;
  min-height: 100vh;
  background: var(--td-bg-color-page, #f5f7fa);

  .framework-top-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: @nav-height;
    padding-right: 16px;
    background-color: @nav-bg-color;

    .scope-picker {
      width: clamp(120px, 16vw, 220px);
      margin: 0 16px;
      flex-shrink: 0;
    }

    .console-logo {
      border: 0;
      padding: 0;
      width: 180px;
      height: 36px;
      flex-shrink: 0;
      margin-left: 24px;
      background: url('/tuxbuddy-logo-white.svg') no-repeat;
      background-size: contain;

      &:hover {
        cursor: pointer;
      }
    }

    .menu-container {
      display: flex;
      flex: 1;
      align-items: center;
      justify-content: center;
      min-width: 0;
    }

    .ark-console-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
      margin: 0 16px;
      padding: 6px 10px;
      border: 1px solid rgb(255 255 255 / 28%);
      border-radius: 5px;
      font-size: 13px;
      color: #fff;
      text-decoration: none;

      &:hover, &:focus-visible {
        background: rgb(255 255 255 / 14%);
      }
    }

    .user-entry {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      max-width: 200px;
      border: none;
      background: none;
      padding: 4px 0;
      font: inherit;
      color: #fff;
      cursor: pointer;
    }

    .user-name {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .user-info {
      width: 24px;
      flex-shrink: 0;
      height: 24px;
      margin-right: 8px;
      overflow: hidden;
      border-radius: 50%;
      background: url('@/assets/avatar.svg') no-repeat;
      background-size: cover;
    }
  }
}

// 深色用户弹出（el-popover 内容默认白底，复刻原版深色弹出）
.el-popover.el-popper.user-pop-dark {
  padding: 0;
  color: #fff;
  background-color: @nav-bg-color;
  border-color: rgb(255 255 255 / 12%);

  .user-pop-list {
    margin: 0;
    padding: 0;
    list-style: none;
    overflow: visible;

    li {
      cursor: pointer;
      list-style: none;
    }

    .header-pop-content {
      padding: 8px 16px;
      color: #fff;
      text-align: left;
      font-size: 13px;

      .info-list {
        display: block;
        width: 100%;
        color: inherit;
        text-align: left;
        cursor: pointer;
      }

      &:hover {
        color: #fff;
        background: rgb(255 255 255 / 8%);
      }
    }

    .avatar-wrap {
      .avatar {
        display: flex;
        align-items: center;
        padding: 10px 16px;
        color: rgb(255 255 255 / 70%);
      }

      .avatar-img {
        display: inline-block;
        width: 32px;
        height: 32px;
        margin-right: 10px;
        vertical-align: middle;
        border-radius: 50%;
        background: url('@/assets/avatar.svg') no-repeat;
        background-size: cover;
      }

      .name {
        flex: 1;
        max-width: 100px;
        display: inline-block;
      }
    }
  }
}
</style>

<style lang="less" scoped>
// scoped 块独立编译，引用不到上方全局块的变量，这里取同值
@nav-height: 48px;

.console-body {
  display: flex;
  min-height: calc(100vh - @nav-height);
}

.console-sidebar {
  flex-shrink: 0;
  background: #fff;
  border-right: 1px solid var(--td-component-border);

  .console-menu {
    // 与原版一致：无项目选择器，菜单直接铺满侧栏
    min-height: calc(100vh - @nav-height);
    border-right: none;

    &:not(.el-menu--collapse) {
      width: 232px;
    }
  }

  // 折叠按钮：原 t-menu operations 槽位的文字按钮改自绘（el-menu 折叠后宽度收窄，
  // 按钮固定在菜单底部）
  .console-menu__foot {
    display: flex;
    justify-content: center;
    padding: 8px 0 12px;
  }

  .console-menu__collapse {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    color: var(--td-text-color-secondary, rgba(0, 0, 0, 0.6));
    font-size: 16px;
    background: none;
    border: none;
    border-radius: 4px;
    cursor: pointer;

    &:hover {
      color: var(--el-color-primary);
      background: var(--el-color-primary-light-9);
    }
  }
}

.console-content {
  flex: 1;
  min-width: 0;
  background: #fff;

  &__inner {
    padding: 24px 16px 40px;
  }

  &.no-sidebar {
    background: #fff;
  }
}

.ellipsis {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.console-dialog-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}
</style>

<style lang="less" scoped>
/* ===== premium 点缀层（纯附加，不影响既有壳层规则）===== */
.console-menu :deep(.el-sub-menu__title > svg),
.console-menu :deep(.el-menu-item > svg) {
  margin-right: 8px;
}
@media (max-width: 991px) {
  .manage-console .framework-top-nav {
    padding-right: 10px;
    .console-logo {
      width: 32px;
      margin-left: 8px;
      background-size: auto 32px;
    }
    .scope-picker { margin: 0 8px; }
    .user-entry { max-width: 130px; }
    .menu-container { min-width: 0; }
    .menu-container :deep(.global-search-input-wrap) { width: 100%; min-width: 0; }
  }
  .console-content {
    overflow-x: auto;
  }
}
@media (max-width: 660px) {
  .manage-console .framework-top-nav {
    flex-wrap: wrap;
    min-height: 48px;
    height: auto;
    .scope-picker { width: min(36vw, 150px); }
    .menu-container:has(.global-search-input-wrap) {
      flex-basis: 100%;
      order: 4;
      padding: 6px 0 10px 10px;
    }
    .ark-console-link { margin: 0 8px 0 auto; padding: 5px 7px; }
    .user-entry { margin-left: auto; }
    .user-info { margin-right: 0; }
    .user-name { display: none; }
  }
  .console-content__inner { padding: 8px 12px 30px; }

  .console-path {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 8px;
  }

  .console-path :deep(.console-breadcrumb) {
    min-width: 0;
    margin: 0;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }

  .phone-menu {
    border-right: 0;
    :deep(.el-menu-item), :deep(.el-sub-menu__title) { gap: 8px; }
    :deep(.el-menu-item > span), :deep(.el-sub-menu__title > span) { min-width: 0; }
  }

  .open-navigation {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 0 10px;
    min-height: 44px;
    border-radius: 6px;
    border: 1px solid var(--el-border-color);
    background: var(--el-bg-color);
    color: var(--el-text-color-primary);
    font-size: 14px;
    cursor: pointer;
  }
}
.nav-section {
  padding: 12px 12px 4px 42px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.console-logo {
  transition: filter 0.2s ease, transform 0.2s ease;
}

.console-logo:hover {
  filter: drop-shadow(0 0 10px rgba(99, 102, 241, 0.55)) brightness(1.15);
  transform: translateY(-1px);
}

.manage-console {
  /* 与原版一致：内容区纯白底 */
  background: #fff;
}
</style>
