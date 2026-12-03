# GTM OS

一个面向 GTM、渠道和供应计划团队的业务管理工具。

我最早做订单交付跟单，后来做要货计划、渠道需求计划和国家层级的计划管理。做这些事情时，一个很常见的现象是：订单、销量、产能、PSI 和经营目标明明属于同一套业务，却分散在不同的 Excel 文件里。每周开会前，都需要花不少时间整理和对齐数据。

这个项目想解决的就是这部分工作。它不打算替代 SAP，也不负责正式的库存记账或财务记录，而是把系统之外的计划、沟通、跟踪和复盘连接起来。

## 怎么体验

下载项目，用 Chrome 或 Edge 打开 `index.html`。不需要安装服务端。目前仅为使用虚拟数据的浏览器原型，请不要上传真实商业数据。

v0.8.0 保留 19 个业务页面，包括 PSI、年度 BP、Data Hub、产能、库存、分货、履约、产品生命周期、操盘费及 Trading Desk、模拟 ERP 等。此次更新主要是模块化源码、明确依赖、关键批量操作候选状态校验、独立计算核心和只读业务 API。仍可直接打开单文件 HTML。

![供应计划](screenshots/supply-planning.png)

项目还处于早期阶段，尚无服务端数据库、真实权限、多用户协同及真实 SAP 连接（仅本地模拟 ERP）。欢迎用虚构数字举例，讨论业务规则和使用体验。

- [原始 PRD v0.1](docs/PRD-v0.1-zh.md)（历史设计稿）
- [业务规则及目前的假设](docs/BUSINESS_LOGIC.md)
- [更新记录](CHANGELOG.md)
- [后续路线](ROADMAP.md)

开发者可运行 `python build.py` 生成 HTML，使用 `node --test tests/core.test.cjs` 和 `python tests/browser_regression.py` 执行测试（浏览器测试需安装 Playwright 和 Chromium）。参见[架构文档](docs/ARCHITECTURE.md)和[测试结果](tests/TEST_RESULTS.txt)。

仓库源码已公开，正式开源协议尚未确定。
