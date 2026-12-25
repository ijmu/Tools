#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
porn rule set builder for Egern.

Fetches several upstream adult-domain lists, normalises them, drops the
entries that would break a routing profile, collapses redundant suffixes
and writes:

    Egern/Rules/porn.yaml        full set   (curated + big hosts list)
    Egern/Rules/porn-lite.yaml   curated only (small, fast)

Discovery channel: --discover harvests the curated index front page, --deep N
additionally resolves N affiliate shortlinks from hall-of-fame (week-seeded
slice). New domains land in Egern/Rules/porn.extra.txt (committed, human
reviewable) and are merged into every later build.

stdlib only. run from the repo root.
"""

import argparse
import concurrent.futures
import datetime
import hashlib
import json
import os
import random
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) porn-ruleset-builder/1.0 (+https://github.com/ijmu/Tools)"

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RULES_DIR = os.path.join(ROOT, "Egern", "Rules")
OUT_MAIN = os.path.join(RULES_DIR, "porn.yaml")          # 精选，配置里引用的就是它
OUT_FULL = os.path.join(RULES_DIR, "porn-full.yaml")     # 全量，备用不挂配置
CURATED_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "curated.txt")
EXTRA_FILE = os.path.join(RULES_DIR, "porn.extra.txt")

GEOSITE = "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/geosite/category-porn.yaml"
STEVENBLACK = "https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/porn-only/hosts"
PSL_URL = "https://publicsuffix.org/list/public_suffix_list.dat"
MAJESTIC = "https://downloads.majestic.com/majestic_million.csv"
GUARD_RANK = 20000          # a domain this popular is never accidentally adult
GUARD_POPULAR = 300000      # ... and nobody hosts porn only on something this popular
RESERVED_LABELS = {"asus", "home", "lan", "local", "internal", "corp", "router",
                   "workgroup", "wpad", "localdomain", "localnet",
                   # dns sidewalk / hosting panel leftovers
                   "hostmaster", "cpcalendars", "cpanel", "webdisk", "whm",
                   "autodiscover", "ns1", "ns2", "ftp", "mail"}

# well-known adult properties that are popular enough to trip the ranking guard
ADULT_MAJORS = {
    "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "redtube.com",
    "youporn.com", "chaturbate.com", "onlyfans.com", "fansly.com", "stripchat.com",
    "bongacams.com", "livejasmin.com", "cam4.com", "camsoda.com", "myfreecams.com",
    "spankbang.com", "beeg.com", "eporner.com", "txxx.com", "hqporner.com",
    "xxx.com", "playboy.com", "adultfriendfinder.com", "fetlife.com",
    "dlsite.com", "dmm.co.jp", "ccbill.com", "clips4sale.com", "fc2.com",
}

# ThePornDude is the largest hand-curated adult index; hall-of-fame carries
# ~1.4k reviewed site entries in one page. Every entry sits in a
# <li class="category-item"> block with href + data-category (house/affiliate
# links lack data-category, which is exactly the filter we need).
DISCOVERY_PAGES = ["https://theporndude.com/"]
DISCOVERY_HALL = "https://theporndude.com/hall-of-fame"
HOUSE_HOSTS = {"theporndude.com", "www.theporndude.com", "pdude.link", "tpd.deals",
               "staticstack.net", "cdn.staticstack.net", "porndudecasting.co",
               "porndudecasting.com", "porndudedeutsch.com", "porndudeshop.com",
               "ipinfo.be", "api.ipinfo.be", "schema.org", "googletagmanager.com",
               "targetingpartner.com", "doubleclick.net", "adservice.google.com"}

# tracking / ad hosts that show up in redirect chains; never a real site
JUNK_RE = re.compile(r"(^|\.)(tracking|tracker|analytics|telemetry|adserver|adservice)[-.]")

# whole TLDs that are adult by definition — kept as bare suffix rules
ADULT_TLDS = {
    "porn", "porno", "xxx", "sex", "sexy", "adult", "cam", "tube", "wtf",
}

# never route these: shared infrastructure and platforms. A suffix hit on any
# of them would drag ordinary traffic into the Porn policy.
ALLOW = {
    # infra / CDN / DNS
    "cloudflare.com", "cloudflare.net", "cloudflare-dns.com", "cloudfront.net",
    "akamaihd.net", "akamaized.net", "amazonaws.com", "amazon.com", "awsstatic.com",
    "fastly.net", "jsdelivr.net", "unpkg.com", "gstatic.com", "googleapis.com",
    "googlevideo.com", "ggpht.com", "1e100.net", "bootstrapcdn.com",
    "github.com", "githubusercontent.com", "githubassets.com", "gitlab.com",
    "wikipedia.org", "wikimedia.org", "mozilla.org", "mozilla.net",
    # platforms / OS / vendors
    "google.com", "youtube.com", "android.com", "apple.com", "icloud.com",
    "microsoft.com", "windowsupdate.com", "live.com", "office.com", "bing.com",
    "windows.net", "msftncsi.com", "adobe.com", "oracle.com", "java.com",
    "netflix.com", "spotify.com", "discord.com", "discordapp.com",
    "twitter.com", "x.com", "twimg.com", "telegram.org", "t.me", "tdesktop.com",
    "reddit.com", "redd.it", "imgur.com", "patreon.com", "medium.com",
    "facebook.com", "instagram.com", "fbcdn.net", "whatsapp.com", "whatsapp.net",
    "tiktok.com", "byteoversea.com", "linkedin.com", "pinterest.com",
    # payment / finance
    "paypal.com", "paypalobjects.com", "stripe.com", "stripe.network",
    "alipay.com", "alipayobjects.com", "wechat.com", "tenpay.com", "unionpay.com",
    "visa.com", "mastercard.com", "coinbase.com", "binance.com",
    # CN domestic
    "qq.com", "gtimg.com", "tencent.com", "myqcloud.com", "baidu.com",
    "bdstatic.com", "bilibili.com", "hdslb.com", "bilivideo.com", "bilivideo.cn",
    "taobao.com", "tmall.com", "alicdn.com", "jd.com", "360buyimg.com",
    "aliyun.com", "aliyuncs.com", "126.net", "163.com", "weibo.com", "sinaimg.cn",
    "xiaomi.com", "miui.com", "huawei.com", "hicloud.com", "vivo.com.cn",
    # free hosting / UGC / image hosts / media that an adult hosts file carries
    # as a bare domain only because an adult subdomain lives on it
    "box.sk", "rssing.com", "anonym.to", "mobypicture.com", "syosetu.com",
    "newgrounds.com", "deviantart.com", "itch.io", "board.de", "sch.id",
    "withlocals.com", "apserver.net", "directnic.com", "azurefd.net",
    "edgecastcdn.net",
    "gumroad.com", "booth.pm", "quora.com", "vox.com", "disqus.com", "com.com",
    "app.link", "mail.ru", "seznam.cz", "sapo.pt", "allocine.fr", "kinopoisk.ru",
    "radikal.ru", "imgix.net", "postimage.org", "imagevenue.com", "imagebam.com",
    "imgbox.com", "fastpic.ru", "filefactory.com", "hidemyass.com", "extremetracking.com",
    "gmpg.org", "startpagina.nl", "ekstrabladet.dk", "yandex.by", "yandex.ru",
    "perezhilton.com", "maxim.com", "mandatory.com", "thechive.com", "xxlmag.com",
    "zimbio.com", "ebaumsworld.com", "4chan.org", "refinery29.com", "softonic.com",
    "b-cdn.net", "bunnycdn.com", "lanl.gov", "icrc.org",
}

# confirmed false positives: legit sites that some upstream list carries as a
# bare domain (image hosts, free hosting, gossip/tech media, torrent trackers,
# file hosts, betting, CDN). Re-audited against the Majestic top 300k.
DENY = {
    "b-cdn.net", "gumroad.com", "refinery29.com", "kinopoisk.ru", "radikal.ru",
    "postimage.org", "newgrounds.com", "blog.jp", "livedoor.blog", "livedoor.biz",
    "epizy.com", "box.sk", "rssing.com", "funpic.hu", "3x.ro", "al.ru", "jah.ne.jp",
    "startpagina.nl", "gmpg.org", "ekstrabladet.dk", "yandex.by", "perezhilton.com",
    "zimbio.com", "celebuzz.com", "xxlmag.com", "mandatory.com", "thechive.com",
    "ebaumsworld.com", "i-am-bored.com", "laineygossip.com", "dlisted.com",
    "thesuperficial.com", "extreme-dm.com", "extremetracking.com", "hidemyass.com",
    "booth.pm", "syosetu.com", "melonbooks.co.jp", "filefactory.com", "filestube.com",
    "openload.co", "yapfiles.ru", "pictoa.com", "imageban.ru", "imagetwist.com",
    "imagevenue.com", "imagebam.com", "imgbox.com", "fastpic.ru", "mobypicture.com",
    "findicons.com", "zerochan.net", "bwin.com", "10bet.com", "btc.com",
    "freetour.com", "mixx.com", "smotri.com", "trahkino.me", "niadd.com",
    "bato.to", "fanfox.net", "pixiv.me", "nyaa.si", "1337x.to", "chomikuj.pl",
    "icmregistry.com", "dieoff.org", "aquoid.com", "xyzprinting.com",
    "hyperinzerce.cz", "jewwatch.com", "new-akiba.com",
}
DENY_PREFIX = ("blogspot.",)

# free-hosting / user-generated platforms: collapsing one subdomain up would
# block the whole platform, so the full host is kept instead.
SHARED_HOSTS = {
    "tumblr.com", "blogspot.com", "wordpress.com", "medium.com", "substack.com",
    "neocities.org", "github.io", "gitlab.io", "netlify.app", "vercel.app",
    "pages.dev", "workers.dev", "herokuapp.com", "wixsite.com", "weebly.com",
    "webflow.io", "notion.site", "google.com", "youtube.com", "vk.com",
    "twitter.com", "x.com", "reddit.com", "patreon.com", "fanbox.cc",
    "linktr.ee", "carrd.co", "telegra.ph", "fc2.com", "ameblo.jp", "livedoor.jp",
}

HOST_RE = re.compile(r"^[a-z0-9]([a-z0-9\-_]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9\-_]{0,61}[a-z0-9])?)+$")
GEOSITE_ENTRY = re.compile(r"^\s*-\s+(?:'|\")?([^\s'\"#]+)")


# ---------------------------------------------------------------- fetching

def fetch(url, timeout=120, retries=3, ua=UA):
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": ua,
                "Accept": "*/*",
                "Accept-Encoding": "identity",
            })
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 * (attempt + 1))
    raise RuntimeError("fetch failed: %s (%s)" % (url, last))


# ---------------------------------------------------------------- psl

class PSL:
    def __init__(self, text):
        self.rules = set()
        self.wild = set()
        self.exc = set()
        for line in text.splitlines():
            line = line.strip()
            if not line or line.startswith("//"):
                continue
            if line.startswith("!") and "." in line:
                self.exc.add(line[1:])
            elif line.startswith("*.") and "." in line:
                self.wild.add(line[2:])
            elif HOST_RE.match(line) or line.isalpha():
                self.rules.add(line)
        self.rules |= {"com", "net", "org", "io", "co", "cn", "jp", "kr", "de", "uk", "ru"}

    def suffix_len(self, labels):
        n = len(labels)
        for i in range(n):
            cand = ".".join(labels[i:])
            if cand in self.exc:
                return n - i - 1
            if cand in self.rules:
                return n - i
            if cand in self.wild:
                return min(n - i + 1, n)
        return 1

    def registrable(self, host):
        labels = host.split(".")
        if len(labels) < 2:
            return host
        k = self.suffix_len(labels)
        keep = k + 1
        if keep >= len(labels):
            return host
        return ".".join(labels[-keep:])

    def is_public_suffix(self, host):
        labels = host.split(".")
        return self.suffix_len(labels) == len(labels)


# ---------------------------------------------------------------- normalise

def norm_host(raw):
    """lowercase, idna, strip www./trailing dot. returns None if unusable."""
    h = raw.strip().strip('"\'')
    if not h or h.startswith("#"):
        return None
    h = h.lower().rstrip(".")
    if h.startswith("|") or h.startswith("+"):
        h = h.lstrip("+|")
    if h.startswith("*."):
        h = h[2:]
    if h.startswith("www."):
        h = h[4:]
    if not h or "." not in h and h not in ADULT_TLDS:
        return None
    if "/" in h or ":" in h or " " in h or "@" in h:
        h = h.split("/")[0].split(":")[0].split("@")[0]
    if h.startswith("www."):
        h = h[4:]
    if not HOST_RE.match(h):
        # try idna per label (unicode domains still show up in hosts lists)
        try:
            h = h.encode("idna").decode("ascii")
        except Exception:  # noqa: BLE001
            return None
        h = unicodedata.normalize("NFKC", h).lower()
        if not HOST_RE.match(h) and h not in ADULT_TLDS:
            return None
    if len(h) > 253:
        return None
    return h


def parse_geosite(text):
    """MetaCubeX geosite yaml: '    - +.example.com' / '    - example.com'."""
    out, kw = set(), set()
    for line in text.splitlines():
        if line.lstrip().startswith("#"):
            continue
        m = GEOSITE_ENTRY.match(line)
        if not m:
            continue
        item = m.group(1).strip()
        if item.startswith("+."):
            out.add(item[2:])
        elif item.startswith("domain:"):
            out.add(item[7:].split("@")[0])
        elif item.startswith("full:"):
            out.add(item[5:].split("@")[0])
        elif item.startswith("keyword:"):
            kw.add(item[8:].split("@")[0])
        elif item.startswith("regexp:"):
            continue
        elif item.startswith("payload") or item in ("+.", "."):
            continue
        else:
            out.add(item.split("@")[0])
    return out, kw


def parse_hosts(text):
    """0.0.0.0 host / 127.0.0.1 host / ||host^ — comments and blanks skipped."""
    out = set()
    for line in text.splitlines():
        line = line.strip()
        if not line or line[0] in "#;":
            continue
        if line.startswith("||"):
            body = line[2:].split("^")[0]
        else:
            parts = line.split()
            if len(parts) < 2:
                continue
            ip, body = parts[0], parts[1]
            if ip in ("localhost", "broadcast", "local"):
                continue
        if body.startswith("0.0.0.0") or body.startswith("127.0.0.1"):
            continue
        out.add(body)
    return out


def parse_plain(text):
    out = set()
    for line in text.splitlines():
        line = line.strip()
        if not line or line[0] in "#;":
            continue
        out.add(line.split("#")[0].strip())
    return out


# ---------------------------------------------------------------- build

def crawl(domains, psl, stats, trusted=None, guard=None, popular=None):
    """validate, then collapse to the registrable domain ONLY when that domain
    is a confirmed adult site (trusted = curated set).

    Collapsing every host to its registrable domain is what quietly turns
    'some-nsfw-blog.free.fr' into a rule for all of free.fr, so any host living
    on a platform we have not confirmed as adult stays host-level.
    """
    kept = set()
    for raw in domains:
        h = norm_host(raw)
        if not h:
            stats["drop_invalid"] += 1
            continue
        if h in ADULT_TLDS:
            kept.add(h)
            continue
        if psl.is_public_suffix(h):
            stats["drop_public_suffix"] += 1
            continue
        reg = psl.registrable(h)
        if reg in ALLOW or any(reg.endswith("." + a) for a in ALLOW):
            stats["drop_allow"] += 1
            continue
        if reg in DENY or reg.startswith(DENY_PREFIX):
            stats["drop_deny"] += 1
            continue
        if RESERVED_LABELS.intersection(h.split(".")):
            stats["drop_reserved"] += 1
            continue
        if guard and reg in guard:
            stats["drop_popular"] += 1
            continue
        if (h != reg and popular and reg in popular
                and (trusted is None or reg not in trusted)):
            stats["drop_popular"] += 1      # adult subdomain on a popular site? no
            continue
        if reg != h and reg not in SHARED_HOSTS and (trusted is None or reg in trusted):
            kept.add(reg)        # whole site is adult -> one suffix rule covers it
        elif reg != h:
            kept.add(h)          # platform or unconfirmed -> keep the exact host
        else:
            kept.add(reg)
    return kept


def collapse_ancestors(domains):
    """if a.b.com and b.com are both present, keep only b.com."""
    ordered = sorted(domains, key=lambda d: (d.count("."), len(d)))
    kept = set()
    for d in ordered:
        labels = d.split(".")
        if any(".".join(labels[i:]) in kept for i in range(1, len(labels))):
            continue
        kept.add(d)
    return kept


def yaml_out(path, title, sources, domains, keywords):
    lines = [
        "# %s" % title,
        "# URL: https://raw.githubusercontent.com/ijmu/Tools/main/Egern/Rules/%s"
        % os.path.basename(path),
        "# Auto-generated by tools/porn-ruleset/build_porn.py — do not edit by hand.",
        "# Sources:",
    ]
    for label, meta in sources:
        lines.append("#   - %s  (%s entries, sha256 %s)" % (label, meta["count"], meta["sha"][:16]))
    lines += [
        "# Policy is set by the importing configuration (Egern.yaml -> policy: Porn).",
        "# Whitelist lives in the builder (ALLOW); shared platforms are kept host-level.",
        "no_resolve: true",
        "",
    ]
    if domains:
        lines.append("domain_suffix_set:")
        lines.extend("  - %s" % d for d in domains)
        lines.append("")
    if keywords:
        lines.append("domain_keyword_set:")
        lines.extend("  - %s" % k for k in sorted(keywords))
        lines.append("")
    body = "\n".join(lines) + "\n"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(body)
    return len(body)


# ---------------------------------------------------------------- discovery
#
# Two channels, both fed by the largest hand-curated adult index:
#   1. front page  — every reviewed entry carries a direct outbound link
#      (data-category marks a real entry, house/affiliate links lack it);
#   2. hall of fame — ~1.4k entries link out through the site's own affiliate
#      shortener (pdude.link/<slug>); one 301 hop resolves the real domain.
# Channel 2 is walked in week-seeded slices, so a weekly run covers the whole
# index in (total / slice) weeks without hammering anyone.

DISCOVERY_LINK = re.compile(r'href="(https?://[^"]+)"[^>]*data-category="([^"]*)"')
SHORTLINK = re.compile(r'data-external-link="(https://pdude\.link/[^"]+)"')
SKIP_HOSTS = {"google.com", "facebook.com", "twitter.com", "x.com", "instagram.com",
              "discord.gg", "t.me", "reddit.com", "youtube.com", "patreon.com",
              "onlyfans.com"}


class _GotRedirect(Exception):
    def __init__(self, url):
        super().__init__(url)
        self.url = url


class _StopRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise _GotRedirect(newurl)


_OPENER = urllib.request.build_opener(_StopRedirect)


def resolve_shortlink(url, timeout=25):
    """follow exactly one hop of an affiliate shortlink, return the host."""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        _OPENER.open(req, timeout=timeout).close()
    except _GotRedirect as g:
        return (urllib.parse.urlsplit(g.url).hostname or "").lower() or None
    except Exception:  # noqa: BLE001
        return None
    return None


def discover(known, psl, stats, deep=0):
    """return freshly found domains; channel 2 is used when deep > 0."""
    found = set()
    for page in DISCOVERY_PAGES:
        try:
            html = fetch(page, timeout=90).decode("utf-8", "ignore")
        except Exception as e:  # noqa: BLE001
            print("  discover: %s -> %s" % (page, e), file=sys.stderr)
            continue
        hits = 0
        for url, _cat in DISCOVERY_LINK.findall(html):
            host = (urllib.parse.urlsplit(url).hostname or "").lower()
            if host and host not in HOUSE_HOSTS:
                found.add(host)
                hits += 1
        print("  discover: front page -> %d curated links" % hits)

    if deep > 0:
        try:
            html = fetch(DISCOVERY_HALL, timeout=180).decode("utf-8", "ignore")
        except Exception as e:  # noqa: BLE001
            print("  discover: hall-of-fame -> %s" % e, file=sys.stderr)
        else:
            links = sorted(set(SHORTLINK.findall(html)))
            random.Random(datetime.date.today().isocalendar()[1]).shuffle(links)
            picked = links[:deep]
            resolved = 0
            with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
                for host in pool.map(resolve_shortlink, picked):
                    if host and host not in HOUSE_HOSTS:
                        found.add(host)
                        resolved += 1
            print("  discover: hall-of-fame -> %d links, %d resolved"
                  % (len(picked), resolved))

    fresh = set()
    for h in found:
        n = norm_host(h)
        if not n or n in known or n in ALLOW:
            continue
        if any(n.endswith("." + a) for a in ALLOW):
            continue
        if psl.is_public_suffix(n) and n not in ADULT_TLDS:
            continue
        reg = psl.registrable(n)
        if reg in SHARED_HOSTS and reg != n:
            reg = n
        if reg in known or reg in ALLOW or any(reg.endswith("." + a) for a in ALLOW):
            continue
        if reg in HOUSE_HOSTS or JUNK_RE.search(reg):
            continue
        fresh.add(reg)
    stats["discovered"] = len(fresh)
    return fresh


def load_curated():
    """手写精选清单：一行一个域名，# 后面是注释。"""
    if not os.path.exists(CURATED_FILE):
        return set()
    out = set()
    with open(CURATED_FILE, encoding="utf-8") as f:
        for line in f:
            d = norm_host(line.split("#")[0].strip())
            if d:
                out.add(d)
    return out


