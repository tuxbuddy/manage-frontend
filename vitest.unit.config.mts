import testConfig from './vitest.shared.mts';

// 统一收集所有浏览器测试，Node 的独立用例由 node --test 执行。
export default testConfig(['src/**/*.{test,spec}.{js,ts,mjs,jsx,tsx}'], ['**/node_modules/**', '**/*.node-test.js']);
