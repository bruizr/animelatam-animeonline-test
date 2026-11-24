import asyncio
import time

import httpx

KITSU_API = "https://kitsu.io/api/edge"
_TITLE_CACHE: dict[int, tuple[float, list[str]]] = {}
_TITLE_TTL = 6 * 60 * 60


def parse_kitsu_video_id(value: str):
    """Parse AIOMetadata's kitsu:{anime_id}:{episode_number} episode IDs."""
    parts = value.split(":")
    if len(parts) != 3 or parts[0].lower() != "kitsu":
        return None
    if not parts[1].isdigit() or not parts[2].isdigit():
        return None
    anime_id, episode = int(parts[1]), int(parts[2])
    if anime_id <= 0 or episode <= 0:
        return None
    return anime_id, episode


async def get_anime_titles(anime_id: int) -> list[str]:
    cached = _TITLE_CACHE.get(anime_id)
    if cached and cached[0] > time.monotonic():
        return cached[1][:]

    url = f"{KITSU_API}/anime/{anime_id}"
    headers = {"Accept": "application/vnd.api+json", "User-Agent": "AnimeLatam/0.2"}
    async with httpx.AsyncClient(timeout=8, follow_redirects=True, headers=headers) as client:
        response = await client.get(url)
        response.raise_for_status()
        payload = response.json()

    attrs = payload.get("data", {}).get("attributes", {})
    titles = attrs.get("titles") or {}
    values = [attrs.get("canonicalTitle"), *titles.values()]
    result = list(dict.fromkeys(v.strip() for v in values if isinstance(v, str) and v.strip()))
    if not result:
        raise ValueError(f"Kitsu anime {anime_id} did not include a title")
    _TITLE_CACHE[anime_id] = (time.monotonic() + _TITLE_TTL, result)
    return result


async def get_anime_title(anime_id: int) -> str:
    """Backward-compatible canonical title helper."""
    titles = await get_anime_titles(anime_id)
    return titles[0]