def brand_alternates(hand, full, ranks, min_token=5, per_brand=40):
    """同一品牌的其它域名：同词换 TLD（jable.one / jable.org）或百万榜里有流量的兄弟站。
    这就是所谓「总域名 + 其它域名」，不用手抄镜像。仿冒长串（含连字符）不进。"""
    tokens = {d.split(".")[0] for d in hand if len(d.split(".")[0]) >= min_token}
    per = {}
    out = set()
    for d in sorted(full):
        if d in hand:
            continue
        t = d.split(".")[0]
        if t not in tokens or "-" in d:
            continue
        if d.count(".") != 1 and d not in ranks:
            continue
        if per.get(t, 0) >= per_brand:
            continue
        per[t] = per.get(t, 0) + 1
        out.add(d)
    return out


def verify_yaml(path):
    """read the file back, make sure Egern will not choke on it."""
    domains, mode = [], None
    with open(path, encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            line = line.rstrip("\n")
            if not line.strip() or line.startswith("#"):
                continue
            if line in ("no_resolve: true", "domain_suffix_set:", "domain_keyword_set:"):
                mode = line
                continue
            if line.startswith("  - ") and mode == "domain_suffix_set:":
                d = line[4:]
                if not HOST_RE.match(d) and d not in ADULT_TLDS:
                    raise SystemExit("bad entry line %d in %s: %r" % (n, path, d))
                domains.append(d)
                continue
            raise SystemExit("unexpected line %d in %s: %r" % (n, path, line))
    if not domains:
        raise SystemExit("no domains written to %s" % path)
    if len(domains) != len(set(domains)):
        raise SystemExit("duplicate entries in %s" % path)
    return len(domains)


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--discover", action="store_true",
                    help="harvest the curated index front page for new domains")
    ap.add_argument("--deep", type=int, default=0, metavar="N",
                    help="also resolve N hall-of-fame shortlinks (implies --discover)")
    ap.add_argument("--audit", action="store_true",
                    help="cross-check the output against the Majestic top 300k")
    args = ap.parse_args()

    print("[1/6] sources")
    stats = dict(drop_invalid=0, drop_allow=0, drop_deny=0, drop_popular=0,
                 drop_reserved=0, drop_public_suffix=0, discovered=0)
    payloads = {}

    geo_text = fetch(GEOSITE).decode("utf-8", "ignore")
    payloads[GEOSITE] = geo_text
    geo_domains, geo_kw = parse_geosite(geo_text)
    print("  geosite category-porn : %d" % len(geo_domains))

    sb_text = fetch(STEVENBLACK).decode("utf-8", "ignore")
    payloads[STEVENBLACK] = sb_text
    sb_domains = parse_hosts(sb_text)
    print("  StevenBlack porn-only : %d" % len(sb_domains))

    guard, popular, ranks = set(), set(), {}
    try:
        import csv as _csv, io as _io
        maj = fetch(MAJESTIC, timeout=180).decode("utf-8", "ignore")
        limit = GUARD_POPULAR
        for row in _csv.DictReader(_io.StringIO(maj)):
            try:
                r = int(row["GlobalRank"])
            except (KeyError, ValueError):
                continue
            if r > limit:
                break
            d = row["Domain"].lower()
            ranks[d] = r
            if r <= GUARD_RANK:
                guard.add(d)
            popular.add(d)
        guard -= ADULT_MAJORS
        popular -= ADULT_MAJORS
        print("  majestic top %d      : %d domains" % (limit, len(ranks)))
    except Exception as e:  # noqa: BLE001
        print("  majestic guard skipped: %s" % e, file=sys.stderr)

    psl = PSL(fetch(PSL_URL).decode("utf-8", "ignore"))
    print("  public suffix list    : %d rules" % len(psl.rules))

    extra = set()
    if os.path.exists(EXTRA_FILE):
        extra = parse_plain(open(EXTRA_FILE, encoding="utf-8").read())
        print("  porn.extra.txt        : %d" % len(extra))

    print("[2/6] normalise")
    curated = (crawl(geo_domains, psl, stats, popular=popular - ADULT_MAJORS)
               | crawl(extra, psl, stats, popular=popular - ADULT_MAJORS))
    big = crawl(sb_domains, psl, stats, trusted=curated,
                guard=guard - curated, popular=popular - curated)
    print("  curated kept: %d   big kept: %d" % (len(curated), len(big)))

    if args.discover or args.deep:
        print("[3/6] discovery")
        fresh = discover(curated | big, psl, stats, deep=args.deep)
        if fresh:
            merged = collapse_ancestors(extra | fresh)
            with open(EXTRA_FILE, "w", encoding="utf-8") as f:
                f.write("# domains discovered by tools/porn-ruleset/build_porn.py\n")
                f.write("# review before trusting: delete anything that is not adult\n")
                f.writelines("%s\n" % d for d in sorted(merged))
            curated |= crawl(fresh, psl, stats, trusted=curated)
            print("  new: %d (written to porn.extra.txt)" % len(fresh))
    else:
        print("[3/6] discovery (skipped)")

    print("[4/6] merge + collapse")
    curated = collapse_ancestors(curated)
    full = collapse_ancestors(curated | big)
    hand = load_curated()
    picked = collapse_ancestors(hand | brand_alternates(hand, full, ranks))
    print("  curated %d (hand %d + alternates %d)   full %d"
          % (len(picked), len(hand), len(picked) - len(hand), len(full)))

    srcs = [
        ("MetaCubeX geosite category-porn", {"count": len(geo_domains),
                                             "sha": hashlib.sha256(geo_text.encode()).hexdigest()}),
        ("StevenBlack hosts porn-only", {"count": len(sb_domains),
                                         "sha": hashlib.sha256(sb_text.encode()).hexdigest()}),
        ("porn.extra.txt (discovery)", {"count": len(extra),
                                        "sha": hashlib.sha256(str(sorted(extra)).encode()).hexdigest()}),
    ]

    print("[5/6] write")
    size_main = yaml_out(OUT_MAIN, "Egern external rule set | Porn | curated", srcs,
                         sorted(picked), geo_kw - {""})
    print("  %s  (%d entries, %.1f KiB)" % (OUT_MAIN, len(picked), size_main / 1024))
    size_full = yaml_out(OUT_FULL, "Egern external rule set | Porn | full", srcs,
                         sorted(full), geo_kw - {""})
    print("  %s  (%d entries, %.1f KiB)" % (OUT_FULL, len(full), size_full / 1024))

    if args.audit and ranks:
        hits = sorted((r, d) for d, r in ranks.items() if d in full)
        hot = [d for r, d in hits if r <= GUARD_RANK]
        print("[audit] overlap with majestic: %d, under rank %d: %d"
              % (len(hits), GUARD_RANK, len(hot)))
        for r, d in hits[:40]:
            print("  %7d  %s%s" % (r, d, "" if r > GUARD_RANK else "   <- check"))
        if ranks:
            with open(os.path.join(os.environ.get("TMPDIR", "/tmp"), "porn-audit.txt"), "w") as f:
                f.write("majestic overlap: %d (under %d: %d)\n" % (len(hits), GUARD_RANK, len(hot)))
                f.writelines("%d\t%s\n" % (r, d) for r, d in hits)

    print("[6/6] verify")
    print("  porn.yaml      -> %d ok" % verify_yaml(OUT_MAIN))
    print("  porn-full.yaml -> %d ok" % verify_yaml(OUT_FULL))
    print(json.dumps(stats, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
