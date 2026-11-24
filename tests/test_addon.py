import asyncio
import unittest
from unittest.mock import AsyncMock, patch

from bs4 import BeautifulSoup

from app.kitsu import parse_kitsu_video_id
from app.main import manifest
from app.scrapers.common import episode_number, extract_episode_link, is_latino, is_spanish_subtitle_only, title_match_score
from app.scrapers import scrape_all


class ProtocolTests(unittest.TestCase):
    def test_kitsu_episode_id(self):
        self.assertEqual(parse_kitsu_video_id("kitsu:12:3"), (12, 3))
        for invalid in ("kitsu:0:1", "kitsu:1:0", "kitsu:one:2", "kitsu:1:2:3", "imdb:1:1"):
            self.assertIsNone(parse_kitsu_video_id(invalid))

    def test_manifest_has_only_stream_resource(self):
        value = manifest()
        self.assertEqual(value["resources"], ["stream"])
        self.assertEqual(value["catalogs"], [])
        self.assertEqual(value["idPrefixes"], ["kitsu:"])
        self.assertEqual(value["version"], "0.2.0")


class ScraperRuleTests(unittest.TestCase):
    def test_audio_language_is_explicit(self):
        self.assertTrue(is_latino("Audio Latino"))
        self.assertTrue(is_latino("Doblaje Latino"))
        self.assertFalse(is_latino("Sub Español Latino"))
        self.assertFalse(is_latino("Español"))
        self.assertTrue(is_spanish_subtitle_only("Sub Español"))

    def test_episode_detection_and_link(self):
        self.assertEqual(episode_number("Episodio 12"), 12)
        self.assertEqual(episode_number("https://example.test/serie-episode-12"), 12)
        self.assertIsNone(episode_number("temporada 12"))
        soup = BeautifulSoup('<a href="/serie-episode-3">Capítulo 3</a>', "html.parser")
        self.assertEqual(extract_episode_link(soup, "https://example.test/", ["Serie"], 3)[0], "https://example.test/serie-episode-3")
        self.assertGreater(title_match_score("Ver One Piece", "/media/one-piece", ["One Piece"]), title_match_score("One Piece Film Gold", "/media/one-piece-film-gold", ["One Piece"]))


class ScrapeOrchestrationTests(unittest.TestCase):
    def test_parallel_results_are_deduplicated_and_cached(self):
        async def scenario():
            stream = {"name": "Player", "url": "https://player.example/video"}
            first = AsyncMock(return_value=[stream])
            second = AsyncMock(return_value=[dict(stream)])
            with patch("app.scrapers.SCRAPERS", (("first", first), ("second", second))):
                result = await scrape_all(["Anime", "Anime alt"], 2)
                self.assertEqual(len(result), 1)
                self.assertEqual(result[0]["url"], stream["url"])
                await scrape_all(["Anime", "Anime alt"], 2)
                first.assert_awaited_once()
                second.assert_awaited_once()
        asyncio.run(scenario())


if __name__ == "__main__":
    unittest.main()
