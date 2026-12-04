# 潮纹指引空间核对报告（中法展签系统 · pq-20261203-006-006）

> 本报告由 `npm start -- route` 依据编辑提供的布局底稿与同一语料自动核算，
> 机器可读结果见 [`../reports/spatial-report.json`](../reports/spatial-report.json)，
> 核对逻辑见 `src/spatial/`，测试见 `tests/spatial.test.ts`。
> 报告指纹（本次生成）：`c3de032cc05bd62d9f8179cefbc76db3e5a2799d63f0d8f7f73922cd5fb1fc59`

## 1. 结论：哪条翻译改变了最终抵达的作品

**肇事翻译是法文待核稿 `MS-TURN-FR-DRAFT` 的唯一分段 `ufd-1`：**

> `À votre droite se trouve «Marée».`
> （稿本变体 `draft-omits-turn`，对照编号 `C-TURN-DRAFT`）

它对应的中文原稿 `MS-TURN-ZH` 是**跨两段**的安排：

| 段 | 原文 | 事件 |
|---|---|---|
| `ut-1`（上一段） | `请转过身去。` | 动作：原地转身 180°，朝向 90° → 270° |
| `ut-2`（下一段） | `右边是《潮纹》。` | 方位：按**转身完成后**的视角解释 |

完整动作经过的核算结果：

- 中文原稿（ut-1 转身 + ut-2 指路）：转身後观众在旧入口站位 `st-old`（坐标 `[0,-2.8]`）面向南，
  其右手方向为西；西位 `slot-west`（`[-1.2,0]`）相对方位 **φ = +156.8°（右后区）**，
  命中“右边”窗口 → 抵达 **`tide-work-2`（西位借展《潮纹》，section `other`）**。
- 法文忠实合段稿 `MS-TURN-FR-OK/utf-1`：`Tournez-vous ; à votre droite se trouve «Marée».`
  句内先出现 `Tournez-vous`（转身 180°）再出现 `à votre droite`，事件按原文先后执行，
  同样抵达 **`tide-work-2`**，与中文一致（对照 `C-TURN-OK` 通过）。
- 肇事稿 `ufd-1` 把“指路 + 作品名”合并在一段，却**整句漏掉了转身动作**：
  方位只能在初始视角（`st-old` 面向北 90°）下解释，东位 `slot-east`（`[1.2,0]`）
  φ = +23.2°（右前区）→ 抵达 **`tide-work`（东位《潮纹》/《潮纹印》，section `seal`，罗岑、成套印）**。

即：**同一条法文句子，因为没有携带前段（或同句）的转身动作，把观众从中文意图的西位同名作品
改成了东位同名作品。** 这正是“一边把一次转身分在上一段、另一边把指路和作品名合在一起”的安排下，
只核对含作品名的那一段必然漏掉的动作经过。

现行两个起点的正式法文译稿（`MS-OLD-FR-PUB`、`MS-NORTH-FR-PUB`）均通过核对，不改变终点。

## 2. 编辑提供的实际布局（`examples/spatial/layout.json`）

坐标约定：x 向东、y 向北（米），角度 0°=东、逆时针为正；面朝角 θ 的右手方向角 = θ−90°。

**展柜 `case-T`**：T 号岛式展柜（潮纹柜），中心 `[0,0]`，长 3.6（东西向）、深 1.8。

| 展品位置 | 坐标 | 名录作品 | 作品自身朝向 `frontAngle` | 说明 |
|---|---|---|---|---|
| `slot-east` | `[+1.2, 0]` | `tide-work`（《潮纹》/《潮纹印》，seal） | 270°（正面朝南，对旧入口） | 现有中法展签 z4/z5、f4/f5 |
| `slot-west` | `[-1.2, 0]` | `tide-work-2`（《潮纹》/Marée，other 借展示例） | 90°（正面朝北，对对面通道） | 现有册中无对应讲述段 |

**可用站位与朝向：**

| 站位 | 坐标 | 朝向 | 用途 |
|---|---|---|---|
| `st-old` | `[0,-2.8]` | 90°（向北看柜） | 旧入口，柜南正中 |
| `st-north` | `[0,+2.8]` | 270°（向南看柜） | 展柜对面 / 北侧参观起点 |

**无明确站位时的候选集 `cand-two-sides`** = `[st-old, st-north]`。配置不设任何默认朝向。

## 3. 两种语言方位说法的对象与参照系（提取保留原指示词）

提取器对每句给出：原说法原文与 UTF-16 区间（`quote`/`start`/`end`，可回查原文）、
方位方向、参照系类型、被指引作品名及其名录候选。

