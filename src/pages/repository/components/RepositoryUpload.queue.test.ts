import { File as NodeFile } from 'node:buffer';
import { defineComponent, h, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Upload from './RepositoryUpload.vue';
import { calculateFileSHA256, calculateUploadFingerprint } from '../upload';
import type { SoftwareRepository } from '../types';

const api = vi.hoisted(() => ({
  beginRepositoryUpload: vi.fn(),
  describeRepositoryUploadChunks: vi.fn(),
  putRepositoryUploadChunk: vi.fn(),
  pauseRepositoryUpload: vi.fn(),
  resumeRepositoryUpload: vi.fn(),
  completeRepositoryUpload: vi.fn(),
  abortRepositoryUpload: vi.fn(),
}));
vi.mock('@/service', () => ({ repositoryApi: api }));
vi.mock('tdesign-vue-next', () => ({ MessagePlugin: { warning: vi.fn(), error: vi.fn() } }));

const CHUNK_SIZE = 4 * 1024 * 1024;
const storageKey = '旧系统:repository-upload-sessions:queue-test';
const Button = defineComponent({
  props: ['disabled'],
  emits: ['click'],
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup(props, { emit, slots }) {
    return () => h('button', { disabled: props.disabled, onClick: () => emit('click') }, slots.default?.());
  },
});
const Table = defineComponent({
  props: ['data'],
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup(props, { slots }) {
    return () =>
      h(
        'div',
        (props.data || []).map((row: any) =>
          h(
            'section',
            { 'data-file': row.fileName },
            Object.values(slots).map((slot) => slot?.({ row })),
          ),
        ),
      );
  },
});
const Progress = defineComponent({
  props: ['percentage'],
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup(props) {
    return () => h('output', { 'data-percentage': props.percentage }, String(props.percentage));
  },
});
const wrappers: ReturnType<typeof mount>[] = [];
const sessions = new Map<string, any>();
let sequence = 0;

/** deferred：为当前契约测试准备数据或验证结果，保留原有断言。 */
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** file：为当前契约测试准备数据或验证结果，保留原有断言。 */
function file(name: string, size: number) {
  return new NodeFile([new Uint8Array(size).fill(37)], name, { lastModified: 123 }) as unknown as File;
}

const stubs = {
  TButton: Button,
  TTable: Table,
  TProgress: Progress,
  TTag: { template: '<span><slot /></span>' },
  TAlert: { props: ['message'], template: '<aside>{{ message }}</aside>' },
  TEmpty: true,
};

/** setup：为当前契约测试准备数据或验证结果，保留原有断言。 */
function setup() {
  const wrapper = mount(Upload, {
    props: { repository: { id: 'queue-test' } as SoftwareRepository },
    global: {
      stubs,
    },
  });
  wrappers.push(wrapper);
  return wrapper;
}

/** select：更新当前选择并保持原有选项约束。 */
async function select(wrapper: ReturnType<typeof mount>, files: File[]) {
  Object.defineProperty(wrapper.get('input').element, 'files', { configurable: true, value: files });
  await wrapper.get('input').trigger('change');
  await flushPromises();
}

/** click：为当前契约测试准备数据或验证结果，保留原有断言。 */
async function click(wrapper: ReturnType<typeof mount>, label: string, selector = '') {
  const scope = selector ? wrapper.get(selector) : wrapper;
  const button = scope.findAll('button').find((item) => item.text() === label);
  expect(button, `button ${label}`).toBeDefined();
  await button!.trigger('click');
  await flushPromises();
}

/** storeChunk：为当前契约测试准备数据或验证结果，保留原有断言。 */
function storeChunk(request: any) {
  const session = sessions.get(request.upload_id);
  session.chunks.set(request.chunk_index, {
    chunk_index: request.chunk_index,
    size_bytes: Buffer.from(request.data, 'base64').length,
    sha256: request.chunk_sha256,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  window.localStorage.clear();
  sessions.clear();
  sequence = 0;
  api.beginRepositoryUpload.mockImplementation(async (request) => {
    sequence += 1;
    const id = `upload-${sequence}`;
    const session = {
      id,
      client_fingerprint: request.client_fingerprint,
      file_name: request.file_name,
      expected_size: request.total_size,
      chunk_size: CHUNK_SIZE,
      total_chunks: Math.ceil(request.total_size / CHUNK_SIZE),
      status: 'RECEIVING',
      chunks: new Map(),
    };
    sessions.set(id, session);
    return { upload: session };
  });
  api.describeRepositoryUploadChunks.mockImplementation(async ({ upload_id }) => {
    const session = sessions.get(upload_id);
    return {
      upload: session,
      chunks: [...session.chunks.values()],
      missing_chunk_indexes: Array.from({ length: session.total_chunks }, (_, index) => index).filter(
        (index) => !session.chunks.has(index),
      ),
    };
  });
  api.putRepositoryUploadChunk.mockImplementation(async (request) => {
    storeChunk(request);
  });
  api.pauseRepositoryUpload.mockImplementation(async ({ upload_id }) => {
    sessions.get(upload_id).status = 'PAUSED';
  });
  api.resumeRepositoryUpload.mockImplementation(async ({ upload_id }) => {
    sessions.get(upload_id).status = 'RECEIVING';
  });
  api.completeRepositoryUpload.mockImplementation(async ({ upload_id }) => {
    sessions.get(upload_id).status = 'PROCESSING';
    return { upload: { actual_sha256: 'server-full-sha256' }, task: { id: `task-${upload_id}` } };
  });
});
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  window.localStorage.clear();
});

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup1() {
  it('keeps queues isolated when the parent changes the keyed repository prop', async () => {
    const currentId = ref('queue-test');
    const Host = defineComponent({
      /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
      setup() {
        return () => h(Upload, { key: currentId.value, repository: { id: currentId.value } as SoftwareRepository });
      },
    });
    const wrapper = mount(Host, { global: { stubs } });
    wrappers.push(wrapper);
    await flushPromises();
    await select(wrapper, [file('only-repo-a.rpm', 8)]);
    await vi.waitFor(() => expect(wrapper.text()).toContain('only-repo-a.rpm'));
    await click(wrapper, '上传队列');
    await vi.waitFor(() => expect(wrapper.text()).toContain('已完成'));
    currentId.value = 'repository-b';
    await flushPromises();
    expect(wrapper.findAll('section')).toHaveLength(0);
    expect(wrapper.text()).not.toContain('only-repo-a.rpm');
    expect(window.localStorage.getItem('旧系统:repository-upload-sessions:repository-b')).toBe('[]');
    currentId.value = 'queue-test';
    await vi.waitFor(() => expect(wrapper.text()).toContain('only-repo-a.rpm'));
    expect(wrapper.text()).toContain('已完成');
  });

  it('pauses unfinished files on unmount, retains chunks and never starts the waiting third file', async () => {
    const gate = deferred();
    api.putRepositoryUploadChunk.mockImplementation(async (request) => {
      await gate.promise;
      storeChunk(request);
    });
    const wrapper = setup();
    await flushPromises();
    await select(wrapper, [file('a.rpm', 8), file('b.rpm', 9), file('waiting.rpm', 10)]);
    await vi.waitFor(() => expect(wrapper.findAll('section')).toHaveLength(3));
    await click(wrapper, '上传队列');
    await vi.waitFor(() => expect(api.putRepositoryUploadChunk).toHaveBeenCalledTimes(2));
    wrapper.unmount();
    expect(JSON.parse(window.localStorage.getItem(storageKey)!)).toHaveLength(2);
    gate.resolve();
    await vi.waitFor(() => expect(sessions.get('upload-1').chunks.size).toBe(1));
    await flushPromises();
    expect(api.beginRepositoryUpload).toHaveBeenCalledTimes(2);
    expect(api.completeRepositoryUpload).not.toHaveBeenCalled();
    expect(api.abortRepositoryUpload).not.toHaveBeenCalled();
    expect(api.pauseRepositoryUpload).toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem(storageKey)!).every((item: any) => item.status === 'PAUSED')).toBe(
      true,
    );
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup2() {
  it('persists a session whose Begin response arrives after the component unmounts', async () => {
    const gate = deferred();
    const begin = api.beginRepositoryUpload.getMockImplementation()!;
    api.beginRepositoryUpload.mockImplementation(async (request) => {
      await gate.promise;
      return begin(request);
    });
    const wrapper = setup();
    await flushPromises();
    await select(wrapper, [file('late-begin.rpm', 8)]);
    await vi.waitFor(() => expect(wrapper.findAll('section')).toHaveLength(1));
    await click(wrapper, '上传队列');
    await vi.waitFor(() => expect(api.beginRepositoryUpload).toHaveBeenCalledTimes(1));
    wrapper.unmount();
    gate.resolve();
    await vi.waitFor(() => expect(JSON.parse(window.localStorage.getItem(storageKey)!)[0]?.uploadId).toBe('upload-1'));
    expect(JSON.parse(window.localStorage.getItem(storageKey)!)[0].status).toBe('PAUSED');
    expect(api.putRepositoryUploadChunk).not.toHaveBeenCalled();
    expect(api.abortRepositoryUpload).not.toHaveBeenCalled();
    expect(api.pauseRepositoryUpload).toHaveBeenCalledWith({ upload_id: 'upload-1' });
  });

  it('runs at most two files and starts the waiting third file only after a slot is released', async () => {
    const gates = [deferred(), deferred(), deferred()];
    let active = 0;
    let maximum = 0;
    api.putRepositoryUploadChunk.mockImplementation(async (request) => {
      active += 1;
      maximum = Math.max(maximum, active);
      await gates[Number(request.upload_id.split('-')[1]) - 1].promise;
      storeChunk(request);
      active -= 1;
    });
    const wrapper = setup();
    await flushPromises();
    await select(wrapper, [file('first.rpm', 1), file('second.rpm', 2), file('third.rpm', 3)]);
    await vi.waitFor(() => expect(wrapper.findAll('section')).toHaveLength(3));
    await click(wrapper, '上传队列');
    await vi.waitFor(() => expect(api.putRepositoryUploadChunk).toHaveBeenCalledTimes(2));
    expect(api.beginRepositoryUpload).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('并发 2/2');
    expect(wrapper.get('[data-file="third.rpm"]').text()).toContain('排队中');
    gates[0].resolve();
    await vi.waitFor(() => expect(api.putRepositoryUploadChunk).toHaveBeenCalledTimes(3));
    gates[1].resolve();
    gates[2].resolve();
    await vi.waitFor(() => expect(wrapper.emitted('completed')).toHaveLength(3));
    expect(maximum).toBe(2);
    expect(wrapper.findAll('section').every((row) => row.text().includes('已完成'))).toBe(true);
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup3() {
  it('renders individual progress and byte-weighted overall progress, not file-count progress', async () => {
    const gate = deferred();
    api.putRepositoryUploadChunk.mockImplementation(async (request) => {
      if (request.upload_id === 'upload-2') await gate.promise;
      storeChunk(request);
    });
    const wrapper = setup();
    await flushPromises();
    await select(wrapper, [file('small.rpm', 3), file('large.rpm', 9)]);
    await vi.waitFor(() => expect(wrapper.findAll('section')).toHaveLength(2));
    await click(wrapper, '上传队列');
    await vi.waitFor(() => expect(wrapper.emitted('completed')).toHaveLength(1));
    expect(wrapper.get('.overall-progress output').attributes('data-percentage')).toBe('25');
    expect(wrapper.get('[data-file="small.rpm"] output').text()).toBe('100');
    expect(wrapper.get('[data-file="large.rpm"] output').text()).toBe('0');
    gate.resolve();
    await vi.waitFor(() => expect(wrapper.emitted('completed')).toHaveLength(2));
    expect(wrapper.get('.overall-progress output').text()).toBe('100');
  });

  it('pauses after an in-flight chunk and resumes the same session using only missing chunks', async () => {
    const gate = deferred();
    api.putRepositoryUploadChunk.mockImplementation(async (request) => {
      if (request.chunk_index === 0) await gate.promise;
      storeChunk(request);
    });
    const wrapper = setup();
    await flushPromises();
    await select(wrapper, [file('resume.rpm', CHUNK_SIZE + 8)]);
    await vi.waitFor(() => expect(wrapper.findAll('section')).toHaveLength(1));
    await click(wrapper, '上传队列');
    await vi.waitFor(() => expect(api.putRepositoryUploadChunk).toHaveBeenCalledTimes(1));
    await click(wrapper, '暂停', 'section');
    gate.resolve();
    await vi.waitFor(() => expect(wrapper.get('section').text()).toContain('已暂停'));
    expect(sessions.get('upload-1').chunks.has(0)).toBe(true);
    expect(api.completeRepositoryUpload).not.toHaveBeenCalled();
    await click(wrapper, '继续', 'section');
    await vi.waitFor(() => expect(wrapper.emitted('completed')).toHaveLength(1));
    expect(api.beginRepositoryUpload).toHaveBeenCalledTimes(1);
    expect(api.resumeRepositoryUpload).toHaveBeenCalledWith({ upload_id: 'upload-1' });
    expect(api.putRepositoryUploadChunk.mock.calls.map(([request]) => request.chunk_index)).toEqual([0, 1]);
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup4() {
  it('restores metadata and reselects the same local file without retransmitting chunks', async () => {
    const original = file('refresh.rpm', CHUNK_SIZE + 8);
    const fingerprint = await calculateUploadFingerprint(original);
    const firstSHA = await calculateFileSHA256(original.slice(0, CHUNK_SIZE));
    sessions.set('existing-upload', {
      id: 'existing-upload',
      client_fingerprint: fingerprint,
      file_name: original.name,
      expected_size: original.size,
      chunk_size: CHUNK_SIZE,
      total_chunks: 2,
      status: 'PAUSED',
      chunks: new Map([[0, { chunk_index: 0, size_bytes: CHUNK_SIZE, sha256: firstSHA }]]),
    });
    window.localStorage.setItem(
      storageKey,
      JSON.stringify([
        {
          key: fingerprint,
          fingerprint,
          fileName: original.name,
          totalBytes: original.size,
          uploadedBytes: CHUNK_SIZE,
          status: 'UPLOADING',
          uploadId: 'existing-upload',
          taskId: '',
          sha256: '',
        },
      ]),
    );
    const wrapper = setup();
    await vi.waitFor(() => expect(wrapper.text()).toContain('需要重新选择本地文件'));
    expect(wrapper.text()).toContain('已暂停');
    expect(api.putRepositoryUploadChunk).not.toHaveBeenCalled();
    await select(wrapper, [file(original.name, original.size)]);
    await vi.waitFor(() => expect(wrapper.text()).not.toContain('需要重新选择本地文件'));
    expect(wrapper.findAll('section')).toHaveLength(1);
    await click(wrapper, '继续', 'section');
    await vi.waitFor(() => expect(wrapper.emitted('completed')).toHaveLength(1));
    expect(api.beginRepositoryUpload).not.toHaveBeenCalled();
    expect(api.putRepositoryUploadChunk.mock.calls.map(([request]) => request.chunk_index)).toEqual([1]);
    expect(JSON.parse(window.localStorage.getItem(storageKey)!)[0]).not.toHaveProperty('file');
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup5() {
  it('keeps uploading when browser storage is unavailable', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => {
        throw new Error('storage blocked');
      },
    });
    try {
      const wrapper = setup();
      await flushPromises();
      await select(wrapper, [file('no-storage.rpm', 8)]);
      await vi.waitFor(() => expect(wrapper.findAll('section')).toHaveLength(1));
      await click(wrapper, '上传队列');
      await vi.waitFor(() => expect(wrapper.emitted('completed')).toHaveLength(1));
      expect(api.completeRepositoryUpload).toHaveBeenCalledTimes(1);
    } finally {
      if (descriptor) Object.defineProperty(window, 'localStorage', descriptor);
      else Reflect.deleteProperty(window, 'localStorage');
    }
  });
}

describe('RepositoryUpload mounted queue (API contract simulation, not live HTTP)', () => {
  registerRepositoryContractGroup1();
  registerRepositoryContractGroup2();
  registerRepositoryContractGroup3();
  registerRepositoryContractGroup4();
  registerRepositoryContractGroup5();
});


it('resumes at the server offset even when the browser default changes', async () => {
  const original = new NodeFile(['abcdefghij'], 'rechunk.rpm', { lastModified: 123 }) as unknown as File;
  const fingerprint = await calculateUploadFingerprint(original);
  const first = await calculateFileSHA256(original.slice(0, 4));
  const session = {
    id: 'small-chunks',
    client_fingerprint: fingerprint,
    file_name: original.name,
    expected_size: original.size,
    chunk_size: 4,
    total_chunks: 3,
    status: 'PAUSED',
    chunks: new Map([[0, { chunk_index: 0, size_bytes: 4, sha256: first }]]),
  };
  sessions.set(session.id, session);
  const entry = {
    key: fingerprint, fingerprint, fileName: original.name, totalBytes: 10,
    uploadedBytes: 4, status: 'PAUSED', uploadId: session.id,
  };
  window.localStorage.setItem(storageKey, JSON.stringify([entry]));
  const wrapper = setup();
  await vi.waitFor(() => expect(wrapper.text()).toContain('需要重新选择本地文件'));
  await select(wrapper, [original]);
  await vi.waitFor(() => expect(wrapper.text()).not.toContain('需要重新选择本地文件'));
  await click(wrapper, '继续', 'section');
  await vi.waitFor(() => expect(wrapper.emitted('completed')).toHaveLength(1));
  const parts = api.putRepositoryUploadChunk.mock.calls.map(([request]) => [
    request.chunk_index, Buffer.from(request.data, 'base64').toString(),
  ]);
  expect(parts).toEqual([[1, 'efgh'], [2, 'ij']]);
  expect(api.beginRepositoryUpload).not.toHaveBeenCalled();
});
