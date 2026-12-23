import { flushPromises, shallowMount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ChartSend from './chart-send.vue';

const { upload, warning, error } = vi.hoisted(() => ({ upload: vi.fn(), warning: vi.fn(), error: vi.fn() }));

vi.mock('@/service/index', () => ({ monitorApi: { Upload: upload } }));
vi.mock('tdesign-vue-next', () => ({ MessagePlugin: { error, warning, success: vi.fn() } }));
vi.mock('@/components/cust-date-picker/index.vue', () => ({ default: { template: '<div />' } }));

function mountSender(images: { type: string }[] = []) {
  return shallowMount(ChartSend, {
    props: {
      type: 'home', query: '', date: [], deep: false, isRunning: false, hasTaskId: false,
      hasIp: false, isDisabled: false, position: 'top', images,
    },
    global: {
      stubs: {
        TButton: true, TDropdown: true, TDropdownItem: true, TIcon: true, TImageViewer: true,
        TInputAdornment: true, TTag: true, TTextarea: true, TTooltip: true, TUpload: true,
      },
    },
  });
}

describe('监控助手粘贴附件', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    upload.mockResolvedValue({ file_id: 1, url: 'local-image' });
  });

  it('跳过空项，剪贴板的两个通道包含同一图片时只上传一次', async () => {
    const wrapper = mountSender();
    const file = new File(['image'], 'photo.png', { type: 'image/png' });
    const items = [null, file].map((image) => ({ kind: 'file', type: file.type, getAsFile: () => image }));
    await wrapper.trigger('paste', { clipboardData: { items, files: [file] } });
    await flushPromises();
    expect(upload).toHaveBeenCalledOnce();
    expect(upload).toHaveBeenCalledWith({ image: expect.any(File), file_type: 'image' });
    expect(wrapper.emitted('update:images')).toEqual([[[{ file_id: 1, url: 'local-image', type: 'image' }]]]);
    wrapper.unmount();
  });

  it('已达到图片上限时不通过 files 再次上传', async () => {
    const wrapper = mountSender(Array.from({ length: 5 }, () => ({ type: 'image' })));
    const file = new File(['image'], 'photo.png', { type: 'image/png' });
    await wrapper.trigger('paste', { clipboardData: { items: [], files: [file] } });
    expect(warning).toHaveBeenCalledOnce();
    expect(upload).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('文件上传失败后显示一次提示并允许重试', async () => {
    const wrapper = mountSender();
    const file = new File(['system log'], 'messages', { type: 'text/plain' });
    const clipboardData = { items: [], files: [file] };
    upload.mockRejectedValueOnce(new Error('offline'));
    await wrapper.trigger('paste', { clipboardData });
    await flushPromises();
    expect(error).toHaveBeenCalledOnce();
    expect(wrapper.emitted('update:images')).toBeUndefined();
    await wrapper.trigger('paste', { clipboardData });
    await flushPromises();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenLastCalledWith({ image: file, file_type: 'var/log/messages' });
    expect(wrapper.emitted('update:images')).toHaveLength(1);
    wrapper.unmount();
  });
});
