# GTM OS — Supply & Demand Operations Platform

**产品需求文档 PRD | v0.1 | 2026-12-02 | 待评审**

面向消费电子、多渠道分销与品牌出海业务的轻量级 GTM 管货协同平台。本文件同时面向业务负责人、产品经理、工程师及 AI 开发代理；所有 `FR`、`BR`、`AC` 编号为稳定需求标识。除明确标注的用户输入外，本文中的流程、参数、角色和技术选型均为建议稿，不代表已确认的企业规则。

## 0. 产品决策摘要

- 产品定位：SAP/ERP 之外的 System of Engagement / Planning & Decision Layer；不替代交易系统，不直接修改 SAP 正式业务记录。
- 核心闭环：SO 预测 → 渠道要货 → 意向订单 → 供应匹配与分配 → 正式 PO / SAP Sales Order → 发货/妥投 → SI/ST/SO 实绩 → PSI 更新 → 预测复盘 → 下一轮计划。
- 核心粒度：组织节点 × 渠道/客户 × SKU × ISO 周 × 计划版本；订单和物流采用事件/明细粒度，不只保存周汇总。
- 首期使用单国家、多渠道、多 SKU；数据结构支持 Channel → Country → Region → Global，后续开放跨国家协同。国家 PSI 是同口径渠道 PSI 的计算汇总，不是独立重复录入表。
- PSI 是计算视图和业务工作台，不是唯一数据库表；订单、库存、需求、供给、价格、版本各自拥有规范化数据实体。
- 初始窗口：W0（本周）至 W+16，共 17 周；历史默认展示 8 个已关闭周。自然周周一开始，时区按国家配置；年度视图后续增加。
- MVP 优先级：P0 = 首个可验证 Demo / MVP；P1 = 商用增强；P2 = 后续扩展。Demo 以合成数据为主，不要求真实 SAP 接口。

## 1. 背景与目标

现状：渠道 KAM、国家 GTM、Planning、订单交付和供应团队分别维护 Excel/在线表格。订单拆分、供应匹配、PSI、每周 S&OP 决策、预测版本及经营汇总之间没有统一主键，导致重复录入、数据不一致、信息滞后、预测版本丢失和供货风险无法及时定位。

目标：一次录入、多处复用；将计划、承诺、执行、实绩区分；以周度滚动计划为核心，提供可追溯的供应与需求协调；通过规则和预警帮助业务人员决定如何要货、分货、发货和控货。

非目标：MRP/BOM/工厂排产、采购执行、财务凭证、税务、库存记账、替代 SAP ATP/aATP、物流承运商调度、自动审批写回 SAP；不覆盖全部 GTM（获客、品牌投放、CRM 等不在本期范围）。

成功指标（建议，试点采集基线后确定目标）：每周计划准备耗时、手工重复录入次数、计划提交准时率、订单关联完整率、库存对账差异、预警提前量、WAPE/Bias、OTIF、缺货周数和超龄库存占比。业务改善不承诺固定比例；产品验收以第 13 节为准。

## 2. 术语与边界

| 术语 | 本 PRD 口径 | 注意事项 |
|---|---|---|
| SI (Sell-in) | 品牌向一级渠道交付的数量，运营默认按渠道收货/POD 日期 | 不等同财务收入确认；若企业按 PGI/开票定义，配置独立 SI 口径，不混用 |
| ST (Sell-through) | 暂定义为一级分销商向下游零售商出货 | 需确认企业内部含义；若指 Stock Transfer 则作为独立转移流；绝不把 ST 与 SO 默认相加 |
| SO (Sell-out) | 零售端卖给最终消费者的数量 | SAP Sales Order 使用 `sales_order`，不使用缩写 SO 作为数据库字段 |
| PO | 客户采购订单，品牌侧接收 | 号码唯一性必须带来源、客户等上下文 |
| DN | 暂定义 SAP outbound delivery / delivery note | 以实际 ERP 字段映射为准 |
| Schedule Line | SAP 销售订单行中的日期、需求量、确认量记录 | SAP 请求/确认行的具体表示依版本与配置而异，不能直接把所有行数量相加 |
| PGI / POD | SAP Goods Issue 过账 / Proof of Delivery（签收） | 发货与收货是不同事件 |
| HAWB | House Air Waybill，空运运单 | 同时支持 MAWB、tracking number、海运提单等，可空 |
| 要货 (Supply Request) | 向上游申请指定 SKU、数量和所需到货周 | 与终端 SO 预测、渠道 PO 不同 |
| 意向订单 | 渠道未来可能提交的订单，带预计数量、日期、置信度 | 不是实际订单，也不是 SAP 承诺 |
| 供应承诺 | 经协调确认的计划供应量/周 | 明确标为 GTM 承诺，SAP 确认另存 |
| DOS | Days of Supply，按当前可售库存和未来 SO 计算覆盖天数 | 本文采用逐周消耗口径，另可展示简单比率 |
| SMR | 暂用用户提出的报表名称，指销售经营周报 | Sales Management Report 的扩写不作为企业事实；名称与收入范围待确认 |

## 3. 业务角色与组织结构

| 角色 | 输入/维护 | 审批/权限 |
|---|---|---|
| Channel KAM | SO 预测、渠道要货、意向订单、渠道实绩、价格促销 | 提交所属渠道计划；查看本渠道数据 |
| Country GTM | 经营假设、上市节奏、价格策略、渠道优先级 | 审阅国家计划、提议分货及调整；不改 SAP 实绩 |
| Country Planning | 供需平衡、供应承诺、到货计划、库存目标 | 复核数据，发布国家共识计划和分配方案（按权限） |
| Order Fulfillment | 订单匹配、异常物流事件、预计到货、签收补录 | 维护执行信息；不得修改导入的 ERP 事实 |
| Region/HQ Planning | 产能、国家分配额度、供应变更 | P1 跨国家审批，P0 可由模拟 HQ 角色录入供给 |
| Finance / Management | 实绩收入来源、汇率/经营假设（授权） | 查看 SMR，审阅差异；价格/返点按字段授权 |
| Admin | 主数据、接口映射、流程参数、权限 | 管理配置与审计，不默认拥有所有敏感价格权限 |

