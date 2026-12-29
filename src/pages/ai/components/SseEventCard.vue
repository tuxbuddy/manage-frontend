<template>
  <div :class="['sse-event', `sse-event--${type}`]">
    <div class="sse-event__block">
      <!-- 统一头部：左侧图标+标题，右侧展开按钮或调用状态 -->
      <div
        :class="[
          'sse-event__head',
          'sse-event__head--unified',
          headInteractive ? 'sse-event__head--clickable' : '',
          review ? 'sse-event__head--review' : '',
        ]"
        :role="headInteractive ? 'button' : undefined"
        :aria-label="review && toolMergedDetailOpenable ? '查看详情' : undefined"
        :tabindex="headInteractive ? 0 : undefined"
        @click.stop="onHeadClick"
        @keydown.enter.prevent="onHeadKeyActivate"
        @keydown.space.prevent="onHeadKeyActivate"
      >
        <span class="sse-event__title-group">
          <component
            v-if="typeIcon && !review"
            :is="typeIcon"
            class="sse-event__type-icon"
            :class="typeIconClass"
          />
          <span class="sse-event__title sse-event__title--row">{{
            title
          }}</span>
        </span>
        <!-- 右侧：调用状态 + 展开箭头 / 打开详情箭头 -->
        <span
          v-if="review"
          :class="['sse-event__review-label', { 'is-warning': review.warning }]"
        >{{ review.label }}</span>
        <template v-else-if="rightStatus">
          <div
            v-if="rightStatus.type === 'badge'"
            class="sse-event__result-badge"
          >
            <check-circle-filled-icon
              v-if="rightStatus.success"
              class="sse-event__result-icon sse-event__result-icon--success"
            />
            <close-icon
              v-else
              class="sse-event__result-icon sse-event__result-icon--fail"
            />
            <span
              :class="
                rightStatus.success
                  ? 'sse-event__result-text--success'
                  : 'sse-event__result-text--fail'
              "
            >
              {{ rightStatus.text }}
            </span>
          </div>
          <span v-else class="sse-event__status-pending">{{
            rightStatus.text
          }}</span>
        </template>
        <t-button
          v-if="type === 'tool_call' && rightStatus?.success === false"
          variant="text"
          size="small"
          class="sse-event__retry"
          @click.stop="emit('retry', messageIndex)"
        >
          重试本轮
        </t-button>
        <!-- 折叠箭头：只负责展开/收起 -->
        <chevron-right-icon
          v-if="collapsible"
          class="sse-event__expand-arrow"
          :class="{ 'is-expanded': !review && content.expanded === true }"
        />
        <!-- 详情入口：工具卡折叠后卡头只做折叠，详情必须单独可点，
             否则「打开右侧进展」再也点不到。
             注意：事件挂原生 span，不挂 tdesign 图标组件（图标不透传原生监听）。 -->
        <span
          v-if="!review && toolMergedDetailOpenable && collapsible && content.expanded === true"
          class="sse-event__detail-entry"
          role="button"
          aria-label="查看详情"
          tabindex="0"
          @click.stop="onOpenDetail"
          @keydown.enter.prevent.stop="onOpenDetail"
          @keydown.space.prevent.stop="onOpenDetail"
        >
          <chevron-right-icon class="sse-event__expand-arrow sse-event__detail-arrow" />
        </span>

      </div>

      <p
        v-if="review"
        :class="['sse-event__review-note', { 'is-warning': review.warning }]"
      >{{ review.message }}</p>
      <diagnosis-readings v-if="review?.citations" :view="review.citations" />

      <!-- 下方具体内容：按类型渲染 -->
      <div
        v-if="hasBody"
        :class="[
          'sse-event__body-content',
          bodyHidden ? 'sse-event__body-content--hidden' : '',
        ]"
        :style="bodyHidden ? { display: 'none' } : undefined"
      >
        <!-- retrieval -->
        <template v-if="type === 'retrieval'">
          <div
            v-if="content.data?.status || content.data?.query != null"
            class="sse-event__content-below"
          >
            <template v-if="content.data?.status === 'searching'">
              检索中: {{ content.data?.query || '...' }}
            </template>
            <template v-else-if="content.data?.status === 'found'">
              检索到 {{ content.data?.count ?? 0 }} 条
            </template>
            <template v-else>
              {{ content.data?.status || '' }}
              <template v-if="content.data?.query">
                — {{ content.data.query }}</template
              >
            </template>
          </div>
          <div v-if="content.data?.content" class="sse-event__process">
            <div class="sse-event__cite-content">
              {{ content.data.content }}
            </div>
          </div>
        </template>

        <!-- tool_call -->
        <template v-else-if="type === 'tool_call'">
          <div v-if="content.data?.arguments" class="sse-event__detail">
            <template v-if="typeof content.data.arguments === 'object'">
              {{
                content.data.arguments?.command ||
                JSON.stringify(content.data.arguments)
              }}
            </template>
            <template v-else>{{ content.data.arguments }}</template>
          </div>
          <pre
            v-if="
              !review && !toolCallDetailOpenable &&
              content.data?.result?.result &&
              typeof content.data.result.result === 'string' &&
              content.data.result.result.length < 300
            "
            class="sse-event__pre"
            >{{ content.data.result.result }}</pre
          >
        </template>

        <!-- tool_result -->
        <template v-else-if="type === 'tool_result'">
          <pre
            v-if="!review && content.data?.result && content.data.result.length < 300"
            class="sse-event__pre"
            >{{ content.data.result }}</pre
          >
        </template>

        <!-- plan -->
        <template v-else-if="type === 'plan'">
          <ul class="sse-event__steps">
            <li
              v-for="(step, si) in content.data?.steps || []"
              :key="si"
              class="sse-event__step"
              :class="{
                'is-completed': step.status === 'completed',
                'is-running': step.status === 'running',
                'is-failed': step.status === 'failed',
              }"
            >
              <span class="sse-event__step-icon">
                <check-circle-filled-icon
                  v-if="step.status === 'completed'"
                  class="sse-event__step-icon-el sse-event__step-icon-el--completed"
                />
                <loading-icon
                  v-else-if="step.status === 'running'"
                  class="sse-event__step-icon-el sse-event__step-icon-el--running"
                />
                <close-icon
                  v-else-if="step.status === 'failed'"
                  class="sse-event__step-icon-el sse-event__step-icon-el--error"
                />
                <circle-icon
                  v-else
                  class="sse-event__step-icon-el sse-event__step-icon-el--pending"
                />
              </span>
              <span class="sse-event__step-title">{{ step.title }}</span>
              <span v-if="step.result" class="sse-event__step-result">
                — {{ step.result }}</span
              >
              <span
                v-if="
                  step.message &&
                  (step.status === 'running' || step.status === 'failed')
                "
                class="sse-event__step-msg"
              >
                {{ step.message }}
              </span>
            </li>
          </ul>
          <div v-if="content.data?.content" class="sse-event__cite-content">
            {{ content.data.content }}
          </div>
        </template>

        <!-- todo_update -->
        <template v-else-if="type === 'todo_update'">
          <ul class="sse-event__todos">
            <li
              v-for="(todo, ti) in content.data?.todos || []"
              :key="ti"
              class="sse-event__todo"
              :class="{
                'is-completed': todo.status === 'completed',
                'is-in-progress': todo.status === 'in_progress',
                'is-cancelled': todo.status === 'cancelled',
              }"
            >
              <span class="sse-event__todo-icon">
                <check-circle-filled-icon
                  v-if="todo.status === 'completed'"
                  class="sse-event__todo-icon-el sse-event__todo-icon-el--completed"
                />
                <loading-icon
                  v-else-if="todo.status === 'in_progress'"
                  class="sse-event__todo-icon-el sse-event__todo-icon-el--running"
                />
                <close-circle-icon
                  v-else-if="todo.status === 'cancelled'"
                  class="sse-event__todo-icon-el sse-event__todo-icon-el--cancelled"
                />
                <circle-icon
                  v-else
                  class="sse-event__todo-icon-el sse-event__todo-icon-el--pending"
                />
              </span>
              <span
                class="sse-event__todo-text"
                :class="{
                  'sse-event__todo-text--done': todo.status === 'completed',
                  'sse-event__todo-text--cancelled':
                    todo.status === 'cancelled',
                }"
                >{{ todo.content }}</span
              >
            </li>
          </ul>
        </template>

        <!-- citation：链接展示在内容部分；知识库命中额外给"查看原文"溯源入口 -->
        <template v-else-if="type === 'citation'">
          <div v-if="content.data?.url" class="sse-event__cite-link-wrap">
            <a
              :href="content.data.url"
              target="_blank"
              rel="noopener noreferrer"
              class="sse-event__cite-title"
            >
              {{
                content.data?.title || content.data?.source || content.data.url
              }}
            </a>
          </div>
          <div v-if="content.data?.content" class="sse-event__cite-content">
            {{ content.data.content }}
          </div>
          <!-- 溯源：知识库命中带 doc+index，可拉出该块全文核对 -->
          <button
            v-if="content.data?.doc"
            type="button"
            class="sse-event__cite-open"
            @click.stop="
              emit('open-source', {
                doc: String(content.data.doc),
                index: Number(content.data.index ?? 0),
                title: content.data.title,
                content: content.data.content,
              })
            "
          >
            查看原文
          </button>
        </template>

        <!-- user_confirm -->
        <template v-else-if="type === 'user_confirm'">
          <p v-if="content.data?.message" class="sse-event__msg">
            {{ content.data.message }}
          </p>
          <!-- 影响范围：批准前必须看到这次操作落到哪台机器/哪个项目 -->
          <p v-if="content.data?.scope" class="sse-event__msg sse-event__msg--muted">
            影响范围：{{ content.data.scope }}
          </p>
          <p
            v-if="
              content.data?.confirm_submitted && content.data?.selected_display
            "
            class="sse-event__msg sse-event__msg--muted"
          >
            已选择：{{ content.data.selected_display }}
          </p>
          <p
            v-else-if="content.data?.confirm_submitting"
            class="sse-event__msg sse-event__msg--muted"
          >
            提交选择中…
          </p>
          <p
            v-else-if="content.data?.expired"
            class="sse-event__msg sse-event__msg--muted"
          >
            确认已过期，请重新发起
          </p>
          <!-- 可选补充说明：随确认一并交给模型，避免"只能选是/否"说不出原因 -->
          <t-input
            v-if="!userConfirmLocked"
            v-model="confirmNote"
            size="small"
            class="sse-event__confirm-note"
            placeholder="补充说明（可选），会一并告诉 AI"
          />
          <!-- 多选确认：后端显式声明 multi_select 时才出现 -->
          <div v-if="content.data?.multi_select" class="sse-event__options">
            <t-checkbox
              v-for="(opt, oi) in content.data?.options || []"
              :key="oi"
              :checked="
                confirmMultiSelected.includes(getUserConfirmOptionValue(opt))
              "
              :disabled="userConfirmLocked"
              @change="() => toggleConfirmMulti(getUserConfirmOptionValue(opt))"
            >
              {{ opt?.label || opt?.value || opt }}
            </t-checkbox>
            <t-button
              size="small"
              theme="primary"
              :disabled="userConfirmLocked || confirmMultiSelected.length === 0"
              @click="submitConfirmMulti"
            >
              提交选择
            </t-button>
          </div>
          <div v-else class="sse-event__options">
            <template
              v-for="(opt, oi) in content.data?.options || []"
              :key="oi"
            >
              <t-button
                v-if="typeof opt === 'object'"
                :theme="
                  isUserConfirmOptionSelected(opt) ? 'primary' : 'default'
                "
                size="small"
                :disabled="userConfirmLocked"
                @click="onUserConfirmOptionClick(opt)"
              >
                {{ opt.label || opt.value }}
              </t-button>
              <t-button
                v-else
                :theme="
                  isUserConfirmOptionSelected(opt) ? 'primary' : 'default'
                "
                :disabled="userConfirmLocked"
                @click="onUserConfirmOptionClick(opt)"
              >
                {{ opt }}
              </t-button>
            </template>
          </div>
        </template>

        <!-- tool_confirm -->
        <template v-else-if="type === 'tool_confirm'">
          <p v-if="content.data?.message" class="sse-event__msg">
            {{ content.data.message }}
          </p>
          <div v-if="content.data?.details" class="sse-event__detail">
            {{ JSON.stringify(content.data.details) }}
          </div>
          <div class="sse-event__options">
            <template
              v-for="(opt, oi) in content.data?.options || []"
              :key="oi"
            >
              <t-button
                v-if="typeof opt === 'string'"
                :theme="opt === 'confirm' ? 'success' : 'default'"
                size="small"
                @click="() => {}"
              >
                {{
                  opt === 'confirm'
                    ? '确认执行'
                    : opt === 'cancel'
                      ? '拒绝'
                      : opt
                }}
              </t-button>
              <t-button v-else theme="default" @click="() => {}">
                {{ opt?.label ?? opt?.value ?? opt }}
              </t-button>
            </template>
          </div>
        </template>

        <!-- sse_error -->
        <template v-else-if="type === 'sse_error'">
          <div
            v-if="content.data?.retryable"
            class="sse-event__retry"
            role="button"
            tabindex="0"
            @click.stop="emit('retry', messageIndex)"
            @keydown.enter.prevent="emit('retry', messageIndex)"
          >
            可重试
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref } from 'vue';
import DiagnosisReadings from './DiagnosisReadings.vue';
import { SSE_EVENT_DETAIL_OPENER_KEY } from '@/pages/ai/utils/sseEventDetail';
import { eventReview } from '@/pages/ai/utils/diagnosisReview';
import { buildToolResultDetailContent } from '@/pages/ai/utils/toolProgressDetail';
import { normalizeToolOutcome, toolErrorText } from '@/pages/ai/utils/toolResult';
import {
  Chart3DIcon,
  CheckCircleFilledIcon,
  ChevronRightIcon,
  CircleIcon,
  CloseCircleIcon,
  CloseIcon,
  FileIcon,
  InternetIcon,
  LoadingIcon,
  ViewListIcon,
} from 'tdesign-icons-vue-next';

