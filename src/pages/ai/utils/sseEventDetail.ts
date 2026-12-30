import type { InjectionKey, Ref } from 'vue';

/** 进展面板 / 详情正文格式（工具输出多为 plaintext） */
export type SseEventDetailFormat = 'plaintext' | 'markdown';

export interface SseEventDetailOpenOptions {
  /** 面板标题，如 tool 的 name */
  title: string;
  /** 面板正文 */
  content: string;
  format?: SseEventDetailFormat;
  /** 后台到达的进度不应占据窄屏上的整个会话。 */
  automatic?: boolean;
}

export type SseEventDetailOpener = (options: SseEventDetailOpenOptions) => void;

/** SseEventCard 等 inject；由 AIChatWindow 提供，打开 Progress 侧栏并写入下方三个 ref */
export const SSE_EVENT_DETAIL_OPENER_KEY: InjectionKey<SseEventDetailOpener> =
  Symbol('sseEventDetailOpener');

/** Progress.vue inject：与工具详情联动 */
export const PROGRESS_PANEL_TITLE_KEY: InjectionKey<Ref<string>> = Symbol(
  'progressPanelTitle',
);
export const PROGRESS_PANEL_BODY_KEY: InjectionKey<Ref<string>> = Symbol(
  'progressPanelBody',
);
export const PROGRESS_PANEL_FORMAT_KEY: InjectionKey<
  Ref<SseEventDetailFormat>
> = Symbol('progressPanelFormat');
