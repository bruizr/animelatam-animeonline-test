const crypto = require('node:crypto');
const cheerio = require("cheerio");
const unpacker = require("unpacker");

const SERVER_ALIASES = [
  [/^(?:www\.)?uqload(?:\..*)?$/i, "Uqload"],
  [/^(?:www\.)?dood(?:stream)?(?:\..*)?$/i, "Doodstream"],
  [/^(?:www\.)?yourupload(?:\..*)?$/i, "YourUpload"],
  [/^(?:www\.)?mp4upload(?:\..*)?$/i, "MP4Upload"],
  [/^(?:www\.)?mp4u(?:\..*)?$/i, "MP4U"],
  [/^(?:www\.)?filemoon(?:\..*)?$/i, "Filemoon"],
  [/^(?:www\.)?bysesukior(?:\..*)?$/i, "Filemoon"],
  [/^(?:www\.)?vidhide(?:\..*)?$/i, "Vidhide"],
  [/^(?:www\.)?movearnpre(?:\..*)?$/i, "Vidhide"],
  [/^(?:www\.)?voe(?:\..*)?$/i, "Voe"],
  [/^(?:www\.)?susanexpectcare(?:\..*)?$/i, "Voe"],
  [/^(?:www\.)?hqq(?:\..*)?$/i, "Hqq"],
  [/^(?:www\.)?streamwish(?:\..*)?$/i, "Streamwish"],
  [/^(?:www\.)?dhcplay(?:\..*)?$/i, "Streamwish"],
  [/^(?:www\.)?sw(?:\..*)?$/i, "SW"],
  [/^(?:www\.)?pdrain(?:\..*)?$/i, "PDrain"],
  [/^(?:www\.)?mixdrop(?:\..*)?$/i, "Mixdrop"],
  [/^(?:www\.)?hls(?:\..*)?$/i, "HLS"],
  [/^(?:www\.)?ok(?:\..*)?$/i, "Okru"],
  [/^(?:www\.)?streamtape(?:\..*)?$/i, "Streamtape"],
  [/^(?:www\.)?stape(?:\..*)?$/i, "Stape"],
  [/^(?:www\.)?rpmvip(?:\..*)?$/i, "RPMshare"],
  [/^(?:www\.)?luluvdo(?:\..*)?$/i, "Lulustream"],
  [/^(?:www\.)?listeamed(?:\..*)?$/i, "Vidguard"],
];

