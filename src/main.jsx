import { createApp } from 'vue';
import useClipboard from 'vue-clipboard3';
import App from './App.vue';
import router from './router';
import { pinia } from './store';

// TDesign 基础 token 样式；组件本体与组件级样式由 vite.config.mts 里的
// unplugin-vue-components + TDesignResolver 按需注入，不再全量注册
// （此前 app.use(TDesign) 把 ~90 个组件全部打进 entry）。
import 'tdesign-vue-next/es/style/index.css';
import 'element-plus/theme-chalk/el-message.css';
import 'element-plus/theme-chalk/el-message-box.css';
import 'element-plus/theme-chalk/el-notification.css';
import 'element-plus/theme-chalk/el-loading.css';
import 'element-plus/theme-chalk/el-overlay.css';
import '@/style/element-theme.css';
import '@/style/index.less';
import { initVersionCheck } from '@/utils/versionCheck';
import MIcon from './manage/element';
import MTable from './manage/components/MTable.vue';

const app = createApp(App);
const { toClipboard } = useClipboard();

// AI 聊天组件只能在对应页面局部引入，禁止把 @tdesign-vue-next/chat 注册到全局。
// 该包的全量入口会加载 tdesign-web-components 的全局样式和自定义元素，
// 影响主框架的弹层、下拉框等组件。
app.use(pinia);
app.use(router);

app.component('t-page-header');

// r48：控制台图标平替（t-icon 字符串名 → Element Plus 图标，见 manage/element.ts）
app.component('MIcon', MIcon);
// TDesign t-table 适配层（columns 配置数组 + colKey 插槽语义保留，见 MTable.vue）
app.component('MTable', MTable);

// 挂载到全局属性
app.config.globalProperties.$copyText = toClipboard;

// 白屏调试：仅在开发模式下把致命异常叠加显示到页面，生产只打 console.error。
// ResizeObserver loop 是浏览器无害警告（组件在同一帧触发重复通知），统一过滤。
const IGNORED_ERRORS = [
  'parentNode',
  'ResizeObserver loop',
];
function isBenign(msg) {
  return IGNORED_ERRORS.some((s) => String(msg ?? '').includes(s));
}

/** showFatalError：显示启动失败原因，避免应用停留在空白页。 */
function showFatalError(label, err) {
  if (isBenign(err?.message ?? err)) return;
  console.error(label, err);
  if (import.meta.env.DEV) {
    try {
      const root = document.getElementById('app');
      if (!root) return;
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;padding:12px;background:#fff5f5;color:#a8071a;border:1px solid #ff7875;border-radius:6px;font:12px/1.6 monospace;max-height:40vh;overflow:auto;white-space:pre-wrap;';
      box.textContent = `${label}\n${(err && (err.stack || err.message)) || String(err)}`;
      root.appendChild(box);
    } catch { /* ignore */ }
  }
}

app.config.errorHandler = (err) => {
  showFatalError('[Vue errorHandler]', err);
};
window.addEventListener('error', (e) => {
  if (isBenign(e?.message)) return;
  showFatalError('[window.onerror]', e.error || new Error(e.message));
});
window.addEventListener('unhandledrejection', (e) => {
  showFatalError('[unhandledrejection]', e.reason);
});

try {
  app.mount('#app');
} catch (e) {
  showFatalError('[app.mount failed]', e);
}

// 初始化版本检查服务（v2.0: 多层防御，用户无感知刷新）
// - 第1层: 全局捕获 chunk 加载错误 → 自动静默刷新
// - 第2层: 后台轮询检测新版本 → 下次路由导航时自动刷新
// - 第3层: 跨 Tab 广播同步
initVersionCheck();
