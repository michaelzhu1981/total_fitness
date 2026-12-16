"""Render attribution for public material without reading any account data."""
from html import escape
from urllib.parse import urlsplit

from catalog import PROVIDER, SOURCE_DIR

PAGE = (SOURCE_DIR / "notices.html").read_text()
LICENSES = {
    1: ("CC BY-SA 3.0", "licenses/by-sa/3.0/"),
    2: ("CC BY-SA 4.0", "licenses/by-sa/4.0/"),
    3: ("CC0", "publicdomain/zero/1.0/"),
    4: ("CC BY 4.0", "licenses/by/4.0/"),
}


def link(url, label):
    if urlsplit(url).scheme not in ("https", "http"):
        return escape(label)
    return f'<a href="{escape(url)}" rel="noreferrer">{escape(label)}</a>'


def attribution(credit):
    label, path = LICENSES.get(credit["terms"], ("原始许可", None))
    url = "https://creativecommons.org/" + path if path else PROVIDER["official"] + "/api/v2/license/"
    return escape(credit["by"]) + " · " + link(url, label)


def page(item=None):
    if not item:
        return PAGE.encode()
    provider = PROVIDER["official"] if item["officialId"] else PROVIDER["localBrowser"]
    source = f"{provider}/api/v2/exerciseinfo/{item['officialId'] or item['localId']}/"
    rows = [link(source, "动作原文") + " · " + attribution(item["credit"])]
    if item.get("zhCredit"):
        rows.append("中文说明 · " + attribution(item["zhCredit"]))
    for i, image in enumerate(item["images"], 1):
        rows.append(link(image["url"], f"图解 {i}") + " · " + attribution(image))
    if item.get("source"):
        rows.append(link(item["source"], "视频原片") + " · " + escape(item["author"]) +
                    " · " + link(item["licenseUrl"], item["license"]))
        if item.get("dvids"):
            start, end = item["segment"]
            rows.append(link(item["dvids"], "DVIDS 发布页与版权标记") +
                        f" · 选段 {start:g}–{end:g} 秒")
    name = escape(item["name"]) + " · " + escape(item["en"])
    section = f'<section class="card"><h2>{name}</h2><p>' + "</p><p>".join(rows) + "</p></section>"
    return PAGE.replace("<!-- item -->", section).encode()
