# WRS

Water refilling station app. npm-workspaces monorepo on a hosted Supabase project (Postgres, Auth, Storage, RPC functions):

- `contract/` — `@wrs/contract`, shared zod schemas and types (`.ts` source, no build step)
- `server/` — Node server (Fastify) that will replace Supabase; uses a local Postgres. It has login, logout and `POST /api/rpc/<function>`. Functions move over one domain at a time; the ported ones are listed in `server/src/rpc/`
- `supabase/` — migrations, seeds and pgTAP tests for the hosted project
- `ui/` — Vue 3 + Vite, has two backends: Supabase (the default, through `@supabase/supabase-js`) and the Node server (`VITE_BACKEND=node`)

## Requirements

- Node 24 (`nvm use`)
- Supabase CLI, pinned as a root devDependency: always run it through `npx supabase`
- Docker, for `npm test`, `npm run parity`, `npm run db:empty`, `npm run db:seeded`, `npm run db:codegen -w server`, `npm run db:verify` and `npm run db:test`

## Setup

```sh
npm install
npx supabase login
npx supabase link --project-ref <ref from Dashboard → Project Settings>
npm run setup   # writes ui/.env.local with the project URL and publishable key
npm run dev     # http://localhost:5173
```

`link` writes `supabase/.temp/` and `setup` writes `ui/.env.local`; both are gitignored. The project ref, keys and URLs are never committed. Without a logged-in CLI, copy the project URL and the publishable key from Dashboard → Project Settings → API Keys into `ui/.env.local` (keys in `ui/.env.example`).

The server needs a Postgres database and a folder for files. It does not start without `DATABASE_URL` and `FILES_DIR`.

```sh
npm run db:seeded                    # or db:empty; prints the database URL
mkdir -p ~/wrs-files                 # or any other empty folder
cp server/.env.example server/.env   # set DATABASE_URL to the printed URL and FILES_DIR to the folder's full path
npm run dev:server                   # http://localhost:3000/api/health
```

`FILES_DIR` is the full path of a folder that already exists, such as `/Users/you/wrs-files` or `C:\wrs\files`. The server never creates it. If it is missing, not a folder, or not writable, the server prints the problem and stops.

`/api/health` answers 503 when the server cannot reach the database. To change the address or port, set `HOST` or `PORT` in `server/.env`. `HOST` takes an IP address, not a name; a blank value uses the default (`127.0.0.1`, `3000`).

### Run the app on the Node server

```sh
npm run db:seeded    # keep server/.env pointed at the URL it prints
npm run dev:server   # in one terminal
npm run dev          # in another, after the line below
```

Add `VITE_BACKEND=node` to `ui/.env.local` before `npm run dev`. The app then sends `/api/` requests through the dev server to `http://127.0.0.1:3000`. If the server uses another address or port, set `API_URL` in the same file. A blank `VITE_BACKEND` means Supabase, and any value other than `supabase` or `node` stops Vite. Restart `npm run dev` after you change either value.

- A screen whose function is not ported yet says "This is not available yet."
- Files work: the server stores uploads in `FILES_DIR`.
- Receipt scanning is off until `GEMINI_API_KEY` is set in `server/.env`. Without it a scan says "Receipt scanning isn't set up." With it the server sends each scanned photo to Google (Gemini). `RECEIPT_OCR_MODEL` picks another model. Restart the server after you change either value.
- The session cookie ignores ports. Worktrees that you open on the same host name share one login.

To check the app against the running server:

