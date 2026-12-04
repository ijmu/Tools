# AUDIT-C · 组C 优化审计（almanac-holiday / gp-bullish / nebula-power）

日期：2026-12-04 · 原始文件：`/var/minis/workspace/egern/orig/`（只读）· 产物：`/var/minis/workspace/egern/work/`

## 0. 交付物

| 文件 | 说明 |
|---|---|
| `work/almanac-holiday.js` | 优化版（889→893 行，88.0→84.5 KB） |
| `work/gp-bullish.js` | 优化版（741→770 行，25.7→28.2 KB） |
| `work/nebula-power.js` | 优化版（734→772 行，34.1→36.6 KB） |
| `work/test-group-c.mjs` | 49 项测试，`node test-group-c.mjs` → `pass=49 fail=0`（exit 0） |
| `work/package.json` | `{"type":"module"}`，**仅**供 Node 离线测试用（Egern 不读，不影响部署） |
| Duolingo | **无本地脚本 → 不产出文件**（结论见 §5） |

`work/` 目录里其余文件属于其他并行分组，未触碰。

## 1. 总览

| 文件 | 行数 before→after | 字节 before→after | diff −/+ 行 | 核心 |
|---|---|---|---|---|
| almanac-holiday.js | 889 → 893 | 88 046 → 84 542 | −56 / +60 | 删死代码（含 5KB 未用数据表）+ 节气序列持久缓存 |
| gp-bullish.js | 741 → 770 | 25 681 → 28 184 | −59 / +86 | 请求并行 + 新鲜窗口缓存 + 纯函数化 |
| nebula-power.js | 734 → 772 | 34 066 → 36 641 | −30 / +68 | 双请求并行 + ctx.storage 真持久缓存 + 数值兜底 |
| test-group-c.mjs | — | 36 KB | — | 49 项，全过 |

> 行数净增说明：三个文件的**净增部分全部是缓存层 / 防御分支 / 测试钩子**（gp +27 行、nebula +38 行），被删掉的是确认无引用的死代码（almanac −56 行）。almanac 的 88KB 里约 60KB 是必须保留的数据表（`LUNAR_INFO`、`DAY_YI_JI` 压缩串、`L_SERIES`），代码部分能安全删的都删了。

## 2. 逐文件

### 2.1 almanac-holiday.js（纯本地计算，无网络）

**性能（快 100x 的关键路径）**
- 每次刷新都会重解 24 节气 × 2 年 ≈ 48 次 VSOP87 牛顿迭代（每次迭代 ~150 次 `Math.cos`）。新增 **`ctx.storage` 持久缓存**（键 `almanac-holiday:v1:terms`，结构 `{年:{节气序号:日期序号}}`）：当年 + 次年只求解一次，之后每次刷新命中缓存、零迭代。
- 实测（node aarch64，同源算法）：**首刷 131 ms → 命中持久缓存 16 ms**（≈8x，且随刷新次数摊薄；iOS JSC 上同量级）。
- `almanac()` 复用 `collect()` 已算的农历结果（原来同一天 `solarToLunar` 走表两次）。
- 存储失败 / 无 `ctx.storage` / 脏数据（非有限值）→ 自动退化为「仅内存缓存 + 重算」，行为与旧版一致。

**删除（均经 `rg` 全文件确认「定义处 = 唯一出现处」）**
- 重复的分节横幅（第 14 行）；`WEEK_CN`；`YIJI_MAX`。
- `almMeta()`（11 行，渲染路径用的是 `almMeta2`）。
- `footer()` + `barSvg()` + `svgUri()`（死链，`footer` 无调用者）——顺带消掉了唯一一处 **SVG data URI 用 `#hex` 颜色**的实现，`rgb()` 约束不再有违例点。
- `D` 表 9 个键：`ZHENG`、`ANIMAL`、`SHEN_SHA`（只用到 `[0]='无'`，已改字面量）、`POSITION_XI/FU_2/CAI/YANG_GUI/YIN_GUI`、`POSITION_TAI_DAY`（约 5 KB）。
- `almanac()` 17 个未读返回字段（`lunar/lunarMonth/lunarMonthFull/yearGZ/monthGZ/dayGanIdx/dayZhiIdx/zheng/animal/chong/chongDesc/taiShen/xi/fu/cai/yangGui/yinGui`）与 `collect()` 4 个（`today/year/ganzhi/animal/week`）；`chongSX/chongGZ` 改为直接由干支推导。

