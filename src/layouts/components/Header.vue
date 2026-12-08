<template>
  <div class="framework-top-nav">
    <t-head-menu v-model="active" theme="dark" height="56px" expand-type="popup" @change="onChange">
      <template #logo>
        <div class="logo" title="点击回到首页" @click="gotoIndex" />
      </template>
      <div class="menu-container"></div>
      <div>
        <search-input ref="SearchInputRef" class="ml20" />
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
                  <span v-if="avatar" class="avatar-img" :style="`background-image:url(${avatar})`"></span>
                  <span v-else class="avatar-img" />
                  <span :title="username" class="name ellipsis">{{ username }}</span>
                </div>
              </li>
              <li
                v-for="item in globalMenus"
                :key="item.pid"
                class="t-menu__item t-menu__item--plain header-pop-content"
                @click="$router.push(item.route_path)"
              >
                <a id="header-link" class="info-list">{{ item.name }}</a>
              </li>
              <li class="t-menu__item t-menu__item--plain header-pop-content" @click="onLogout">
                <a id="header-logout" class="info-list">退出</a>
              </li>
            </ul>
          </template>
          <div style="display: flex; align-items: center">
            <div v-if="avatar" class="user-info" :style="`background-image:url(${avatar});margin-right: 8px;`"></div>
            <div v-else class="user-info" />
            {{ username }}
          </div>
        </t-popup>
      </template>
    </t-head-menu>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { getTabRouterStore } from '@/store/modules/tab-router';
import { getUserStore } from '@/store/modules/user';
import SearchInput from '@/pages/project/components/searchInput.vue';

// 定义接口
interface GlobalMenu {
  pid: string;
  name: string;
  route_path: string;
}

// 响应式数据
const active = ref<string | null>(null);
const globalMenus = computed<GlobalMenu[]>(() => {
  const globalList: any[] = MenuList.value?.global || [];
  return globalList
    .filter((v: any) => v?.menu?.name !== '数据总览' && v?.menu?.name !== '定时任务' && v?.menu?.name !== '权限管理')
    .sort((a: any, b: any) => (a?.menu?.weight || 0) - (b?.menu?.weight || 0))
    .map((t: any) => t.menu);
});

// 获取路由实例
const router = useRouter();
const route = useRoute();

// 模板引用
const SearchInputRef = ref<any>(null);

// 计算属性
const tabRouterList = computed(() => getTabRouterStore().tabRouterList);

const MenuList = computed(() => getUserStore().MenuList);

const userInfo = computed(() => getUserStore().userInfo || {});

const username = computed(() => {
  const info = userInfo.value || {};
  return info?.login_name || info?.user?.login_name || '';
});

const avatar = computed(() => {
  const info = userInfo.value || {};
  return info?.photo || info?.user?.photo ? info?.photo || info?.user?.photo : null;
});

// 监听器
watch(
  () => route.path,
  (newPath: string) => {
    if (newPath.indexOf('/permission/') > -1) {
      active.value = null;
    }
  },
  { immediate: true },
);

// 生命周期钩子

const gotoIndex = (): void => {
  active.value = null;
  router.push('/home');
};

const onChange = (url: string): void => {
  if (!url) return;
  // 顶部导航项都是控制台内部路由（形如 /manage/instances?xxx=1）。
  // 旧实现在 url 已带 query 时再拼 "?project_id=..."，会拼出 "??" 并把当前部门的
  // 作用域丢掉（页面回落到记忆值/最新项目）。这里统一按 URL 解析后合并 query，
  // 并沿用当前页面或记忆里的项目 id。
  const [rawPath, rawQuery = ''] = String(url).split('?');
  const internal = rawPath.startsWith('/') && !rawPath.startsWith('//');
  if (!internal) {
    active.value = null;
    window.open(url, '_blank');
    return;
  }
  const params = new URLSearchParams(rawQuery);
  const projectId = String(route.query.project_id || localStorage.getItem('LAST_PROJECT_ID') || '');
  if (projectId && rawPath.startsWith('/manage') && !params.has('project_id')) {
    params.set('project_id', projectId);
  }
  const query: Record<string, string> = {};
  params.forEach((value, key) => {
    query[key] = value;
  });
  router.push(Object.keys(query).length ? { path: rawPath, query } : { path: rawPath });
};