const props = defineProps<{
  type: string;
  content: { type?: string; data?: any; expanded?: boolean };
  messageIndex: number;
  contentIndex: number;
}>();

const emit = defineEmits<{
  (e: 'toggle-expand', messageIndex: number, contentIndex: number): void;
  (
    e: 'user-confirm-select',
    payload: {
      messageIndex: number;
      contentIndex: number;
      selectedValues: string[];
      displayText: string;
      inputText?: string;
    },
  ): void;
  (e: 'retry', messageIndex: number): void;
  /** 引用溯源：打开语料原文（data 里带 doc + index） */
  (
    e: 'open-source',
    payload: { doc: string; index: number; title?: string; content?: string },
  ): void;
}>();

/** 多选确认（后端 multi_select=true 时启用）与可选补充说明。 */
const confirmMultiSelected = ref<string[]>([]);
const confirmNote = ref('');

function toggleConfirmMulti(value: string) {
  const next = new Set(confirmMultiSelected.value);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  confirmMultiSelected.value = [...next];
}

const userConfirmLocked = computed(
  () =>
    !!props.content.data?.confirm_submitted ||
    !!props.content.data?.confirm_submitting ||
    // 过期确认：pending 已被 TTL 清掉，继续点只会拿到 410。
    !!props.content.data?.expired,
);

