const test = require("node:test");
const assert = require("node:assert/strict");
const parser = require("../lib/streamParsing.js");

test("normalizes known player hosts", () => {
  assert.equal(parser.getServerTitle("www.filemoon.sx"), "Filemoon");
  assert.equal(parser.getServerTitle("uqload.co"), "Uqload");
  assert.equal(parser.getServerTitle("streamwish.to"), "Streamwish");
  assert.equal(parser.getServerTitle("hls.example.com"), "HLS");
});

test("returns only explicitly tagged Latin Spanish sources", async () => {
  const input = {
    data: {
      title: "Anime de prueba",
      number: 1,
      servers: [
        { name: "HLS", embed: "https://hls.example.com/play/episode-1", dub: true, dubLang: "lat" },
        { name: "HLS", embed: "https://hls.example.com/play/episode-2", dub: true, dubLang: "esp" },
        { name: "HLS", embed: "https://hls.example.com/play/episode-3", dub: false }
      ]
    }
  };
  const streams = await parser.GetStreamLinks("Test", "test", input, true);
  assert.equal(streams.length, 1);
  assert.match(streams[0].url, /m3u8/);
  assert.match(streams[0].name, /🇲🇽DUB/);
  assert.equal(input.data.servers.length, 3, "input source array must not be mutated");
});

test("rejects malformed scraper payloads", async () => {
  await assert.rejects(parser.GetStreamLinks("Test", "test", { data: { servers: null } }), /servers must be an array/);
});
