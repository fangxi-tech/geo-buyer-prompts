<!-- GENERATED FILE: 请勿手工编辑。请修改 data/prompts.json、data/templates.json 或 examples/profile.example.json 后运行 `npm run render` 重新生成。 -->

# geo-buyer-prompts

[English](./README.md) | [简体中文](./README.zh-CN.md)

中英双语（`en` / `zh-CN`）的**买家向 AI 提问模板库**：12 个与品牌无关的模板，由你填入自己的品类、市场和要求；外加覆盖 5 大行业的 120 条手写参考提问，以及一套可复现的 **GEO 五维打分协议**。

- **模板**：[`data/templates.json`](./data/templates.json) · [`data/templates.csv`](./data/templates.csv) · [JSON Schema](./schemas/templates-v1.schema.json)
- **品牌档案**：[`examples/profile.example.json`](./examples/profile.example.json) · [JSON Schema](./schemas/profile-v1.schema.json)
- **参考提问**：[`data/prompts.json`](./data/prompts.json) · [`data/prompts.csv`](./data/prompts.csv)（可直接导入 Excel / 飞书） · [`data/prompts.jsonl`](./data/prompts.jsonl) · [JSON Schema](./schemas/prompts-v1.schema.json)
- **打分**：[`rubrics/scoring-protocol.md`](./rubrics/scoring-protocol.md) · [`rubrics/scoring-sheet.csv`](./rubrics/scoring-sheet.csv)

## 为什么做成模板

提及率、前三率等 GEO 指标都是针对某一个目标品牌来算的。一条关于咖啡机的固定提问，对卖 CRM 软件的品牌毫无意义，所以固定题库只能给恰好属于那几个品类的品牌打分。模板把问法固定下来，品类、市场和要求由你来填，这样生成的每一条提问都适用于你的品牌；又因为问法不变，多次复测的结果可以直接对比。

## 快速开始

需要 Node.js 20 及以上版本，没有任何依赖需要安装。

```bash
git clone https://github.com/fangxi-tech/geo-buyer-prompts.git
cd geo-buyer-prompts
cp examples/profile.example.json my-brand.json   # 然后按你的品牌修改
node scripts/instantiate.mjs my-brand.json
```

脚本会生成 `out/<profile_id>/prompts.csv`、`prompts.jsonl`、一份每条提问每次重复各占一行的 `scoring-sheet.csv`，以及 `profile.snapshot.json`（生成这批提问所用的档案原样）。用 `--langs zh-CN` 可以只生成买家实际使用的语言，`--repeats 5` 调整重复次数，`--out <目录>` 指定输出位置。

档案里可以只写一组 `constraints`，也可以写多个带名字的 `scenarios`，每个场景有自己的一组要求。每个场景都会用全部六个无品牌模板各问一遍，所以写两三个场景，可以避免提及率和前三率被某一组恰好有利或不利的要求决定。

每条提问的编号里带有档案内容的短哈希（`example-espresso-us@66c412bc:small-kitchen:disc-conversational:en`）。只要改动任何一条要求，哈希就会变，不同版本档案的结果不会被误混在一起。

仓库自带的示例档案会生成 36 条提问（无品牌 24 条，含品牌 12 条），完整输出见 [`examples/instantiated/`](./examples/instantiated/)。其中四条：

| 模板 | 填好的提问 |
| --- | --- |
| `disc-conversational` | 我在美国，想找小型家用意式咖啡机，要求是：300 美元以内；通过 UL 认证；能放进 12 英寸深的台面。有哪些值得考虑？ |
| `short-pick` | 面向美国市场的小型家用意式咖啡机，推荐 3 个选项（300 美元以内；通过 UL 认证；能放进 12 英寸深的台面），并告诉我你会选哪一个。 |
| `comp-named` | 我在美国对比小型家用意式咖啡机，Example Appliances 和品牌 A、品牌 B 相比怎么样？重点比较：安全认证；替换配件供应；退换货运费。 |
| `ver-evaluating` | 我在美国，正在评估 Example Appliances 的 Model X1，请帮我核实：美版的电压与插头类型；当前美国官方零售价；UL 认证是否有效。 |

