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

    <div class="console-body">
      <aside v-if="showSidebar" class="console-sidebar">
        <t-menu
          class="console-menu"
          width="232px"
          theme="light"
          :value="activeMenu"
          :collapsed="collapsed"
          expand-mutually
        >
          <!-- 工作台置顶（issue #6）：运维以任务/事件为入口，CRUD 页面保留 -->
          <t-menu-item value="/manage/workbench" @click="go('/manage/workbench')">
            <template #icon><t-icon name="app" /></template>
            工作台
          </t-menu-item>
          <t-menu-item value="/manage/dashboard" @click="go('/manage/dashboard')">
            <template #icon><t-icon name="dashboard" /></template>
            {{ TERMS.PROJECT }}总览
          </t-menu-item>
          <t-submenu value="/manage/instance-group">
            <template #icon><t-icon name="desktop" /></template>
            <template #title>主机管理</template>
            <!-- 顺序对齐原版运行态：环境在前、主机在后（原版路由定义相同）。 -->
            <t-menu-item value="/manage/clusters" @click="go('/manage/clusters')">
              {{ TERMS.CLUSTER }}
            </t-menu-item>
            <t-menu-item value="/manage/instances" @click="go('/manage/instances')">
              {{ TERMS.INSTANCE }}
            </t-menu-item>
          </t-submenu>
          <t-submenu value="/manage/diag-group">
            <template #icon><t-icon name="secured" /></template>
            <template #title>系统诊断</template>
            <t-menu-item value="/manage/commands" @click="go('/manage/commands')">
              命令助手
            </t-menu-item>
            <t-menu-item value="/manage/operations" @click="go('/manage/operations')">
              运维任务
            </t-menu-item>
          </t-submenu>
          <t-menu-item value="/manage/monitoring" @click="go('/manage/monitoring')">
            <template #icon><t-icon name="chart" /></template>
            整机监控
          </t-menu-item>
          <t-menu-item value="/manage/ai" @click="go('/manage/ai')">
            <template #icon><t-icon name="chat" /></template>
            AI 智能助手
          </t-menu-item>
          <t-submenu value="/manage/repo-group">
            <template #icon><t-icon name="server" /></template>
            <template #title>软件仓库</template>
            <t-menu-item value="/manage/repositories" @click="go('/manage/repositories')">
              仓库管理
            </t-menu-item>
            <t-menu-item value="/manage/repository-tasks" @click="go('/manage/repository-tasks')">
              任务总览
            </t-menu-item>
            <t-menu-item value="/manage/repository-nodes" @click="go('/manage/repository-nodes')">
              仓库节点
            </t-menu-item>
            <t-menu-item value="/manage/repository-sources" @click="go('/manage/repository-sources')">
              上游源
            </t-menu-item>
          </t-submenu>
          <t-submenu value="/manage/setting-group">
            <template #icon><t-icon name="setting" /></template>
            <template #title>设置</template>
            <t-menu-item value="/manage/projects" @click="go('/manage/projects')">
              {{ TERMS.PROJECT }}信息
            </t-menu-item>
            <t-menu-item value="/manage/organization" @click="go('/manage/organization')">
              组织架构
            </t-menu-item>
            <t-menu-item value="/manage/plugins" @click="go('/manage/plugins')">
              插件管理
            </t-menu-item>
            <t-menu-item value="/manage/agents" @click="go('/manage/agents')">
              节点准入
            </t-menu-item>
            <t-menu-item value="/manage/artifacts" @click="go('/manage/artifacts')">
              物料管理
            </t-menu-item>
            <t-menu-item v-if="user?.is_super_admin" value="/manage/users" @click="go('/manage/users')">
              用户管理
            </t-menu-item>
            <t-menu-item v-if="user?.is_super_admin" value="/manage/audit" @click="go('/manage/audit')">
              操作记录
            </t-menu-item>
          </t-submenu>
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

    <t-back-top :target="getScrollParent" theme="circle" size="small" :visible-height="360" :offset="[20, 144]" />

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
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { AUTH_MODE, manageApi, manageSession } from '@/manage/api';
import { TERMS } from '@/manage/terms';
import { resetProjectScope } from '@/manage/projectScope';
import GlobalSearch from '@/manage/components/GlobalSearch.vue';
import ConsoleBreadcrumb from '@/manage/components/ConsoleBreadcrumb.vue';

const route = useRoute();
const router = useRouter();
const user = computed(() => manageSession.user());
const username = computed(() => user.value?.username || '');
const passwordVisible = ref(false);
const passwordSaving = ref(false);
const passwordForm = reactive({ old_password: '', new_password: '' });
const reloadKey = ref(0);
const collapsed = ref(false);

// 403 页不带侧栏；AI 助手保留侧栏但隐藏页签（聊天窗自带标题栏、自带会话列表）。
const showSidebar = computed(() => route.path !== '/manage/403');

function getScrollParent() {
  return document.querySelector('.console-content');
}

// 菜单 active：取 path 前三段；仓库运维旧收敛页高亮到仓库管理。
const activeMenu = computed(() => {
  const segments = route.path.split('/').filter(Boolean).slice(0, 3);
  const prefix = `/${segments.join('/')}`;
  if (prefix === '/manage/repository-ops') return '/manage/repositories';
  return prefix;
});

const MIN_POINT = 991;
function autoCollapse() {
  collapsed.value = window.innerWidth <= MIN_POINT;
}
onMounted(async () => {
  autoCollapse();
  window.addEventListener('resize', autoCollapse);
  if (!manageSession.isAuthenticated()) {
    if (AUTH_MODE !== 'cookie') {
      router.replace('/manage/login');
      return;
    }
    // cookie 模式：HttpOnly 会话前端不可读，刷新后用 /auth/me 恢复用户；
    // 401 会话失效由 api.ts 拦截器统一清理并跳登录。
    try {
      const data = await manageApi.me();
      manageSession.save(undefined, data.user);
    } catch {
      router.replace('/manage/login');
    }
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
  void manageApi.logout().catch(() => {});
  manageSession.clear();
  // 退出时一并清掉部门列表缓存与 LAST_PROJECT_ID，避免下一个账号继承作用域。
  resetProjectScope();
  MessagePlugin.success('已退出登录');
  router.replace('/manage/login');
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