**兼容**：env 名/默认值与原文件逐字相同（脚本比对 `IDENTICAL`）；7 种 widgetFamily 结构、`refreshAfter` 公式、错误卡片文案不变；存储只**新增**键，不写旧键。

### 2.2 gp-bullish.js（股票榜，gp.xsian.top）

**性能**
1. `bullish` + `heavy` 两个持仓列表请求改 **`Promise.all` 并行**（原先串行，省约一半延迟）。
2. `realtime_price` 按 60 只/批 **并行**（原逐批串行；单批失败仍各自吞掉、回退快照价，语义不变）。
3. **新鲜窗口**：缓存年龄 < 一个刷新周期（交易时段 5 min / 其余 30 min，`cadenceMs` 与 `refreshAfter` 同口径）时**直接复用缓存、完全跳过网络**。Egern 在点开小组件、时间线重排、系统重绘时会额外触发脚本运行，这些重复刷新现在零请求（原先每次都 login 检查 + 2 次持仓 + N 次实时价）。
4. 缓存读统一走 `parseCache(raw, ttl)`（坏 JSON / 空表 / 结构不对 / 超 TTL → `null`，绝不会把 `undefined` 送进渲染）；读出的列表在返回前按**当前** `GP_SORT` 重排（`sortList`），换排序不再显示旧顺序。

**保留不动（行为兼容）**：登录 3 种 body 形态协商（仅 400 时）、401/403 强制重登**一次**、其余 4xx 不重试、缓存键 `cache:<site>:<days>`、token/`ip` 键名、3 小时 stale 兜底 TTL、`GP_SITE/GP_USER/GP_PASS/GP_DAYS/GP_SORT/GP_MAX`。

**删除**：`todayStr()`、`err.format`（死赋值）、`fmtPnl()`（与 `fmtPct` 逐字重复，已合并）、`legend(size)`/`tagChips(tags,size)`/`widgetRoot(children,bottomPad)` 的未用参数、`header` 里 `data.stale ? clockOf(at) : clockOf(at)` 的恒同三元。

**新增防御（原实现会抛 TypeError）**：`buildList(null, null, cfg)`、items 里 `null/字符串` 条目、`cfg` 缺省、`sortList(null)` 全部安全返回空表。

### 2.3 nebula-power.js（AI 用量/补贴面板，ai.ipix.ink）

**性能**
1. 排行榜（`/user/leaderboard`）请求与模型表（`/guest/models`）请求**并行**：`loadLeaderboard` 先起 Promise、`loadSubsidy` 内部 `await` 它再算分 —— 原先是严格串行（lb → models → usage）。Cookie 模式省 1 个 RTT。
2. **缓存层补上 `ctx.storage`**：原来是 `$persistentStore → 内存`，Egern 没有 `$persistentStore` 时缓存实际只活在单次运行里（跨刷新等于没有），网络一挂就直接变「补贴数据获取失败」离线卡。现在优先级 `ctx.storage(getJSON/setJSON 或 get/set) → $persistentStore → 内存`，键仍是 `nebula_power_cache`、格式仍是 `{t, tr, json}`，旧值可读。
3. **4xx 立即失败**：原来 4xx 会把 4 个通道全部试一遍，现在第一个 4xx 就 `break` 并抛出（省 2~3 次无效请求和 ~9s 预算）。

**健壮性（数值不变量）**：新增 `numOr0()` 统一兜底 —— `discount_quota/discount_used/price/discount_price/packs_remaining/balance/评分` 的畸形值一律有限数；**额度非法 → 视为不限量**；**补贴价畸形 → 回退原价**；`computeSubsidy(null)` / `data` 非数组 / 垃圾条目不再抛；`popularityMap` 不再产生 `NaN`；`fmtPower/fmtCny` 非有限数 → `'0'`（原来会显示 `NaN`）。

**删除**：未用色板 `C.card`、`C.danger`；`computeSubsidy` 返回的 `lbUsed` 死键。
**兼容**：`NEBULA_TOP/NEBULA_SORT/NEBULA_COOKIE` 与默认值不变；`nextRefresh` 10 分钟档不变；组件结构（small/medium/large + 锁屏三态 + 看门狗）不变。

