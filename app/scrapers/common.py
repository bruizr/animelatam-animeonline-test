import re
import unicodedata
from urllib.parse import urljoin, urlsplit

import httpx
from bs4 import BeautifulSoup

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
    "Accept-Language": "es-419,es;q=0.9,en;q=0.6",
}
TIMEOUT = 8


async def get_html(url: str):
    async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=True, headers=HEADERS) as client:
        response = await client.get(url)
        response.raise_for_status()
        return str(response.url), response.text


def normalize(value: str) -> str:
    value = unicodedata.normalize("NFKD", value or "")
    value = "".join(char for char in value if not unicodedata.combining(char)).lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", value).split())


def episode_number(text: str):
    text = normalize(text)
    patterns = (
        r"\b(?:episodio|episode|capitulo|ep)\s*[-#:]?\s*(\d{1,4})\b",
        r"(?:^|[/_-])(?:episode[-_]?)?(\d{1,4})(?:\.(?:html?|php))?(?:$|[/?#])",
    )
    for pattern in patterns:
        match = re.search(pattern, text, re.I)
        if match:
            return int(match.group(1))
    return None


def is_latino(label: str) -> bool:
    text = normalize(label)
    # Require a positive audio/dub label; a Spanish subtitle tag is insufficient.
    return bool(re.search(r"\b(?:audio|doblaje|doblado|doblada)\b", text) and re.search(r"\blatino\b", text))


def is_spanish_subtitle_only(label: str) -> bool:
    text = normalize(label)
    return bool(re.search(r"\b(?:sub|subtitulado|subtitulos)\b", text) and not is_latino(text))


def extract_episode_link(soup: BeautifulSoup, base_url: str, titles: list[str], episode: int):
    title_tokens = [
        token
        for title in titles
        for token in normalize(title).split()
        if len(token) > 3
    ]
    candidates = []
    for anchor in soup.select("a[href]"):
        text = anchor.get_text(" ", strip=True)
        href = urljoin(base_url, anchor.get("href", ""))
        combined = f"{text} {href}"
        if episode_number(combined) != episode:
            continue
        norm = normalize(combined)
        score = sum(1 for token in set(title_tokens) if token in norm)
        if text:
            score += 1
        candidates.append((score, href, text))
    if not candidates:
        return None
    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return candidates[0][1], candidates[0][2]


def _node_label(node) -> str:
    labels = [node.get("title", ""), node.get("aria-label", ""), node.get("alt", "")]
    classes = node.get("class", [])
    labels.extend(classes if isinstance(classes, list) else [classes])
    for parent in list(node.parents)[:3]:
        if getattr(parent, "name", None) in {"div", "li", "figure", "section"}:
            labels.append(parent.get_text(" ", strip=True)[:180])
            for attr in ("data-audio", "data-lang", "data-language", "title"):
                labels.append(parent.get(attr, ""))
    return " ".join(str(label) for label in labels if label)


async def find_video_sources(page_url: str, source_name: str):
    final_url, html = await get_html(page_url)
    soup = BeautifulSoup(html, "html.parser")
    found = []
    for node in soup.select("iframe[src], video[src], video source[src]"):
        raw_url = node.get("src", "").strip()
        url = urljoin(final_url, raw_url)
        parsed = urlsplit(url)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            continue
        label = _node_label(node)
        if is_spanish_subtitle_only(label) or not is_latino(label):
            continue
        found.append({
            "name": f"{source_name} · Audio latino",
            "url": url,
            "behaviorHints": {"notWebReady": True},
        })
    return list({item["url"]: item for item in found}.values())
