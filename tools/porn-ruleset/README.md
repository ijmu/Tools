# porn 规则集生成器

给 Egern 用的成人站点分流规则，每天自动重建，订阅地址：

```
https://raw.githubusercontent.com/ijmu/Tools/main/Egern/Rules/porn.yaml        # 全量 ~49.6k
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
- PSL 折叠到注册域（`a.pornhub.com` → `pornhub.com`）；
  但 `tumblr.com`、`blogspot.com`、`github.io`、`fc2.com` 这类共享平台保留主机级，绝不整站拦。
- 丢弃公共后缀本身（`co.uk`、`com.br`…），保留成人专属 TLD：`porn/porno/xxx/sex/sexy/adult/cam/tube/wtf`。
- `ALLOW` 白名单：CDN（cloudflare/akamai/cloudfront/jsdelivr…）、大厂（google/apple/microsoft…）、
  支付（paypal/stripe/alipay…）、国内（qq/baidu/bilibili/taobao…）。命中或为其子域一律丢弃。
- 丢弃跟踪/广告主机（`targeting`/`analytics`/`adserver`…）和站方自家域名。
- 后缀去重：`a.b.com` 与 `b.com` 同时存在时只留 `b.com`。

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
