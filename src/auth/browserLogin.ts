import { TWITCH_ANDROID_CLIENT_ID } from "../core/constants.js";

/**
 * Browser login, ported from DevilXD/TwitchDropsMiner _browser_login
 * (3f6f0ef, 2026-10-26). Twitch killed device-code authorization for the
 * first-party clients; upstream now opens a real browser on an implicit
 * grant URL for the ANDROID_APP client and reads the access token out of
 * the redirect. Headless equivalent: print the URL, the user opens it in
 * any browser, logs in, and pastes the redirect URL back here.
 *
 * The ANDROID_APP client uses https://www.twitch.tv/ exactly as the
 * redirect URL, trailing slash included (upstream note).
 */
export function buildBrowserLoginUrl(clientId: string = TWITCH_ANDROID_CLIENT_ID): string {
  const redirectParams =
    `client_id=${clientId}` +
    `&redirect_uri=${encodeURIComponent("https://www.twitch.tv/")}` +
    `&response_type=token`;
  return (
    `https://www.twitch.tv/login?client_id=${clientId}` +
    `&redirect_params=${encodeURIComponent(redirectParams)}`
  );
}

/** Extract an access token from a pasted redirect URL, if present. */
export function extractAccessToken(input: string): string | null {
  const match = input.trim().match(/[#?&]access_token=([A-Za-z0-9_]+)/);
  return match ? match[1] : null;
}
