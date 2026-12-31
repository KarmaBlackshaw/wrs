import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { test as base, expect, type Request, type Route } from "@playwright/test";
import { createClient, type Session } from "@supabase/supabase-js";
import type { TMe, TWorkspace } from "@wrs/contract/auth";

import type { TApiReturns } from "../../../types/database.ts";
import { AUTH_STATE_KEY, AUTH_STORAGE_KEY } from "../../../constants/auth.ts";
import { API_URL_PATTERN, AUTH_PREFIX, authPath, filePathOrSkip, rpcPath, toWire, type TAuthEndpoint } from "./backend.ts";
import { extendQa, readFixture, scrubJson, writeFixture } from "./qa-support.mjs";
import { READ_RPC, scrubRpc, type TRpc, type TRpcArgs } from "./rpc.ts";
import { E2E_USERS, type TE2EUser } from "./users.ts";

export const FIXTURES_DIR = "src/tests/e2e/fixtures";

export const IS_CAPTURE = process.env.E2E_CAPTURE === "1";

type TMockInit<TBody, TArgs> =
  | string
  | {
      fixture?: string;
      status?: number;
      body?: unknown;
      transform?: (body: TBody, args: TArgs) => unknown;
      when?: (args: TArgs) => boolean;
    };

export type TRpcResponse<TFn extends TRpc, TArgs = TRpcArgs<TFn>> = TMockInit<TApiReturns[TFn], TArgs>;

type TServed = { status: number; body: unknown; headers?: Record<string, string> } | { status: number; raw: string | Buffer; headers: Record<string, string> };

type TMock = {
  path: string;
  isLive: boolean;
  fixture?: string;
  matches: (request: Request) => boolean;
  respond: (request: Request) => TServed | undefined;
};

type TSignedIn = { session: Session; me: TMe };

const SESSION_TTL_SECONDS = 24 * 60 * 60;

// supabase-js reads the error code from a different body field unless the response names its API version.
const KEPT_HEADERS = ["x-supabase-api-version"];

const SESSIONS_FILE = "../.jeash/e2e-sessions.json";

const SESSION_REUSE_MARGIN_SECONDS = 10 * 60;