function onUserConfirmOptionClick(opt: unknown) {
  if (props.type !== 'user_confirm' || userConfirmLocked.value) return;
  let selectedValues: string[];
  let displayText: string;
  if (typeof opt === 'string' || typeof opt === 'number') {
    const s = String(opt);
    selectedValues = [s];
    displayText = s;
  } else if (opt && typeof opt === 'object') {
    const o = opt as Record<string, unknown>;
    const v = o.value;
    const { label } = o;
    if (v != null && String(v).trim() !== '') {
      selectedValues = [String(v)];
      displayText =
        typeof label === 'string' && label.trim() ? label.trim() : String(v);
    } else if (typeof label === 'string' && label.trim()) {
      selectedValues = [label.trim()];
      displayText = label.trim();
    } else {
      return;
    }
  } else {
    return;
  }
  emit('user-confirm-select', {
    messageIndex: props.messageIndex,
    contentIndex: props.contentIndex,
    selectedValues,
    displayText,
    inputText: confirmNote.value.trim() || undefined,
  });
}

function getUserConfirmOptionValue(opt: unknown): string {
  if (typeof opt === 'string' || typeof opt === 'number') return String(opt);
  if (opt && typeof opt === 'object') {
    const o = opt as Record<string, unknown>;
    if (o.value != null && String(o.value).trim() !== '')
      return String(o.value);
    if (typeof o.label === 'string' && o.label.trim()) return o.label.trim();
  }
  return '';
}

