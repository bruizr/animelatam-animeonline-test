import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.kitsu import parse_kitsu_video_id, get_anime_titles
from app.scrapers import diagnose_scrapers, scrape_all

APP_ID = "com.animelatam.stremio"
VERSION = "0.2.0"
logger = logging.getLogger("animelatam")

app = FastAPI(title="AnimeLatam Stremio Addon", docs_url=None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "OPTIONS"], allow_headers=["*"])

@app.get("/")
def root():
    return {"addon": "AnimeLatam", "status": "online", "version": VERSION}

@app.get("/manifest.json")
def manifest():
    return {
        "id": APP_ID,
        "version": VERSION,
        "name": "AnimeLatam",
        "description": "Fuentes de reproducción de anime en español latino. Addon complementario para AIOMetadata.",
        "resources": ["stream"],
        "types": ["series"],
        "idPrefixes": ["kitsu:"],
        "catalogs": [],
        "behaviorHints": {"adult": False, "p2p": False}
    }

@app.get("/stream/{media_type}/{video_id:path}.json")
async def stream(media_type: str, video_id: str, request: Request):
    if media_type != "series":
        return {"streams": []}
    parsed = parse_kitsu_video_id(video_id)
    if not parsed:
        return {"streams": []}
    anime_id, episode = parsed
    try:
        titles = await get_anime_titles(anime_id)
        streams = await scrape_all(titles, episode)
        return {"streams": streams}
    except Exception as exc:
        # Stremio expects a valid response even when a source is temporarily unavailable.
        logger.exception("stream lookup failed anime_id=%s episode=%s error=%s", anime_id, episode, type(exc).__name__)
        return {"streams": []}

@app.get("/health/scrapers")
async def scrapers_health():
    return {"scrapers": await diagnose_scrapers()}

@app.get("/health")
def health():
    return {"ok": True, "version": VERSION}