组织：一个 tenant 下配置 Global/Region/Country/Channel 组织树。客户/渠道、销售组织、仓库、物料分别建主数据并通过映射关联；一个客户可能有多个销售路径，统计叶节点必须唯一且互斥。按 tenant、组织范围和角色做行级授权，价格等字段做列级授权；禁止跨租户访问。

## 4. 每周业务闭环与版本规则

建议节奏（具体星期几由企业配置）：

1. 刷新上一周 SI/ST/SO、期末库存、SAP 订单与物流实绩；数据异常进入对账队列。
2. KAM 更新未来 17 周 SO forecast、要货、意向订单及价格促销；基于目标库存计算建议要货量。
3. Planning 汇总渠道需求、识别库存/产能/到货缺口；提出供应匹配与分配方案。
4. 周度 S&OP 协调：检查意向转 PO、PO 未确认、ETA 变化、渠道库存健康度、计划冲突；记录决策、负责人、完成期限及影响 SKU。
5. GTM/Planning 审批共识计划，生成不可变 `published` 版本；未解决的问题可保留并标记风险。
6. 日常订单进度和实绩继续更新；下一次滚动周计划从最新数据与已发布版本生成草稿。
7. 每周关闭上一周实绩，进行 1–8 周预测准确率、履约和异常原因复盘。

计划状态：`draft → submitted → reviewed → approved → published → superseded`；驳回回到 draft 并保留历史。一个组织同一周期允许多个草稿/情景，但只能有一个当前正式发布版本。国家发布版本引用各渠道已审核的确定版本；未提交渠道需显式使用上一版或标为缺失，绝不默默当作零。

事实与计划分离：历史发布版本不可改写；实绩更正通过追加修订并保留原始值，报表显示 actual revision/as-of。当前工作台可将发布计划与最新实绩并排，不回写旧预测。未获审批的情景不得自动变成正式计划。

## 5. 功能需求

### FR-01 — 主数据与导入中心 [P0]

主数据：SKU/物料编码、产品系列、颜色/容量、生命周期、单位、组织、客户、渠道类型、仓库、地理节点、销售流向、币种、周历、业务指标映射。支持 SKU 上市/退市日期及替代 SKU（P1 自动替代规则）。

CSV/XLSX 模板导入、粘贴表格、字段匹配、数据预览、校验、按批次提交/撤销（仅未被发布引用的输入）、下载错误行。ERP 导入的事实字段只读，人工更正走对账队列或独立覆盖建议。每批记录来源、文件/接口 ID、数据截至时间、操作者与错误摘要。缺失值 NULL 不等于 0。

### FR-02 — 订单与履约台账 [P0]

层级：`Customer PO → PO Line → SAP Sales Order Item → Schedule Line`，实际交货/运输实体独立，通过数量关联表连接。意向订单与 PO 行允许部分转化、多对多匹配。

工作台字段：渠道、SKU、PO/PO 行、SAP Sales Order/Item、Schedule Line、DN/Item、Shipment、HAWB/MAWB、原始需求量、确认量、分配量、取消量、发货量、妥投量、未发/未妥投量、请求日期、确认日期、计划/实际各里程碑时间、最新 ETA、状态、异常原因、责任人、备注、来源、最后更新时间。

物流事件：PO 收到、SAP 订单建立、需求/确认更新、DN 创建、待出库、PGI/实际发运、在途、到达、POD/签收；可增加清关或异常 hold（根据实际运输方式），退货/取消为独立事件。里程碑保存 `planned_at / estimated_at / actual_at / recorded_at`；状态以有效事件与数量计算，不靠单个手动状态覆盖。订单头聚合显示 `open / partially_confirmed / confirmed / partially_shipped / shipped / partially_delivered / delivered / closed / cancelled`；异常为独立标记，部分状态需显示数量。

支持一个 PO 行按不同日期/数量拆分 Schedule Lines，一个计划行分多次发货，多个订单行同一运输单；同一批货的计划拆分和实物拆分是两种关系。实际发货拆分只依据导入的交货/运输明细或授权人工匹配，不凭空推断。未匹配记录进入待匹配队列。

事件时间线、筛选、超时排序、订单详情抽屉、Excel 导出；提供延误原因与 ETA 变更历史。退货、拒收和取消不删除原事件。允许企业配置超交容差（默认 0）；不满足数量约束的记录进入异常队列。

### FR-03 — 供应资源与库存工作台 [P0]

独立供应对象：周产能/产出计划、库存快照、入库计划、运输批次、国家供应额度、渠道分配/预留。产能需区分名义产能、可产出良品量、已承诺量、剩余可分配量和预计可达国家周；P0 只维护已知 SKU 可用供应，不做工厂排产。

库存维度：SKU、物理地点、库存所有者、在库/在途状态、质量状态、可售状态、快照时间；渠道归属/分配属于独立的逻辑关系。库存状态可配置：在库可用、在库待出库、质检/冻结、不良/不可售、在途待入库；已出库是事件，不是原仓现存库存。仓间或跨国移动用唯一 transfer/shipment ID，防止重复计数。

资源视图展示：上游产出 → 预计入库 → 实际入库 → 可用库存 → 拟/已分配 → 待发 → 发货 → 妥投。不同阶段同一实物不可相加成为总供应。支持来源批次、预计可用日期、到达日期与置信度。

### FR-04 — 需求预测与要货 [P0]

KAM 以 Channel × SKU × Week 编辑 17 周 SO 预测；支持从上一版复制、Excel 粘贴、批量调整、备注、按促销或上市事件标注变化原因。SO forecast 与 SI/Supply Request 分开存储。

系统建议要货：以预计期初库存、已有计划 SI、预计 SO、库存目标、到货前置期计算缺口。用户可手工覆盖建议值，必须记录原因；草稿/已提交/已审批分开。冻结窗口、最小订货量、包装倍数 P1 配置。

意向订单字段：客户、SKU、数量、预计 PO 周、期望到货周、概率（0–1）、状态、关联预测/要货、已转 PO 数量及原因；`open / partially_converted / converted / lost / expired`。正式订单进入后消耗对应渠道 SI 需求，不能再叠加已转化意向。预测消耗按相同渠道、SKU、要求到货周；跨周/替代 SKU 匹配规则 P1。缺失匹配必须显式显示，不默认额外计入需求。