const onLogout = async (): Promise<void> => {
  await getUserStore().logout();
  router.push('/login');
};
</script>

<style lang="less">
@nav-bg-color: #111e48;

@nav-height: 48px;

.framework-top-nav {
  min-width: 1000px;
  .monitor-center {
    color: rgba(255, 255, 255, 0.7);
    cursor: pointer;
    display: flex;
    align-items: center;
    padding: 0 8px;
  }

  .logo {
    width: 180px;
    height: 36px;
    margin-left: 24px;
    background: url('@/assets/logo-white.png') no-repeat;
    background-size: contain;

    &:hover {
      cursor: pointer;
    }
  }
  .menu-container {
    display: flex;
    align-items: center;
    min-width: 30%;
    .menu-item {
      display: flex;
      margin: 0 32px;
      gap: 16px;
    }
  }

  .t-head-menu__inner {
    height: @nav-height;
  }
  .avatar-wrap {
    .avatar {
      display: flex;
      align-items: center;
      padding: 10px 16px;
      color: #737a96;
    }

    .avatar-img {
      display: inline-block;
      width: 32px;
      height: 32px;
      margin-right: 10px;
      vertical-align: middle;
      background-size: cover;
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
  .t-head-menu {
    .t-menu {
      margin-top: 8px;
    }

    .t-menu__popup {
      top: @nav-height;
    }

    .t-menu__operations {
      height: @nav-height !important;
      line-height: @nav-height !important;

      &:not(:empty) {
        overflow: visible !important;
      }
    }

    .t-menu__options {
      height: @nav-height !important;
      overflow: visible !important;
      line-height: @nav-height !important;

      .t-menu__popup-wrapper {
        margin: 0;
      }

      &:not(:empty) .t-icon {
        width: 14px;
        height: 14px;
        padding: 0;
        margin-right: 0;
        line-height: 14px;
      }
    }

    .t-menu__item {
      height: 32px;
      min-width: 98px !important;
      line-height: 32px;
      color: rgba(255, 255, 255, 0.7);
      border-radius: 6px;
      padding: 0 8px;

      &.t-is-active {
        color: #fff;
        background-color: rgba(0, 82, 217, 0.55);
      }
      .t-button-link:hover,
      a:hover {
        color: #fff;
      }
    }
  }

  .t-menu--dark {
    &.t-head-menu {
      background-color: @nav-bg-color;

      .t-menu__popup {
        background-color: @nav-bg-color;
      }
    }

    .t-menu__item:hover:not(.t-is-active):not(.t-is-opened):not(.t-is-disabled) {
      &:hover {
        color: rgba(255, 255, 255, 0.55);
        background-color: #3e435a;
      }

      &:focus {
        color: rgba(255, 255, 255, 0.55);
        background-color: #3e435a;
      }
    }
  }
  .user-info {
    width: 24px;
    height: 24px;
    color: #fff;
    overflow: hidden;
    cursor: pointer;
    border-radius: 50%;
    background: url('@/assets/avatar.svg') no-repeat;
    background-size: cover;
  }
  div[id='robotInfoPop'] {
    .t-popup__content {
      padding: 0;
      height: 80%;
    }
  }
  div[id='userInfoPop'] {
    margin-right: 16px;
    //color: #fff;
    .header-pop-content {
      padding-right: 16px;
      padding-left: 16px;
      justify-content: flex-start;
    }

    .info-list {
      width: 100%;
      text-align: left;
    }
    .t-popup__content {
      background-color: @nav-bg-color !important;
    }
  }
}
.t-menu--dark {
  .t-popup__content {
    background-color: @nav-bg-color !important;
  }
}
</style>
