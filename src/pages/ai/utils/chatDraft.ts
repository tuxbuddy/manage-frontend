import { computed, inject, provide, reactive, watch, type InjectionKey, type Ref } from 'vue';

const draftsKey: InjectionKey<Map<number, string>> = Symbol('aiTextDrafts');

/**
 * The console remounts its router view when switching departments. Keep only
 * unsent text in this layout's memory for the duration of this visit.
 */
export function provideChatDrafts(
  path: () => string,
  account: () => number | string | undefined,
  ready: Ref<boolean>,
  visible: () => number[],
) {
  const drafts = reactive(new Map<number, string>());
  provide(draftsKey, drafts);
  watch([path, account, ready], () => drafts.clear(), { flush: 'sync' });
  watch(visible, (ids) => {
    drafts.forEach((_, id) => {
      if (!ids.includes(id)) drafts.delete(id);
    });
  }, { flush: 'sync' });
}

export function useChatDraft(project: () => number) {
  const drafts = inject(draftsKey, null) ?? reactive(new Map<number, string>());
  return computed({
    get: () => drafts.get(project()) ?? '',
    set: (value: string) => {
      const id = project();
      if (value) drafts.set(id, value);
      else drafts.delete(id);
    },
  });
}
