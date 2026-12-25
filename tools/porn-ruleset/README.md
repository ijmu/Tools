# porn 规则集生成器

给 Egern 用的成人站点分流规则，每天自动重建。两条线：

```
Egern/Rules/porn.yaml         精选，约 540 条，配置里引用的就是它
Egern/Rules/porn-full.yaml    全量，约 49.7k 条，不挂配置，需要时自己换路径
```

## 精选怎么来的

`tools/porn-ruleset/curated.txt` 一行一个**总域名**（pornhub.com / txvlog.com / jable.tv…），
构建时自动补齐同品牌的其它域名：

- 同词换 TLD：`jable.tv` → `jable.one` / `jable.org`；`madou.club` → `madou.tv` / `madou.la` / `madou.biz`
- 伪装后缀：`redtube.zone`、`thothub.ch`、`xvideos.ru`、`chaturbate.careers` 这类镜像域名
- 百万榜里有流量的兄弟站：`missav.to`、`sextb.best`、`simpcity.fans`

所以镜像不用手抄，全量表每天更新后自动跟进；手写的只有品牌本身。
每个品牌最多并进来 40 条，含连字符的仿冒长串（`18-xvideos.com`、`https-nhentai.ru`）不进。

改精选 = 改 `curated.txt`，删行即删品牌，加行第二天自动带出它的一串域名。

## 全量怎么来的

| 源 | 量级 | 说明 |
| --- | --- | --- |
| [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat) `geosite/category-porn` | ~6.5k | 社区维护，日更 |
| [StevenBlack/hosts](https://github.com/StevenBlack/hosts) `porn-only` | ~77k | 合并多个 hosts 黑名单 |
| 自建于 `porn.extra.txt` | 变动 | 发现通道产出 |

全量是精选的上游池子：精选里的镜像就是从这 49.7k 条里挑的。

## 发现通道（自动搜集新站）

1. **front page**：theporndude 首页每条评测条目带直链，用 `data-category` 区分真实条目和站内/联盟链接。
2. **hall of fame**：约 1.4k 条按周切片（`--deep 250`，seed 取 ISO 周数），
   每条走一次 `pdude.link/<slug>` 301 拿到真实域名，六周左右覆盖全表。

进的是 `porn.extra.txt`（逐行可读可删），再合并进全量表。

## 清洗规则（全量侧）

- 统一小写 / IDN→punycode / 去 `www.` / 去尾点。
- **只对确认成人站折叠注册域**：`a.pornhub.com` → `pornhub.com`；宿主不在 geosite 精选里的
  （`x.free.fr`、`y.tripod.com`、`z.quora.com` 这类）**保留主机级**，绝不把整个平台拦掉。
- 丢弃公共后缀本身，保留成人专属 TLD：`porn/porno/xxx/sex/sexy/adult/cam/tube/wtf`
  ——`xxx` 这一条就把全 TLD 收了。
- `ALLOW` 白名单：CDN、大厂、支付、国内站、免费建站/图床，命中或为其子域一律丢弃。
- `DENY` 人工判定表：被上游误收的正经站（gumroad、newgrounds、imagevenue、nyaa.si…）。
- **两级流量守卫**：Majestic 前 20k 的域名一票否决（除非精选或 `ADULT_MAJORS`）；
  主机级条目挂在 top 30 万站上的也丢。
- `RESERVED_LABELS`：`*.asus`、`*.home`、`hostmaster.*`、`cpanel.*` 这类 DNS/路由残留直接丢。

## 本地跑

```sh
python3 tools/porn-ruleset/build_porn.py              # 出精选 + 全量
python3 tools/porn-ruleset/build_porn.py --discover   # 加首页发现
python3 tools/porn-ruleset/build_porn.py --deep 250   # 加名人堂切片（约 1 分钟）
python3 tools/porn-ruleset/build_porn.py --audit      # 对撞 Majestic top 300k 查误伤
```

纯标准库，无依赖。写完回读自检（格式、重复、数量），自检不过非零退出，CI 不会提交坏文件。

## 自动更新

`.github/workflows/porn-ruleset.yml`：每天 19:20 UTC（北京 03:20），周日额外解析 250 条名人堂短链；
有 diff 才 commit，消息 `chore(porn): refresh rule set YYYY-MM-DD`。

## 精度基线

Majestic top 300k 对撞，rank 20k 以内只剩 16 个交集，全是成人站
（pornhub / chaturbate / onlyfans / fc2 / dlsite / dmm.co.jp / ccbill…）。
改 `ALLOW`/`DENY`/守卫阈值后跑一次 `--audit`，看 `<- check` 标记的行即可。