exports.getServerTitle = function (serverDomain) {
  const host = String(serverDomain || "").toLowerCase().replace(/^https?:\/\//, "").split(/[/:?#]/)[0].replace(/^www\./, "");
  const alias = SERVER_ALIASES.find(([pattern]) => pattern.test(host));
  if (alias) return alias[1];
  const stem = host.split(".")[0] || "Unknown";
  return stem.charAt(0).toUpperCase() + stem.slice(1);
};

const INTERNAL_EXTRACTORS = new Set([
  "YourUpload", "MP4Upload", "Uqload", "Stape", "Streamtape",
  "Voe", "Vidhide", "Hqq", "Filemoon", "Okru", "Streamwish", "SW",
  "PDrain", "Mixdrop", "HLS"
]);

exports.GetStreamLinks = async function (serviceName, serviceSlug, streamArray, onlyInternal = true) {
  const servers = streamArray?.data?.servers;
  if (!Array.isArray(servers)) throw Error("Invalid response: data.servers must be an array");

  // Do not mutate the scraper's response: keep only explicitly tagged Latin-American Spanish sources.
  const latinServers = servers.filter((source) =>
    source && source.dub === true && String(source.dubLang).toLowerCase() === "lat"
  );
  const epNumber = streamArray.data.number;
  const hasNumber = epNumber !== undefined && epNumber !== null && epNumber !== "" && !Number.isNaN(Number(epNumber));
  const epName = hasNumber ? `${streamArray.data.title || serviceName} Ep. ${epNumber}` : (streamArray.data.title || serviceName);

  const externalStreams = latinServers.filter((source) => /^https?:\/\//i.test(source.embed || "")).map((source) => ({
    externalUrl: source.embed,
    name: `${serviceName}\n${source.name}⇗\n(external)\n🗣️🎙️(🇲🇽DUB)`,
    description: `${epName}\n⚙️ (opens ${source.name} in your browser)\n🔗 ${source.embed}\n🗣️🎙️(🇲🇽DUB)`,
    behaviorHints: { bingeGroup: `${serviceSlug}|${source.name}|ext` }
  }));

  const promises = latinServers
    .filter((source) => INTERNAL_EXTRACTORS.has(source.name) && (source.embed || source.download))
    .map(async (source) => {
      const embed = source.embed || source.download;
      let realURL, headers;
      try {
        switch (source.name) {
          case "YourUpload":
            realURL = await GetYourUploadLink(embed);
            headers = { Referer: "https://yourupload.com" };
            break;
          case "MP4Upload":
            realURL = /\.mp4(?:$|\?)/i.test(embed) ? embed : await GetMP4UploadLink(embed);
            headers = { Referer: "https://a1.mp4upload.com" };
            break;
          case "Stape":
          case "Streamtape":
            realURL = await GetStreamTapeLink(embed);
            break;
          case "Voe":
            realURL = await GetVoeLink(embed);
            headers = { Referer: new URL(embed).origin };
            break;
          case "Vidhide":
            realURL = await GetVidhideLink(embed);
            headers = { Referer: new URL(embed).origin };
            break;
          case "Hqq":
            realURL = await GetHqqLink(embed);
            headers = { Referer: new URL(embed).origin };
            break;
          case "Filemoon": {
            const result = await GetFilemoonLink(embed);
            realURL = result.stream_url;
            headers = { Referer: result.referer };
            break;
          }
          case "Okru":
            if (!/\.ru\//i.test(embed)) throw Error("Unsupported Okru embed URL");
            realURL = await GetOkruLink(embed);
            headers = { Referer: embed };
            break;
          case "Streamwish":
          case "SW":
            realURL = await GetStreamwishLink(embed);
            headers = { Referer: new URL(embed).origin };
            break;
          case "PDrain":
            realURL = await GetPDrainLink(embed);
            headers = { Referer: new URL(embed).origin };
            break;
          case "Mixdrop":
            realURL = await GetMixdropLink(embed);
            headers = { Host: new URL(realURL).host, Origin: "https://miixdrop.top", Referer: "https://miixdrop.top/" };
            break;
          case "HLS":
            realURL = await GetHLSLink(embed);
            headers = { Referer: new URL(embed).origin };
            break;
          case "Uqload":
            realURL = await GetUqloadLink(embed);
            headers = { Referer: new URL(embed).origin + "/" };
            break;
          default:
            throw Error("Unsupported extractor");
        }
        const parsed = new URL(realURL);
        if (!["http:", "https:"].includes(parsed.protocol)) throw Error("Invalid stream protocol");
        return FormatStream(parsed.href, source, epName, serviceName, serviceSlug, headers);
      } catch (err) {
        console.error(`Failed extracting ${source.name} link:`, err.message || err);
        return undefined;
      }
    });

  const results = await Promise.allSettled(promises);
  const internalStreams = results.filter((result) => result.status === "fulfilled" && result.value).map((result) => result.value);
  return onlyInternal ? internalStreams : internalStreams.concat(externalStreams);
};

function FormatStream(realURL, source, epName, serviceName, serviceSlug, headers = undefined) {
  if (headers !== undefined && !headers["User-Agent"]) headers["User-Agent"] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36"
  return {
    url: realURL,
    name: serviceName + "\n" + source.name + ((source.dub) ? `\n🗣️🎙️(${(source.dubLang === "lat") ? "🇲🇽" : "🇪🇸"}DUB)` : ""),
    description: epName + "\n⚙️ " + source.name + "\n🔗 " + realURL + ((source.dub) ? `\n🗣️🎙️(${(source.dubLang === "lat") ? "🇲🇽" : "🇪🇸"}DUB)` : `\n🇯🇵${(source.dubLang === "lat") ? "🇲🇽" : "🇪🇸"}`),
    behaviorHints: {
      bingeGroup: serviceSlug + "|" + source.name,
      //filename: realURL,
      notWebReady: true,
      proxyHeaders: {
        request: headers
      }
    }
  }
}

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "*/*",
};

const HTML_HEADERS = {
  "User-Agent": DEFAULT_HEADERS["User-Agent"],
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
};