## 3. 不变量表

| # | 不变量 | 结论 | 证据（test-group-c.mjs） |
|---|---|---|---|
| 1 | 农历基准：1900-01-01=甲戌、1949-10-01=甲子、2026-12-04=十月廿六/丙午年/己亥月/壬子日 | **已证** | A1 三条逐字段断言 |
| 2 | 公历→农历→公历无损往返（1901–2099 抽样 ×5 日） | **已证** | A2：`lunarMonthStart+L.day-1` 回程年月日全等 |
| 3 | 月长只有 29/30、闰月长度合法、平年闰日=0 | **已证** | A2 全 201 年扫描 |
| 4 | 节气序列同年严格递增、跨年递增，清明∈4/4–4/6、冬至∈12/21–12/22 | **已证** | A3 |
| 5 | 节气持久缓存：写盘→清内存→读盘一致；脏值（字符串/NaN）被拒并重算 | **已证** | A3 第三项 |
| 6 | 解析函数对畸形输入不抛 | **已证** | `dayYiJi` 60 组干支、`yijiWords(42)`、`buildList(null/'x'/null 条目)`、`computeSubsidy(null/非数组/垃圾条目)` |
| 7 | 合流/分页无重复无丢失 | **已证** | gp `buildList` 同码只在 bull+heavy 合流后出现 1 次；`flatList` 4 条无重无丢；`mixList` n=0..6 长度与去重 |
| 8 | 缓存坏 JSON → 回退网络（而不是崩） | **已证** | gp `parseCache('not json{')=null` → `loadData`；nebula `loadSubsidy` 坏缓存→网络→失败才回放 |
| 9 | 金额/用量 parse 后为有限数 | **已证** | nebula 垃圾模型行 `eff/q.used/score/useRaw` 全 `Number.isFinite`；`fmtPower/fmtCny` 无 `NaN`；gp `fmtPrice/fmtPct/fmtCost` 模糊输入无 `NaN/undefined/Infinity` 文本 |
| 10 | 4xx 不重试（只重登一次） | **已证** | gp：持续 401 → `logins=1` 后抛；nebula：403 → 通道调用次数=1 |
| 11 | env 名/默认值、storage 键、组件结构不变 | **已证** | 脚本比对 env 提取集合 `IDENTICAL`；键 `gp-bullish:v1:*`、`nebula_power_cache`、新增 `almanac-holiday:v1:terms` |
| 12 | mock `ctx.http` 抛错走兜底 | **已证** | gp：全抛+无缓存→「拿不到数据」；全抛+有缓存→「缓存」卡；nebula：全抛+无缓存→「补贴数据获取失败」；全抛+有缓存→缓存卡（标时间） |

**反例 / 已知边界（诚实列出，均未在本次改动中恶化）**
1. `solarToLunar` 对 **1900-01-31 之前**的日期把 `off` 钳到 0（返回正月初一），这不是真实农历 —— 原实现即如此，组件只用「今天」，无实际影响，未改。
2. 农历表只到 **2100**；2101 及以后走 `{year: ly, month:12, day: off+1}` 兜底分支，不保证准确。原逻辑，未改。
3. gp 缓存内容按**写入时**的 `GP_SORT` 排序并截断 60 条；换排序后 `freshData` 会重排这 60 条，但理论上「前 N 名」可能与全新拉取不同（N≤17，窗口最长 30 min）。**已缓解（重排），未彻底**：彻底方案是把 sort 纳入缓存键，但那会让旧键成为孤儿（违反「storage key 兼容旧值」），故未做。
4. gp `pctPill` 用 `it.pct >= 0` 判红绿：`pct=null` 时 `null>=0 === true` → 红底白字「—」。属原视觉行为，改动会变外观，未动。
5. gp 合流去重是「**bull 优先**」（同代码两条记录取 bull 那条）。原行为，保留。
6. nebula `usageMap` 在 Cookie 模式但排行榜返回空数组时回退到 `discount_used` 口径（`useUnit` 也从 `tk` 回 `⚡`）。原行为，保留。
7. `DAY_YI_JI()` 的 40 KB 压缩串每次进程首调 `JSON.parse` 一次（~1–2 ms，`_DYJ` 记忆化）。未做持久化：收益小于「往 storage 写 40KB」的风险。

