from urllib.parse import quote_plus
from bs4 import BeautifulSoup
from app.scrapers.common import get_html, normalize, title_match_score, extract_episode_link, find_video_sources, is_latino

BASE = "https://monoschinos.st"

async def scrape(titles: list[str], episode: int):
    search_url = f"{BASE}/buscar?q={quote_plus(titles[0])}"
    final_url, html = await get_html(search_url)
    soup = BeautifulSoup(html, "html.parser")
    matches = []
    for a in soup.select("a[href]"):
        text = a.get_text(" ", strip=True)
        href = a.get("href", "")
        score = title_match_score(text, href, titles)
        if score and (href.startswith("/") or href.startswith(BASE)):
            matches.append((score, href if href.startswith("http") else BASE + href))
    matches.sort(reverse=True)
    for series_url in dict.fromkeys(url for _, url in matches[:3]):
        try:
            _, series_html = await get_html(series_url)
            series_soup = BeautifulSoup(series_html, "html.parser")
            match = extract_episode_link(series_soup, series_url, titles, episode)
            if not match:
                continue
            episode_url, label = match
            # Site pages may be subbed; return only sources explicitly marked Latin Spanish.
            sources = await find_video_sources(episode_url, "MonosChinos")
            explicit = [s for s in sources if is_latino(s.get("name", ""))]
            if explicit:
                return explicit
        except Exception:
            continue
    return []
