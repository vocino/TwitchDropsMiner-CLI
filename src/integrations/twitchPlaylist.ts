import { request } from "undici";

import { GQL_OPERATIONS } from "./gqlOperations.js";
import { gqlRequest } from "./gqlClient.js";
import { getAndroidUserAgent } from "../core/constants.js";
import { getApiClientId } from "../auth/sessionManager.js";
import { getProxyDispatcher } from "./httpClient.js";
import { loadConfig } from "../config/store.js";
import type { Channel } from "../domain/channel.js";

/**
 * Playlist-HEAD watch mining, ported from DevilXD/TwitchDropsMiner
 * channel.py send_watch (f693b0c, 2026-10-09). Twitch stopped counting
 * Spade minute-watched beacons; watching now means holding a playback
 * token for the stream and HEAD-requesting its HLS chunks. No video
 * data is downloaded.
 */

const USHER_BASE = "https://usher.ttvnw.net/api/channel/hls";
const REQUEST_TIMEOUT_MS = 10_000;

export function buildUsherUrl(login: string, signature: string, token: string): string {
  const params = new URLSearchParams({ sig: signature, token });
  return `${USHER_BASE}/${encodeURIComponent(login)}.m3u8?${params.toString()}`;
}

/**
 * Twitch sometimes returns a JSON error body (with duplicate "url" keys)
 * instead of a playlist. Strip those keys, then treat any decodable JSON
 * as an error response. Mirrors upstream channel.py.
 */
function isJsonErrorBody(text: string): boolean {
  const stripped = text.replace(/"url": ?".+}",/g, "");
  try {
    JSON.parse(stripped);
    return true;
  } catch {
    return false;
  }
}

function httpLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("http"));
}

/** Pick the last (lowest quality) stream URL from a master playlist. */
export function parseMasterPlaylist(text: string): string | null {
  if (isJsonErrorBody(text)) {
    return null;
  }
  const urls = httpLines(text);
  return urls.length > 0 ? urls[urls.length - 1] : null;
}

/** Chunk URLs from a media playlist (~15 chunks at ~2s intervals). */
export function parseChunkPlaylist(text: string): string[] {
  if (isJsonErrorBody(text)) {
    return [];
  }
  return httpLines(text);
}

function proxyDispatcher() {
  const proxy = loadConfig().proxy;
  return proxy ? getProxyDispatcher(proxy) : undefined;
}

function watchHeaders(): Record<string, string> {
  return {
    "Client-Id": getApiClientId(),
    "User-Agent": getAndroidUserAgent()
  };
}

/**
 * Resolve the lowest-quality stream playlist URL for a channel via a
 * PlaybackAccessToken GQL call plus the usher master playlist.
 * Cached per login+broadcast so a new stream refetches a fresh token.
 */
export async function getStreamUrl(
  channel: Channel,
  accessToken: string,
  cache?: Map<string, string>
): Promise<string | null> {
  const cacheKey = `${channel.login}:${channel.streamId ?? ""}`;
  const cached = cache?.get(cacheKey);
  if (cached) {
    return cached;
  }

  const resp = (await gqlRequest(GQL_OPERATIONS.PlaybackAccessToken, accessToken, {
    login: channel.login
  })) as { data?: { streamPlaybackAccessToken?: { value?: string; signature?: string } } };
  const tokenData = resp.data?.streamPlaybackAccessToken;
  if (!tokenData?.value || !tokenData.signature) {
    return null;
  }

  const res = await request(buildUsherUrl(channel.login, tokenData.signature, tokenData.value), {
    method: "GET",
    dispatcher: proxyDispatcher(),
    headers: watchHeaders(),
    headersTimeout: REQUEST_TIMEOUT_MS,
    bodyTimeout: REQUEST_TIMEOUT_MS
  });
  const text = await res.body.text();
  if (res.statusCode >= 400) {
    return null;
  }

  const streamUrl = parseMasterPlaylist(text);
  if (streamUrl) {
    cache?.set(cacheKey, streamUrl);
  }
  return streamUrl;
}

/**
 * Send one watch tick for the channel: fetch the chunk playlist, then
 * HEAD every chunk. Returns true only if every HEAD returns 200.
 * Optimally sent every ~20 seconds to advance drops (upstream parity).
 * Never throws; a failed tick clears the cached stream URL so the next
 * tick refetches a fresh playback token.
 */
export async function sendChannelWatch(
  channel: Channel,
  accessToken: string,
  options?: { streamUrlCache?: Map<string, string> }
): Promise<boolean> {
  const cache = options?.streamUrlCache;
  try {
    const streamUrl = await getStreamUrl(channel, accessToken, cache);
    if (!streamUrl) {
      return false;
    }

    // The CDN forcibly disconnects shortly after serving the chunk list
    // unless we close first. Help it by closing ourselves (upstream note).
    const res = await request(streamUrl, {
      method: "GET",
      dispatcher: proxyDispatcher(),
      headers: { ...watchHeaders(), Connection: "close" },
      headersTimeout: REQUEST_TIMEOUT_MS,
      bodyTimeout: REQUEST_TIMEOUT_MS
    });
    const text = await res.body.text();
    if (res.statusCode >= 400) {
      // 404 here means the stream went offline.
      cache?.delete(`${channel.login}:${channel.streamId ?? ""}`);
      return false;
    }

    const chunks = parseChunkPlaylist(text);
    if (chunks.length === 0) {
      return false;
    }
    for (const chunkUrl of chunks) {
      const head = await request(chunkUrl, {
        method: "HEAD",
        dispatcher: proxyDispatcher(),
        headers: watchHeaders(),
        headersTimeout: REQUEST_TIMEOUT_MS,
        bodyTimeout: REQUEST_TIMEOUT_MS
      });
      await head.body.dump();
      if (head.statusCode !== 200) {
        return false;
      }
    }
    return true;
  } catch {
    cache?.delete(`${channel.login}:${channel.streamId ?? ""}`);
    return false;
  }
}
