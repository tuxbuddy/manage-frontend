/** CommandParameter：命令参数定义，保留原始值与校验约束。 */
type CommandParameter = {
  name: string;
  type?: string;
  default?: unknown;
  value?: unknown;
  need?: boolean;
  values?: unknown[];
  [key: string]: unknown;
};

/** CommandDetail：历史命令详情及重新执行所需上下文。 */
type CommandDetail = {
  id?: string | number;
  is_run?: boolean;
  params?: CommandParameter[];
  [key: string]: unknown;
};

/** CommandInstance：可选命令执行目标。 */
export type CommandInstance = { ip: string; [key: string]: unknown };

/** commandErrorMessage：提取命令接口返回的可读错误消息。 */
export function commandErrorMessage(error: unknown, fallback: string): string {
  const value = error as { msg?: unknown; message?: unknown } | null;
  const message = value?.msg || value?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
}

/** commandTargetIPs：规范化并去重命令目标地址。 */
export function commandTargetIPs(value: unknown): string[] {
  let values: unknown[] = [];
  if (Array.isArray(value)) values = value;
  else if (typeof value === 'string') values = value.split(/[,\s;|]+/);
  return [
    ...new Set(
      values
        .filter((ip): ip is string => typeof ip === 'string')
        .map((ip) => ip.trim())
        .filter(Boolean),
    ),
  ];
}

/** commandParameters：克隆参数并保留零值、布尔值和空字符串。 */
export function commandParameters(parameters: CommandParameter[] = []): CommandParameter[] {
  return parameters.map((parameter) => {
    const value = Object.hasOwn(parameter, 'default') ? parameter.default : (parameter.value ?? '');
    return {
      ...parameter,
      type: parameter.type || 'textarea',
      values: parameter.values ? [...parameter.values] : [],
      value: parameter.type === 'if' ? value === true || value === 'true' : (value ?? ''),
    };
  });
}

/** prepareCommandRerun：将历史命令与执行参数还原为可编辑重执行表单。 */
export function prepareCommandRerun(
  command: CommandDetail,
  action: { params?: unknown; ip?: unknown },
  rowIP?: unknown,
) {
  if (!command.id || !command.is_run) throw new Error('当前命令不存在或不支持下发执行，无法重跑');
  let parameters = action.params;
  if (typeof parameters === 'string') {
    try {
      parameters = parameters.trim() ? JSON.parse(parameters) : [];
    } catch {
      throw new Error('历史任务参数格式无效，无法安全回填');
    }
  }
  if (parameters !== undefined && parameters !== null && !Array.isArray(parameters)) {
    throw new Error('历史任务参数格式无效，无法安全回填');
  }
  const previous = new Map<string, unknown>();
  ((parameters || []) as CommandParameter[]).forEach((parameter) => {
    if (!parameter || typeof parameter.name !== 'string' || !parameter.name.trim()) {
      throw new Error('历史任务参数缺少名称，无法安全回填');
    }
    // encoding/json 会省略 protobuf CmdParam 字符串字段的默认空值。
    previous.set(parameter.name, Object.hasOwn(parameter, 'value') ? parameter.value : '');
  });
  return {
    ...command,
    params: (command.params || []).map((parameter) =>
      previous.has(parameter.name) ? { ...parameter, default: previous.get(parameter.name) } : { ...parameter },
    ),
    rerunIp: commandTargetIPs(action.ip || rowIP),
  };
}

/** missingCommandParameters：返回尚未填写的必填参数名称。 */
export function missingCommandParameters(parameters: CommandParameter[]): string[] {
  return parameters
    .filter(
      (parameter) =>
        parameter.need &&
        (parameter.value === null ||
          parameter.value === undefined ||
          (typeof parameter.value === 'string' && parameter.value.trim() === '')),
    )
    .map((parameter) => parameter.name);
}

/** serializeCommandParameters：将已填写参数转换为命令接口要求的字符串值。 */
export function serializeCommandParameters(parameters: CommandParameter[]) {
  return parameters.map((parameter) => ({ name: parameter.name, value: String(parameter.value ?? '') }));
}

/** selectedCommandInstances：从已发现实例中匹配用户选择的地址。 */
export function selectedCommandInstances(keys: string[], known: CommandInstance[]): CommandInstance[] {
  const byIP = new Map(known.filter(Boolean).map((instance) => [instance.ip, instance]));
  return keys.map((key) => byIP.get(key)).filter((instance): instance is CommandInstance => Boolean(instance));
}

/** loadCommandRerunTargets：分页发现历史命令的目标并保留已选项。 */
export async function loadCommandRerunTargets(
  ips: string[],
  loadPage: (page: number) => Promise<{ instances?: CommandInstance[]; page_response?: { count?: string | number } }>,
  pageSize: number,
) {
  if (!Number.isSafeInteger(pageSize) || pageSize <= 0) throw new Error('目标分页大小无效，请重新打开详情');
  const expected = new Set(ips);
  const found = new Map<string, CommandInstance>();
  const seenPages = new Set<string>();
  let totalPages = 1;
  /** load：加载当前页的命令执行实例。 */
  async function load(page: number): Promise<void> {
    if (expected.size === found.size) return;
    const response = await loadPage(page);
    const rows = response.instances || [];
    if (page === 1) {
      const count = Number(response.page_response?.count ?? rows.length);
      // 固定首次读取的总数，避免总数持续变化导致恢复无限延长。
      if (Number.isSafeInteger(count) && count >= 0) totalPages = Math.max(1, Math.ceil(count / pageSize));
    }
    const signature = JSON.stringify(rows.map((instance) => instance.ip));
    if (rows.length && seenPages.has(signature)) return;
    if (rows.length) seenPages.add(signature);
    rows.forEach((instance) => {
      if (expected.has(instance.ip)) found.set(instance.ip, instance);
    });
    if (page >= totalPages) return;
    await load(page + 1);
  }
  await load(1);
  return {
    instances: ips.flatMap((ip) => (found.has(ip) ? [found.get(ip)!] : [])),
    missing: ips.filter((ip) => !found.has(ip)),
  };
}
