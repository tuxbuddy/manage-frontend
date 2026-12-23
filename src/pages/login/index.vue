<template>
  <div class="login-wrapper">
    <login-header />
    <div class="login-container">
      <div class="title-container">
        <h1 class="title">
          <img src="@/assets/旧系统-logo.png" height="56px" style="width:auto;vertical-align:middle;" alt="旧系统" />
        </h1>
      </div>

      <login />
    </div>

    <footer class="copyright" style="text-align: center">
      Copyright © 2025 旧系统 Authors. All Rights Reserved.
    </footer>
  </div>
</template>
<script setup lang="ts">
import Login from './components/components-login.vue';
import LoginHeader from './components/components-header.vue';

defineOptions({ name: 'LoginPage' });

</script>
<style lang="less">
@import url('./index.less');
</style>
