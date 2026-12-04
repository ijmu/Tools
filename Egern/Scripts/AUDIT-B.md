# AUDIT-B · 日历类小组件优化报告（group B）

> 范围：`wannianli.js`（+ yaml）、`xiaoliuren.js`（+ yaml）、`PureAlmanacWdg.js`（+ yaml）、`liuyao.js`（+ yaml）
> 基准目录：`/var/minis/workspace/egern/orig/` → 产物：`/var/minis/workspace/egern/work/`
> 验证：`node test-group-b.mjs` → **86 passed, 0 failed**（exit 0）；`node bench-group-b.mjs` → 下节数字
> 环境：iSH aarch64（Node v22），类 JavaScriptCore 约束（4 个产物零 Node API，见 §7 静态检查）

---

## 1. 行数 before/after

| 文件 | before | after | 净变化 | 构成 |
|---|---:|---:|---:|---|
| wannianli.js | 467 | 505 | **+38** | 删 16 行死代码/重复注释；新增：头注释 5、l2s 闰月修复+isLeap+累计记忆化 14、termDay/_yearDays/_yearCum memo 20、节气年干 termYearGan 8、农历表 150→201 项 +7、getYiJi 缓存优先重写 +10、refreshAfter +6、命名导出 2 |
| xiaoliuren.js | 350 | 356 | **+6** | 逻辑 **0 改动**；仅头注释（原 8 行说明扩为 12 行）+ 命名导出 2 行 |
| PureAlmanacWdg.js | 357 | 493 | **+136** | 删 targetHolidays+365 天逐日 parse 循环 30、内联 findDateData 22（移至模块级，匹配口径 verbatim）、内联冲煞 7、内联装箱 28（移至模块级）；新增：l2s 20、termOfDay 7、_yearDaysOf/_cum memo 15、loadApiData 当日缓存 30、upcomingHolidaysFast 30、头注释 7、导出 2、parse 返回 ly |
| liuyao.js | 334 | 348 | **+14** | 删 benLinesCache（2 行）；新增头注释 7、svgColor+toBian 10、导出展开（1 行内） |
| **合计** | **1508** | **1702** | **+194** | — |

**为什么没有"删一半"**：四个文件的代码量集中在不可删的功能面——wannianli/PA/xiaoliuren 各带一份 201 项农历编码表（三文件各自独立部署，不能共享模块），liuyao 的 `HEX` 64 卦表含卦辞/彖/384 爻辞全部被渲染引用，PA/liuyao 的三档渲染树是"三档独立排版"的设计本体。逐行核对后可删的死代码合计仅 **16 行**（wannianli `yiSrc` 3、`yl_keys` 死变量 `keys` 2、未用色 `goldBg` 1、重复注释 10；liuyao `benLinesCache` 2；PA 死循环 30 与内联函数 57 属**搬家**不是删除）。按"宁可少删不可删错"，未对大表与渲染树做任何压缩。

---

## 2. 性能改进（bench-group-b.mjs 实测）

| 项 | 优化前 | 优化后 | 倍数 | 手段 |
|---|---:|---:|---:|---|
| **PA 节日倒数**（365 天 × `Lunar.parse` 逐日反推） | **2099.4 ms/次** | **0.74 ms/次** | **≈2837x** | 7 个节日直接按日历（`l2s`/节气表）构造日期，语义等价（6 锚点逐一比对通过） |
| **wannianli `l2s`**（每次从 1900 累计全年天数） | 1.306 ms/次 | 0.066 ms/次 | **19.8x** | `_yearCum` 累计天数惰性记忆化 |
| **wannianli `termDay`**（每次 new Date） | 0.019 ms/次 | 0.004 ms/次 | **5x** | `(y,n)` memo |
| **wannianli 宜忌网络请求**（同日刷新 10 次） | 10 次 | **1 次** | 90%↓ | 当日缓存优先（`yl_YYYY-MM-DD`），失败才打 API |
| **PA 月度黄历网络请求**（同日刷新 10 次） | 10 次 | **1 次** | 90%↓ | 当日缓存优先（`pa_YYYY-MM-DD`） |
| wannianli 整渲染（medium，含建除兜底） | — | 17.97 ms/次 | — | 26 次 l2s 全为 O(1)，倒计时 8 行 diff 只算一次 |
| PureAlmanac 整渲染（medium，含兜底） | — | 5.13 ms/次 | — | 同上 |