function submitConfirmMulti() {
  if (props.type !== 'user_confirm' || userConfirmLocked.value) return;
  if (confirmMultiSelected.value.length === 0) return;
  const options = Array.isArray(props.content.data?.options) ? props.content.data.options : [];
  const labels = options
    .filter((opt: unknown) => confirmMultiSelected.value.includes(getUserConfirmOptionValue(opt)))
    .map((opt: any) => String(opt?.label ?? opt?.value ?? opt));
  emit('user-confirm-select', {
    messageIndex: props.messageIndex,
    contentIndex: props.contentIndex,
    selectedValues: [...confirmMultiSelected.value],
    displayText: labels.join('、'),
    inputText: confirmNote.value.trim() || undefined,
  });
}

function isUserConfirmOptionSelected(opt: unknown): boolean {
  if (props.type !== 'user_confirm') return false;
  const selectedValues = Array.isArray(props.content.data?.selected_values)
    ? props.content.data.selected_values.map((v: unknown) => String(v))
    : [];
  if (!selectedValues.length) return false;
  const current = getUserConfirmOptionValue(opt);
  return !!current && selectedValues.includes(current);
}

const openEventDetail = inject(SSE_EVENT_DETAIL_OPENER_KEY, null);

const expandable = computed(
  () => props.type === 'retrieval' || props.type === 'plan',
);

