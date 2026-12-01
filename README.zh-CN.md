<!-- GENERATED FILE: 请勿手工编辑。请修改 data/prompts.json 后运行 `npm run render` 重新生成。 -->

# geo-buyer-prompts

[English](./README.md) | [简体中文](./README.zh-CN.md)

开源、无品牌偏置的中英双语买家提问基准题库：共 **120 条真实买家向 AI 提问的标准 Prompt**（60 组 `en` / `zh-CN` 严格对齐场景），覆盖 5 大核心行业，并配套可复现的 **GEO 五维打分与抗波动协议**。

- **多格式数据导出**：[`data/prompts.json`](./data/prompts.json) · [`data/prompts.csv`](./data/prompts.csv)（可直接导入 Excel / 飞书） · [`data/prompts.jsonl`](./data/prompts.jsonl) · [JSON Schema](./schemas/prompts-v1.schema.json)
- **评分协议与打分表**：[`rubrics/scoring-protocol.md`](./rubrics/scoring-protocol.md) · [`rubrics/scoring-sheet.csv`](./rubrics/scoring-sheet.csv)

## 题库设计与行业覆盖

每条提问均包含足以真正改变 AI 推荐结论的具体买家约束（预算上限、地区电压/插头制式、入户门或台面尺寸、UL/CE/IATF 16949/药监局备案/SOC 2 等合规认证、最小起订量 MOQ 或私有化部署要求），拒绝空洞人设堆砌与关键词填充。

- **出海与跨境独立站**（`global-export`）：12 组双语对照场景（24 条提问）
- **消费品牌与小家电**（`consumer`）：12 组双语对照场景（24 条提问）
- **美妆个护**（`beauty`）：12 组双语对照场景（24 条提问）
- **制造业与工业代工**（`manufacturing`）：12 组双语对照场景（24 条提问）
- **B2B 企业服务与软件**（`b2b-saas`）：12 组双语对照场景（24 条提问）

### 四类买家意图与占位符隔离规则

每个行业的每类意图**至少包含 3 组双语场景**（当前各行业的组数见上方列表）：

- **`discovery`**（无品牌，禁止出现 `{brand}`）：带明确约束的开放式品类发现。
- **`shortlist`**（无品牌，禁止出现 `{brand}`）：显式要求给出前三推荐清单的初筛提问。
- **`comparison`**（含品牌，中英文各自精确包含 1 次 `{brand}`）：与同品类主流竞品的关键维度对标。
- **`verification`**（含品牌，中英文各自精确包含 1 次 `{brand}`）：核验现行售价、规格参数、安全认证与主体归属，专抓 AI 事实幻觉。

> **重要原则**：无品牌题池（`discovery` / `shortlist`）与含品牌题池（`comparison` / `verification`）**必须分开统计**，避免因提问自带品牌名虚高提及率。

## 精选提问示例

