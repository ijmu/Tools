# porn 规则集生成器

给 Egern 用的成人站点分流规则，每天自动重建，订阅地址：

```
https://raw.githubusercontent.com/ijmu/Tools/main/Egern/Rules/porn.yaml        # 全量 ~49.7k
https://raw.githubusercontent.com/ijmu/Tools/main/Egern/Rules/porn-lite.yaml   # 精选 ~6.5k
```

`Egern.yaml` 里已经挂好了全量那条，policy 走 `Porn` 策略组（REJECT / JP / PROXY / Sub 可选），
`update_interval: 86400`。想换成精简版只改路径，想直接拦就选 REJECT。

## 数据来源

| 源 | 量级 | 说明 |
| --- | --- | --- |
| [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat) `geosite/category-porn` | ~6.5k | 社区维护的精选站，日更。构成 lite 版 |
| [StevenBlack/hosts](https://github.com/StevenBlack/hosts) `porn-only` | ~77k | 合并多个 hosts 黑名单，跟进小站/新站 |
| 自建于 `porn.extra.txt` | 变动 | 发现通道产出，见下 |

两个上游都只做「域名 → 域名」，不解析、不探活。

## 发现通道（自动搜集新站）

1. **front page**：theporndude 首页每条评测条目带直链，用 `data-category` 区分真实条目和站内/联盟链接。
2. **hall of fame**：约 1.4k 条按周切片（`--deep 250`，seed 取 ISO 周数），
   每条走一次 `pdude.link/<slug>` 301 拿到真实域名，六周左右覆盖全表。

新域名只进 `Egern/Rules/porn.extra.txt`，逐行可读、可删——committed 后再合并进构建，
所以任何误伤都能手动清掉并且不会在下一次构建里复活（除非上游列表再次收录）。

## 清洗规则

- 统一小写 / IDN→punycode / 去 `www.` / 去尾点。
- **只对确认成人站折叠注册域**：`a.pornhub.com` → `pornhub.com`；宿主不在 geosite 精选里的
  （`x.free.fr`、`y.tripod.com`、`z.quora.com` 这类）**保留主机级**，绝不把整个平台拦掉。
  这是精度上最重要的一条。
- 丢弃公共后缀本身（`co.uk`、`com.br`…），保留成人专属 TLD：`porn/porno/xxx/sex/sexy/adult/cam/tube/wtf`
  ——`xxx` 这一条就把全 TLD 的站收了，所以列表里再出现 `rule34.xxx` 之类不必单列。
- `ALLOW` 白名单：CDN（cloudflare/akamai/cloudfront/jsdelivr…）、大厂（google/apple/microsoft…）、
  支付（paypal/stripe/alipay…）、国内（qq/baidu/bilibili/taobao…）、免费建站/图床
  （free.fr/tripod/angelfire/blogspot/mail.ru/…) 命中或为其子域一律丢弃。
- `DENY` 人工判定表：被上游误收的正经站（gumroad、newgrounds、imagevenue、nyaa.si…），
  再出现即丢弃，不需要每次重打。
- **流量守卫**：Majestic 百万榜前 20k 的域名，除非在 geosite 精选或 `ADULT_MAJORS` 里，
  一律判定为误收丢弃——正经大站不会整站是成人站。一次拦住 `b-cdn.net`、`quora.com`、
  `deviantart.com` 这类崩塌式误伤。
- 丢弃跟踪/广告主机（`targeting`/`analytics`/`adserver`…）和站方自家域名。
- 后缀去重：`a.b.com` 与 `b.com` 同时存在时只留 `b.com`。

## 精度自查

拿 Majestic top 300k 和产物对撞，前 20k 的交集应当只剩真成人站：

```sh
python3 tools/porn-ruleset/build_porn.py --audit   # 见 --help，输出交集中的高排名域名
```

当前状态：rank 20k 以内只剩 16 个交集，全是成人站
（pornhub / chaturbate / onlyfans / fc2 / dlsite / dmm.co.jp / ccbill…）。
每次改动 `ALLOW`/`DENY`/守卫阈值后跑一次 `--audit`，看 `<- check` 标记的行即可。

## 本地跑

```sh
python3 tools/porn-ruleset/build_porn.py              # 只用两个上游
python3 tools/porn-ruleset/build_porn.py --discover   # 加首页发现
python3 tools/porn-ruleset/build_porn.py --deep 250   # 加名人堂切片（约 1 分钟）
python3 tools/porn-ruleset/build_porn.py --full-only  # 不出 lite
```

纯标准库，无依赖。写完会回读自检（格式、重复、数量），自检不过直接非零退出，CI 不会提交坏文件。

## 自动更新

`.github/workflows/porn-ruleset.yml`：每天 19:20 UTC（北京 03:20）跑一次，
周日额外解析 250 条名人堂短链；有 diff 才 commit，消息 `chore(porn): refresh rule set YYYY-MM-DD`。

## 加白名单 / 排除某个站

改 `build_porn.py` 顶部的 `ALLOW`（整站不拦）或 `HOUSE_HOSTS`（站方基础设施），
或者直接在 `porn.extra.txt` 里删掉那一行。改完本地跑一次看数量，再 commit。
