<template>
  <t-form
    ref="form"
    :class="['item-container', `login-${type}`]"
    :data="formData"
    :rules="FORM_RULES"
    label-width="0"
    @submit="onSubmit"
  >
    <template v-if="type == 'password'">
      <t-form-item name="loginname">
        <t-input v-model="formData.loginname" size="large" placeholder="请输入账号">
          <template #prefix-icon>
            <user-icon />
          </template>
        </t-input>
      </t-form-item>

      <t-form-item name="password">
        <t-input
          v-model="formData.password"
          size="large"
          :type="showPsw ? 'text' : 'password'"
          clearable
          key="password"
          placeholder="请输入登录密码"
        >
          <template #prefix-icon>
            <lock-on-icon />
          </template>
          <template #suffix-icon>
            <browse-icon v-if="showPsw" @click="showPsw = !showPsw" key="browse" />
            <browse-off-icon v-else @click="showPsw = !showPsw" key="browse-off" />
          </template>
        </t-input>
      </t-form-item>
    </template>
    <t-form-item v-if="type !== 'qrcode'" class="btn-container">
      <t-button id="components-login" block size="large" type="submit" :loading="submitting" :disabled="submitting">
        {{ submitting ? '正在登录' : '登录' }}
      </t-button>
    </t-form-item>
  </t-form>
</template>
<script setup lang="ts">
import { ref } from 'vue';
import type { SubmitContext } from 'tdesign-vue-next';
import { UserIcon, LockOnIcon, BrowseOffIcon, BrowseIcon } from 'tdesign-icons-vue-next';
import { sha512 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { getUserStore } from '@/store/modules/user';

const FORM_RULES = {
  loginname: [{ required: true, message: '账号必填', type: 'error' }],
  password: [{ required: true, message: '密码必填', type: 'error' }],
};

const type = ref<'password' | 'qrcode'>('password');
const formData = ref({
  loginname: '',
  password: '',
});
const showPsw = ref<boolean>(false);
const form = ref();
const submitting = ref(false);

/** onSubmit：提交登录请求并保留服务端返回的失败原因。 */
const onSubmit = async ({ validateResult }: SubmitContext): Promise<void> => {
  if (validateResult === true && !submitting.value) {
    submitting.value = true;
    const passwordStr = bytesToHex(sha512(utf8ToBytes(formData.value.password)));
    const params = {
      ...formData.value,
      password: passwordStr,
    };
    try {
      await getUserStore().login(params);
    } catch {
      // 登录服务统一展示后台原因，保持表单可重试。
    } finally {
      submitting.value = false;
    }
  }
};
</script>
