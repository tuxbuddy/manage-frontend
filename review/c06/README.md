# C06 · 安全事件检索演练

[检索 #39](https://github.com/tuxbuddy/manage-frontend/issues/39) · [插件 #14](https://github.com/tuxbuddy/manage-plugins/pull/14) · [宿主 #145](https://github.com/tuxbuddy/manage-agent/pull/145) · [服务 #175](https://github.com/tuxbuddy/manage-service/pull/175) · [部署 #52](https://github.com/tuxbuddy/deploy/issues/52)

直接打开本目录的 `index.html`。默认未启用。选择“查看授权样例”，按编号或规则搜索。点击 S101 查看源级别 high、告警级别 warning 及返回。切换到无权、关闭或服务不可用时，原详情、表格和筛选均清除。切到延迟返回后立即切换无权，旧响应不会重新打开表格。

唯一数据源为[服务端已裁剪的样本](https://github.com/tuxbuddy/manage-service/blob/c21315fd76807af4df52e2fb62aab287f4092354/internal/app/testdata/c06/visible.json)。`fixture.js` 只加了变量声明，运行检查会还原并核对字节摘要。静态文件始终包含这组公开合成数据，场景切换仅检验界面，不能作为真实权限隔离。没有业务路由、API 变更、网络请求或浏览器存储。

| 本地 Chromium 复核 | [记录](report.json) |
| --- | --- |
| 搜索、节点、时间、级别和分页 | 按发生时刻见 S103、S102、S101、S104，各一次。S104 晚到 60 秒仍在旧窗 |
| 事件与告警 | S101、S104 分别返回原详情。低、中级和告警联动关闭时均无跳转，跨项目编号无记录 |
| 能力与权限 | 未启用、拒绝、空结果、缺引擎和服务不可用均有独立提示。撤权清除详情，过时响应未恢复数据 |
| 屏幕与退出 | 桌面和 390 px 宽屏幕离线核对。关闭标签页结束，无需清理账户和后端 |

在仓库根完成依赖安装后执行 `node review/c06/check.mjs`。默认使用 Playwright 安装的 Chromium，`CHROME_BIN` 可指向本机 Chrome。设置 `REVIEW_OUT` 到临时目录可保存脱敏截图和复跑结果。完整页面、正式接口、身份校验和真实浏览器端到端联调仍属原单。