### FR-05 — 供需匹配与分配 [P0]

展示每周需求、可到达供应、国家未分配资源、渠道计划与未覆盖缺口。支持从库存批次或未来到货资源给渠道或订单分配，记录来源资源、目标、数量、可用周、优先级和审批状态。拟分配、已批准 GTM 分配、SAP 确认分别显示；GTM 分配不是 ERP 库存预留。

交互：按渠道优先级、订单承诺日期、预计缺货、最低库存目标人工分配；显示规则建议及原因。Demo 可用确定性贪心排序建议，平局按客户 ID，人工确认后生效，不宣称全局最优。支持释放/转移分配、跨周推迟、缺口与影响预览。不得将已绑定订单和关联渠道池分配重复扣减。

P1：场景模拟（新增供应、运输延迟、促销拉升、分货策略变化），比较缺货量、覆盖天数、履约和经营影响。P2：优化求解（约束与目标权重另定）。

### FR-06 — PSI 周度工作台 [P0]

视图：Channel PSI、Country PSI、SKU 详情、历史 8 周 + 未来 17 周；切换当前草稿、正式版本、上次版本、实绩/计划。表格支持冻结首列、周列横向滚动、按 SKU/渠道/产品系列筛选、批量填报、单元格来源下钻、异常高亮及 CSV 导出。表内每个指标标记来源类型：输入、导入、计算、已批准承诺；未来格支持编辑的只有授权输入。

| 指标组 | 行指标 | 数据来源与聚合 |
|---|---|---|
| 供给 | 上游产能/产出、国家供应额度、预计入库、期初/期末自有库存、可售库存、已分配、未分配、在途 | 供应资源和库存；上游共享产能不得在各渠道重复累加 |
| 需求 | SO forecast、系统建议要货、KAM 要货、共识 SI 需求、意向订单量/加权量、正式 PO 量、未交量 | 预测、意向、订单；存量与流量区分 |
| 供应承诺 | 已承诺 SI、预计 SI、SI actual、未覆盖需求、确认交付周 | 分配与订单/运输；同一批量不重复 |
| 渠道库存 | 期初库存、SI、ST（如适用）、SO、调入/调出、退货/调整、期末库存、可售库存、DOS、库存目标 | 按渠道层级的库存流向计算；库存快照优先 |
| 商业 | 当周渠道供货价、建议零售价/实际或预计零售价、促销类型/力度/时段、返点、预计品牌净销售额 | 价格和促销实体；金额可加，价格按对应销量加权 |
| 健康度 | 缺货、过量库存、库存超龄、预测偏差、物流延误、数据新鲜度 | 规则引擎；超龄需批次/年龄数据支持，否则未知 |

历史周用已关闭实际值，本周采用 Actual-to-date + remaining forecast，未来用计划值，必须把 actual-to-date 与整周计划分别显示，防止重复累加。库存、DOS、未交订单是时点值，不能跨周求和。国家 PSI 对互斥叶节点的量/金额求和，对 DOS、比率、价格重新计算；共享产能与自有仓库存以独立国家资源区展示。

### FR-07 — S&OP 周度协同 [P0]

Meeting workspace：未提交渠道列表、需求变化 Top N、产能/库存缺口、待转 PO 意向、未确认订单、延期/缺货风险、待决策分配。每条议题关联 SKU/渠道/订单/周/版本，记录前值、后值、理由、owner、due date、状态、审批人；支持导出会议纪要。会议发布经审批的版本，不把会议备注直接当作正式计划。

### FR-08 — 计划准确率与履约 [P0]

基于不可变快照，对同一目标周进行横向版本比较，而非仅比较两个相同列位置。每个 SKU/渠道/目标周显示当前/上一版要货、变化量、变化原因、原始要货、供应承诺、实际 SI/POD，及各预测提前期的 SO forecast 和 SO actual。

三类指标分开：Plan Stability（计划变化）、Forecast Accuracy（市场预测）、Supply/Fulfillment Performance（供应与交付）。未来周无实绩不进入准确率分母；未关闭/缺失/更正实绩需标记，零销量单独处理。

显示未来 17 周计划变化热图、历史 8 个已关闭目标周的 SO forecast lag 1–8 周矩阵、WAPE/Bias 曲线、要货满足率、承诺达成率、OTIF、缺货影响。预测低估/高估与供给短缺不是同一责任归因；原因分类（促销、预测变化、供应延误、物流、客户取消、数据缺失等）需可追踪证据。

### FR-09 — SMR 销售经营分析 [P0 基础 / P1 增强]

按 Channel/Country × SKU/产品线 × Week/Month 展示实际/预计 SI、ST、SO、销售额、ASP、同比/环比（有完整历史才算）、目标达成。品牌销售额与终端零售 GMV 分开展示，不能相加。计划收入使用预计 SI × 品牌净供货价；实际财务收入由 ERP/财务导入，不使用 POD 估值冒充。P0 允许明确标注估算值；P1 增加成本/毛利、费用与返点结算差异、目标及跨币种报告。

促销字段：campaign ID、适用 SKU/渠道、开始/结束、机制、售价折扣、预计销量 uplift、补贴、费用承担者、返点规则/生效期。按业务定义区分前端折扣和后返；多活动重叠需明确是否叠加。保留含税/不含税、币种和汇率日期，禁止直接跨币种求和。

### FR-10 — 异常管理与行动清单 [P0]

每条异常：类型、级别、实际/计划差值、触发规则、来源时间、渠道/SKU/周、相关订单/分配、owner、due date、状态、处理记录。例：预计库存 < 0、DOS 低于阈值、超库存、供应超分、订单逾期、缺少渠道实绩、预测突变、未转 PO、ETA 变化、对账差异、价格缺失。阈值按国家/渠道/SKU 配置；相同风险按业务键去重，已解决风险再出现可重开。P0 使用演示阈值：DOS < 14 天、DOS > 42 天、预测变化 > 20% 且绝对变化 ≥ 50；非行业标准。

### FR-11 — 生命周期与库存健康 [P1，P0 保留主数据]