/**
 * 工具卡默认折叠：流式里一次问答常带 3-5 个工具，全展开会把答案挤出视野。
 * 折叠后只留"工具名 + 成败"，点开再看参数/返回。
 */
const collapsible = computed(
  () =>
    expandable.value ||
    props.type === 'tool_call' ||
    props.type === 'tool_result',
);
const bodyHidden = computed(() => collapsible.value && props.content?.expanded !== true);

/**
 * tool_result：独立块时点开详情（无 inject 时退回卡片内预览）。
 */
const toolResultDetailOpenable = computed(() => {
  if (props.type !== 'tool_result') return false;
  if (!openEventDetail) return false;
  const d = props.content?.data || {};
  if (d.result != null || d.content != null) return true;
  if (toolErrorText(d) !== '') return true;
  if (d.success === false) return true;
  return false;
});

/**
 * tool_call：流式里 tool_result 常合并进同一条 tool_call（data.result = { success, result, error }），
 * 此时界面只有 tool_call，必须也能打开右侧详情。
 */
const toolCallDetailOpenable = computed(() => {
  if (props.type !== 'tool_call') return false;
  if (!openEventDetail) return false;
  return props.content?.data?.result != null;
});

/** 展示「打开详情」箭头：tool_result 或已合并结果的 tool_call */
const toolMergedDetailOpenable = computed(
  () => toolResultDetailOpenable.value || toolCallDetailOpenable.value,
);

const headInteractive = computed(
  () =>
    collapsible.value ||
    toolResultDetailOpenable.value ||
    toolCallDetailOpenable.value,
);

const review = computed(() => eventReview(props.type, props.content?.data));

const title = computed(() => {
  if (review.value) return 'AI 诊断';
  const t = props.type;
  const d = props.content?.data || {};
  // 本地知识库与网页检索共用 retrieval 事件，标题按 source 区分。
  if (t === 'retrieval') {
    return d.source === 'kb' ? '知识库检索' : '网络搜索 / 网页搜索结果';
  }
  if (t === 'tool_call') return `工具调用 / ${d.name || 'execute_cmd'}`;
  if (t === 'tool_result') {
    const n = d.name;
    return `工具调用 / ${typeof n === 'string' && n ? n : '结果'}`;
  }
  if (t === 'plan') return d.title || '任务规划';
  if (t === 'todo_update') return '任务清单';
  if (t === 'citation') return '引用来源';
  if (t === 'user_confirm') return d.title || '';
  if (t === 'tool_confirm') return `工具调用 / ${d.name || '执行确认'}`;
  if (t === 'sse_error') return d.message || d.code || '错误';
  return '';
});