> 说明：Egern 每次刷新重新求值模块，模块级 memo 只在**单次渲染内**生效（26 次 l2s → 1 次真实计算），跨刷新的重复计算靠 `ctx.storage` 当日缓存消除。所谓"100x"的实感来自：**PA 节日倒数 2837x + 同日网络请求归零**；wannianli 的 l2s/termDay memo 是 5–20x 的确定性收益。

---

## 3. Bug 修复清单（每条有测试锁定）

| # | 文件 | Bug | 证据 / 测试名 |
|---|---|---|---|
| 1 | wannianli | **`l2s` 闰月次序错**：闰月天数加在同序号常规月**之前**，农历→公历在闰年错 29–30 天（2025-07-25 往返成 06-25） | `基准 l2s 三向`、`性质 往返恒等`、`性质 全部闰月逐日往返恒等` |
| 2 | wannianli | **`toObj` 闰月后误标「闰」**：`isLeap` 过完闰月不复位 → 闰月之后所有常规月显示「闰X月」（2025-08-23 应为七月初一，原显示闰七月初一） | `性质 WL/PA/XL 农历两两一致`（XL/PA 正确、WL 是唯一异类） |
| 3 | wannianli | **农历表只有 150 项（止于 2049）**，`toObj` 循环到 2101 → 2050 起 `NaN` | `性质 三表逐项一致（201 项）` |
| 4 | wannianli | **日干支负索引**：1900-01-01 前的日期 `(days+10)%60` 为负 → `"undefined午"` | `反例修复 1899-12-31 = 癸酉（负索引安全）` |
| 5 | wannianli | **月干支持错年干**：原用农历年干；立春后春节前（如 2027-02-05…02-05）应为节气年干丁未，原给丙午 | `基准 立春日→寅月庚寅；立春前→丑月己丑` |
| 6 | wannianli | **每次刷新都打 GitHub Raw**（无缓存读） | `宜忌：当日缓存命中 → 零网络请求`、`宜忌：API 命中写缓存；二次调用零网络` |
| 7 | PureAlmanac | **节气判定差一**：`tId` 用 `getTerm(y, tId+1)` 比对，导致「节」（小寒/立春/惊蛰/清明…12 个）**永远不显示**，只有「气」正常。连带 bug：清明节日倒数永远不出现 | `反例修复 每个「节/气」当日 term 必须命中（1950/2026/2050 × 24）` |
| 8 | PureAlmanac | **1 月 1–4 日（小寒前）崩溃**：`allTerms[i-1].name` 取 `undefined.name` → 组件报错 | `反例修复 termsAround(1月2日) 不崩且当前=冬至` |
| 9 | PureAlmanac | **1933 年农历表错值** `0x06e95`（HL.js 抄写错误，标准表为 `0x16a95`） | `性质 三表逐项一致（201 项）` + 全量往返 |
| 10 | PureAlmanac | 每次刷新都打 GitHub Raw | `PA 缓存：命中零网络 / 写缓存 / 损坏回退` |
| 11 | liuyao | **SVG data URI 用 `#` 色值**（硬约束违反，Egern 不接受） | `反例修复 svgHex 输出无 #，hex 输入转 rgb()` |
| 12 | liuyao | **模块级可变 `benLinesCache`**：`verdict` 依赖调用前赋值，赋值前调用即取旧值/空值 → 爻题（九二/六三）错 | `基准 verdict 一爻动…九二：包荒` 等 6 条 |
| 13 | wannianli | 无 `refreshAfter`：跨天不刷新会一直显示昨天的日期 | `wannianli 渲染 *` 断言 refreshAfter=次日 00:05 |

> #13 属增强项（新增字段，不改旧语义），已在头注释与本表标注。