NPI（上市计划、首销日、首批铺货、初始库存、爬坡）、EOL（最后要货/最后供给、尾货消化、停产风险）、库存老化与慢动销、替代 SKU、返利/降价清库。渠道库存数据若只提供周汇总，不能虚构批次年龄；支持估算时明确方法与置信度。

### FR-12 — 集成与审计 [P0 文件 / P1 API]

P0：模拟 SAP/ERP CSV、渠道周报导入；保留原始来源与行标识，支持重复上传幂等、失败重试与数据对账。P1：根据客户实际 SAP 版本/API 授权设计 Sales Order、Schedule Line、Delivery、库存快照、Goods Movement、Billing 等读取接口，以及物流 ETA/POD 与渠道 SO 数据。写回 SAP 不在首期范围，未来另做审批、幂等和权限设计。

## 6. 业务规则与公式（机器可执行定义）

以下数量均使用 SKU 基础单位；默认周按 `target_week` 对齐，`forecast_version` 固定，所有异常值必须可追溯。未说明的数据缺失返回 NULL 并产生质量提示；真实零需要明确录入。

**BR-01 — 订单数量守恒**

`net_order_qty = ordered_qty - cancelled_qty`；`unshipped_qty = net_order_qty - shipped_qty`；`in_transit_qty = shipped_qty - delivered_qty - refused_or_lost_qty`；`undelivered_qty = net_order_qty - delivered_qty`。取消不得影响已经发运的数量（已发运走拒收/退货流程）；默认 `0 ≤ delivered_qty ≤ shipped_qty ≤ net_order_qty`。收货后退货另记，历史毛交付量不冲销；净 SI/退货单列。任何超交例外须经配置及审核。SAP schedule line 请求/确认量分别映射，不可加总两者作为订单数量。

**BR-02 — 实绩 SI 与 ST/SO 库存守恒**

直营或一级渠道直接零售：`closing_stock = opening_stock + SI_received + transfer_in - SO - transfer_out + net_adjustment`。

分销商节点：`closing_stock = opening_stock + SI_received + transfer_in - ST_out - transfer_out + net_adjustment`；下游零售节点：`closing_stock = opening_stock + ST_received + transfer_in - SO - transfer_out + net_adjustment`。`net_adjustment` 为有符号退货、盘盈亏和报废之和；不重复计入其他流量。

在渠道整体汇总时，体系内部 ST/transfer 抵销；运输途中库存如在合并范围内须单列并纳入守恒。若仅取得一级分销库存而无零售库存，不得假设 SO 就是一级分销出库。国家汇总需展示覆盖范围和数据完整性。实际期末库存以权威快照优先，计算值与快照差异入对账队列；预测从最新可靠快照起滚动。

**BR-03 — 预测 SI 与要货建议**

`target_ending_stock = target_dos × average_daily_future_outflow`（P0 简化，默认用下一周节点出库预测/7；目标可按 SKU/渠道覆盖）。`suggested_incremental_request = max(0, target_ending_stock + forecast_outflow + planned_transfer_out - opening_stock - existing_expected_SI - planned_transfer_in - planned_net_adjustment)`。已有 SI 指已匹配且预计在目标周收货的去重供应；已安排的实际/计划 SI 不能再次作为建议增量。`suggested_total_SI = existing_expected_SI + suggested_incremental_request`。前置期把目标到货周逆推到上游可用/发运周；计算时考虑库存节点真实出库指标（直营 SO，分销 ST）。计划负库存表示未覆盖缺口/潜在未满足需求，不代表物理库存为负；可售库存与 DOS 分别展示非负值。

**BR-04 — 订单消耗 SI 需求预测**

P0 采用嵌套需求口径：同一 channel/SKU/到货周中，意向和实际订单是共识 SI 需求的佐证/组成部分，不自动叠加。令 `F = consensus_SI_demand`（用户批准总需求），`A = valid_actual_PO_qty`（含已妥投的本目标周 PO 对应数量，不只 open PO），`I = unconverted_intent_qty`，`Iw = sum(unconverted_qty × probability)`；关联到正式订单的意向数量排除。

`effective_SI_demand = max(F, A + Iw)`；`uncovered_forecast = max(0, F - A - Iw)`；`remaining_execution_demand = max(0, effective_SI_demand - fulfilled_qty_for_same_demand_bucket)`。

示例：F=1000，A=600，剩余意向 I=300、概率 0.8，Iw=240，总需求=1000，未被订单/意向佐证的预测=160；若 A=1200，其他为 0，总需求=1200。未匹配或明确增量需求先由人员确认归属，不能默认把两个总量相加。该公式仅是 P0 可配置启发式，不是 SAP IBP 算法；SO forecast 始终不被 PO 消耗。缺货导致 SO 与潜在消费者需求不同，P1 引入 lost-sales 估计。

**BR-05 — 供应分配守恒**

`allocatable_qty = eligible_resource_qty - approved_active_allocations_qty`；`sum(approved_allocations_for_resource) ≤ eligible_resource_qty`。渠道池与其子订单分配采用父子消耗，子分配不是新的全局占用；同一物理库存不能同时作为未来产能再次分配。资源从产能到运输到库存的转换以谱系/替换关联标识；未来资源失效或减量时标红并要求重平衡，不静默改写已批准方案。国家分配只在供应资源所在地与预计可达周满足时有效；P0 规则建议量不代表 SAP ATP 确认。

**BR-06 — 预计 SI**

对每个可追踪订单/分配数量片段，采用最高可信度且最新有效的可达信息（已收货实际 > 已发货物流 ETA > 已确认订单交付计划 > 已批准拟分配计划）；实际收货仅计入实际 SI，未收货片段按 ETA 计入预计 SI，计划内与预测型片段必须有明确互斥关系；无绑定需求的剩余库存不能自动变成 SI。若 ETA 超过目标周，保留原需求周以计算延迟，并在预计到货周计供应。订单未确认量不等于未来确定到货。

**BR-07 — DOS**

