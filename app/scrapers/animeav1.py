from urllib.parse import quote_plus
from bs4 import BeautifulSoup
from app.scrapers.common import get_html, normalize, extract_episode_link, find_video_sources, is_latino

BASE = "https://animeav1.com"

async def scrape(titles: list[str], episode: int):
    search_urls = list(dict.fromkeys(
        url
        for title in titles[:4]
        for url in (f"{BASE}/?s={quote_plus(title)}", f"{BASE}/buscar/{quote_plus(title)}/")
    ))
    series_links = []
    for search_url in search_urls:
        try:
            final_url, html = await get_html(search_url)
            soup = BeautifulSoup(html, "html.parser")
            title_tokens = {token for title in titles for token in normalize(title).split() if len(token) > 3}
            for a in soup.select("a[href]"):
                text = normalize(a.get_text(" ", strip=True))
                href = a.get("href", "")
                if (href.startswith("/") or href.startswith(BASE)) and text and any(token in text for token in title_tokens):
                    series_links.append(href if href.startswith("http") else BASE + href)
        except Exception:
            continue
    for series_url in dict.fromkeys(series_links):
        try:
            _, series_html = await get_html(series_url)
            series_soup = BeautifulSoup(series_html, "html.parser")
            match = extract_episode_link(series_soup, series_url, titles, episode)
            if not match:
                continue
            episode_url, label = match
            sources = await find_video_sources(episode_url, "AnimeAV1")
            explicit = [s for s in sources if is_latino(s.get("name", ""))]
            if explicit:
                return explicit
        except Exception:
            continue
    return []