---

## 4. 不变量表

| # | 不变量 | 状态 | 锁定测试 |
|---|---|---|---|
| 1 | solar↔lunar 往返恒等 | **【已证】** 1900-02→2100-06 每 13 天 + **全部闰月逐日**（>1500 天）；且 WL/PA/XL 三实现两两交叉 | `性质 往返恒等`、`性质 全部闰月逐日往返恒等`、`性质 parse ↔ l2s 往返恒等`、`性质 WL/PA/XL 农历两两一致` |
| 2 | 干支 idx∈[0,59] | **【已证】** 抽样 + 连续 3000 天步进 +1；**【反例】** 1899-12-31（原负索引 → 修复为癸酉） | `性质 idx∈[0,59]`、`性质 相邻日干支步进 +1`、`反例修复 1899-12-31` |
| 3 | 缓存 JSON 解析失败回退 | **【已证/反例】** `storage.getJSON` 抛错 → wannianli 退建除表、PA 退「诸事皆宜」、liuyao 重掷，均不崩 | `宜忌：缓存 JSON 解析失败回退不崩`、`PA 缓存…损坏回退`、`liuyao 存储损坏/非法值 → 重掷不崩` |
| 4 | 起卦随机数（三钱法每爻 0–3） | **【已证】** 每爻 = 三枚各 2/3 之和 ∈ {6,7,8,9}（三字 6/三背 9/背字背 8，stub 确定性验证），1000 次 castHex 值域恒成立 | `基准 coinLine 确定性 stub`、`性质 castHex 1000 次` |
| 5 | KING[上卦][下卦]：泰=坤上乾下=11、否=乾上坤下=12 | **【已证】** 抽查（乾/坤/坎/离/既济/未济/解/姤）+ 双射覆盖 1..64（和 2080） | `基准 KING 抽查…`、`性质 KING 双射` |
| 6 | 小六壬六位顺序 + 月-日-时数掌诀推进 | **【已证】** 顺序 大安/留连/速喜/赤口/小吉/空亡；`day=(month+日-1)%6`、`hour=(day+时支)%6` 在 2024–2027 抽样 × 24 时辰上恒成立 | `基准 六位顺序`、`基准 cast(2026-12-04 14:30)`、`性质 月-日-时掌诀推进` |
| 7 | 月干支：立春起 n=2 → mi=n/2；立春前=丑月 | **【已证】** 立春日→寅月、立春前→丑月；2026-12-04=己亥 | `基准 2026-12-04 月干支 = 己亥`、`基准 立春日→寅月…` |
| 8 | 夜子时 23 时归次日干（甲日 23 时=丙子时） | **【已证】** 另含五鼠遁 10 干子时表 | `基准 甲日 23 时 = 丙子时`、`性质 五鼠遁子时起干表` |
| 9 | **基准日**：1900-01-01=甲戌、1949-10-01=甲子、2026-12-04=十月廿六/丙午年/**己亥月**/壬子日 | **【已证】** 全部逐条 | `基准 1900-01-01`、`基准 1949-10-01`、`基准 2026-12-04 = 壬子`、`基准 toObj(2026,12,4)`、`基准 2026-12-04 月干支` |
| 10 | 2025 闰六月初一 ≠ 初二 | **【已证】** `toObj(2025,7,25)`=闰六月初一（isLeap=true, lmo=6, ld=1）；常规六月初一=06-25 | `基准 2025-07-25 = 闰六月初一；2025-06-25 = 六月初一` |
| 11 | 三份农历表逐项一致（201 项） | **【已证】** 逐项 + 日干支 60 循环同源 | `性质 三表逐项一致`、`性质 dayOffset60 与 WL 日干支同源` |
| 12 | 节日倒数直取 ≡ 逐日 parse 旧法（含"今天不算"） | **【已证】** 6 个锚点 JSON 全等（含春节当天/小寒前/月末） | `性质 upcomingHolidaysFast ≡ 逐日 parse 基准法` |
| 13 | SVG data URI 无 `#`（rgb() 化） | **【已证】** 编码前后都无 `#`，hex→`rgb(43,38,32)`，`rgb()` 输入原样放行 | `反例修复 svgHex 输出无 #` |
| 14 | storage 键兼容读旧值 | **【已证】** `yl_*` 旧 `{k,t}` 键表兼容并收敛为字符串；liuyao `liuyao.cast.v1` 6 爻校验保留；PA 新键无旧值 | `宜忌：旧 yl_keys（{k,t} 形态）兼容`、`liuyao 持卦…` |
| 15 | 渲染三档结构不变（small/medium/large） | **【已证】** 4 组件 × 全 family smoke：type/size/children 非空、medium/large 右卡、large 倒计时 8 行、`calshow://`、refreshAfter 可解析 | `* 渲染 *` 共 20 条 |
| 16 | env 名称/默认值不变 | **【已证】** `ZI_ROLLOVER=0/SHOW_MEANING=1/PLAINBG=0`、`SHOW_FESTIVAL=1`、`HOLD_HOURS=0/REFRESH_MIN=30/THEME=ink` | `xiaoliuren env 默认值与开关`、`PureAlmanac SHOW_FESTIVAL=0`、`liuyao env 默认` |

