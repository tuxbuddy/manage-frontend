<template>
  <div class="list-common-table">
    <card-info cardTitle="重置密码">
      <div class="flex-center">
        <t-form ref="resetForm" style="width: 600px" :data="formData" :rules="FORM_RULES" colon label-width="100px" labelAlign="left" @submit="onSubmit">
          <t-form-item name="login_name" label="用户名">
            <t-input
              v-model="formData.login_name"
              :maxlength="32"
              size="large"
              placeholder="当前登录账号"
              disabled
            >
              <template #prefix-icon>
                <user-icon />
              </template>
            </t-input>
          </t-form-item>

          <t-form-item
            name="new_pwd"
            label="新密码"
            :help="PASSWORD_HELP"
          >
            <t-input
              v-model="formData.new_pwd"
              size="large"
              :type="showPsw ? 'text' : 'password'"
              clearable
              placeholder="请输入新密码"
            >
              <template #prefix-icon>
                <lock-on-icon />
              </template>
              <template #suffix-icon>
                <browse-icon v-if="showPsw" key="browse" @click="showPsw = !showPsw" />
                <browse-off-icon v-else key="browse-off" @click="showPsw = !showPsw" />
              </template>
            </t-input>
          </t-form-item>

          <t-form-item name="confirm_pwd" label="确认密码">
            <t-input
              v-model="formData.confirm_pwd"
              size="large"
              :type="showConfirmPsw ? 'text' : 'password'"
              clearable
              placeholder="请再次输入新密码"
            >
              <template #prefix-icon>
                <lock-on-icon />
              </template>
              <template #suffix-icon>
                <browse-icon v-if="showConfirmPsw" key="browse2" @click="showConfirmPsw = !showConfirmPsw" />
                <browse-off-icon v-else key="browse-off2" @click="showConfirmPsw = !showConfirmPsw" />
              </template>
            </t-input>
          </t-form-item>

          <t-form-item class="flex-end-center" style="margin-bottom: 24px">
            <t-space size="10px">
              <t-button theme="primary" type="submit">确认修改</t-button>
              <t-button theme="default" variant="base" @click="handleReset">清空</t-button>
            </t-space>
          </t-form-item>
        </t-form>
      </div>

    </card-info>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { sha512 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { MessagePlugin } from 'tdesign-vue-next';
import type { FormProps } from 'tdesign-vue-next';
import { UserIcon, BrowseIcon, BrowseOffIcon, LockOnIcon } from 'tdesign-icons-vue-next';
import { userApi } from '@/service/index';
import { getUserStore } from '@/store/modules/user';
import CardInfo from '@/components/card-info/index.vue';


const router = useRouter();

const resetForm = ref();

const formData = reactive<{ login_name: string; new_pwd: string; confirm_pwd: string }>({
  login_name: '',
  new_pwd: '',
  confirm_pwd: '',
});

const showPsw = ref(false);
const showConfirmPsw = ref(false);

const setLoginNameFromStore = () => {
  const userInfo = getUserStore().userInfo || {};
  formData.login_name = userInfo?.login_name || userInfo?.user?.login_name || '';
};

onMounted(() => {
  setLoginNameFromStore();
});

const PASSWORD_HELP =
  '密码长度需8-30位，推荐使用12位以上的密码，不能以"/"开头，包含(a-z、A-Z、0-9和()~!@#$%^&*-+=_I:<>?/的特殊符号)';

const FORM_RULES: FormProps['rules'] = {
  login_name: [{ required: true, message: '账号不能为空', type: 'error' }],
  new_pwd: [
    { required: true, message: '新密码不能为空' },
    { min: 8, message: '至少需要8个字符' },
    { max: 30, message: '密码长度超出' },
    {
      pattern: /^(?!\/)(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[()~!@#$%^&*+\-=_I:<>?/]).+$/,
      message: '密码不能以"/"开头，且必须包含小写字母、大写字母、数字和特殊符号。',
    },
  ],
  confirm_pwd: [
    { required: true, message: '请再次输入新密码' },
    {
      validator: (val: string) => val === formData.new_pwd,
      message: '两次输入的新密码不一致',
      type: 'error',
    },
  ],
};

const handleReset = async () => {
  showPsw.value = false;
  showConfirmPsw.value = false;

  // 关键：清空后同时清理表单内部校验状态，避免继续标红
  if (resetForm.value?.reset) {
    resetForm.value.reset();
    await nextTick();
    // reset() 可能会把 login_name 也置空，这里恢复展示
    setLoginNameFromStore();
    return;
  }

  // 兜底：若表单实例没有 reset()，则手动清空并清除校验
  formData.new_pwd = '';
  formData.confirm_pwd = '';
  await nextTick();
  resetForm.value?.clearValidate?.();
};

const handleBack = () => {
  router.back();
};

const onSubmit = ({ validateResult }: any) => {
  if (validateResult !== true) return;

  const { login_name, new_pwd } = formData;
  const new_pwd_str = bytesToHex(sha512(utf8ToBytes(new_pwd)));

  userApi
    .ModifyUserPassword({ login_name, new_pwd: new_pwd_str })
    .then(async (resp: any) => {
      if (resp) {
        MessagePlugin.success('重置密码成功');
        handleReset(); // 重置表单
        await getUserStore().logout();
        router.push('/login'); // 重定向到登录页面
      }
    })
    .catch((error: any) => {
      MessagePlugin.error(error?.msg || '重置密码失败');
    });
};
</script>

<style lang="less" scoped>
@import '@/style/variables.less';

.list-common-table {
  background-color: var(--td-bg-color-container);
  padding: 16px;
  border-radius: var(--td-radius-default);
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.title {
  font-size: 16px;
  font-weight: 600;
  color: var(--td-text-color-primary);
}
</style>
