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
        <GlobalSearch v-if="sessionReady" :key="projectId" />
      </div>
      <el-popover
        placement="bottom-end"
        trigger="hover"
        :width="160"
        :show-arrow="false"
        popper-class="user-pop-dark"
        popper-style="padding: 0; margin-top: 14px; min-width: 160px"
      >
        <template #reference>
          <div class="user-entry">
            <div class="user-info" />
            {{ username }}
          </div>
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
          <li v-if="oidcEnabled" class="header-pop-content" @click="ssoLogout">
            <a class="info-list">退出统一身份</a>
          </li>
          <li class="header-pop-content" @click="logout">
            <a class="info-list">退出</a>
          </li>
        </ul>
      </el-popover>
    </div>

    <div v-if="sessionReady" class="console-body">
      <aside v-if="showSidebar" class="console-sidebar">
        <!-- 侧栏按 nav.ts 的观测域结构渲染（issue #10 + epic TuxBuddy#17 验收①）：
             观测域分组居前（含 §十 四层观测导航），管理域（含软件仓库）收敛进
             「系统管理」；分组/标题/超管过滤的唯一数据源在 nav.ts。 -->
        <el-menu
          ref="menuRef"
          class="console-menu"
          :default-active="activeMenu"
          :default-openeds="defaultOpeneds"
          :collapse="collapsed"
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
          <div class="console-menu__foot">
            <button type="button" class="console-menu__collapse" @click="toggleCollapsed">
              <MIcon name="view-list" />
            </button>
          </div>
        </el-menu>
      </aside>

      <main class="console-content" :class="{ 'no-sidebar': !showSidebar }">
        <div class="console-content__inner">
          <ConsoleBreadcrumb />
          <router-view :key="`${route.path}-${projectId}`" />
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
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage as MessagePlugin } from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import { manageApi, manageSession, restoreSession } from '@/manage/api';
import { resetProjectScope, useProjectScope } from '@/manage/projectScope';
import { activeNavPath, visibleNavEntries, type NavEntry, type NavGroup } from '@/manage/nav';
import GlobalSearch from '@/manage/components/GlobalSearch.vue';
import ConsoleBreadcrumb from '@/manage/components/ConsoleBreadcrumb.vue';

const route = useRoute();
const router = useRouter();
const user = computed(() => manageSession.user());
const username = computed(() => user.value?.username || '');
// 侧栏结构（issue #10 + epic #17）：观测域分组（四层观测导航）+ 系统管理收敛，超管项按身份过滤。
const navEntries = computed<NavEntry[]>(() => visibleNavEntries(user.value?.is_super_admin === true, ownershipEnabled.value));
const passwordVisible = ref(false);
const passwordSaving = ref(false);
const passwordForm = reactive({ old_password: '', new_password: '' });
const { projects, projectId, ensureProjects, switchProject } = useProjectScope();
const ownershipEnabled = ref(true);
provide('reportOwnershipStatus', (id: number, enabled: boolean) => {
  if (id === projectId.value) ownershipEnabled.value = enabled;
});
watch(projectId, () => { ownershipEnabled.value = true; });
const collapsed = ref(false);
// cookie 模式会话恢复异步完成：恢复前不挂载子页面，避免页面 setup 把用户判成未登录。
const sessionReady = ref(false);
const oidcEnabled = ref(false);

// 403 页不带侧栏；AI 助手保留侧栏但隐藏页签（聊天窗自带标题栏、自带会话列表）。
const showSidebar = computed(() => route.path !== '/manage/403');

function getScrollParent() {
  return document.querySelector('.console-content');
}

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
    if (collapsed.value) return;
    if (menuRef.value?.open) menuRef.value.open(group);
  },
  { immediate: true },
);
watch([menuRef, collapsed], ([menu, isCollapsed]) => {
  if (isCollapsed || !menu) return;
  const group = groupValueOfMenuPath(activeMenu.value);
  if (group) menu.open(group);
});

const MIN_POINT = 991;
function autoCollapse() {
  collapsed.value = window.innerWidth <= MIN_POINT;
}
onMounted(async () => {
  autoCollapse();
  window.addEventListener('resize', autoCollapse);
  // 刷新后恢复会话（issue #3）：storage 模式同步读 localStorage；cookie 模式
  // HttpOnly 会话前端不可读，由 restoreSession 调 GET /api/v1/auth/me 恢复
  // 内存用户，401/会话失效在其内部统一清理并跳登录页。
  try {
    if (!manageSession.isAuthenticated()) {
      await restoreSession();
    }
    if (manageSession.isAuthenticated()) await ensureProjects().catch(() => []);
  } finally {
    sessionReady.value = true;
  }
  // 退出统一身份入口仅在 OIDC 启用时展示（探测失败静默隐藏，不影响本地退出）。
  try {
    const status = await manageApi.oidcStatus();
    oidcEnabled.value = !!status?.enabled;
  } catch {
    oidcEnabled.value = false;
  }
});
onBeforeUnmount(() => window.removeEventListener('resize', autoCollapse));

function toggleCollapsed() {
  collapsed.value = !collapsed.value;
}

// 跳转保留当前部门：AI/主机/仓库共用 project_id，丢掉 query 会落到"默认部门"。
function go(path: string) {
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

function logout() {
  // cookie 模式必须让服务端吊销会话（否则复制的 Cookie 依然有效）；storage 模式为本地清理。
  manageApi.logout().catch(() => {});
  manageSession.clear();
  // 退出时一并清掉部门列表缓存与 LAST_PROJECT_ID，避免下一个账号继承作用域。
  resetProjectScope();
  MessagePlugin.success('已退出登录');
  router.replace('/manage/login');
}

function ssoLogout() {
  // 后端 /oidc/logout 先清本地会话 Cookie 再跳 zeus endsession；前端同步清本地状态。
  manageSession.clear();
  resetProjectScope();
  window.location.assign(manageApi.oidcLogoutUrl());
}
</script>

<style lang="less">
@nav-bg-color: #111e48;
@nav-height: 48px;

// r48 Element Plus 迁移：顶栏自绘（原 t-head-menu 仅承载 logo/搜索/用户弹出，
// 无菜单项），用户弹出为 el-popover（popper 挂 body，样式经 popper-class 定制）。
.manage-console {
  min-width: 1000px;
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
      min-width: 30%;
    }

    .user-entry {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      color: #fff;
      cursor: pointer;
    }

    .user-info {
      width: 24px;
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
@media (max-width: 760px) {
  .manage-console .framework-top-nav {
    .console-logo {
      width: 32px;
      margin-left: 8px;
      background-size: auto 32px;
    }
    .scope-picker { margin: 0 8px; }
    .menu-container { min-width: 0; }
    .menu-container :deep(.global-search-input-wrap) { width: 100%; min-width: 0; }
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
