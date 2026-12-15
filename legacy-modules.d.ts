// 旧控制面残留页的模块声明（README：旧域页面已下线、不在路由表，等待清理）。
// 这些包不再属于 package.json 依赖：只做类型占位，避免 typecheck 报 TS2307；
// 运行时不受影响（页面不可达）。
declare module '*.less?inline' {
  const content: string;
  export default content;
}
declare module 'echarts/core';
declare module 'echarts/charts';
declare module 'echarts/components';
declare module 'echarts/renderers';
declare module '@microsoft/fetch-event-source';