function fetchPromise(url, headers = undefined) {
  return fetch(url, headers).then((resp) => {
    if ((!resp.ok) || resp.status !== 200) throw Error(`HTTP error! Status: ${resp.status}`)
    if (resp === undefined) throw Error(`Undefined response!`)
    return resp.text()
  })
}
//Adapted from https://github.com/FxxMorgan/anime1v-api
function normalizeExtractedUrl(value) {
  if (!value || typeof value !== "string") {
    return null;
  }

  return value
    .replace(/\\u0026/g, "&")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&")
    .replace(/%3A/gi, ":")
    .replace(/%2F/gi, "/")
    .replace(/%3F/gi, "?")
    .replace(/%3D/gi, "=")
    .trim();
}
//Adapted from https://github.com/FxxMorgan/anime1v-api
function findFirstUrl(payload, patterns) {
  if (!payload || typeof payload !== "string") {
    return null;
  }

  for (const pattern of patterns) {
    try {
      const match = payload.match(pattern);
      if (match && match[1]) {
        const candidate = normalizeExtractedUrl(match[1]);
        if (candidate) {
          return candidate;
        }
      }
    } catch (_e) {
      // Skip invalid patterns silently
    }
  }
  return null;
}
//Adapted from https://github.com/FxxMorgan/anime1v-api
function isLikelyVideoUrl(url) {
  if (!url || typeof url !== "string") {
    return false;
  }

  const lower = url.toLowerCase();
  const excludePatterns = [
    "cloudflareinsights",
    "google-analytics",
    "googletagmanager",
    "facebook.net",
    "beacon.min.js",
    ".js?",
    "analytics",
    "pixel",
    "bigbuckbunny",
    "test-videos",
    "sample-video",
    "placeholder",
  ];

  for (const pattern of excludePatterns) {
    if (lower.includes(pattern)) {
      return false;
    }
  }

  // Accept .mp4, .m3u8 (HLS), or direct video URLs
  return /\.(mp4|m3u8)$/i.test(url) || lower.includes("video") || lower.includes("stream") || lower.includes(".mp4") || lower.includes(".m3u8");
}