使用指定库存节点可售期末库存，按未来每周预计出库消耗，周内假设均匀。对于耗尽库存的第 k 周，`DOS = 7 × (k-1) + 7 × remaining_stock / forecast_outflow[k]`；此前零出库周计入覆盖时间。库存为 0 时 DOS=0；若未来可见区间内不耗尽，显示 `≥ 可见天数`，不凭空外推；缺失预测显示未知。国家 DOS 使用同口径汇总库存及出库序列重新计算，不简单平均；另显示各渠道缺货，因为跨渠道库存不一定可调拨。P1 可增加简单近四周日均销量口径。

**BR-08 — 计划变化与预测准确率**

`delta_qty = current_plan - previous_plan`；`delta_pct = delta_qty / previous_plan`（previous=0 时 NULL，标注新增）。比较固定 target_week，不比较滚动列序号。

对已关闭目标周 T，lag L 的预测为截止 T-L 周计划截点前最新正式发布版本中的 T 周预测值；P0 采用 lag 1–8。无合格版本/实际值则缺失，不用后见信息补齐。`error = forecast - actual`；`WAPE = sum(abs(error)) / sum(actual)`；`Bias = sum(error) / sum(actual)`；`Accuracy = 1 - WAPE`（可为负，UI 优先展示 WAPE，不截断掩盖误差）。当实际总量为 0 返回 NULL，显示绝对误差与零销量样本数。跨 SKU/渠道用原始绝对误差和实际量重算。所有报表显示样本覆盖率、actual revision 及截点。

**BR-09 — 供货、履约指标**

`request_fill_rate = min(actual_receipt_allocated_to_request_on_time, approved_request_qty) / approved_request_qty`；用冻结版、明确分母及关联量，超交单列。`commitment_attainment = min(on_time_receipts_linked_to_commitment, frozen_committed_qty) / frozen_committed_qty`。`OTIF = count(eligible_order_lines_fully_delivered_by_frozen_due_date) / count(eligible_order_lines_due_in_period)`；P0 按订单行计数，另列基于客户原始请求日期与首次有效确认日期的两个口径；到期未交算失败，未到期不入样本；取消规则按企业配置且有审计。退货与事后拒收另行报告。按期交付量使用真实订单/POD 关联，不以某周全部 SI 冒充。

**BR-10 — 经营金额**

`estimated_brand_net_revenue = sum(expected_SI_qty × estimated_net_brand_unit_price)`；净价 = 未税供货价减不重复的单位折扣/预计返点（若返点为非线性或事后结算，按配置估算并标注）；`retail_GMV = sum(SO_qty × retail_unit_price)`（价格缺失为未覆盖，不能当作零）；`ASP = amount / corresponding_units`。实际财务销售额及收入确认日使用财务导入。GMV 的含税口径固定，币种转换须指定汇率来源/日期。

**BR-11 — 时间与版本**

所有事实保留 `event_at`（发生时间）和 `recorded_at`（系统记录时间）；日期按业务时区映射 ISO week-year，如 `2026-W49`，禁止以固定 52 周推算跨年。发布快照含 `published_at`、数据截止时间、计算规则版本、源数据修订、组织及引用版本；重跑不应改写旧快照。

## 7. 数据模型（逻辑 Schema）

统一字段：所有实体包含 `id`（UUID）、`tenant_id`、适用的 `created_at / updated_at / created_by`；事实表含 `source_system / source_record_id / source_batch_id / event_at / recorded_at / revision`；数量非负（调整量有符号）、金额 decimal、日期 ISO8601。`org_id`/`sku_id`/`channel_id` 均引用主数据。下面为最小逻辑模型而非最终 SQL DDL。

| Entity | 主键/业务键及主要字段 |
|---|---|
| org_node | id, parent_id, type, country_code, timezone |
| channel_customer | id, org_id, channel_type, customer_code, currency, route_to_market, inventory_scope |
| sku | id, material_code, family, variant, base_uom, launch_date, eol_date |
| location | id, org_id, owner_id, location_type |
| inventory_snapshot | location_id, sku_id, owner_id, stock_status, sellable_flag, as_of, qty, source_revision |
| inventory_movement | movement_id, from_location, to_location, sku_id, qty, movement_type, shipment_id, event_at |
| supply_resource | id, sku_id, location_id, resource_type, available_week, qty, eligibility, parent_resource_id, confidence, status |
| supply_allocation | id, resource_id, target_org/channel, demand_id/order_line_id, parent_allocation_id, qty, arrival_week, priority, state, version_id |
| planning_version | id, org_id, cycle_week, version_no, status, as_of, published_at, rule_version, parent_version_id |
| version_dependency | parent_version_id, child_version_id |
| demand_plan | version_id, channel_id, sku_id, target_week, so_forecast, st_forecast, supply_request, consensus_si, target_dos, override_reason |
| order_intent | id, channel_id, sku_id, qty, probability, expected_po_week, requested_arrival_week, demand_id, state |
| intent_order_match | intent_id, po_line_id, matched_qty |
| customer_po | id, customer_id, po_number, order_date, currency |
| customer_po_line | id, po_id, line_no, sku_id, qty, cancelled_qty, requested_date |
| erp_sales_order_item | id, sales_order_no, item_no, sku_id, ordered_qty, erp_status |
| po_erp_match | po_line_id, erp_item_id, matched_qty |
| schedule_line | id, erp_item_id, schedule_no, requested_qty/date, confirmed_qty/date, revision, line_type |
| delivery_item | id, dn_no, item_no, sku_id, qty, pgi_at |
| shipment | id, mode, tracking_no, hawb, mawb, origin, destination, eta |
| fulfillment_link | id, po_line_id, erp_item_id, schedule_line_id, delivery_item_id, shipment_id, linked_qty |
| fulfillment_event | id, fulfillment_link_id, event_type, qty, planned_at, estimated_at, actual_at, event_at, recorded_at, reason |
| demand_execution_match | demand_id, request/commitment_id, po_line_id/fulfillment_link_id, target_week, matched_qty |
| channel_actual | channel_id, sku_id, metric_type (SI/ST/SO/return/adjustment), week/event_date, qty, source_revision, coverage_scope |
| commercial_plan | version_id, channel_id, sku_id, week, brand_price, retail_price, currency, tax_basis, promo_id, rebate_rule_id |
| promotion / rebate_rule | id, scope, effective_from/to, mechanic, value, funding_party, stacking_policy |
| financial_actual | org/channel_id, sku_id, recognition_date, metric, amount, currency, source_revision |
| psi_snapshot_cell | version_id, channel_or_org_id, sku_id, week, metric_code, value, unit, data_quality, source_refs, rule_version |
| sop_decision / action | id, version_id, entity_ref, old/new_value, reason, owner, due_at, approval_state |
| exception | id, dedup_key, type, severity, entity_ref, week, status, owner, due_at, rule_version |
| import_batch / audit_event | id, source, timestamp, actor, operation, status, error, before/after, correlation_id |