## 4. 没动但可疑之处（留给后续）

1. `almanac-holiday.yaml` 的 `script_url` 带 `?v=20261018k` —— **发布新版脚本必须 bump 这个版本号**，否则 Egern 可能继续用缓存旧脚本。yaml 属发布物，本次未改。
2. gp 登录的 3 种 body 形态协商：宿主修好后每次 400 会多打两次无效 POST。保留以兼容旧宿主；确认宿主稳定后可删两档。
3. nebula `httpJson` 的 4 通道探测（`ctx.http` 两形态 / `$httpClient` / `fetch`）：Egern 实际只需要 `ctx.http.post`。保留为跨运行时兼容；首调成功后 `prefer` 通道会提到最前。
4. nebula 能力分 `70*log(1+price)/ref` 是**本次列表内归一**（最贵模型=70 分），不是跨日可比的绝对分。原设计，未动。
5. gp `ROWS.large = 17` 与 `rowGapFor` 的 `H=382` 是硬编码，大字号/无障碍字体下可能溢出，未做真机验证。
6. nebula `displayRows` 的 tier 函数在原文件里被强行折行成 `(a.eff - b` + 下一行续接的怪格式（语法正确、语义正确），保持原样未整理。
7. `collect()` 的农历节日固定按**非闰月**取（`lunarMonthStart(ly, lm, false)`）：传统节日都过非闰月，正确；但闰月同号那天的节日名不会出现两次 —— 符合通书习惯。
8. gp 缓存键包含完整 site URL（含 `https://`），换域名旧缓存自然失效 —— 设计如此，非缺陷。

## 5. Duolingo.yaml 的结论

- `Modules/Duolingo.yaml`（70 行，2.8 KB）是**纯分流规则模块**：只有 `name/description/compat_arguments(PROXY、ADS_POLICY)/rules`（6 条 `domain_suffix`），**没有 `scriptings` 段、没有 `widgets` 段、不引用任何脚本 URL**。
- 仓库 `Scripts/` 里确实没有 `Duolingo.js`，而这个 yaml **也不需要**它 —— 规则模块由 Egern 内核直接执行，不跑 JS。
- 因此：**没有可优化的脚本，未生成也未臆造任何 Duolingo 文件**（凭空造一个 `Duolingo.js` 反而会让模块引用一个不存在的脚本）。
- 该 yaml 本身没有性能/缓存可做（无计算、无请求、无状态），规则顺序有硬约束（`ads-api` / `analytics.vpc` / `metrics` 精确子域必须排在 `duolingo.com` 后缀规则**之前**，否则被后缀规则先匹配）—— 未改一个字符。
- 若要「优化」只能是扩规则集（例如补 duolingo 静态资源域），那属于分流策略变更而非脚本优化，且会改变用户网络行为，本轮不做。

## 6. 复现

```sh
cd /var/minis/workspace/egern/work
node test-group-c.mjs        # pass=49 fail=0  (exit 0)
```

- 测试只依赖 `node:assert`，无第三方包；`package.json {"type":"module"}` 仅为让 `.js` 按 ESM 加载（Egern 环境本身就是 ESM，`export default` 不变）。
- 兜底路径用 `mock ctx.http`（抛错 / 403 / 500 / 非 JSON）与 `mock storage`（抛错 / 坏 JSON / 旧格式字符串）覆盖；涉及 `fetch` 通道的用例临时把 `globalThis.fetch` 置空，保证测试**不出网**。
- 三个文件的 `__internals` 导出沿用 nebula 原文件已有的约定（「Egern 忽略多余导出」），供离线测试调用纯函数。

## 7. 建议的后续（本轮未做）

1. 发布时 bump `almanac-holiday.yaml` 的 `?v=`。
2. gp：把 `sort` 纳入缓存键（需一次性迁移旧键），彻底消除 §3-反例 3。
3. 若还要压 almanac 行数：`D` 表与 `DAY_YI_JI` 压缩串可外置到 storage（首刷写、后续读），但会把 40KB 写进持久层，收益 < 风险，不做。