| 脚本/段 | 原句中的指示说法（原样保留） | 方向 | 参照系 | 被指引对象（名称候选） |
|---|---|---|---|---|
| `MS-OLD-ZH/zo-2` | `右边` | right | 观众（当前站位视角） | 《潮纹》→ `tide-work` / `tide-work-2`（同名两个） |
| `MS-OLD-FR-PUB/fo-2` | `À votre droite` | right | 观众（`votre`=听话人） | `«Marée»` → 同上两个 |
| `MS-NORTH-ZH/un-2` | `右边` | right | 观众 | 《潮纹》→ 两个 |
| `MS-NORTH-FR-PUB/fn-2` | `À votre droite` | right | 观众（`votre`） | `«Marée»` → 两个 |
| `MS-TURN-ZH/ut-2` | `右边` | right | 观众（**ut-1 转身後**视角） | 《潮纹》→ 两个 |
| `MS-TURN-FR-OK/utf-1` | `à votre droite` | right | 观众（同句 `Tournez-vous` 後） | `«Marée»` → 两个 |
| `MS-TURN-FR-DRAFT/ufd-1` | `À votre droite` | right | 观众（**无转身，初始视角**） | `«Marée»` → 两个 |
| `MS-ART-ZH/ua-1` | **`它右手边`** | right | **作品自身参照**（所属词 `它`，锚点为作品朝向） | 另一件《潮纹》→ 两个 |
| `MS-ART-FR/uaf-1` | **`À sa droite`** | right | **作品自身参照**（`sa` 第三人称所属） | 另一件 `«Marée»` → 两个 |
| `MS-AMBIG-ZH/uam-1` | `右边` | right | 观众，但站位未绑定 | 《潮纹》→ 两个 |

动作说法同样逐词保留并参与状态推进：中文 `面向展柜`、`请转过身去`（+180°）；
法文 `face à elle`、`Faites face à la vitrine`、`Tournez-vous`（+180°）。
同一句中动作与方位按原文先后构成事件流，**先动作、后方位**时方位取动作完成后的视角；
跨段时状态（位置/朝向）在同一脚本的分段间延续。

## 4. 两个参观起点分别保留的稿件与资格（`routes.json → startPoints`）

| 起点 | 绑定站位 | 中文稿件 | 法文译稿 | 配置登记资格（原样保留） | 空间核算终点 |
|---|---|---|---|---|---|
| `old-entrance` 旧入口 | `st-old`（钉死） | `MS-OLD-ZH`（zo-1/zo-2） | `MS-OLD-FR-PUB`（fo-1/fo-2） | active、必收、**可出刊**；展签绑定 zh `z4,z5`、fr `f4,f5`（均 required，已回查存在） | `tide-work`（东位），中法一致 ✅ |
| `north-start` 另一个参观起点（对面北侧） | `st-north`（钉死） | `MS-NORTH-ZH`（un-1/un-2） | `MS-NORTH-FR-PUB`（fn-1/fn-2） | active、必收、但 **`releaseEligible:false`**；`catalogueRefs: []`——西位借展件 `tide-work-2` 在现有中法册 `other` 展区无段落 | `tide-work-2`（西位），中法一致 ✅ |
| `candidate-unpositioned`（候选核对条目） | 候选集 `cand-two-sides` | `MS-AMBIG-ZH` | 无 | draft、必收、不可出刊 | 两个候选分别为 `tide-work` / `tide-work-2`，结论 **undetermined，阻止放行** |

配置中的稿件编号、译稿变体与资格字段全部被读取并在报告 `startPoints[].qualification`、
`catalogueCheck` 中原样回显；空间核对只产出判断，不回写资格。

## 5. 同一语料上的三组对照

### 5.1 相反朝向（`CC-OPP`）

把同一句 `右边是《潮纹》` / `À votre droite se trouve «Marée»` 分别放到两个相反站位重放：

| 说法 | 站位 | 朝向 | 命中位置 | 抵达作品 | 相对方位 |
|---|---|---|---|---|---|
| 中文 `右边` | `st-old` | 90°（向北） | `slot-east` | **`tide-work`** | φ=+23.2° 右前 |
| 中文 `右边` | `st-north` | 270°（向南） | `slot-west` | **`tide-work-2`** | φ=+23.2° 右前 |
| 法文 `À votre droite` | `st-old` | 90° | `slot-east` | `tide-work` | +23.2° |
| 法文 `À votre droite` | `st-north` | 270° | `slot-west` | `tide-work-2` | +23.2° |

这正是开场现象的几何解释：**两条语音字面完全相同，因为观众朝向相反，“右边”各自指向展柜的不同侧，
介绍的是两件同名作品。** 策展人在现有系统里只看到作品名“潮纹/Marée”和“右边”，无法据此判断两个片段
是否同一实际方向；必须叠加站位与朝向。

### 5.2 作品自身参照（`CC-ART-ZH` / `CC-ART-FR`）