关键唯一约束：`demand_plan(version_id, channel_id, sku_id, target_week)`；`psi_snapshot_cell(version_id, org/channel_id, sku_id, week, metric_code)`；ERP 业务键含来源系统/销售组织等必要作用域；源事件通过 `source_system + source_record_id + revision` 幂等。关联表的数量不得超出父对象有效数量；对同一交付片段跨多个 PO/运输关系的总量执行约束。最终实施须依据 SAP 客户数据验证请求/确认 Schedule Line 表达和实际关联基数。

```mermaid
erDiagram
    ORG_NODE ||--o{ CHANNEL_CUSTOMER : contains
    CHANNEL_CUSTOMER ||--o{ DEMAND_PLAN : submits
    SKU ||--o{ DEMAND_PLAN : planned_for
    PLANNING_VERSION ||--o{ DEMAND_PLAN : freezes
    CHANNEL_CUSTOMER ||--o{ CUSTOMER_PO : places
    CUSTOMER_PO ||--|{ CUSTOMER_PO_LINE : contains
    ORDER_INTENT ||--o{ INTENT_ORDER_MATCH : converts
    CUSTOMER_PO_LINE ||--o{ INTENT_ORDER_MATCH : matches
    CUSTOMER_PO_LINE ||--o{ PO_ERP_MATCH : maps
    ERP_SALES_ORDER_ITEM ||--o{ PO_ERP_MATCH : maps
    ERP_SALES_ORDER_ITEM ||--o{ SCHEDULE_LINE : schedules
    SCHEDULE_LINE ||--o{ FULFILLMENT_LINK : fulfills
    DELIVERY_ITEM ||--o{ FULFILLMENT_LINK : delivers
    SHIPMENT ||--o{ FULFILLMENT_LINK : carries
    FULFILLMENT_LINK ||--o{ FULFILLMENT_EVENT : tracks
    SUPPLY_RESOURCE ||--o{ SUPPLY_ALLOCATION : allocates
    PLANNING_VERSION ||--o{ SUPPLY_ALLOCATION : approves
    PLANNING_VERSION ||--o{ PSI_SNAPSHOT_CELL : publishes
```

ER 图仅展示主干；实际数据库中尚未匹配 ERP 行的履约记录允许暂存于 staging/待匹配区，不能进入正式已匹配量。版本发布时将计划、审批分配及计算值固定；实时实绩读取最新修订。

## 8. 页面与信息架构

| 页面 | 主交互 | 下钻/联动 |
|---|---|---|
| Overview / Control Tower | 国家、渠道、产品、周筛选；风险 KPI；未来缺口图 | 点击风险进入 PSI/订单/分配 |
| Order Tracker | 台账、拆分、状态、运输与时间线、匹配 | 订单详情 → 对应 PSI 周/供应分配 |
| Supply & Allocation | 资源池、库存、到货、可分配数量、分货矩阵 | 拟分货 → 影响渠道 SI/缺口 |
| Demand Planning | SO、要货、意向订单、版本比较 | 转化/关联 PO → 需求消耗变化 |
| PSI Workspace | 17 周 + 8 历史周、SKU/渠道切换、可编辑行、DOS 热力 | 单元格 → 原始订单/供给/实绩 |
| S&OP Workspace | 议题、审批、决策、版本发布 | 变更与前后值、owner 行动 |
| Planning Accuracy | 目标周 × lag 热图、WAPE/Bias、履约 | 下钻实际/冻结预测/差异原因 |
| SMR | SI/ST/SO、收入/GMV、ASP、促销表现 | 渠道/产品/周明细 |
| Exceptions | 风险队列、负责人、处理状态 | 原实体与解决记录 |
| Settings & Imports | 主数据、导入、指标口径、权限、审计 | 错误清单、导入来源 |

通用 UI：左侧导航；顶部全局 Country/Channel/SKU/Week/Version 过滤器；当前版本、更新时间、数据来源标记；金额/数量单位与实绩/计划图例。桌面优先，PSI 使用横向滚动和固定行列，绝不为适配屏幕压缩到不可读。

## 9. 数据更新、API 与架构建议

P0 Demo：Web 前端 + 确定性业务规则 + seed dataset，可选本地持久化；建议 React/TypeScript。若只做静态 HTML prototype，必须明确数据保存在本地且不具备真实多用户/权限保障。真实 MVP 建议 PostgreSQL + API（例如 Next.js 或 FastAPI，后端框架待定）；SQL 负责主键/外键、数量守恒与事务，服务层计算 PSI/审批；发布快照与最新事实独立，读模型/物化视图用于大表查询。

API 契约建议（非最终 OpenAPI）：

| Method | Path | 功能 |
|---|---|---|
| GET | /api/psi?org_id=&sku_id=&version_id=&from_week=&to_week= | 返回周指标、来源、质量、版本 |
| PATCH | /api/demand-plans/{id} | 更新草稿，校验权限和 revision |
| POST | /api/versions/{id}/submit | 提交版本 |
| POST | /api/versions/{id}/publish | 原子发布，固定引用及快照 |
| GET | /api/orders/{id} | PO/ERP 行/拆分/时间线/数量 |
| POST | /api/fulfillment-links | 建立/校验订单与实际交货匹配 |
| POST | /api/allocations/preview | 模拟分配，返回剩余量/缺口与冲突 |
| POST | /api/allocations | 事务化保存/批准分配（按权限） |
| GET | /api/accuracy?lag=&target_week= | 返回 WAPE/Bias/覆盖率和版本明细 |
| GET | /api/smr | 销售经营汇总及金额口径 |
| POST | /api/imports/validate | 验证文件并返回错误行 |
| POST | /api/imports/{id}/commit | 幂等导入，触发重算与风险更新 |

