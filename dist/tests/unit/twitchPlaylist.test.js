import test from "node:test";
import assert from "node:assert/strict";
import { buildUsherUrl, parseMasterPlaylist, parseChunkPlaylist } from "../../integrations/twitchPlaylist.js";
import { WATCH_INTERVAL_MS, TWITCH_ANDROID_USER_AGENTS } from "../../core/constants.js";
const MASTER = [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    '#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080',
    "https://video-weaver.example.net/source.m3u8",
    '#EXT-X-STREAM-INF:BANDWIDTH=160000,RESOLUTION=284x160',
    "https://video-weaver.example.net/160p.m3u8",
    ""
].join("\n");
const CHUNKS = [
    "#EXTM3U",
    "#EXT-X-TARGETDURATION:2",
    "#EXTINF:2.000,",
    "https://video-weaver.example.net/chunk-1.ts",
    "#EXTINF:2.000,",
    "https://video-weaver.example.net/chunk-2.ts",
    ""
].join("\n");
test("parseMasterPlaylist picks the last (lowest quality) stream URL", () => {
    assert.equal(parseMasterPlaylist(MASTER), "https://video-weaver.example.net/160p.m3u8");
});
test("parseMasterPlaylist returns null on a JSON error body", () => {
    const body = JSON.stringify([{ error: "Not Found", error_code: 404 }]);
    assert.equal(parseMasterPlaylist(body), null);
});
test("parseChunkPlaylist returns every chunk URL in order", () => {
    assert.deepEqual(parseChunkPlaylist(CHUNKS), [
        "https://video-weaver.example.net/chunk-1.ts",
        "https://video-weaver.example.net/chunk-2.ts"
    ]);
});
test("parseChunkPlaylist returns empty on a JSON error body", () => {
    assert.deepEqual(parseChunkPlaylist('{"error":"offline"}'), []);
});
test("buildUsherUrl carries signature and playback token", () => {
    const url = buildUsherUrl("somechannel", "sig123", "tok456");
    assert.equal(url, "https://usher.ttvnw.net/api/channel/hls/somechannel.m3u8?sig=sig123&token=tok456");
});
test("watch interval matches upstream playlist cadence (20s)", () => {
    assert.equal(WATCH_INTERVAL_MS, 20_000);
});
test("android user agents match upstream app version 31.8.0", () => {
    for (const ua of TWITCH_ANDROID_USER_AGENTS) {
        assert.ok(ua.includes("tv.twitch.android.app/31.8.0/3108006"), ua);
    }
});
