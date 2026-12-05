import { ref } from 'vue';

/** RepositoryColumnOption：可配置表格列的标识与展示名称。 */
export type RepositoryColumnOption = {
  value: string;
  label: string;
  required?: boolean;
  conflicts?: string[];
};

type ColumnStorage = Pick<Storage, 'getItem' | 'setItem'>;
const PREFERENCE_VERSION = 1;

/** orderedColumns：封装本页面复用的数据转换或交互步骤。 */
function orderedColumns(values: Set<string>, options: RepositoryColumnOption[]) {
  return options.filter((option) => option.required || values.has(option.value)).map((option) => option.value);
}

/** normalizeRepositoryColumns：封装本页面复用的数据转换或交互步骤。 */
export function normalizeRepositoryColumns(values: unknown, options: RepositoryColumnOption[], defaults: string[]) {
  const validKeys = new Set(options.map((option) => option.value));
  const candidates = Array.isArray(values) && values.every((value) => typeof value === 'string') ? values : defaults;
  const selected = new Set<string>();
  candidates.forEach((value) => {
    const option = options.find((item) => item.value === value);
    if (!option) return;
    option.conflicts?.forEach((conflict) => selected.delete(conflict));
    selected.add(value);
  });
  if (candidates.length && ![...selected].some((value) => validKeys.has(value))) {
    return normalizeRepositoryColumns(defaults, options, []);
  }
  return orderedColumns(selected, options);
}

/** changeRepositoryColumns：封装本页面复用的数据转换或交互步骤。 */
export function changeRepositoryColumns(
  previous: string[],
  requested: unknown,
  options: RepositoryColumnOption[],
  defaults: string[],
) {
  if (!Array.isArray(requested) || requested.some((value) => typeof value !== 'string')) {
    return normalizeRepositoryColumns(defaults, options, []);
  }
  const selected = new Set<string>(requested);
  requested
    .filter((value) => !previous.includes(value))
    .forEach((value) =>
      options.find((option) => option.value === value)?.conflicts?.forEach((key) => selected.delete(key)),
    );
  return normalizeRepositoryColumns([...selected], options, defaults);
}

/** browserStorage：封装本页面复用的数据转换或交互步骤。 */
function browserStorage() {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** readRepositoryColumns：封装本页面复用的数据转换或交互步骤。 */
export function readRepositoryColumns(
  key: string,
  options: RepositoryColumnOption[],
  defaults: string[],
  storage: ColumnStorage | undefined = browserStorage(),
) {
  try {
    const stored = storage?.getItem(key);
    if (stored) {
      const value: unknown = JSON.parse(stored);
      if (
        value &&
        typeof value === 'object' &&
        'version' in value &&
        value.version === PREFERENCE_VERSION &&
        'columns' in value
      ) {
        return normalizeRepositoryColumns(value.columns, options, defaults);
      }
    }
  } catch {
    // 列偏好配置异常不得阻止仓库页面加载。
  }
  return normalizeRepositoryColumns(defaults, options, []);
}

/** saveRepositoryColumns：封装本页面复用的数据转换或交互步骤。 */
export function saveRepositoryColumns(
  key: string,
  columns: string[],
  storage: ColumnStorage | undefined = browserStorage(),
) {
  try {
    storage?.setItem(key, JSON.stringify({ version: PREFERENCE_VERSION, columns }));
  } catch {
    // 浏览器存储不可用时，当前页面仍应用本次选择。
  }
}

/** useRepositoryColumns：封装本页面复用的数据转换或交互步骤。 */
export function useRepositoryColumns(
  page: 'repositories' | 'tasks',
  options: RepositoryColumnOption[],
  defaults: string[],
) {
  const key = `旧系统.repository.table-columns.${page}.v${PREFERENCE_VERSION}`;
  const selectedColumnKeys = ref(readRepositoryColumns(key, options, defaults));
  /** setSelectedColumns：封装本页面复用的数据转换或交互步骤。 */
  function setSelectedColumns(values: unknown) {
    selectedColumnKeys.value = normalizeRepositoryColumns(values, options, defaults);
    saveRepositoryColumns(key, selectedColumnKeys.value);
  }
  return { selectedColumnKeys, setSelectedColumns };
}