写接口要求 revision/乐观锁、幂等键及审计；冲突返回 409 并保留用户草稿；格式/业务规则错误返回 422 和字段级说明；未授权返回 403。分配与版本发布使用数据库事务及适当锁，避免两个用户同时占用同一库存。实际接口应使用授权会话而非信任客户端 tenant_id。

计算触发：导入事实、更新需求、变更分配、修订 ETA、更新价格或发布计划；只重算受影响的组织/SKU/周及其后续库存滚动。关闭周锁定、异步批量重算应有 freshness 状态；同一输入和规则版本产生相同结果。源系统数据刷新频率按业务约定，页面显示最后成功刷新/数据截至时间。

## 10. 非功能需求与安全 [商用 MVP]

- 权限：租户隔离、组织范围、角色 RBAC、敏感字段授权；审计登录、导入、计划变化、审批、分配与导出。Demo 角色切换仅模拟。
- 数据安全：传输加密、存储加密、SSO/OIDC（P1）、备份/恢复演练；不在 Demo 中嵌入客户真实价格、订单、运单、员工个人信息或生产凭证。
- 并发与性能：建议基线测试数据 1 国家、20 渠道、500 SKU、25 周、至少 100k 履约事件；常用筛选 P95 < 2s、单次编辑 P95 < 1s 为初始目标，批量导入/重算可异步且显示进度。通过实测验证，不作为已达成指标。
- 可用性：导入失败不污染已发布计划，错误可定位；定期备份、建议 RPO ≤ 24h / RTO ≤ 8h（待客户 SLA 确认）；记录时区、币种和数量单位。
- 本地化：首期中英文业务术语，界面可先英文；货币、时区、周历可配置。导出遵守同样权限。

## 11. MVP / Demo 范围与演示脚本

P0 Demo 使用法国虚拟市场、3 个虚拟渠道（Operator A、Retailer B、Distributor C）、5 个虚拟 SKU，历史 8 周与未来 17 周；最近 8 周 lag 1–8 需要额外生成最多 15 周以前的发布版本以覆盖最早目标周。所有数据标注 synthetic。Distributor C 如无下游数据，展示一级库存/ ST 与独立 SO，明确合并覆盖缺失。界面以 PSI 为中心，页面间共享同一状态，而非十张独立静态表格。

最小演示故事：
1. Country Overview 显示 SKU X 供应短缺；点击进入渠道 PSI。
2. Operator A 将 W+2 SO 预测从 500 改为 800，显示新 DOS、建议要货、未覆盖需求和前一版差异。
3. 在需求页显示意向 300（置信度 80%），正式 PO 已转化部分；演示预测消耗不重复。
4. 供应页有 1,000 台可分资源，批准 A 600、B 400；再申请 C 100 必须拒绝/进入冲突，释放 B 100 后方可分配 C。
5. 订单 PO-A-001 的 1,000 台拆成两个计划交付（600/400），前 600 台实际拆成 350/250 两次发货；350 已 POD，250 在途，400 未发。订单台账和 PSI 自动反映数量；将 250 ETA 从 W+1 移到 W+2，原需求周保留、预计 SI 改周、DOS/预警更新。
6. S&OP 保存决策并发布 V2；V1 不被修改；准确率页面展示针对相同目标周的版本差异和历史 lag 数据。
7. SMR 展示品牌估算收入与终端 GMV 分开；点击异常查看负责人与关联订单。

分阶段：P0a 可交互 Demo（虚拟数据、核心联动、基础版本）；P0b 商用 MVP（真实数据库、导入、鉴权、审批、快照、审计、对账、完整验收）；P1（API、多国、生命周期、促销/毛利、场景模拟）；P2（分配优化、AI 辅助预测与异常原因建议）。AI 建议必须可解释、人工批准、不得直接写 SAP 或虚构缺失实际值。

## 12. AI 开发代理执行契约

实现顺序：主数据与 seed → 订单/履约事件及守恒 → 需求与预测消耗 → 供应/分配 → PSI 计算 → 页面联动 → 版本与准确率 → SMR 与异常 → 测试。优先实现 BR/AC，避免先写纯静态仪表盘再补逻辑。

```yaml
product: GTM OS
prd_version: '0.1'
mode: demo
source_of_record: ERP
writes_to_erp: false
planning_window: {current_week_included: true, weeks: 17, closed_history_weeks: 8}
forecast_lags: [1, 2, 3, 4, 5, 6, 7, 8]
week_calendar: ISO-8601
initial_market: FR
base_unit: units
currency: EUR
si_basis: channel_receipt
st_basis: distributor_to_retailer_provisional
so_basis: end_consumer_sellout
roles: [KAM, COUNTRY_GTM, PLANNER, FULFILLMENT, HQ, FINANCE, ADMIN]
version_states: [draft, submitted, reviewed, approved, published, superseded]
source_priority: [actual_receipt, shipment_eta, confirmed_schedule, approved_allocation]
constraints:
  - immutable_published_versions
  - no_double_counted_demand
  - no_double_allocated_supply
  - no_unmatched_quantity_as_actual
  - null_is_not_zero
  - no_erp_writeback
  - no_actuals_overwrite_frozen_forecasts
  - no_cross_currency_sum_without_conversion
  - show_synthetic_data_label
```

UI 与数据库字段名均需遵守术语表；业务规则集中在共享计算模块，不在多个组件重复硬编码。所有图表/KPI 从状态或后端结果计算，不预先写死。交互失败时显示具体冲突及修复路径。若 PRD 有歧义，记录假设与对应 BR/FR，使用可配置默认值，不自行新增正式 SAP 业务操作。Demo 默认采用简单规则而非训练模型；测试使用固定时间、固定 seed、可复现结果。

## 13. 验收测试（Given / When / Then）