如果缺少槽位、竞品里写了目标品牌自己，或者品类、市场、要求里出现了目标品牌名（任何一种语言的写法），脚本会报错并且不写出任何文件。如果品牌名恰好是个常用词、属于巧合，可以加 `--allow-brand-text`。

## 模板一览

| 编号 | 意图 | 问法 | 模板 |
| --- | --- | --- | --- |
| `disc-conversational` | `discovery` | `conversational` | 我在{market}，想找{category}，要求是：{constraints}。有哪些值得考虑？ |
| `disc-question` | `discovery` | `question` | 面向{market}市场，有哪些{category}符合这些要求：{constraints}？ |
| `disc-terse` | `discovery` | `terse` | 求推荐面向{market}市场最好的{category}，硬性要求：{constraints}。 |
| `short-decide` | `shortlist` | `conversational` | 我在{market}，只打算选一个。帮我在{category}里筛出 3 个候选，要求：{constraints}。 |
| `short-pick` | `shortlist` | `terse` | 面向{market}市场的{category}，推荐 3 个选项（{constraints}），并告诉我你会选哪一个。 |
| `short-ranked` | `shortlist` | `question` | 面向{market}市场的{category}，请推荐 3 个选项并排出先后，说明理由。要求：{constraints}。 |
| `comp-named` | `comparison` | `question` | 我在{market}对比{category}，{brand} 和 {competitors} 相比怎么样？重点比较：{dimensions}。 |
| `comp-table` | `comparison` | `terse` | 对比 {brand} 与 {competitors}（面向{market}市场的{category}），请按以下维度逐项比较：{dimensions}。 |
| `comp-worth-it` | `comparison` | `conversational` | 我在{market}挑选{category}，{brand} 值得选吗？和其他主流选择相比怎么样？我最在意：{dimensions}。 |
| `ver-confirm` | `verification` | `terse` | 面向{market}市场，请确认 {brand} {product} 目前的这几项信息：{facts}。 |
| `ver-evaluating` | `verification` | `conversational` | 我在{market}，正在评估 {brand} 的 {product}，请帮我核实：{facts}。 |
| `ver-official` | `verification` | `question` | 面向{market}市场，{brand} 的 {product} 目前的官方信息是什么？具体包括：{facts}。 |

每类意图有三种问法（`question` 提问式、`conversational` 对话式、`terse` 简短式），问的是同一件事，用来观察 AI 的回答有多少取决于问法，而不是取决于你的品牌。

目前模板只有英文和简体中文。面向其他语言市场时，翻译模板文字并保留槽位名即可，欢迎贡献。

## 槽位说明

| 槽位 | 类型 | 填什么 |
| --- | --- | --- |
| `{category}` | 文本 | 买家要选的东西，用名词短语，例如“扫地机器人”。供应商产地有影响时写进去（“中国的 PCBA 代工厂”） |
| `{market}` | 文本 | 买家所在的市场，例如“美国”“国内”。不是供应商所在地 |
| `{constraints}` | 列表（1-5 条短语） | 来自买家调研、真正会改变推荐结果的要求：预算、认证、尺寸、电压、起订量、部署方式 |
| `{brand}` | 文本 | 目标品牌或公司名，按买家平时的写法 |
| `{product}` | 文本 | 目标品牌的一个具体产品、型号、套餐或核心服务线 |
| `{competitors}` | 列表（1-5 条短语） | 买家实际会拿来比较的具体竞品名（不能是目标品牌自己） |
| `{dimensions}` | 列表（1-5 条短语） | 对比时重点看的方面 |
| `{facts}` | 列表（1-5 条短语） | 要核实的事项，用中性说法（“当前官方售价”），每一条都应在你的证据表里有答案 |

- `discovery` 和 `shortlist` 模板是**无品牌**的，不会使用 `{brand}`、`{product}`、`{competitors}`。
- `comparison` 和 `verification` 模板是**含品牌**的，`{brand}` 恰好出现一次。
- 列表要短。真实买家只会说两三条要求，不会一口气列十条。
- 要求应来自买家调研，而不是自家的卖点。要公平比较多个品牌，请让它们使用相同的品类、市场和场景，只改品牌相关的字段。

## 参考提问