//Adapted from https://github.com/ChristopherProject/Streamtape-Video-Downloader
function GetStreamTapeLink(url) {
  const reqURL = url.replace("/e/", "/v/")
  return fetchPromise(reqURL).then((data) => {
    const matches = /document\.getElementById\('norobotlink'\)\.innerHTML = (.+?);/g.exec(data)
    if (matches?.[1]) {
      const tokenMatches = /token=([^&']+)/g.exec(matches[1])
      if (tokenMatches[1]) {
        const STPattern = /id\s*=\s*"ideoooolink"/g
        const tagMatch = STPattern.exec(data)
        if (!tagMatch) throw Error("Streamtape video element not found")
        const tagEnd = data.indexOf(">", tagMatch.index) + 1
        const streamtape = data.substring(tagEnd, data.indexOf("<", tagEnd))
        return `https:/${streamtape}&token=${tokenMatches[1]}&dl=1s`
      } else console.log("No token")
    } else console.log("No norobotlink")
  })
}

function GetYourUploadLink(url) {
  return fetchPromise(url).then((data) => {
    const metaMatch = /property\s*=\s*"og:video"/g.exec(data)
    if (metaMatch[0]) {
      const vidMatch = /content\s*=\s*"(\S+)"/g.exec(data.substring(metaMatch.index))
      if (vidMatch[1] && vidMatch[1] !== "/embed/novideo.mp4") {
        return vidMatch[1]
      } else return Promise.reject("No video link")
    } else return Promise.reject("No video link")
  })
}

function GetHLSLink(url) {
  if (url.includes("/play/") || url.includes("/m3u8/")) {
    return Promise.resolve(url.replace("/play/", "/m3u8/"))
  } else { return Promise.reject("No video link") }
}

function GetPDrainLink(url) {
  const metaMatch = /(.+?:\/\/.+?)\/.+?\/(.+?)(?:\?embed)?$/g.exec(url)
  if (metaMatch && metaMatch[0]) {
    return Promise.resolve(`${metaMatch[1]}/api/file/${metaMatch[2]}`)
  } else { return Promise.reject("No video link") }
}

function GetMP4UploadLink(url) {
  return fetchPromise(url).then((data) => {
    const metaMatch = /<script(?:.|\n)+?src:(?:.|\n)*?"(.+?\.mp4)"/g.exec(data)
    if (metaMatch && metaMatch[0]) {
      return metaMatch[1]
    } else { return Promise.reject("No video link") }
  })
}
// Translated from https://github.com/mhdzumair/mediaflow-proxy/blob/main/mediaflow_proxy/extractors/okru.py
function GetOkruLink(url) {
  return fetchPromise(url).then((data) => {
    const $ = cheerio.load(data);
    const data_opts = JSON.parse($('div[data-module="OKVideo"]').data("options"))
    const metadata = JSON.parse(data_opts.flashvars.metadata)
    const link = metadata.hlsMasterPlaylistUrl || metadata.rtmpUrl || metadata.hlsManifestUrl || metadata.ondemandHls
    return isLikelyVideoUrl(link) ? link : Promise.reject("No video link")
  })
}
//Translated from https://github.com/mhdzumair/mediaflow-proxy/blob/main/mediaflow_proxy/extractors/mixdrop.py
function GetMixdropLink(url) {
  if (url.includes("club")) url = url.replace("club", "ps").split("/2")[0]
  const headers = { "accept-language": "en,en-US;q=0.9,es-ES;q=0.8,es;q=0.7,fr;q=0.6,no;q=0.5" }
  return fetchPromise(url, { headers }).then((data) => {
    const $ = cheerio.load(data);
    $("script").each((_, scr) => {
      if (unpacker.detect($(scr).text())) {
        try {
          const up = unpacker.unpack($(scr).text())
          const m3u8Match2 = /https:\/\/[^"\']+?\.m3u8[^"\']*/i.exec(up)
          if (m3u8Match2 && m3u8Match2[0]) finalURL = m3u8Match2[0]
        } catch (err) { } //if unpack throws, go to next script
      }
    })
    let extracted_url
    $("script").each((_, scr) => {
      const evalTXTIdx = $(scr).text().indexOf("eval(")
      if (evalTXTIdx !== -1) {
        let evalTXT = $(scr).text().slice(evalTXTIdx)
        if (unpacker.detect(evalTXT)) {
          try {
            evalTXT = unpacker.unpack(evalTXT)
            const metaMatch = /MDCore.wurl\s?=\s?"(.+?)"/g.exec(evalTXT)
            if (metaMatch && metaMatch[1]) {
              extracted_url = metaMatch[1]
              if (extracted_url.startsWith("//")) extracted_url = "https:" + extracted_url
              if (!extracted_url.includes("http")) extracted_url = new URL(extracted_url, url).href
            }
          } catch (err) { } //if unpack throws, go to next script
        }
      }
    })
    if (extracted_url) return extracted_url
    return Promise.reject("No video link")
  })
}
//Adapted from https://github.com/FxxMorgan/anime1v-api
function GetVidhideLink(url) {
  return fetchPromise(url).then((data) => {
    const link = findFirstUrl(data, [
      /sources?\s*:\s*\[\s*\{[^}]*(?:file|src)\s*:\s*["'](https?:\/\/[^"']+)["']/i,
      /"file"\s*:\s*"([^"]+)"/i,
      /"source"\s*:\s*"([^"]+)"/i,
      /file\s*:\s*'([^']+)'/i,
      /setup\([^)]*file[^)]*\)/i,
    ])
    return isLikelyVideoUrl(link) ? link : Promise.reject("No video link")
  })
}
//Adapted from https://github.com/FxxMorgan/anime1v-api
function GetFilemoonLink(url) {
  // Translated from https://github.com/mhdzumair/mediaflow-proxy/blob/main/mediaflow_proxy/extractors/filemoon.py
  // URL format: https://filemoon.sx/e/{code} or https://filemoon.sx/d/{code}
  const codeMatch = url.match(/\/[ed]\/([^\/\s]+)\/?$/i);
  if (codeMatch && codeMatch[1]) {
    const fileMoonURL = new URL(url)
    const headers = { Referer: fileMoonURL.href }
    return fetch(`${fileMoonURL.origin}/api/videos/${codeMatch[1]}`, { headers }).then((resp) => {
      if ((!resp.ok) || resp.status !== 200) throw Error(`HTTP error! Status: ${resp.status}`)
      if (resp === undefined) throw Error(`Undefined response!`)
      return resp.json()
    }).then((data) => {
      if (!data || data.error !== undefined) throw Error("Error in response")
      const playback = data.playback
      if (playback === undefined || playback["key_parts"] === undefined || playback.payload === undefined) throw Error("No playback data available")
      console.log('playback["key_parts"]:', playback["key_parts"])
      let key = Buffer.concat(playback["key_parts"].map(part => Buffer.from(part, 'base64url')))
      const iv = Buffer.from(playback.iv, 'base64url')
      const payload = Buffer.from(playback.payload, 'base64url')
      const tag = payload.subarray(-16)//.slice(-16)
      const ciphertext = payload.subarray(0, -16)//.slice(0,-16)
      // 2. Create decipher instance
      const aesgcm = crypto.createDecipheriv('aes-256-gcm', key, iv);
      // 3. Provide the authentication tag for integrity verification
      aesgcm.setAuthTag(tag);
      // 4. Decrypt data
      //plaintext = aesgcm.decrypt(iv, ciphertext + tag, None)
      let plaintext = aesgcm.update(ciphertext, null, 'utf8');
      plaintext += aesgcm.final('utf8');
      const decrypted = JSON.parse(plaintext)
      let hls_source = undefined
      for (const source of decrypted.sources) {
        if (source["mime_type"] === "application/vnd.apple.mpegurl") {
          hls_source = source
          break
        }
      }
      if (hls_source === undefined) throw Error("No HLS source found in decrypted playback")
      return { stream_url: hls_source.url, referer: url }
    })
  } else return Promise.reject("Wrong URL format")
  // return fetchPromise(url).then((data) => {
  //   const link = findFirstUrl(data, [
  //     /sources?\s*:\s*\[\s*\{[^}]*src\s*:\s*["']([^"']+)["']/i,
  //     /file\s*:\s*"([^"\)]+)"/i,
  //   ])
  //   return isLikelyVideoUrl(link) ? link : Promise.reject("No video link")
  // })
}
//Adapted from https://github.com/FxxMorgan/anime1v-api
function GetHqqLink(url) {
  return fetchPromise(url).then((data) => {
    const link = findFirstUrl(data, [
      /sources?\s*:\s*\[\s*\{[^}]*file\s*:\s*["'](https?:\/\/[^"']+)["']/i,
      /file\s*:\s*"([^"]+\.mp4[^"]*)"/i,
      /video(?:\d+)?\s*=\s*["']([^"']+\.mp4[^"']+)["']/i,
    ])
    return isLikelyVideoUrl(link) ? link : Promise.reject("No video link")
  })
}
//Adapted from https://github.com/FxxMorgan/anime1v-api
function GetFembedLink(url) {
  return fetchPromise(url).then((data) => {
    const link = findFirstUrl(data, [
      /sources?\s*:\s*\[\s*\{[^}]*src\s*:\s*["']([^"']+)["']/i,
      /file["']?\s*:\s*["']([^"']+)["']/i,
      /video\s*=\s*["']([^"']+\.mp4[^"']*)["']/i,
    ])
    return isLikelyVideoUrl(link) ? link : Promise.reject("No video link")
  })
}
//Translated from https://github.com/mhdzumair/mediaflow-proxy/blob/main/mediaflow_proxy/extractors/streamwish.py
function GetStreamwishLink(url) {
  const headers = { Referer: new URL(url).origin }
  return fetchPromise(url, { headers }).then((data) => {
    const iframe_match = data.match(/<iframe[^>]+src=["\']([^"\']+)["\']/i)
    let htmlPromise
    if (iframe_match && iframe_match[1]) {
      url = new URL(iframe_match[1], url).href
      htmlPromise = fetchPromise(url, { headers })
    } else htmlPromise = Promise.resolve(data)
    return htmlPromise.then((data) => {
      if (!data) return Promise.reject("Empty response!")
      let finalURL
      const m3u8Match = data.match(/https:\/\/[^"\']+?\.m3u8[^"\']*/i)
      if (m3u8Match && m3u8Match[0]) finalURL = m3u8Match[0]
      if (!finalURL && data.replace(" ", "").includes("eval(function(p,a,c,k,e")) {
        const $ = cheerio.load(data);
        $("script").each((_, scr) => {
          if (unpacker.detect($(scr).text())) {
            try {
              const up = unpacker.unpack($(scr).text())
              const m3u8Match2 = /https:\/\/[^"\']+?\.m3u8[^"\']*/i.exec(up)
              if (m3u8Match2 && m3u8Match2[0]) finalURL = m3u8Match2[0]
            } catch (err) { } //if unpack throws, go to next script
          }
        })
      }
      if (!finalURL) return Promise.reject("No video link")

      if (!finalURL.includes("http")) finalURL = new URL(finalURL, url).href
      return finalURL
    })
  })
}
//Translated from https://github.com/mhdzumair/mediaflow-proxy/blob/main/mediaflow_proxy/extractors/voe.py
function DecodeVoe(ct, luts) {
  const lut = luts.slice(2, -2).split("','").map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  let txt = ""
  for (const char of ct) {
    let code = char.codePointAt(0)
    if (code > 64 && code < 91) {
      code = (code - 52) % 26 + 65
    } else if (code > 96 && code < 123) {
      code = (code - 84) % 26 + 97
    }
    txt += String.fromCodePoint(code)
  }
  for (const pattern of lut) {
    txt = txt.replace(new RegExp(pattern, "g"), "")
  }
  ct = Buffer.from(txt, "base64").toString("utf8")
  txt = Array.from(ct, (char) => String.fromCodePoint(char.codePointAt(0) - 3)).join("")
  txt = Buffer.from(Array.from(txt).reverse().join(""), "base64").toString("utf8")
  return JSON.parse(txt)
}

function GetVoeLink(url, referer = undefined) {
  const headers = { ...HTML_HEADERS };
  if (referer) {
    headers.Referer = referer;
  }
  return fetchPromise(url, { headers }).then((data) => {
    // Check for redirect in page
    const redirectMatch = data.match(/window\.location\.href\s*=\s*['"](https?:\/\/[^'"]+)['"]/i);
    if (redirectMatch && redirectMatch[1]) {
      return fetchPromise(redirectMatch[1], { headers })
    } else return data
  }).then((data) => {
    const codeScriptMatch = /json">\s*\[\s*"([^"]+)"\s*\]<\/script>\s*<script\s*src="([^"]+)/.exec(data)
    if (codeScriptMatch && codeScriptMatch[2]) {
      return fetchPromise(new URL(codeScriptMatch[2], url), { headers }).then((scriptResponse) => {
        const lutsMatch = scriptResponse.match(/(\[(?:'\W{2}'[,\]]){1,9})/);
        if (lutsMatch && lutsMatch[1]) {
          const data = DecodeVoe(codeScriptMatch[1], lutsMatch[1]);
          const link = data.source;
          return isLikelyVideoUrl(link) ? link : Promise.reject("No video link")
        } else return Promise.reject("unable to locate LUTs in external script")
      })
    } else return Promise.reject("unable to locate obfuscated payload or external script URL")
  })
}
//Translated from https://github.com/mhdzumair/mediaflow-proxy/blob/main/mediaflow_proxy/extractors/uqload.py
function GetUqloadLink(url) {
  return fetchPromise(url, { headers: HTML_HEADERS }).then((data) => {
    const $ = cheerio.load(data)
    let streamURL = findFirstUrl(data, [
      /sources?\s*:\s*\[\s*["'](https?:\/\/[^"']+)["']/i,
      /sources?\s*:\s*\[\s*\{[^}]*(?:file|src)\s*:\s*["'](https?:\/\/[^"']+)["']/i,
    ])

    if (!streamURL) {
      $("script").each((_, script) => {
        if (streamURL || !unpacker.detect($(script).text())) return
        try {
          const unpacked = unpacker.unpack($(script).text())
          streamURL = findFirstUrl(unpacked, [
            /sources?\s*:\s*\[\s*["'](https?:\/\/[^"']+)["']/i,
            /sources?\s*:\s*\[\s*\{[^}]*(?:file|src)\s*:\s*["'](https?:\/\/[^"']+)["']/i,
          ])
        } catch (err) { }
      })
    }
    return isLikelyVideoUrl(streamURL) ? streamURL : Promise.reject("No video link")
  })
}