1. Log in as `owner`, `cashier`, `rider1`, `rider2`, `washer`, `helper` and `multi` (see [Logins](#logins)). Each one sees the menus of its own workspaces.
2. Reload. You stay logged in. Log out, reload, and you get the login form.
3. Log in as `owner` and open Inventory, Suppliers. The list says "This is not available yet."
4. Stop `npm run dev:server`, then add a supplier. The app says it saved offline and shows one pending item.

That pending item cannot be sent until `push_ops` is ported, and it blocks logout. Clear the site data in the browser when you are done.

### Call the server

Use any account from [Logins](#logins) with a `db:seeded` database:

```sh
curl -c /tmp/wrs.cookies -H 'content-type: application/json' -d '{"username":"owner","password":"wrs12345"}' http://localhost:3000/api/auth/login
curl -b /tmp/wrs.cookies -H 'content-type: application/json' -d '{}' http://localhost:3000/api/rpc/get_me
curl -b /tmp/wrs.cookies -H 'content-type: application/json' -d '{}' http://localhost:3000/api/auth/logout
```

| Route | Send | Answer |
| --- | --- | --- |
| `GET /api/health` | nothing | 200, or 503 when the database cannot be reached |
| `POST /api/auth/login` | `{"username", "password"}` | 204 and the session cookie |
| `POST /api/auth/logout` | `{}` | 204; the cookie is cleared |
| `POST /api/rpc/<function>` | the arguments, `{}` for none, and the workspace in the `x-workspace` header | 200 with JSON |

- Send every body as JSON. Other content types answer 415.
- Every route except health and login needs the session cookie and answers 401 without it.
- A function that is not ported yet answers 501.
- A session ends at logout, after 30 days without use, when the employee's password is changed, or when the employee is made inactive.
- 10 wrong passwords from one device for one name block that name from that device for 15 minutes (429). 30 wrong passwords from one device, for any names, block that device for 15 minutes. One IPv6 /64 network counts as one device.
- One device can have 3 logins running at the same time. A fourth answers 429 at once.
- Passwords are checked one at a time. When too many logins wait, a login answers 503. Try again.
- A logout clears the cookie when it answers 204 or 401. After another failure the cookie stays, so send the logout again.
- In a browser, use Chrome or Firefox. The session cookie is `Secure`, and Safari does not keep it on `http://localhost`.

## Rider app (PWA)

The rider screens install as a PWA from a production build:

```sh
npm run build
npm run preview -w ui   # http://localhost:4173
```

Open it in Chrome, log in as `rider1`, then use the browser's install action. The service worker is only generated by the build, not by `npm run dev`.

### Check an offline start on Node

Start the server first (see [Run the app on the Node server](#run-the-app-on-the-node-server)), then:

```sh
VITE_BACKEND=node npm run build
npm run preview -w ui   # http://localhost:4173, /api/ goes to the server
```

Log in in Chrome, wait until the screen has loaded, turn the network off in DevTools and reload. The app opens from its saved data.

## Scripts (run from the repo root)

| Script | What it does |
| --- | --- |
| `npm run setup` | write `ui/.env.local` for the linked project (`--force` rewrites it) |
| `npm run dev` | ui dev server |
| `npm run dev:server` | Node server dev mode, restarts on change |
| `npm run build` | build the ui |
| `npm run type-check` | type-check every workspace |
| `npm run lint` | lint every workspace |
| `npm test` | tests of every workspace that has them, including the server's database tests; fails without Docker |
| `npm run test:unit -w server` | server unit tests only; no Docker needed |
| `npm run parity [-- <function>...]` | compare the ported Node functions with the old SQL; needs Docker ([docs/parity.md](docs/parity.md)) |
| `npm run files:check [-- --remove]` | compare `FILES_DIR` with the database and list what does not match; `--remove` deletes old files that have no row |
| `npm run db:empty` | rebuild the local database with the schema and no business data, then print its URL |
| `npm run db:seeded [-- --now <ISO time>]` | rebuild the local database with the seed data, then print its URL |
| `npm run db:codegen -w server` | regenerate `server/src/db/types.gen.ts`; run it after adding a migration |
| `npm run db:types` | regenerate `ui/src/types/database.gen.ts` from the linked project's `api` schema |
| `npm run db:push:dry` | list the migrations `db:push` would apply (lead only) |
| `npm run db:push` | apply pending migrations to the hosted project (lead only) |
| `npm run db:verify -- [--apply <files>] [--seed <files>] [--test <files>] [--name <label>]` | run migrations, seeds and pgTAP tests in one transaction that always rolls back (`npm run db:verify -- --help`) |
| `npm run db:smoke` | smoke-test the linked project against the hosted Supabase API |
| `npm run db:test` | run every pgTAP file in `supabase/tests/database` through `db:verify` |

### Check the files folder

Run `npm run files:check` with the server running or stopped. It reads `FILES_DIR` and `DATABASE_URL` from `server/.env` and never touches the `tmp` folder. The server removes unfinished uploads in `tmp` that are older than 24 hours when it starts. It lists:

- files without a database row. Files that changed in the last 24 hours are listed apart and left alone, because every file removed with DELETE leaves one
- database rows without a file
- file records without an upload row. Opening one answers 404, and `--remove` keeps its file
- rows whose file has another size
- names in the folder it does not know
- how many uploads have no file record yet. A phone may still send that call, so these are never removed

`npm run files:check -- --remove` deletes only files without a row that have not changed for 24 hours. It takes the same per-file lock as an upload, so a file that is being stored is never removed. It removes nothing when the database knows none of the files in the folder, which usually means a wrong or empty database.

Exit code `0` means nothing was found, every old file without a row was removed, or only recent files, unknown names and unattached uploads. Exit code `1` means a row without a file, a file record without an upload row, a refused removal, a wrong size, an old file without a row that is still there, or a file it could not check or remove.

After you restore a backup, run it without `--remove` first. A restore can bring back an older database next to newer files, and those files would look old and unregistered.

The four seeded PDFs have rows and no file. Opening one answers 404, and `files:check` lists 4 rows without a file. Upload a file to try the screens.

### Files on Windows

Files are only tested on macOS so far. `FILES_DIR` must start with a drive letter, such as `C:\wrs\files`. The server does not check this: it also accepts `\wrs\files`, which then depends on the current drive. Antivirus software that holds a file can make an upload fail with `EPERM` or `EBUSY`. The server then answers 500 and rolls the row back. An online upload shows an error and must be repeated; a queued one is retried at the next sync. The server never renames over a file that has a row.

## Local database

`db:empty` and `db:seeded` rebuild database `wrs` in the container `wrs-postgres` on `127.0.0.1:55432`. Each run drops what was in it.

- All worktrees share this container and database. The last command wins.
- `--now` sets the date the seed data is built around. Give a time with a zone, such as `2026-12-15T09:00:00Z`. Without it, the current time is used.
- `db:seeded` rebuilds `wrs_oracle`, the database the seed rows are copied from, on every run and leaves it there.
- A reset refuses a database that is not local, or one these commands did not create.
- On a container name or port conflict, or after a new Postgres image, run `docker rm -f -v wrs-postgres`.
- The first image pull needs `~/.docker/bin` on your PATH.
- Never edit a migration in `server/src/db/migrations/` that has been applied. Add a new file.

## End-to-end tests

Playwright specs live in `ui/src/tests/e2e/`, one file per flow (`<domain>/<flow>.e2e.ts`). Every backend call a spec makes is served from a JSON fixture in `ui/src/tests/e2e/fixtures/`, captured from the hosted project and scrubbed, so a normal run never reaches a backend. The replay dev server points the app at a host that does not exist (`https://e2e.supabase.test`), and any call a spec did not mock fails the test.

```sh
npx -w ui playwright install chromium   # once per machine
npm run e2e                             # every spec, replayed from fixtures (dev server on :5191)
npm run e2e:node                        # the same specs with the app on the Node transport (:5193)
npm run e2e -- src/tests/e2e/auth       # one folder or file (paths are relative to ui/)
```

| Script | What it does |
| --- | --- |
| `npm run e2e` | run the specs against the fixtures, Supabase mode |
| `npm run e2e:node` | run the specs against the fixtures, Node mode |
| `npm run e2e:capture -- <files>` | run those specs against the hosted project (dev server on :5192) and rewrite the read fixtures they use |
| `npm run e2e:capture-writes [-- --only <fixture,...>]` | capture the write fixtures listed in every `ui/src/tests/e2e/**/writes.ts` |

Each run starts its own dev server and never reuses one. `E2E_PORT` changes the port.

### Run in Node mode

Node mode needs no server and no database. The same fixtures answer the calls.

```sh
E2E_PORT=5207 npm run e2e:node -- src/tests/e2e/owner/people   # one domain
npm run e2e:node                                               # every file
```

- A pull request that ports a domain runs that domain in both modes. The Supabase run covers every file.
- Fixtures are shared. The mock changes the address, the login and the error body. Never add a fixture for Node only.
- Port already used: another worktree is running. Set another `E2E_PORT`.
- A skipped test names the pull request that enables it. A file that only tests the Node transport is skipped in Supabase mode.
- In a spec, take paths from `support/backend.ts` (`rpcPath`, `authPath`, `filePath`, `scanPath`).

To run groups in parallel, start one Vite server and give it the values the tests use:

```sh
cd ui
VITE_BACKEND=node API_URL=http://127.0.0.1:9 VITE_SUPABASE_URL=https://e2e.supabase.test VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e BROWSER=none npx vite --port 5207 --strictPort --host 127.0.0.1
```

Then point each group at it, with its own output folder. Keep the same `VITE_BACKEND` for the server and the tests.

```sh
JEASH_QA_BASE_URL=http://127.0.0.1:5207 npm run e2e:node -- src/tests/e2e/owner/people --output=/tmp/wrs-people
```

### Add a spec

```ts
import { expect, test } from "../support/test.ts";

test.describe("Cashier drawer", () => {
  test.use({ user: "cashier" }); // signed in before the page loads; workspace defaults to the user's own

  test("shows the open drawer", async ({ page, supa }) => {
    supa.rpc("get_current_drawer", "drawer/current-cashier");
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/cashier");

    await expect(page.getByTestId("drawer-status")).toHaveText("Open");
  });
});
```

- Options: `user` (`owner`, `cashier`, `rider1`, `rider2`, `washer`, `helper`, `multi`; default `owner`), `workspace` (the active workspace, for a user with several), `isSignedIn: false` for the login screen.
- `supa.rpc(fn, response)` mocks `POST /rest/v1/rpc/<fn>` (`/api/rpc/<fn>` in Node mode). `response` is a fixture name, `{ fixture, transform, when }` (an edited copy, or only for calls whose arguments match `when`), or `{ status, body }` for a body the app ignores. The last matching mock wins. `supa.auth("token" | "logout" | "user", response)` does the same for the auth calls. In Node mode `token` is the login, and `user` does nothing because the Node server has no such call.
- `transform(body, args)` also gets the arguments the app sent, for a response that must echo them (the rider sync results echo each `opId`).
- `supa.file(objectId, { contentType, body })` serves a file download: `/storage/v1/object/files/<id>` in Supabase mode and `/api/files/<id>` in Node mode.
- `supa.calls(fn)` returns the arguments the app sent, for asserting a write. The generated types give arguments as `Json`; name the contract shape instead with `supa.calls<"create_walk_in_sale", { body: TWalkInSaleBody }>("create_walk_in_sale")`, or annotate the `when` / `transform` parameter (`when: ({ query }: { query: TSaleListQuery }) => ...`). `supa.fixture(fn, name)` returns a fixture body.
- Empty, error and boundary states are edits of a captured fixture (`transform`), or a captured error from a `writes.ts`, never a hand-written payload.
- Select elements by `data-qa` (`page.getByTestId(...)`). Add the attribute where the spec needs it, kebab-case `<component>-<part>`; an element rendered by a shared component gets it once, in that component.
- A test fails on any console error, failed request or HTTP status of 400 and above. Declare the ones a test expects with `qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/open_drawer/ })`.
- A screen that depends on today's date (Manila day, today's trip) fixes the clock to the capture time: `await page.clock.setFixedTime(capturedAt)` (the `capturedAt` fixture).

### Capture fixtures

Reads (`get_*`, `list_*`, `quote_*`, `preview_*`, `pull_snapshot`, `report_csv`) and Auth are captured by running the spec against the hosted project:

1. Put the project URL and publishable key in `ui/.env.local` (`npm run setup`) and the shared dev password in the root `.env` as `E2E_PASSWORD=`.
2. `npm run e2e:capture -- src/tests/e2e/<domain>/<flow>.e2e.ts`. The spec signs in as its user, every read it mocks by fixture name is fetched live and written to that fixture, and writes are still served from their fixtures. Sessions are cached in `.jeash/e2e-sessions.json` for an hour.
3. Run `npm run e2e` on the same files: they must pass from the files alone.
4. Read the fixture diff before committing. Emails are replaced and tokens redacted automatically; replace anything else personal by hand.

Writes are never sent from a spec. Add the call to the domain's `ui/src/tests/e2e/<domain>/writes.ts` (`export const WRITES: TWriteCapture[] = [{ fixture, user, fn, args }]`, type from `support/writes.ts`) with the arguments the spec sends, then run `npm run e2e:capture-writes` (needs `npx supabase link`). Each call runs as its user and workspace inside a subtransaction that is always rolled back, inside a transaction that is rolled back too, so nothing is ever written to the shared database. A domain error is captured with the status and body PostgREST would send (`409 drawer.open_exists`), which makes error states real captures too.

A capture that gets `500 57014` (statement timeout) means the hosted database was busy: the fixture is left as it was and the test fails, so run it again.

## Logins

Every seeded account uses the shared dev password `wrs12345`.

| Username | Name | Roles |
| --- | --- | --- |
| `owner` | Demo Owner | owner, cashier, rider, washer, helper |
| `cashier` | Ligaya Santos | cashier |
| `rider1` | Mario Cruz | rider |
| `rider2` | Ramil Bautista | rider |
| `washer` | Boyet Reyes | washer |
| `helper` | Fernando Dela Cruz | helper |
| `multi` | Corazon Villanueva | cashier, rider |

## Hosted project

Every environment shares one hosted project, so test data persists: clean it up by record id, never by name.

| Command | Who | What |
| --- | --- | --- |
| `npx supabase db push --linked --dry-run` | lead only | list the migrations that would be applied |
| `npx supabase db push --linked` | lead only | apply them |
| `npx supabase db push --linked --include-seed` | lead only | apply them and run the seed files in `supabase/config.toml` `[db.seed]` |
| `npm run db:verify -- [--apply <files>] [--seed <files>] [--test <files>] [--name <label>]` | anyone | run migrations, seeds and pgTAP tests in one transaction that always rolls back; needs Docker running (`npm run db:verify -- --help`) |

Never run `supabase db reset`, `supabase config push` or `supabase migration repair` against the hosted project.

The lead sets these hosted settings in the Dashboard (or through the Management API), not through `config.toml`:

- Exposed schemas: `api` only
- Email signups: disabled
- Minimum password length: 8
- JWT expiry (`jwt_exp`): 604800 seconds
