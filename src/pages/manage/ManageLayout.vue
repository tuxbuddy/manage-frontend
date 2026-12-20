<template>
  <!-- 复刻原版壳层：深色顶栏(logo/全局 IP 搜索/用户弹出) + 侧边菜单(项目选择器/折叠) +
       页签路由 + 面包屑 + 内容区；右下角返回顶部。 -->
  <div class="manage-console">
    <div class="framework-top-nav">
      <t-head-menu theme="dark" expand-type="popup">
        <template #logo>
          <div class="console-logo" title="点击回到首页" @click="gotoIndex" />
        </template>
        <div class="menu-container">
          <GlobalSearch />
        </div>
        <template #operations>
          <t-popup
            id="userInfoPop"
            :overlay-style="{ marginTop: '18px', paddingBottom: '10px', minWidth: '160px' }"
            placement="bottom"
            attach="#userInfoPop"
          >
            <template #content>
              <ul class="t-menu__popup-wrapper" style="overflow: visible">
                <li class="avatar-wrap">
                  <div class="avatar">
                    <span class="avatar-img" />
                    <span class="name ellipsis" :title="username">{{ username }}</span>
                  </div>
                </li>
                <li
                  v-if="user?.is_super_admin"
                  class="t-menu__item t-menu__item--plain header-pop-content"
                  @click="router.push('/manage/audit')"
                >
                  <a class="info-list">操作记录</a>
                </li>
                <li class="t-menu__item t-menu__item--plain header-pop-content" @click="passwordVisible = true">
                  <a class="info-list">重置密码</a>
                </li>
                <li
                  v-if="oidcEnabled"
                  class="t-menu__item t-menu__item--plain header-pop-content"
                  @click="ssoLogout"
                >
                  <a class="info-list">退出统一身份</a>
                </li>
                <li class="t-menu__item t-menu__item--plain header-pop-content" @click="logout">
                  <a class="info-list">退出</a>
                </li>
              </ul>
            </template>
            <div class="user-entry">
              <div class="user-info" />
              {{ username }}
            </div>
          </t-popup>
        </template>
      </t-head-menu>
    </div>

    <div v-if="sessionReady" class="console-body">
      <aside v-if="showSidebar" class="console-sidebar">
        <!-- 侧栏按 nav.ts 的观测域结构渲染（issue #10 + epic TuxBuddy#17 验收①）：
             观测域分组居前（含 §十 四层观测导航），管理域（含软件仓库）收敛进
             「系统管理」；分组/标题/超管过滤的唯一数据源在 nav.ts。 -->
        <t-menu
          class="console-menu"
          width="232px"
          theme="light"
          :value="activeMenu"
          :expanded="expandedMenus"
          @expanded-change="(v: string[]) => (expandedMenus = v)"
          :collapsed="collapsed"
          expand-mutually
        >
          <template v-for="entry in navEntries">
            <t-menu-item v-if="entry.type === 'leaf'" :key="entry.path" :value="entry.path" @click="go(entry.path)">
              <template v-if="entry.icon" #icon><t-icon :name="entry.icon" /></template>
              {{ entry.title }}
            </t-menu-item>
            <t-submenu v-else :key="entry.value" :value="entry.value">
              <template #icon><t-icon :name="entry.icon" /></template>
              <template #title>{{ entry.title }}</template>
              <t-menu-item
                v-for="child in entry.children"
                :key="child.path"
                :value="child.path"
                @click="go(child.path)"
              >
                {{ child.title }}
              </t-menu-item>
            </t-submenu>
          </template>
          <template #operations>
            <t-button variant="text" shape="square" class="console-menu__collapse" @click="toggleCollapsed">
              <template #icon><t-icon name="view-list" /></template>
            </t-button>
          </template>
        </t-menu>
      </aside>

      <main class="console-content" :class="{ 'no-sidebar': !showSidebar }">
        <div class="console-content__inner">
          <ConsoleBreadcrumb />
          <router-view :key="`${route.path}-${reloadKey}`" />
        </div>
      </main>
    </div>

    <!-- TDesign BackTop 合法 theme 只有 light/primary/dark（此前 circle 触发 prop 校验告警） -->
    <t-back-top :target="getScrollParent" theme="primary" size="small" :visible-height="360" :offset="[20, 144]" />

    <t-dialog v-model:visible="passwordVisible" header="重置密码" :footer="false" width="420px" :close-on-overlay-click="false">
      <t-form :data="passwordForm" label-align="top" @submit="submitPassword">
        <t-form-item label="原密码">
          <t-input v-model="passwordForm.old_password" type="password" />
        </t-form-item>
        <t-form-item label="新密码" help="至少 6 位">
          <t-input v-model="passwordForm.new_password" type="password" />
        </t-form-item>
        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="passwordVisible = false">取消</t-button>
            <t-button theme="primary" type="submit" :loading="passwordSaving">确认</t-button>
          </t-space>
        </div>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { manageApi, manageSession, restoreSession } from '@/manage/api';
