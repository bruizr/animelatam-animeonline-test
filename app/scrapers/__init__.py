import asyncio
import logging
import time

from app.scrapers import animeav1, monoschinos

logger = logging.getLogger("animelatam.scrapers")
SCRAPERS = (("MonosChinos", monoschinos.scrape), ("AnimeAV1", animeav1.scrape))
_RESULT_CACHE: dict[tuple[tuple[str, ...], int], tuple[float, list[dict]]] = {}
_CACHE_TTL = 10 * 60
_SCRAPER_TIMEOUT = 10


async def scrape_all(titles: list[str], episode: int):
    titles = [title.strip() for title in titles if isinstance(title, str) and title.strip()]
    key = (tuple(titles), episode)
    cached = _RESULT_CACHE.get(key)
    if cached and cached[0] > time.monotonic():
        return [dict(stream) for stream in cached[1]]
    if not titles:
        return []

    async def run(name, scraper):
        started = time.monotonic()
        try:
            streams = await asyncio.wait_for(scraper(titles, episode), timeout=_SCRAPER_TIMEOUT)
            logger.info("%s completed streams=%d elapsed_ms=%d", name, len(streams), int((time.monotonic() - started) * 1000))
            return streams
        except Exception as exc:
            logger.warning("%s failed error=%s elapsed_ms=%d", name, type(exc).__name__, int((time.monotonic() - started) * 1000))
            return []

    batches = await asyncio.gather(*(run(name, scraper) for name, scraper in SCRAPERS))
    unique = {}
    for streams in batches:
        for stream in streams:
            url = stream.get("url")
            if isinstance(url, str) and url.startswith(("https://", "http://")):
                unique.setdefault(url.split("#", 1)[0], stream)
    result = list(unique.values())
    _RESULT_CACHE[key] = (time.monotonic() + _CACHE_TTL, result)
    return [dict(stream) for stream in result]


async def diagnose_scrapers():
    async def check(name, scraper):
        started = time.monotonic()
        try:
            # A real title exercises search, episode matching, and player extraction.
            streams = await asyncio.wait_for(scraper(["One Piece"], 1), timeout=_SCRAPER_TIMEOUT)
            return {"name": name, "status": "ok" if streams else "no_verified_latino_stream", "streams": len(streams), "elapsedMs": int((time.monotonic() - started) * 1000)}
        except Exception as exc:
            logger.warning("%s diagnostic failed error=%s", name, type(exc).__name__)
            return {"name": name, "status": "error", "error": type(exc).__name__}
    return await asyncio.gather(*(check(name, scraper) for name, scraper in SCRAPERS))
