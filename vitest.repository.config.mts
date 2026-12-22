import testConfig from './vitest.shared.mts';

export default testConfig([
  'src/service/repository.test.ts',
  'src/manage/repositoryUpload.test.ts',
  'src/router/modules/base.repository.test.ts',
  'src/pages/repository/**/*.{test,spec}.{ts,js}',
  'src/utils/http.test.ts',
  'src/pages/login/components/components-login.test.ts',
  // repository 域 IDL 契约漂移守卫（issue #1）：IDL 变更未同步再生成即红灯；
  // 无 manage-service 检出时优雅跳过（原因写在用例名里）。
  'src/manage/api/repository.idl-drift.test.ts',
]);