import { resetProjectScope } from '@/manage/projectScope';
import { activeNavPath, visibleNavEntries, type NavEntry, type NavGroup } from '@/manage/nav';
import GlobalSearch from '@/manage/components/GlobalSearch.vue';
import ConsoleBreadcrumb from '@/manage/components/ConsoleBreadcrumb.vue';

const route = useRoute();
const router = useRouter();
const user = computed(() => manageSession.user());
const username = computed(() => user.value?.username || '');
// 侧栏结构（issue #10 + epic #17）：观测域分组（四层观测导航）+ 系统管理收敛，超管项按身份过滤。
const navEntries = computed<NavEntry[]>(() => visibleNavEntries(user.value?.is_super_admin === true));
const passwordVisible = ref(false);
const passwordSaving = ref(false);
const passwordForm = reactive({ old_password: '', new_password: '' });
const reloadKey = ref(0);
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
const activeMenu = computed(() => activeNavPath(route.path, navEntries.value));

// 分组展开态受控（t-menu 非受控时刷新/直达子路由会整组收起，且个别分区路由
// 会丢失展开态）：当前路由所属分组始终展开，用户手动展开/收起经事件回写。
const expandedMenus = ref<string[]>([]);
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
    if (group && !expandedMenus.value.includes(group)) {
      expandedMenus.value = [...expandedMenus.value, group];
    }
  },
  { immediate: true },
);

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
  const raw = route.query.project_id;
  const projectId = Array.isArray(raw) ? raw[0] : raw;
  router.push(projectId ? { path, query: { project_id: projectId } } : path);
}

function gotoIndex() {
  router.push('/manage/dashboard');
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

.manage-console {
  min-width: 1000px;
  min-height: 100vh;
  background: var(--td-bg-color-page, #f5f7fa);

  .framework-top-nav {
    .t-head-menu {
      &.t-menu--dark {
        background-color: @nav-bg-color;

        .t-menu__popup {
          background-color: @nav-bg-color;
        }
      }
    }

    .t-head-menu__inner {
      height: @nav-height;
    }

    .console-logo {
      width: 180px;
      height: 36px;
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

    .t-menu__operations {
      height: @nav-height !important;
      line-height: @nav-height !important;

      &:not(:empty) {
        overflow: visible !important;
      }
    }

    .user-entry {
      display: flex;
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

    div[id='userInfoPop'] {
      margin-right: 16px;

      .header-pop-content {
        padding-right: 16px;
        padding-left: 16px;
        color: #fff;
        justify-content: flex-start;
      }

      .info-list {
        width: 100%;
        text-align: left;
        cursor: pointer;
      }

      .t-popup__content {
        background-color: @nav-bg-color !important;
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
}

.t-menu--dark {
  .t-popup__content {
    background-color: @nav-bg-color !important;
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
