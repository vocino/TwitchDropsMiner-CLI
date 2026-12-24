import test from "node:test";
import assert from "node:assert/strict";
import { buildBrowserLoginUrl, extractAccessToken } from "../../auth/browserLogin.js";
import { parseTokenInput } from "../../auth/tokenImport.js";
import { TWITCH_ANDROID_CLIENT_ID } from "../../core/constants.js";

test("buildBrowserLoginUrl matches the upstream implicit-grant URL shape", () => {
  const url = buildBrowserLoginUrl();
  assert.equal(
    url,
    `https://www.twitch.tv/login?client_id=${TWITCH_ANDROID_CLIENT_ID}` +
      `&redirect_params=client_id%3D${TWITCH_ANDROID_CLIENT_ID}` +
      `%26redirect_uri%3Dhttps%253A%252F%252Fwww.twitch.tv%252F%26response_type%3Dtoken`
  );
});

test("extractAccessToken reads the token out of a redirect URL", () => {
  assert.equal(
    extractAccessToken("https://www.twitch.tv/#access_token=abc123XYZ&scope=&token_type=bearer"),
    "abc123XYZ"
  );
});

test("extractAccessToken returns null when there is no token", () => {
  assert.equal(extractAccessToken("https://www.twitch.tv/"), null);
});

test("parseTokenInput accepts a full browser redirect URL", () => {
  const parsed = parseTokenInput("https://www.twitch.tv/#access_token=abc123&token_type=bearer");
  assert.equal(parsed.accessToken, "abc123");
  assert.equal(parsed.source, "browser-redirect");
});