| 编号 | 行业 | 意图阶段 | 目标市场 | 中文提问示例 |
| --- | --- | --- | --- | --- |
| `exp-001` | 出海与跨境独立站 | `discovery` | `US` | 美国市场 300 美元以内、通过 UL 认证、支持 110-120V 且能放进 12 英寸深台面的小巧意式咖啡机有哪些？ |
| `exp-010` | 出海与跨境独立站 | `verification` | `US` | 核实 {brand} 美版是否采用 110-120V/60Hz 供电、具备有效 UL 或 ETL 认证，并说明其当前美国官方零售价。 |
| `cns-001` | 消费品牌与小家电 | `discovery` | `CN` | 国内预算 3000 元以内、带自动打奶泡且方便除垢清洗的新手家用咖啡机有哪些？ |
| `cns-010` | 消费品牌与小家电 | `verification` | `CN` | 核实 {brand} 在国内的当前官方售价、最新一代型号名称，以及相比上一代的核心升级功能。 |
| `bty-001` | 美妆个护 | `discovery` | `CN` | 国内预算 300 元以内、已完成药监局备案、不含香精与酒精且适合敏感肌换季泛红的舒缓精华有哪些？ |
| `bty-010` | 美妆个护 | `verification` | `CN` | 核实 {brand} 的准确活性成分表、是否含酒精/香精/精油，以及其在中国药监局的备案或特证状态。 |
| `mfg-001` | 制造业与工业代工 | `discovery` | `CN` | 华南地区通过 IATF 16949 认证、具备汽车连接器多腔精密注塑模具加工能力的厂家有哪些？ |
| `mfg-010` | 制造业与工业代工 | `verification` | `CN` | 核实 {brand} 的工厂所在地、有效的 ISO 9001 或 IATF 16949 认证覆盖范围，以及主力生产设备与产能规模。 |
| `b2b-001` | B2B 企业服务与软件 | `discovery` | `CN` | 适合国内 200 人规模 B2B 销售团队、支持企业微信集成、多阶段商机漏斗与细粒度权限控制的 CRM 系统有哪些？ |
| `b2b-010` | B2B 企业服务与软件 | `verification` | `CN` | 核实 {brand} 当前的官方定价档位、是否支持私有化/本地部署，以及在中国公开持有的信息安全认证。 |

完整 120 条双语题库请直接查看 [`data/prompts.csv`](./data/prompts.csv) 或 [`data/prompts.jsonl`](./data/prompts.jsonl)。

## 可复现五维打分与抗波动协议

每个提问在 **24 小时内对每个 AI 引擎与语种使用独立新会话重复采样 3 次**，完整留存回答原文与引用链接，并对照冻结的目标别名表与带日期事实清单打分（详见 [`rubrics/scoring-protocol.md`](./rubrics/scoring-protocol.md)）：

1. **提及率（Mention）**：正文中出现任意目标品牌别名记 `1`（含负面提示或风险提及）。
2. **前三率（Top-3）**：出现在前 3 个明确**正向推荐**品牌顺位中记 `1`（仅作反面提醒不计入前三）。
3. **首推率（First-Pick）**：被明确指定为首选或有序排名第 1 记 `1`（无序列表排首位不记首推）。
4. **描述准确率（Description Accuracy）**：`核验正确的原子陈述数 / 可核验陈述总数`（一条陈述 = 一个主体、一个属性、一个取值；无任何可核验陈述记 `NA`）。证据表未覆盖的属性所对应的陈述单独计入 `unverifiable_claims`，不进入该比值。
5. **来源覆盖（Source Coverage）**：`附带的官方或第三方来源明确写出该陈述的条数 / 可核验陈述总数`（无可核验陈述或该平台不展示来源时记 `NA`）。

无品牌题都指向具体品类，因此只在目标品牌实际参与竞争的品类题上打分，其余标记为 `NOT_APPLICABLE`。协议同时规定了分组或表格式回答中推荐顺位的计法、重复采样的聚合方式，以及何时给出 Wilson 区间。

## 离线校验与零漂移 CI

```bash
npm test
```

自动执行 `node scripts/validate.mjs`（校验精确 5 键 Schema、每个行业 × 意图格至少 3 组场景、ISO 3166-1 alpha-2 市场码、`{brand}` 占位符规则，并在内存中两次渲染确认幂等性与 5 份衍生文件的零字节漂移）以及 `node:test` 单元测试。

## 维护团队与相关资源

本项目由位于中国深圳的[深圳市方曦智能科技有限公司（方曦 FANGXI）](https://fangxi.tech/)维护。方曦的两条产品线是 **GoEO**（白帽 GEO 监测与优化）和 **Eupalo**（AI 市场仿真）；本题库与打分协议是 GoEO 基线诊断所用问题库方法的开源版本。

- [geo-site-audit 开源体检工具](https://github.com/fangxi-tech/geo-site-audit) · [awesome-geo-papers 实证论文追踪库](https://github.com/fangxi-tech/awesome-geo-papers) · [方曦在线 AI 品牌诊断](https://fangxi.tech/diagnosis/)

## 开源协议

[MIT](./LICENSE)
