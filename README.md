# TwitchDropsMiner-CLI

Headless CLI that mines Twitch Drops on a server. No browser, no video, no GPU.

## Install

Docker, no Node on host (recommended for homelab / NAS):

```bash
curl -fsSL https://raw.githubusercontent.com/vocino/TwitchDropsMiner-CLI/main/docker-compose.yml -o docker-compose.yml
docker compose run --rm -it tdm auth login   # prints a Twitch login URL, paste the redirect back
docker compose up -d
```

Update: `docker compose pull && docker compose up -d`. `:latest` rebuilds on every push to main.

npm:

```bash
npm install -g twitchdropsminer-cli
tdm doctor
```

From source:

```bash
git clone https://github.com/vocino/TwitchDropsMiner-CLI.git
cd TwitchDropsMiner-CLI
npm ci && npm run build
npx tdm doctor
```

Requires Node `>=22.14.0`.

## Auth: browser login

Twitch killed device-code authorization for the first-party clients in
October 2026. Upstream DevilXD switched to a browser implicit-grant flow,
and this CLI does the headless version of the same thing:

```bash
tdm auth login
# 1. Open the printed URL in any browser and log in to Twitch.
# 2. You land on twitch.tv with #access_token= in the address bar.
# 3. Paste the full address back into the terminal.
tdm auth validate
```

The token is validated against Twitch before anything is stored, and it
stays in your local `~/.config/tdm/` files (mode 600). Nothing is shipped
with the project and nothing leaves the machine except to Twitch.

Other ways in, if you already have a token:

```bash
tdm auth import --token-file /secure/token.txt   # raw token, auth-token=..., or a redirect URL
tdm auth login --device                          # legacy device-code flow, bring your own app
```

For `--device`, register an app at https://dev.twitch.tv/console/apps
(redirect `http://localhost:3000`, category Other), then store it with
`tdm config set oauthClientId <id>` and `tdm config set oauthClientSecret <secret>`.
Third-party app tokens resolve as anonymous on drops endpoints, so browser
login is the one that mines.

One caveat carried from September 2026 testing: Twitch's drops endpoints
enforce a client integrity check, and on some networks catalog and claim
calls fail it even with a first-party token. Progress still accrues to
your account in that case; claim finished drops by hand on twitch.tv.

## Use

```bash
tdm auth login             # browser login, paste the redirect URL back
tdm auth validate
tdm games                  # list games with active Drops
tdm games --add "Overwatch"
tdm run --verbose
```

Keep alive:

```bash
tdm service install --user --autostart
tdm service start
tdm logs --follow
```

Docker: `docker compose logs -f`

Check progress:

```bash
tdm status
tdm drops
tdm history --summary
```

## What this does

Inventory -> wanted games (priority) -> live channels per game -> pick channel -> playlist HEAD watch ticks every 20s -> PubSub + CurrentDrop in sync -> auto-claim 24h window. No video data is downloaded, ever.

Extra: `calendar` / `optimize` / `simulate` / `rules` for planning, `hooks` / `export` for homelab (ntfy, Discord, HA, Prometheus), `watch` for TUI.

Full docs in the wiki. That's the manual now.

## Docs

All user docs live in the wiki: https://github.com/vocino/TwitchDropsMiner-CLI/wiki

- Start here: https://github.com/vocino/TwitchDropsMiner-CLI/wiki/Getting-Started
- Every command: https://github.com/vocino/TwitchDropsMiner-CLI/wiki/CLI-Reference
- Config, Service, Observability, Troubleshooting, Architecture, all in the wiki sidebar.

This README stays minimal on purpose. If wiki and README disagree, wiki wins.

## What's inside

```
src/cli/            commands (run, auth, status, config, games, doctor, service, history, metrics, drops, watch, hooks/export, calendar/optimize/simulate, rules)
src/core/           miner, watchLoop 20s tick, channelService, stateMachine, maintenance
src/integrations/   gqlClient, gqlOperations 12 ops, twitchPubSub pool 8*50->199, twitchPlaylist watch
src/domain/         inventory chains, channel
src/config/         zod schema, XDG store 600
src/state/          authStore, deviceStore, sessionState
examples/           glance-tdm-widget.yml, docker-compose.yml
Dockerfile          multi-stage node:22-alpine, non-root
```

## Develop

```bash
npm test            # tsc + node --test dist/tests/index.js
npm run build
```

Wiki lives in its own git: `https://github.com/vocino/TwitchDropsMiner-CLI.wiki.git` (branch `master`). Edit it directly.

## Credits

Original idea from [DevilXD/TwitchDropsMiner](https://github.com/DevilXD/TwitchDropsMiner). This is an independent TypeScript rewrite for headless server use: different codebase, same Drop-mining concept.

If the miner earns its keep, you can [sponsor the project](https://github.com/sponsors/vocino).

License MIT.