在旧入口同一时刻，比较观众右方基线与作品自身右方（“它右手边”/`À sa droite`，锚定东位
`tide-work`，其 `frontAngle=270` 朝南）：

| 解释 | 参照系 | 命中 | 抵达作品 | φ |
|---|---|---|---|---|
| `zo-2/fo-2` 的“右边 / À votre droite” | 观众（st-old 面向北） | `slot-east` | `tide-work` | +23.2° |
| `ua-1`“它右手边” / `uaf-1`“À sa droite” | 作品 `tide-work` 自身（面朝 270°，右手=180° 西） | `slot-west` | **`tide-work-2`** | +90°（正右） |

原因：观众正面面对作品时，观众朝向（90° 北）与作品正面（270° 南）相差 180°，
所以**作品的右手边恰好是观众的左手边**。一旦译文把指示性“右边”改成“它/sa 右手边”且锚定作品朝向，
终点就从东位 `tide-work` 翻到西位 `tide-work-2`。

当“它/sa”的先行词本身是同名的《潮纹》且没有额外定位时（脚本 `MS-ART-ZH/MS-ART-FR` 的独立模拟），
报告不给单一答案，而是并列两种仍可能成立的关系：

- 锚定东位 `tide-work`（朝南）→ 其右手 → 西位 `tide-work-2`；
- 锚定西位 `tide-work-2`（朝北）→ 其右手 → 东位 `tide-work`。

### 5.3 跨段插入一次转身（`CC-TURN`，关联 `C-TURN-DRAFT`）

| 重放情形 | 终点作品 | 几何证据 |
|---|---|---|
| 无转身基线：`ut-2` 在初始站位 `st-old` 直接解释 | `tide-work`（东位） | φ=+23.2° 右前 |
| 中文跨段完整经过：`ut-1` 转身 180° 后再读 `ut-2` | **`tide-work-2`（西位）** | φ=+156.8° 右后，朝向 −90° |
| 法文合段忠实稿 `utf-1`（句内含 `Tournez-vous`） | `tide-work-2`（西位） | 与中文一致 |
| 法文合段待核稿 `ufd-1`（**无转身**） | `tide-work`（东位） | φ=+23.2°，回到初始视角 |

一次跨段/句内转身使“右边”在两件同名作品之间切换；遗漏该动作的译文 `ufd-1` 即改变最终抵达作品。

## 6. 放行结论

- 空间核对结论 `release.spatialVerdict = "hold"`：
  - `comparison:C-TURN-DRAFT`：译文 `MS-TURN-FR-DRAFT/ufd-1` 终点与中文原稿不同（`tide-work-2 → tide-work`），需补回转身动作或按完整动作经过重译；
  - `start-point:candidate-unpositioned`：站位未明，仅给出候选关系集合 `{tide-work, tide-work-2}`，按规则不得用默认朝向放行。
- 出刊资格结论 `release.publicationVerdict = "hold"`：
  - `north-start` 与 `candidate-unpositioned` 在配置中登记为 `releaseEligible:false`；尤其北侧起点指向的 `tide-work-2` 在现有中法展签册中没有对应段落，需要编辑补稿并登记资格。
- 两个正式起点的现行正式译稿（`C-OLD`、`C-NORTH`、`C-TURN-OK`）几何终点全部一致，可作为修复对照的基准。

## 7. 复现方式

```sh
npm run build
npm start -- route \
  examples/spatial/layout.json \
  examples/spatial/routes.json \
  reports/spatial-report.json \
  examples/catalogue.json
npm test            # 含 tests/spatial.test.ts 的 8 个空间核对用例（全套 36 个）
npm run acceptance  # 原有展签复核/出刊/重放流程回归
```

也可不传第四参数（不接名录）运行：作品名候选将缺失，几何仍按布局 `workId` 计算。

### 新增/改动文件

- `src/spatial/model.ts`：布局与语料配置的严格读取与类型（编号、引用、取值校验）。
- `src/spatial/extract.ts`：中法方位说法/动作抽取，保留原文区间与指示词，复用名录别名索引识别作品名。
- `src/spatial/geometry.ts`：坐标/参照系几何、八方位扇区、侧选与对跖站位。
- `src/spatial/evaluate.ts` / `spatial-report-types.ts`：跨段状态模拟、对照、三轴实验、问题与结论、指纹报告。
- `src/cli.ts`：新增 `route LAYOUT ROUTES REPORT [CATALOGUE]` 入口。
- `src/contract/canonical.ts`：规范化 JSON 对显式 `undefined` 字段按 JSON 省略处理（不改变既有哈希文档）。
- `examples/spatial/layout.json`、`examples/spatial/routes.json`：编辑布局底稿与同一语料/配置。
- `tests/spatial.test.ts`：8 个用例覆盖提取、几何、三对照、肇事翻译、候选不放行、校验与 CLI 端到端。