/** 仅 retrieval / tool_call / plan 显示类型图标；sse_error 与其余类型不显示 */
const typeIcon = computed(() => {
  const t = props.type;
  if (t === 'retrieval') return InternetIcon;
  if (t === 'tool_call') return Chart3DIcon;
  if (t === 'plan') return FileIcon;
  if (t === 'todo_update') return ViewListIcon;
  return null;
});

const typeIconClass = computed(() => {
  const t = props.type;
  if (t === 'retrieval') return 'sse-event__type-icon--retrieval';
  if (t === 'tool_call') return 'sse-event__type-icon--tool-call';
  if (t === 'plan') return 'sse-event__type-icon--plan';
  if (t === 'todo_update') return 'sse-event__type-icon--todo';
  return '';
});

const rightStatus = computed(() => {
  const t = props.type;
  const d = props.content?.data || {};
  // 工具成败统一走 utils/toolResult：error 可能是布尔（旧）或字符串（新），
  // 这里绝不能把布尔直接 String() 上屏——那就是"每张卡都显示 false"。
  if (t === 'tool_call') {
    const merged = d.result;
    if (merged == null || typeof merged !== 'object') {
      return { type: 'text', text: '执行中' };
    }
    const outcome = normalizeToolOutcome(merged as Record<string, unknown>);
    return {
      type: 'badge',
      success: outcome.success,
      text: outcome.success ? '调用成功' : outcome.error || '调用失败',
    };
  }
  if (t === 'tool_result') {
    const outcome = normalizeToolOutcome(d);
    return {
      type: 'badge',
      success: outcome.success,
      text: outcome.success ? '调用成功' : outcome.error || '调用失败',
    };
  }
  return null;
});

const hasBody = computed(() => {
  const t = props.type;
  if (t === 'retrieval' || t === 'plan' || t === 'todo_update') return true;
  if (t === 'tool_result' && toolResultDetailOpenable.value) return false;
  if (t === 'tool_call' || t === 'tool_result') return true;
  if (t === 'citation') return !!props.content?.data?.content;
  if (t === 'user_confirm' || t === 'tool_confirm') return true;
  if (t === 'sse_error') return true;
  return false;
});

function onToggleExpand() {
  emit('toggle-expand', props.messageIndex, props.contentIndex);
}

function openToolResultDetailPanel() {
  const d = (props.content?.data || {}) as Record<string, unknown>;
  const { name } = d;
  const displayName = typeof name === 'string' && name ? name : '结果';
  openEventDetail?.({
    title: review.value ? '诊断复核' : `工具调用 / ${displayName}`,
    content: buildToolResultDetailContent(d),
    format: 'plaintext',
  });
}

/** tool_call 上已合并的 result 子对象，展平后与 tool_result 同一套详情文案 */
function openToolCallMergedDetailPanel() {
  const d = (props.content?.data || {}) as Record<string, unknown>;
  const { name } = d;
  const merged = d.result;
  if (merged == null || typeof merged !== 'object') return;
  const mr = merged as Record<string, unknown>;
  const flat = { name, ...normalizeToolOutcome(mr) };
  const displayName = typeof name === 'string' && name ? name : 'execute_cmd';
  openEventDetail?.({
    title: review.value ? '诊断复核' : `工具调用 / ${displayName}`,
    content: buildToolResultDetailContent(flat),
    format: 'plaintext',
  });
}

/** 详情入口（工具卡折叠后卡头只折叠，详情走这个独立入口）。 */
function onOpenDetail() {
  if (toolResultDetailOpenable.value) {
    openToolResultDetailPanel();
    return;
  }
  if (toolCallDetailOpenable.value) {
    openToolCallMergedDetailPanel();
  }
}