function parseBody(request: Request) {
  const text = request.postData();

  if (text == null || text === "") {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function requireEnv(key: string) {
  const value = process.env[key];

  if (value == null || value === "") {
    throw new Error(`E2E capture needs ${key}: add it to the gitignored ui/.env.local or root .env (see README § End-to-end tests)`);
  }

  return value;
}

function readSessions(): Partial<Record<TE2EUser, TSignedIn>> {
  if (!existsSync(SESSIONS_FILE)) {
    return {};
  }

  try {
    return JSON.parse(readFileSync(SESSIONS_FILE, "utf8"));
  } catch {
    return {};
  }
}

function isFresh({ session }: TSignedIn) {
  return session.expires_at != null && session.expires_at - SESSION_REUSE_MARGIN_SECONDS > Date.now() / 1000;
}

async function signIn(user: TE2EUser): Promise<TSignedIn> {
  const sessions = readSessions();
  const cached = sessions[user];

  if (cached != null && isFresh(cached)) {
    return cached;
  }

  const client = createClient(requireEnv("VITE_SUPABASE_URL"), requireEnv("VITE_SUPABASE_PUBLISHABLE_KEY"), {
    db: { schema: "api" },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email: `${user}@wrs.invalid`, password: requireEnv("E2E_PASSWORD") });

  if (error != null) {
    throw new Error(`E2E capture: sign-in as ${user} failed: ${error.message}`);
  }

  const { data: me, error: meError } = await client.rpc("get_me");

  if (meError != null) {
    throw new Error(`E2E capture: get_me as ${user} failed: ${meError.message}`);
  }

  writeFixture(FIXTURES_DIR, `session/${user}`, { status: 200, body: scrubRpc(me), capturedAt: new Date().toISOString() });

  const result = { session: data.session, me };

  mkdirSync(dirname(SESSIONS_FILE), { recursive: true });
  writeFileSync(SESSIONS_FILE, JSON.stringify({ ...sessions, [user]: result }));

  return result;
}

function replaySession(user: TE2EUser) {
  const fixture = readFixture<TMe>(FIXTURES_DIR, `session/${user}`);

  if (fixture == null) {
    throw new Error(`no fixture session/${user}.json: capture it with npm run e2e:capture`);
  }

  const me = fixture.body;
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;

  const session = {
    access_token: "e2e-access-token",
    refresh_token: "e2e-refresh-token",
    token_type: "bearer",
    expires_in: SESSION_TTL_SECONDS,
    expires_at: expiresAt,
    user: {
      id: me.id,
      aud: "authenticated",
      role: "authenticated",
      email: `${user}@wrs.invalid`,
      app_metadata: {},
      user_metadata: {},
      created_at: fixture.capturedAt,
    },
  };

  return { session, me };
}

function readCapturedAt(user: TE2EUser): string {
  return readFixture(FIXTURES_DIR, `session/${user}`)?.capturedAt ?? new Date().toISOString();
}

function freshTokenBody(body: Record<string, unknown>) {
  const expiresIn = typeof body.expires_in === "number" ? body.expires_in : SESSION_TTL_SECONDS;

  return { ...body, expires_at: Math.floor(Date.now() / 1000) + expiresIn };
}

function createSupabaseMock() {
  const mocks: TMock[] = [];
  const requests: Request[] = [];
  const problems: string[] = [];
  const captured = new Set<string>();
  const pending = new Set<Promise<unknown>>();

  function add<TBody, TArgs>({
    path,
    isLive,
    init,
    refresh,
  }: {
    path: string;
    isLive: boolean;
    init: TMockInit<TBody, TArgs>;
    refresh?: (body: TBody) => TBody;
  }) {
    const mock = typeof init === "string" ? { fixture: init } : init;
    const { fixture, status, body, transform, when } = { status: undefined, body: undefined, transform: undefined, when: undefined, ...mock };

    if (fixture == null && status == null) {
      throw new Error(`supa mock ${path}: give a fixture name, { fixture, transform?, when? } or { status, body }`);
    }

    mocks.push({
      path,
      isLive,
      fixture,
      matches: (request) => when == null || when(parseBody(request)),
      respond: (request) => {
        if (fixture == null) {
          return { status: status ?? 200, body: body ?? null };
        }

        const data = readFixture<TBody>(FIXTURES_DIR, fixture);

        if (data == null) {
          return undefined;
        }

        const served = refresh != null ? refresh(data.body) : data.body;

        return {
          status: status ?? data.status,
          headers: data.headers,
          body: transform != null ? transform(structuredClone(served), parseBody(request)) : served,
        };
      },
    });
  }

  async function fetchLive(route: Route) {
    try {
      const response = await route.fetch();

      return response;
    } catch {
      return undefined;
    }
  }

  async function capture({ route, fixture, path }: { route: Route; fixture: string; path: string }) {
    const response = await fetchLive(route);

    if (response == null) {
      problems.push(`live ${path} for ${fixture}.json never answered before the test ended: wait for the data it shows`);

      return undefined;
    }

    const status = response.status();
    const text = await response.text();
    const scrub = path.startsWith(AUTH_PREFIX) ? scrubJson : scrubRpc;
    const headers = Object.fromEntries(Object.entries(response.headers()).filter(([name]) => KEPT_HEADERS.includes(name)));

    if (status >= 500 || (status === 401 && !path.startsWith(AUTH_PREFIX))) {
      problems.push(`live ${path} answered ${status} (${text.slice(0, 120)}): ${fixture}.json left as it was, capture again`);

      return response;
    }

    try {
      writeFixture(FIXTURES_DIR, fixture, { status, headers, body: scrub(JSON.parse(text)) });
    } catch {
      writeFixture(FIXTURES_DIR, fixture, { status, headers, body: scrubRpc(text) });
    }

    return response;
  }

  async function handle(route: Route) {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const mock = mocks.findLast(({ path, matches }) => path === pathname && matches(request));

    requests.push(request);

    if (mock == null) {
      if (IS_CAPTURE && pathname.startsWith(AUTH_PREFIX)) {
        return route.continue();
      }

      return route.fallback();
    }

    const isAuth = pathname.startsWith(AUTH_PREFIX);

    if (IS_CAPTURE && mock.isLive && mock.fixture != null && (isAuth || !captured.has(mock.fixture))) {
      captured.add(mock.fixture);

      const capturing = capture({ route, fixture: mock.fixture, path: pathname });

      pending.add(capturing);

      const live = await capturing;

      pending.delete(capturing);

      // The app needs the real tokens to keep capturing; the saved fixture has them redacted.
      if (live != null && isAuth) {
        return route.fulfill({ response: live });
      }
    }

    const served = mock.respond(request);

    if (served == null) {
      const hint = mock.isLive ? "run npm run e2e:capture" : "add it to <domain>/writes.ts and run npm run e2e:capture-writes";

      problems.push(`missing fixture ${mock.fixture}.json for ${request.method()} ${pathname}: ${hint}`);

      return route.abort();
    }

    const headers = { ...served.headers, "access-control-expose-headers": Object.keys(served.headers ?? {}).join(", ") };

    if ("raw" in served) {
      return route.fulfill({ status: served.status, headers, body: served.raw });
    }

    const wire = toWire({ path: pathname, status: served.status, body: served.body });

    return route.fulfill({ status: wire.status, headers, contentType: "application/json", body: JSON.stringify(wire.body) });
  }

  function argsOf(path: string) {
    return requests.filter((request) => new URL(request.url()).pathname === path).map(parseBody);
  }

  return {
    problems,
    handle,
    async settle() {
      await Promise.allSettled([...pending]);
    },
    rpc<TFn extends TRpc, TArgs = TRpcArgs<TFn>>(fn: TFn, response: TRpcResponse<TFn, TArgs>) {
      add({ path: rpcPath(fn), isLive: READ_RPC.test(fn), init: response });
    },
    auth(endpoint: TAuthEndpoint, response: TMockInit<unknown, unknown>) {
      const path = authPath(endpoint);

      if (path == null) {
        return;
      }

      add({ path, isLive: endpoint !== "logout", init: response, refresh: endpoint === "token" ? freshTokenBody : undefined });
    },
    file(objectId: string, { contentType, body }: { contentType: string; body: string | Buffer }) {
      mocks.push({
        path: filePathOrSkip(objectId),
        isLive: false,
        matches: () => true,
        respond: () => ({ status: 200, headers: { "content-type": contentType }, raw: body }),
      });
    },
    async session(user: TE2EUser) {
      if (IS_CAPTURE) {
        await signIn(user);
      }

      add({ path: rpcPath("get_me"), isLive: false, init: `session/${user}` });
    },
    calls<TFn extends TRpc, TArgs = TRpcArgs<TFn>>(fn: TFn): TArgs[] {
      return argsOf(rpcPath(fn));
    },
    authCalls(endpoint: TAuthEndpoint) {
      const path = authPath(endpoint);

      return path != null ? argsOf(path) : [];
    },
    fixture<TFn extends TRpc>(_fn: TFn, name: string): TApiReturns[TFn] {
      const data = readFixture<TApiReturns[TFn]>(FIXTURES_DIR, name);

      if (data == null) {
        throw new Error(`no fixture ${name}.json`);
      }

      return data.body;
    },
  };
}

function seedSession({ storageKey, stateKey, session, auth }: { storageKey: string; stateKey: string; session: unknown; auth: unknown }) {
  if (sessionStorage.getItem("e2e-seeded") != null) {
    return;
  }

  sessionStorage.setItem("e2e-seeded", "1");
  localStorage.setItem(storageKey, JSON.stringify(session));
  localStorage.setItem(stateKey, JSON.stringify(auth));
}

const qaTest = extendQa(base, { expect, api: { match: API_URL_PATTERN, fixturesDir: FIXTURES_DIR, capture: false } });

export const test = qaTest.extend<
  { user: TE2EUser; isSignedIn: boolean; workspace: TWorkspace | undefined; supa: ReturnType<typeof createSupabaseMock>; capturedAt: string; session: void },
  object
>({
  user: ["owner", { option: true }],
  isSignedIn: [true, { option: true }],
  workspace: [undefined, { option: true }],
  supa: [
    async ({ page, qaApi }, use, testInfo) => {
      const mock = createSupabaseMock();

      mock.rpc("get_offline_functions", "sync/offline-functions");

      await page.route(
        (url) => API_URL_PATTERN.test(url.href) && qaApi != null,
        (route) => mock.handle(route)
      );

      await use(mock);
      await mock.settle();

      if (mock.problems.length > 0) {
        await testInfo.attach("supa", { body: mock.problems.join("\n"), contentType: "text/plain" });
        throw new Error(`supa: ${mock.problems.join("; ")}`);
      }
    },
    { auto: true },
  ],
  capturedAt: async ({ user }, use) => {
    await use(IS_CAPTURE ? new Date().toISOString() : readCapturedAt(user));
  },
  session: [
    async ({ page, user, isSignedIn, workspace, supa }, use) => {
      if (isSignedIn) {
        const { session, me } = IS_CAPTURE ? await signIn(user) : replaySession(user);
        const activeWorkspace = workspace ?? E2E_USERS[user];

        await supa.session(user);
        await page.addInitScript(seedSession, { storageKey: AUTH_STORAGE_KEY, stateKey: AUTH_STATE_KEY, session, auth: { activeWorkspace, me } });
      }

      await use();
    },
    { auto: true },
  ],
});

export type TSupabaseMock = ReturnType<typeof createSupabaseMock>;

export { expect };