| ID | Given / When | Then |
|---|---|---|
| AC-01 | 订单 1000，计划拆 600+400；600 分成 350+250 发货；350 已 POD | 下钻可追踪；发货 600、POD 350、在途 250、未发 400、未妥投 650；无重复计数 |
| AC-02 | 对 AC-01 的 250 改 ETA 至下一周 | 预计 SI 移周，实际 SI 与原请求周不变，库存/DOS/风险联动 |
| AC-03 | 供应 1000；已分配 600+400，再分 100 | 拒绝或待处理，不提交超分；释放 100 后可分；并发操作不得突破资源上限 |
| AC-04 | F=1000、A=600、未转意向 300×0.8 | 总需求 1000，剩余预测 160；意向转 PO 后不重复计数；A 超 F 时反映超预测 |
| AC-05 | 直营期初 500、SI 300、SO 400、无其他流 | 期末库存 400；下一周期初 400（无更新快照时） |
| AC-06 | 分销期初 500、SI 300、ST 出 200；零售期初 100、ST 收 200、SO 150 | 分销期末 600、零售 150、合计 750；内部 ST 抵销，不再额外扣 SO 两次 |
| AC-07 | 期末可售 400、未来两周 SO 200/400 | DOS=10.5 天；零预测/缺失预测区分；无耗尽时显示下界 |
| AC-08 | 2 渠道库存 100/300、未来每周 SO 分别 100/200 | 国家 DOS=9.33 天（各周销量恒定）；渠道 DOS 为 7/10.5 天，简单平均 8.75 天不正确 |
| AC-09 | V1 已发布，修改 V2 草稿、调整实际 | V1 预测不变；当前工作台显示最新实际；V2 发布后保留完整历史 |
| AC-10 | 目标周实际 [100, 200]，固定 lag 预测 [120, 160] | WAPE=20%，Bias=-6.67%；零分母 NULL，不虚构准确率 |
| AC-11 | 请求 100、承诺 80、到期妥投 60 | 请求满足率 60%、承诺达成率 75%，该订单行未足量交付，不算 OTIF 成功 |
| AC-12 | SI 100×品牌净价 €300；SO 80×终端价 €450 | 预计品牌收入 €30,000，终端 GMV €36,000，分开显示且不加总 |
| AC-13 | 同一导入批次/源记录重复上传 | 不重复创建 PO、库存移动、实际 SI；错误行返回明确原因 |
| AC-14 | KAM A 访问 B 渠道或敏感价格 | 商用 MVP API 拒绝未授权读取和编辑；导出一致 |
| AC-15 | 用户编辑 2026-W53 / 2027-W01 | 周历按 ISO 正确跨年，上一版比较对齐绝对周 |
| AC-16 | 某渠道实际 SO 缺失 | 标记缺失及覆盖率，不默认 0，不污染 WAPE |
| AC-17 | 相同实际物流片段有 ETA、确认计划、POD | 只按状态对应口径计一次；POD 后预计 SI 消失 |
| AC-18 | 已关闭周发生库存更正或退货 | 追加修订并显示差异，原实绩版本、订单毛交付量、历史预测保留 |
| AC-19 | 国家发布引用尚未提交的渠道 | 显式缺失或经授权引用上一版，保留来源和风险 |
| AC-20 | 在产品页改促销/预测并审批发布 | PSI、SMR、计划差异及风险共享同一数据状态；旧快照不变 |

## 14. 待评审决策（先确定这些，再进入 Demo）

| 决策 | 当前建议 | 需确认 |
|---|---|---|
| D01 SI 与 ST 定义 | SI 按渠道收货；ST 暂指分销→零售 | 企业是否使用 PGI/开票/签收，ST 实际含义及渠道层级？ |
| D02 PSI 库存范围 | 分开显示自有仓、渠道库存、在途；同口径聚合 | 现有 PSI 的库存究竟是一级渠道还是全链路？ |
| D03 需求主体 | KAM SO forecast → KAM/建议要货 → 共识 SI 需求 → 订单消耗 | 现有要货是否有独立的 sell-in forecast、滚动冻结规则？ |
| D04 周期 | W0+16，历史 8 周；按 ISO 周 | 是否需要 W+1 开始、日维度短期计划或年度视图？ |
| D05 供应承诺与分配 | 拟分配/批准分配/SAP 确认三层 | 现有国家/渠道库存分配的真实 SAP 对象、供应来源与权限？ |
| D06 订单关联 | PO 行→ERP 行→计划行→实际交付片段 | PO/DN/运单是否具备稳定行级 ID，SAP 导出样例？ |
| D07 预测/履约考核 | WAPE/Bias、要货满足率、承诺达成、OTIF 分开 | 当前企业准确率定义、提前期、容差和取消规则？ |
| D08 商业字段 | 品牌净价、终端价、促销、返点、收入分开 | SMR 实际定义；价格税基、返点结算、财务数据可用性？ |
| D09 产品定位 | 消费电子、多渠道国家 GTM；先轻量协同 | 首个目标客户是跨国品牌国家团队、分销商还是总部？ |
| D10 Demo | 法国虚拟市场，5 SKU、3 渠道，英文为主 | 是否沿用熟悉的手机渠道及物料命名（建议仍用匿名合成数据）？ |

## 15. 参考资料与验证范围

SAP 官方文档（用于概念校准，不代表已验证实际企业配置）：
- [Item Schedule Line — SAP S/4HANA Cloud](https://help.sap.com/docs/SAP_S4HANA_CLOUD/03c04db2a7434731b7fe21dca77440da/37df44581efca007e10000000a441470.html)
- [Schedule Lines — SAP Help](https://help.sap.com/docs/SAP_CUSTOMER_RELATIONSHIP_MANAGEMENT/5d0aa93b52904e5e9a538904c27d8129/3ec4e4539feb424de10000000a174cb4.html)
- [Forecast Consumption — SAP IBP](https://help.sap.com/docs/SAP_INTEGRATED_BUSINESS_PLANNING/c1fb60cb1e9c49d99ada277ae57e9e6c/4d3429bbdaac417dbe16af9886fa15fc.html)
- [SAP Integrated Business Planning](https://help.sap.com/docs/SAP_INTEGRATED_BUSINESS_PLANNING/252c83bbf8184915a56d4cdd0917ef06?locale=en-US)

本 PRD 是业务逻辑设计初稿，尚无真实 SAP 导出、客户数据、接口权限或性能测试。所有公式为明确提出的产品规则，须在业务评审后固化；本文未实际搭建 Demo 或实现数据库。