function onHeadClick() {
  if (!headInteractive.value) return;
  if (review.value && toolMergedDetailOpenable.value) {
    onOpenDetail();
    return;
  }
  // 工具卡优先展开/收起；已展开后再点才打开右侧详情。
  if (collapsible.value) {
    onToggleExpand();
    return;
  }
  if (toolResultDetailOpenable.value) {
    openToolResultDetailPanel();
    return;
  }
  if (toolCallDetailOpenable.value) {
    openToolCallMergedDetailPanel();
  }
}

function onHeadKeyActivate() {
  if (!headInteractive.value) return;
  onHeadClick();
}
</script>

<style lang="less" scoped>
.sse-event__cite-open {
  display: inline-flex;
  align-items: center;
  height: 24px;
  margin-top: 4px;
  padding: 0 10px;
  border: 1px solid #0052d9;
  border-radius: 3px;
  background: #fff;
  color: #0052d9;
  font-size: 12px;
  line-height: 22px;
  cursor: pointer;
}

.sse-event__cite-open:hover {
  background: #ecf2fe;
}

.sse-event__detail-entry {
  display: inline-flex;
  align-items: center;
  margin-left: 2px;
  border-radius: 4px;
  cursor: pointer;
  flex-shrink: 0;
}

.sse-event__detail-arrow {
  color: var(--td-brand-color);
  cursor: pointer;

  &:hover {
    background: var(--td-brand-color-light);
    border-radius: 4px;
  }
}

.sse-event__confirm-note {
  margin: 8px 0;
  max-width: 420px;
}

.sse-event__body-content--hidden {
  display: none !important;
}

.sse-event {
  display: flex;
  align-items: flex-start;
  padding: 10px 12px;
  background: var(--td-bg-color-container);
  border-radius: 8px;
  border: 1px solid var(--td-border-level-1-color);
  font-size: 14px;
  min-width: 0;
  overflow: hidden;
}

.sse-event__type-icon {
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--td-text-color-secondary);
  box-shadow: none;
  filter: none;
}

.sse-event__type-icon--retrieval {
  color: var(--td-brand-color);
}

.sse-event__title-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;

  .sse-event__type-icon {
    flex-shrink: 0;
  }

  .sse-event__title,
  .sse-event__title--row,
  .sse-event__cite-title {
    flex: 1;
    min-width: 0;
  }
}

.sse-event__head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.sse-event__head--unified {
  width: 100%;
  min-width: 0;

  .sse-event__title-group {
    flex: 1;
    min-width: 0;
  }

  .sse-event__title,
  .sse-event__title--row {
    flex: 1;
    min-width: 0;
  }

  .sse-event__expand-arrow,
  .sse-event__result-badge {
    flex-shrink: 0;
    margin-left: auto;
  }
}

.sse-event__head--clickable {
  cursor: pointer;
  user-select: none;

  &:hover {
    opacity: 0.9;
  }
}

.sse-event__expand-arrow {
  flex-shrink: 0;
  font-size: 16px;
  color: var(--td-text-color-placeholder);
  transition: transform 0.2s;
  box-shadow: none;

  &.is-expanded {
    transform: rotate(90deg);
  }
}

.sse-event__body-content {
  margin-top: 8px;
  padding-top: 8px;
  min-width: 0;
  overflow: hidden;
}

.sse-event__status-pending {
  font-size: 13px;
  color: var(--td-text-color-placeholder);
  flex-shrink: 0;
  margin-left: auto;
}

