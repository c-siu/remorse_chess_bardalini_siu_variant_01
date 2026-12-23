# Running the game server

The site (GitHub Pages) is static. Online play goes through a small game server on Cloudflare's free
plan: a Worker named `remorse-chess`, with one Durable Object per online game. The code is in
`src/index.js` and the configuration in `wrangler.jsonc`.

Run every command below in a terminal on this computer (any terminal, inside VS Code or not).
Each block starts by going to this folder.

## What the server does and keeps

- It keeps each online game: its moves and die rolls, when it was created and last played, and a
  random seat token for each of the two players (so a reload carries on). No names, e-mail
  addresses or IP addresses are stored by the server.
- It checks each move with the site's own `engine.js`, rolls the dice, and sends each move to both
  players. While both players are connected, anyone else who opens the link is refused; a browser
  that opens the invite link may take the second player's seat while that player is not connected.
  Each player also has a personal link (`#game=<id>-<token>`) that opens the game as them anywhere;
  the creator's seat can be reached only that way, or from the browser that started the game.
- A game is deleted, with all it stored, 2 days after its last move.
- At most 50 new online games a day (UTC) for the whole site (`NEW_GAMES_PER_DAY` in
  `wrangler.jsonc`). Only pages from `https://c-siu.github.io` may use it (`ALLOWED_ORIGINS`).
- Cloudflare keeps no request logs for it (`observability` is off). Cloudflare itself still sees the
  players' IP addresses, as any web host does, and keeps 30 days of storage backups.
- On the free plan, Cloudflare stops the server for the rest of the day when a daily limit is
  reached (100,000 requests); it never charges. Games in progress then wait until 00:00 UTC.

## First time: log in and deploy

```sh
cd ~/Documents/GitHub/remorse_chess_bardalini_siu_variant_01/server
npm ci
npx wrangler login
npx wrangler whoami
npm run deploy
```

`wrangler login` opens the browser to let wrangler use your Cloudflare account; `whoami` shows
which account it is. `npm run deploy` prints the server's address,
`https://remorse-chess.<your-subdomain>.workers.dev` (for this site: `https://remorse-chess.xjy123.workers.dev`). That address goes in `DEFAULT_SERVER` at the
top of `../net.js`. Then push the site.

## After changing engine.js (the rules)

The page and the server must run the same `engine.js`: the server refuses a page whose engine
differs (the page says "The site has been updated… Reload the page"). So deploy the server and
push the site together:

```sh
cd ~/Documents/GitHub/remorse_chess_bardalini_siu_variant_01/server
npm run deploy
cd ..
git push
```

For the minute or two until GitHub Pages has the new site, online players see the reload message.
A game whose moves are no longer legal under the new rules is deleted when next opened.

## Testing on this computer

Terminal 1, the game server (local only; here games are deleted 45 seconds after their last move):

```sh
cd ~/Documents/GitHub/remorse_chess_bardalini_siu_variant_01/server
npm run dev
```

Terminal 2, the tests (about a minute; one waits for a game to expire):

```sh
cd ~/Documents/GitHub/remorse_chess_bardalini_siu_variant_01/server
npm test
```

To play on this computer against the local server, serve the site (terminal 3) and open
`http://localhost:8000/?server=http://127.0.0.1:8787`; open the game link in a second browser
(or a private window) for the other player.

```sh
cd ~/Documents/GitHub/remorse_chess_bardalini_siu_variant_01
python3 -m http.server 8000
```

The page remembers the `?server=` address in that browser; `http://localhost:8000/?server=` resets
it. `npm test` can also test the deployed server, though it then makes real games (and the last
test waits 2 days, so skip it):
`SERVER=https://remorse-chess.xjy123.workers.dev ORIGIN=https://c-siu.github.io SKIP_TTL=1 npm test`.

## Looking at it

- Live view of requests and errors, kept nowhere (Ctrl-C to stop):
  ```sh
  cd ~/Documents/GitHub/remorse_chess_bardalini_siu_variant_01/server
  npx wrangler tail
  ```
- Cloudflare dashboard, Workers & Pages → remorse-chess → Metrics: requests and errors per day.
  Storage & databases → Durable Objects: how much is stored.
- Account → Billing (or Plans) should say Free, with no payment method.

## Changing, undoing, stopping

```sh
cd ~/Documents/GitHub/remorse_chess_bardalini_siu_variant_01/server
npx wrangler deployments list
npx wrangler rollback
```

`rollback` goes back to the previous version (it asks first). To change the daily cap or the
allowed sites, edit `vars` in `wrangler.jsonc` and run `npm run deploy`.

To pause online play without deleting anything: dashboard → Workers & Pages → remorse-chess →
Settings → Domains & Routes → turn off the `workers.dev` route. Turn it on again to resume.

To remove the server and every stored game for good (the site's online play then stops working):

```sh
cd ~/Documents/GitHub/remorse_chess_bardalini_siu_variant_01/server
npx wrangler delete
```

To stop this computer being able to change the account: `npx wrangler logout`.

## Keeping it up to date

Wrangler (the deploy tool) and `compatibility_date` are pinned, so nothing changes by itself. Once
or twice a year, or if Cloudflare announces a change:

```sh
cd ~/Documents/GitHub/remorse_chess_bardalini_siu_variant_01/server
npm install --save-dev --save-exact wrangler@latest
npm install-scripts ls
```

`install-scripts ls` lists the parts that need to run an install step (esbuild and workerd);
approve the new versions with `npm install-scripts approve <name>`. Then set `compatibility_date`
in `wrangler.jsonc` to a recent date, run `npm run dev` and `npm test`, and deploy.

## When something is wrong

| What players see | Likely cause | What to do |
| --- | --- | --- |
| "Cannot reach the game server" for everyone | Server down, paused, or the day's free allowance used up | Dashboard → Metrics; if it is the daily limit, it comes back at 00:00 UTC |
| "Online play has reached today's limit of new games" | 50 games started today | Wait for 00:00 UTC, or raise `NEW_GAMES_PER_DAY` |
| "The site has been updated… Reload" that does not go away | Server and site run different `engine.js` | `npm run deploy`, and check the site is pushed |
| "This game no longer exists" | 2 days without a move, or the rules changed | Start a new game |
| "Both players are connected to this game right now" | The link is open in two other browsers (often the same person in an app's built-in browser and in Safari or Chrome) | Close one of them, then Try again; or open your personal link (in the address bar of the page that has the game) |
| Requests far above normal in Metrics | Someone misusing the server | Pause the route (above); lower the cap |