---

## 5. 没动但可疑之处（按"宁可少删不可删错"保留，供后续决策）

### wannianli.js
1. **失败无负缓存**：当日 API 失败不写缓存 → 该日每次刷新都会重试 1 次请求（成功后才归零）。可加 30 分钟失败退避，但会改变"何时重试"的时序行为，未改。
2. **缓存键无法回收**：`ctx.storage` 只验证过 `getJSON/setJSON`（无 `remove`），`yl_keys` 只做"最近 15 个"记账，KV 里的旧键本身不会被删（≈365 键/年 × <200B）。PA 的 `pa_*` 同理。
3. **`+i.year === y` 强转**：源若把年份写成 `"2026年"` 则 NaN 不命中，静默退化建除表（源格式稳定，未改）。
4. **`pretty()` 空值语义**：宜为空 → "诸事不宜"、忌为空 → "诸事大吉"（原语义，略反直觉，保留）。
5. **节气公式边界**：`sTermInfo` 经典公式标注 1901–2100，1900/2101 边界未验证（组件只取当年/次年，不会触边）。
6. **倒计时条数**：large 8 条 / medium 5 条，来源 = 法定+传统+24 节气+洋节 × 两年，按日期去重后按天数升序。

### PureAlmanacWdg.js
7. **时区口径混用**：`now` 先 `Date.now() + (getTimezoneOffset()+480)*60000` 强制 UTC+8 取年月日，但 `allTerms`/`todayMs` 又用**设备本地** `new Date(...)` 构造——设备不在 UTC+8 时，节气日/节日 diff 可能差 1 天（原实现即如此，未改）。
8. **`packWords` 单个超长词**：独占一行直接放行、不加「…」（原实现如此；仅多词溢出才整项省略）。已按原语义写测试。
9. **`findDateData` 松散匹配**：`val.day == D && (val.month == M || (!val.month && !val.year))` 对缺 month/year 的对象会兜底命中，源里若混入杂项可能拿错数据（源格式稳定，未改，只做了搬家）。
10. **`Lunar.parse` 的经典 offset 修正分支**（`if (offset < 0) { offset += temp; i--; }` 等）保持逐字未动，靠全量往返测试覆盖；`_yearDaysOf` 与 parse 内联的年度天数计算是**有意重复**（parse 不动，l2s 单独实现）。
11. **节气修复的行为变化**：`今日立春`/`今日清明` 之类文案会新出现（原来永不出现），清明节日倒数同理——属修复，但确实是可见变化，记录在此。
12. **`refreshAfter` 固定 UTC 16:05**（= 北京 00:05），依赖设备时区换算。