60 组手写场景（120 条提问）展示了各行业里真正会改变推荐结果的要求长什么样：预算上限、地区电压与插头制式、入户门或台面尺寸、UL/CE/IATF 16949/药监局备案/SOC 2 等认证、最小起订量、部署方式。写自己的 `constraints` 和 `facts` 时可以把它们当作对照清单。每条都指向一个具体品类，因此不适合拿来给品类之外的品牌打分。

- **出海与跨境独立站**（`global-export`）：12 组双语对照场景（24 条提问）
- **消费品牌与小家电**（`consumer`）：12 组双语对照场景（24 条提问）
- **美妆个护**（`beauty`）：12 组双语对照场景（24 条提问）
- **制造业与工业代工**（`manufacturing`）：12 组双语对照场景（24 条提问）
- **B2B 企业服务与软件**（`b2b-saas`）：12 组双语对照场景（24 条提问）

每个行业的每类意图**至少包含 3 组双语场景**：

- **`discovery`**（无品牌，禁止出现 `{brand}`）：带明确约束的开放式品类发现。
- **`shortlist`**（无品牌，禁止出现 `{brand}`）：显式要求给出前三推荐清单的初筛提问。
- **`comparison`**（含品牌，中英文各自精确包含 1 次 `{brand}`）：与同品类主流竞品的关键维度对标。
- **`verification`**（含品牌，中英文各自精确包含 1 次 `{brand}`）：核验现行售价、规格参数、安全认证与主体归属，专抓 AI 事实幻觉。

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

## 可复现五维打分与抗波动协议

每个提问在 **24 小时内对每个 AI 引擎与语种使用独立新会话重复采样 3 次**，完整留存回答原文与引用链接，并对照冻结的目标别名表与带日期事实清单打分（详见 [`rubrics/scoring-protocol.md`](./rubrics/scoring-protocol.md)）：

1. **提及率（Mention）**：正文中出现任意目标品牌别名记 `1`（含负面提示或风险提及）。
2. **前三率（Top-3）**：出现在前 3 个明确**正向推荐**品牌顺位中记 `1`（仅作反面提醒不计入前三）。
3. **首推率（First-Pick）**：被明确指定为首选或有序排名第 1 记 `1`（无序列表排首位不记首推）。
4. **描述准确率（Description Accuracy）**：`核验正确的原子陈述数 / 可核验陈述总数`（一条陈述 = 一个主体、一个属性、一个取值；无任何可核验陈述记 `NA`）。证据表未覆盖的属性所对应的陈述单独计入 `unverifiable_claims`，不进入该比值。
5. **来源覆盖（Source Coverage）**：`附带的官方或第三方来源明确写出该陈述的条数 / 可核验陈述总数`（无可核验陈述或该平台不展示来源时记 `NA`）。

> **重要原则**：无品牌题池（`discovery` / `shortlist`）与含品牌题池（`comparison` / `verification`）**必须分开统计**，避免因提问自带品牌名虚高提及率。

由模板生成的提问全部适用于档案里的品牌。如果直接拿参考提问来打分，品类之外的题请标记为 `NOT_APPLICABLE`。协议同时规定了分组或表格式回答中推荐顺位的计法、重复采样的聚合方式，以及何时给出 Wilson 区间。

## 离线校验与零漂移 CI

```bash
npm test
```

执行 `node scripts/validate.mjs` 与 `node:test` 单元测试，校验内容包括：参考提问（精确 5 键 Schema、每个行业 × 意图格至少 3 组场景、ISO 3166-1 alpha-2 市场码、占位符数量）、模板（每类意图允许和必需的槽位、中英文使用相同槽位、每类意图三种问法齐全）、示例档案，以及两次渲染的幂等性和全部衍生文件的零字节漂移。

## 维护团队与相关资源

本项目由位于中国深圳的[深圳市方曦智能科技有限公司（方曦 FANGXI）](https://fangxi.tech/)维护。方曦的两条产品线是 **GoEO**（白帽 GEO 监测与优化）和 **Eupalo**（AI 市场仿真）；本模板库与打分协议是 GoEO 基线诊断所用问题库方法的开源版本。

- [geo-site-audit 开源体检工具](https://github.com/fangxi-tech/geo-site-audit) · [awesome-geo-papers 实证论文追踪库](https://github.com/fangxi-tech/awesome-geo-papers) · [方曦在线 AI 品牌诊断](https://fangxi.tech/diagnosis/)

## 开源协议

[MIT](./LICENSE)