.sse-event__block {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sse-event__content-below {
  font-size: 13px;
  color: var(--td-text-color-secondary);
  margin-top: 2px;
  overflow-wrap: break-word;
  word-break: break-word;
}

.sse-event__title--row {
  font-weight: 600;
  color: var(--td-text-color-primary);
}

.sse-event__process {
  margin-top: 8px;
  color: var(--td-text-color-secondary);
}

.sse-event__head--review {
  flex-wrap: wrap;
  gap: 4px;
  min-height: 30px;

  .sse-event__title-group {
    flex: 1 0 auto;
  }
}

.sse-event__review-label {
  flex-shrink: 0;
  border-radius: 4px;
  padding: 1px 6px;
  font-size: 12px;
  font-weight: 600;
  background: var(--td-brand-color-light, #ebf3ff);
  color: var(--td-brand-color-active, #003cab);

  &.is-warning {
    color: var(--td-warning-color-active, #8b4300);
    background: var(--td-warning-color-light, #fff1de);
  }
}

.sse-event__review-note {
  margin: 6px 0 0;
  padding: 2px 0 2px 10px;
  border-left: 3px solid var(--td-brand-color, #0052d9);
  color: var(--td-text-color-primary);
  line-height: 1.6;
  overflow-wrap: anywhere;

  &.is-warning {
    border-color: var(--td-warning-color, #ed7b2f);
  }
}

.sse-event__result-badge {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.sse-event__result-icon {
  width: 18px;
  height: 18px;
  box-shadow: none;
  filter: none;
}

.sse-event__result-icon--success {
  color: var(--td-success-color);
}

.sse-event__result-icon--fail {
  color: var(--td-error-color);
}

.sse-event__result-text--success {
  font-size: 13px;
  color: var(--td-success-color);
}

.sse-event__result-text--fail {
  font-size: 13px;
  color: var(--td-error-color);
}

.sse-event__body {
  flex: 1;
  min-width: 0;
}

.sse-event--tool-call,
.sse-event--tool-result {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
}

.sse-event--tool-confirm .sse-event__options {
  margin-top: 8px;
}

.sse-event__title {
  font-weight: 600;
  color: var(--td-text-color-primary);
}

.sse-event__detail,
.sse-event__msg {
  font-size: 13px;
  color: var(--td-text-color-secondary);
  margin-top: 4px;
  overflow-wrap: break-word;
  word-break: break-word;
}

.sse-event__msg--muted {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.sse-event__pre {
  margin: 6px 0 0;
  padding: 8px;
  background: var(--td-bg-color-component);
  border-radius: 4px;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}

@keyframes sse-loading-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.sse-event__steps {
  margin: 8px 0 0;
  padding-left: 20px;
  list-style: none;
}

.sse-event__step {
  display: flex;
  align-items: center;
  margin: 6px 0;
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.sse-event__step-icon {
  margin-right: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.sse-event__step-icon-el {
  width: 18px;
  height: 18px;
}

.sse-event__step-icon-el--completed {
  color: var(--td-success-color);
}

.sse-event__step-icon-el--running {
  color: var(--td-brand-color);
  animation: sse-loading-spin 0.8s linear infinite;
}

.sse-event__step-icon-el--pending {
  color: var(--td-text-color-placeholder);
}

.sse-event__step-icon-el--error {
  color: var(--td-error-color);
}

.sse-event__step.is-completed {
  color: var(--td-text-color-primary);
}

.sse-event__step.is-running {
  color: var(--td-brand-color);
}

.sse-event__step.is-failed {
  color: var(--td-error-color);
}

.sse-event__step-result {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.sse-event__step-msg {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.sse-event__todos {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.sse-event__todo {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--td-text-color-primary);
  border-bottom: 1px dashed var(--td-border-level-1-color);

  &:last-child {
    border-bottom: none;
  }
}

.sse-event__todo-icon {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 1px;
}

.sse-event__todo-icon-el {
  width: 16px;
  height: 16px;
}

.sse-event__todo-icon-el--completed {
  color: var(--td-success-color);
}

.sse-event__todo-icon-el--running {
  color: var(--td-brand-color);
  animation: sse-loading-spin 0.8s linear infinite;
}

.sse-event__todo-icon-el--pending {
  color: var(--td-text-color-placeholder);
}

.sse-event__todo-icon-el--cancelled {
  color: var(--td-text-color-placeholder);
}

.sse-event__todo-text {
  flex: 1;
  min-width: 0;
  word-break: break-word;
}

.sse-event__todo-text--done {
  text-decoration: line-through;
  color: var(--td-text-color-placeholder);
}

.sse-event__todo-text--cancelled {
  text-decoration: line-through;
  color: var(--td-text-color-placeholder);
}

.sse-event__cite-title {
  font-weight: 600;
  color: var(--td-brand-color);
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.sse-event__cite-content {
  margin-top: 6px;
  font-size: 13px;
  color: var(--td-text-color-secondary);
  line-height: 1.5;
}

.sse-event__options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.sse-event__retry {
  margin-top: 6px;
  font-size: 12px;
  color: var(--td-brand-color);
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}
</style>