### liuyao.js
13. **`HEX` 表不可压缩**：64 卦 ×（卦名/断语/彖/6 爻辞）全部被渲染引用。
14. **四爻动取 `still[0]/still[1]`（下爻为主）、五爻动取 `still[0]`**：与朱熹《易学启蒙》通行取法一致，但流派有异（保留原实现，仅改数据来源为显式参数）。
15. **`accessoryInline` 无 `refreshAfter`**（原实现如此）。
16. **SVG 版式**：阴爻两段 6..44 / 56..94，左右不对称是给动爻标记（圈/叉）留位，视觉保留。
17. **`Math.random` 而非加密随机**：JSC 环境无 Node crypto，且原实现如此（三钱法本来就是随机模拟）。

### xiaoliuren.js
18. **1900 年前 clamp**：`offset < 0` 一律钳到 1900-01-31（组件只显示当天，保留）。
19. **闰月的月宫按月份数字取**（闰六月 = 六月宫）：数掌诀通行做法，保留。
20. **本文件无网络、无持久缓存、单次 `solarToLunar` 调用**，性能已最优，**逻辑零改动**（diff 仅头注释 + 导出）。

---

## 6. 兼容性对照

| 维度 | 约定 | 状态 |
|---|---|---|
| env | wannianli **原本就不读任何 env**（`THEME/REFRESH_MIN/HOLD_HOURS` 是 liuyao 的，见下）；未新增 | 保持原状 |
| | xiaoliuren：`ZI_ROLLOVER=0`、`SHOW_MEANING=1`、`PLAINBG=0` | 不变 |
| | PureAlmanac：`SHOW_FESTIVAL=1`（`0` 隐藏节日倒数） | 不变 |
| | liuyao：`HOLD_HOURS=0`、`REFRESH_MIN=30`（下限 5）、`THEME=ink`（paper） | 不变 |
| storage | `yl_YYYY-MM-DD` = `{yi,ji,src}`；`yl_keys` 兼容旧 `[{k,t}]` | 读写同形 + 兼容旧值 |
| | `liuyao.cast.v1` = `{t, v:[6×6..9]}`（6 爻值校验保留） | 不变 |
| | `pa_YYYY-MM-DD` = `{yi,ji,gzMonth,gzDate,holiday}` | **新增**（此前无缓存，无旧值可破坏） |
| 渲染 | 三档 small/medium/large 树结构与原版逐节点一致（仅 wannianli 追加 `refreshAfter` 字段） | 一致 |
| 运行环境 | 无 Node 专属 API（`process/require/Buffer/node:/__dirname` 静态扫描均为 0） | 通过 |
| 语言 | 仅 ES6 + JSC 已有 API（Map/Set/箭头/模板串/optional 无） | 通过 |

> 注：任务书写"wannianli 有 THEME、REFRESH_MIN、HOLD_HOURS"，但源码中 wannianli 从未读取 env（这三个是 liuyao 的）。按"env 变量名/默认值不变"的兼容原则，**未给 wannianli 新增 env**（新增 THEME 反而是新行为）。

---

## 7. 交付清单与复现

```
work/
├── wannianli.js          (505 行)
├── xiaoliuren.js         (356 行)
├── PureAlmanacWdg.js     (493 行)
├── liuyao.js             (348 行)
├── wannianli.yaml        (与原始逐字节一致)
├── xiaoliuren.yaml       (与原始逐字节一致)
├── pure-almanac.yaml     (与原始逐字节一致)
├── liuyao.yaml           (与原始逐字节一致)
├── test-group-b.mjs      (86 tests, 0 failed)
├── bench-group-b.mjs     (性能基准)
├── package.json          ({"type":"module"}，仅供 Node 跑 .js 测试，Egern 不读取)
└── AUDIT-B.md            (本文件)
```

```bash
cd /var/minis/workspace/egern/work
node test-group-b.mjs    # → 86 passed, 0 failed (exit 0)
node bench-group-b.mjs   # → 性能数字（§2）
```

测试全部使用 mock `ctx`：`ctx.http` 抛错（测兜底）、`ctx.storage` 抛错/损坏（测回退）、`ctx.widgetFamily` 覆盖 7 种 family；随机数用 stub 固定（`Math.random` 替换后复原）。
