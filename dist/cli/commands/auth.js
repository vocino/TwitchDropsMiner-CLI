import { Command } from "@commander-js/extra-typings";
import fs from "node:fs";
import readline from "node:readline/promises";
import { parseTokenInput } from "../../auth/tokenImport.js";
import { normalizeCookieHeader } from "../../auth/cookieImport.js";
import { loadAuthState, saveAuthState } from "../../state/authStore.js";
import { SessionManager } from "../../auth/sessionManager.js";
import { validateAuthLocally, validateAuthRemote } from "../../auth/validate.js";
import { startDeviceAuth, pollDeviceToken } from "../../auth/deviceAuth.js";
import { buildBrowserLoginUrl, extractAccessToken } from "../../auth/browserLogin.js";
export const authCommand = new Command("auth").description("Authentication commands");
async function storeValidatedToken(accessToken) {
    const validation = await new SessionManager().validateAccessToken(accessToken);
    const prev = loadAuthState();
    saveAuthState({
        accessToken,
        tokenClientId: validation.client_id,
        cookiesHeader: prev?.cookiesHeader
    });
    return validation.login;
}
const loginCommand = new Command("login")
    .description("Login in your browser and paste the redirect URL back (upstream method since 2026-10-26)")
    .option("--device", "Legacy device-code flow instead (bring-your-own Twitch app)", false)
    .option("--no-open", "Accepted for compatibility; login never opens a browser on the server", true)
    .action(async (opts) => {
    if (opts.device) {
        const start = await startDeviceAuth();
        // eslint-disable-next-line no-console
        console.log(`verification_uri=${start.verificationUri}`);
        // eslint-disable-next-line no-console
        console.log(`user_code=${start.userCode}`);
        // eslint-disable-next-line no-console
        console.log(`interval=${start.interval}`);
        // eslint-disable-next-line no-console
        console.log(`expires_in=${start.expiresIn}`);
        const accessToken = await pollDeviceToken(start);
        try {
            const login = await storeValidatedToken(accessToken);
            // eslint-disable-next-line no-console
            console.log(`Device authentication completed for user ${login}. Token stored.`);
        }
        catch {
            const prev = loadAuthState() || { updatedAt: new Date().toISOString() };
            saveAuthState({ ...prev, accessToken });
            // eslint-disable-next-line no-console
            console.log("Device authentication completed and token stored.");
        }
        return;
    }
    // Browser implicit-grant flow (DevilXD 3f6f0ef): the user logs in on
    // twitch.tv in any browser and pastes the redirect URL back. The token
    // never leaves this machine except to Twitch's validate endpoint.
    // eslint-disable-next-line no-console
    console.log("Open this URL in your browser and log in to Twitch:");
    // eslint-disable-next-line no-console
    console.log(buildBrowserLoginUrl());
    // eslint-disable-next-line no-console
    console.log("After login you land on twitch.tv with #access_token= in the address bar.");
    // eslint-disable-next-line no-console
    console.log("Copy the full address and paste it here. It is stored only in ~/.config/tdm/.");
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
    // EOF on stdin (piped or docker without -it) never resolves question();
    // race it against close so we fail loudly instead of exiting 0.
    const pasted = await new Promise((resolve) => {
        let settled = false;
        const done = (value) => {
            if (!settled) {
                settled = true;
                resolve(value);
            }
        };
        rl.on("close", () => done(""));
        rl.question("Paste redirect URL (or token): ").then(done, () => done(""));
    });
    rl.close();
    const accessToken = pasted.trim()
        ? extractAccessToken(pasted) ?? parseTokenInput(pasted).accessToken
        : "";
    if (!accessToken) {
        // eslint-disable-next-line no-console
        console.error("No token found in that input. Nothing stored.");
        // eslint-disable-next-line no-console
        console.error("Non-interactive options: tdm auth login --device, or tdm auth import --token-file <path>.");
        process.exitCode = 1;
        return;
    }
    try {
        const login = await storeValidatedToken(accessToken);
        // eslint-disable-next-line no-console
        console.log(`Browser authentication completed for user ${login}. Token stored.`);
    }
    catch (err) {
        // eslint-disable-next-line no-console
        console.error(`Token validation failed, nothing stored: ${err.message}`);
        process.exitCode = 1;
    }
});
const importTokenCommand = new Command("import")
    .description("Import an existing OAuth token")
    .option("--token <token>", "Raw token or auth-token=<value> pair")
    .option("--token-file <path>", "Path to a file containing the token")
    .action(async (opts) => {
    let raw = opts.token;
    if (!raw && opts.tokenFile) {
        raw = fs.readFileSync(opts.tokenFile, "utf8");
    }
    if (!raw) {
        // eslint-disable-next-line no-console
        console.error("No token provided. Use --token or --token-file.");
        process.exitCode = 1;
        return;
    }
    try {
        const imported = parseTokenInput(raw);
        const prev = loadAuthState() || { updatedAt: new Date().toISOString() };
        saveAuthState({
            ...prev,
            accessToken: imported.accessToken
        });
        try {
            const validation = await new SessionManager().validateAccessToken(imported.accessToken);
            if (validation.client_id) {
                const cur = loadAuthState();
                saveAuthState({
                    accessToken: imported.accessToken,
                    tokenClientId: validation.client_id,
                    cookiesHeader: cur?.cookiesHeader
                });
                // eslint-disable-next-line no-console
                console.log(`Token bound to client ${validation.client_id}.`);
            }
        }
        catch {
            // binding resolves on next miner start; import still succeeded
        }
        // eslint-disable-next-line no-console
        console.log("Token imported successfully.");
    }
    catch (err) {
        // eslint-disable-next-line no-console
        console.error(`Failed to import token: ${err.message}`);
        process.exitCode = 1;
    }
});
const importCookieCommand = new Command("import-cookie")
    .description("Import cookies (auth-token and related) from a header string or file")
    .option("--cookie <header>", "Cookie header string")
    .option("--cookie-file <path>", "Path to a Netscape cookie file or header text file")
    .action(async (opts) => {
    let header = opts.cookie;
    if (!header && opts.cookieFile) {
        header = fs.readFileSync(opts.cookieFile, "utf8");
    }
    if (!header) {
        // eslint-disable-next-line no-console
        console.error("No cookies provided. Use --cookie or --cookie-file.");
        process.exitCode = 1;
        return;
    }
    try {
        const imported = normalizeCookieHeader(header);
        const prev = loadAuthState() || { updatedAt: new Date().toISOString() };
        saveAuthState({
            ...prev,
            cookiesHeader: imported.rawHeader
        });
        // eslint-disable-next-line no-console
        console.log("Cookies imported successfully.");
    }
    catch (err) {
        // eslint-disable-next-line no-console
        console.error(`Failed to import cookies: ${err.message}`);
        process.exitCode = 1;
    }
});
const exportCommand = new Command("export")
    .description("Export current auth material in a machine-readable format")
    .option("--format <fmt>", "Output format: env|json", "env")
    .option("--show-secrets", "Include raw secrets in output (use with care)", false)
    .action(async (opts) => {
    const state = loadAuthState();
    if (!state) {
        // eslint-disable-next-line no-console
        console.error("No auth state found.");
        process.exitCode = 1;
        return;
    }
    const tokenValue = opts.showSecrets ? state.accessToken ?? "" : "<redacted>";
    const cookieValue = opts.showSecrets ? state.cookiesHeader ?? "" : "<redacted>";
    if (opts.format === "json") {
        // eslint-disable-next-line no-console
        console.log(JSON.stringify({
            accessToken: tokenValue,
            cookiesHeader: cookieValue,
            updatedAt: state.updatedAt
        }, null, 2));
    }
    else {
        // env format
        // eslint-disable-next-line no-console
        console.log(`TDM_ACCESS_TOKEN=${tokenValue}`);
        // eslint-disable-next-line no-console
        console.log(`TDM_COOKIES_HEADER=${cookieValue}`);
    }
});
const validateCommand = new Command("validate")
    .description("Validate auth material presence and token validity")
    .option("--local-only", "Only check local presence without remote Twitch validation", false)
    .action(async (opts) => {
    const result = validateAuthLocally();
    if (!result.hasToken && !result.hasCookies) {
        // eslint-disable-next-line no-console
        console.error("No auth material found (token or cookies).");
        process.exitCode = 1;
        return;
    }
    // eslint-disable-next-line no-console
    console.log(`Auth state: token=${result.hasToken ? "present" : "missing"}, cookies=${result.hasCookies ? "present" : "missing"}`);
    if (!opts.localOnly) {
        const remote = await validateAuthRemote();
        if (!remote.valid) {
            // eslint-disable-next-line no-console
            console.error(`Remote token validation failed: ${remote.error ?? "unknown error"}`);
            process.exitCode = 1;
            return;
        }
        // eslint-disable-next-line no-console
        console.log(`Remote token validation OK for user ${remote.userId}.`);
    }
});
const logoutCommand = new Command("logout").description("Clear saved auth material").action(() => {
    const state = loadAuthState();
    if (!state) {
        // eslint-disable-next-line no-console
        console.log("No auth state to clear.");
        return;
    }
    // Overwrite with empty values but keep file structure.
    saveAuthState({
        accessToken: undefined,
        cookiesHeader: undefined,
        updatedAt: new Date().toISOString()
    });
    // eslint-disable-next-line no-console
    console.log("Auth state cleared.");
});
authCommand.addCommand(loginCommand);
authCommand.addCommand(importTokenCommand);
authCommand.addCommand(importCookieCommand);
authCommand.addCommand(exportCommand);
authCommand.addCommand(validateCommand);
authCommand.addCommand(logoutCommand);
