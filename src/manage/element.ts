/**
 * 控制台 Element Plus 迁移（r48）共享层。
 *
 * MIcon：t-icon 字符串图标名的平替组件——迁移期模板里 `<t-icon name="x" />`
 * 机械替换为 `<MIcon name="x" />`，图标本体经 ICON_MAP 指到
 * @element-plus/icons-vue 组件。尺寸沿用图标库默认（1em 继承字体），
 * 颜色继承 currentColor，与原 t-icon 行为一致。
 */
import { computed, defineComponent, h, type PropType } from 'vue';
import * as ElementIcons from '@element-plus/icons-vue';

type IconComponent = (typeof ElementIcons)[keyof typeof ElementIcons];

/** 旧 t-design 图标名 → Element Plus 图标组件。 */
export const ICON_MAP: Record<string, IconComponent> = {
  add: ElementIcons.Plus,
  app: ElementIcons.Grid,
  chart: ElementIcons.TrendCharts,
  chat: ElementIcons.ChatDotRound,
  'check-circle-filled': ElementIcons.CircleCheckFilled,
  'chevron-down': ElementIcons.ArrowDown,
  'chevron-left': ElementIcons.ArrowLeft,
  delete: ElementIcons.Delete,
  desktop: ElementIcons.Monitor,
  download: ElementIcons.Download,
  ellipsis: ElementIcons.MoreFilled,
  'error-circle-filled': ElementIcons.CircleCloseFilled,
  'file-export': ElementIcons.Document,
  'file-paste': ElementIcons.Document,
  filter: ElementIcons.Filter,
  'git-branch': ElementIcons.Connection,
  'help-circle': ElementIcons.QuestionFilled,
  link: ElementIcons.Link,
  loading: ElementIcons.Loading,
  'lock-on': ElementIcons.Lock,
  'precise-monitor': ElementIcons.Aim,
  refresh: ElementIcons.Refresh,
  search: ElementIcons.Search,
  secured: ElementIcons.Checked,
  server: ElementIcons.Platform,
  setting: ElementIcons.Setting,
  upload: ElementIcons.Upload,
  user: ElementIcons.User,
  'user-add': ElementIcons.UserFilled,
  'view-list': ElementIcons.Menu,
};

export default defineComponent({
  name: 'MIcon',
  props: {
    name: { type: String as PropType<string>, required: true },
  },
  setup(props) {
    const icon = computed<IconComponent | undefined>(() => ICON_MAP[props.name]);
    return () => {
      const comp = icon.value;
      // 根元素用 <i>：EP 折叠菜单会用 span 选择器隐藏 title 里的文字，
      // MIcon 若用 span 会被连带隐藏（对齐 EP el-icon 自身的 <i> 惯例）
      return h('i', { class: 'm-icon' }, comp ? [h(comp)] : []);
    };
  },
});
