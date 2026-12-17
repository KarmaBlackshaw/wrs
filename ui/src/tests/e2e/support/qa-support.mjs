#!/usr/bin/env node
// Dependency-free QA support for jeash:qa — vendorable into a repo's existing Playwright suite (copy this one file).
//   createLedger   per-run test-data ledger over a project-supplied fixture adapter: cleans only what it created, by id
//   createGuard    console / network assertions with explicit expected failures, sanitized diagnostics
//   createApiMock  every API call served from committed, scrubbed fixtures; E2E_CAPTURE=1 records them from staging GETs
//   extendQa       Playwright fixtures (qaGuard auto, qaApi auto with `api`, qaData, qaShot) built on the caller's own `test` / `expect`
//   node qa-support.mjs cleanup --ledger <file> --adapter <module>   retry cleanup from a ledger a crashed run left
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const SECRET = /(bearer\s+)[\w.~+/=-]+|eyJ[\w-]+\.[\w-]+\.[\w-]+|((?:token|key|secret|password|passwd|auth|session|code|signature)=)[^&\s"']+/gi
export const redact = (s) => String(s ?? '').replace(SECRET, (m, bearer, key) => `${bearer ?? key ?? ''}[redacted]`)
const clip = (s, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s)

export function sanitizeUrl(raw) {
  try {
    const u = new URL(raw)
    return redact(`${u.origin}${u.pathname}${u.search ? '?…' : ''}`).replace(/[^/@\s]+@[^/\s]+/g, '[email]')
  } catch {
    return clip(redact(raw), 120)
  }
}

export function validateAdapter(adapter) {
  if (!adapter || typeof adapter.create !== 'function' || typeof adapter.delete !== 'function' || !adapter.name)
    throw new Error('fixture adapter must export name, environment, create(kind, data, ctx) → { id } and delete(kind, id, ctx)')
  if (!adapter.environment || /prod/i.test(adapter.environment))
    throw new Error(`fixture adapter ${adapter.name} targets "${adapter.environment ?? 'unset'}": only a declared non-production environment is allowed`)
}

export function createLedger({ adapter, runId, file, records = [] }) {
  validateAdapter(adapter)
  const persist = () => {
    if (!file) return
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, `${JSON.stringify({ runId, adapter: adapter.name, environment: adapter.environment, records }, null, 2)}\n`)
  }
  return {
    runId,
    file,
    records,
    track(kind, id) {
      if (id == null) throw new Error(`ledger: a ${kind} record has no id to clean up by`)
      records.push({ kind, id: String(id) })
      persist()
    },
    async create(kind, data = {}) {
      const rec = await adapter.create(kind, data, { runId })
      if (rec?.id == null) throw new Error(`adapter ${adapter.name}.create(${kind}) returned no id`)
      this.track(kind, rec.id)
      return rec
    },
    async cleanup() {
      const failures = []
      for (const r of [...records].reverse().filter((x) => !x.deleted)) {
        try {
          await adapter.delete(r.kind, r.id, { runId })
          r.deleted = true
        } catch (e) {
          failures.push({ kind: r.kind, id: r.id, error: clip(redact(e?.message ?? e)) })
        }
      }
      persist()
      return { deleted: records.filter((r) => r.deleted).length, failures }
    },
  }
}

export function loadLedger(file, adapter) {
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  if (saved.adapter !== adapter.name) throw new Error(`ledger ${file} belongs to adapter ${saved.adapter}, not ${adapter.name}`)
  return createLedger({ adapter, runId: saved.runId, file, records: saved.records })
}

const KINDS = ['pageerror', 'console', 'requestfailed', 'http']

export function createGuard() {
  const events = []
  const expected = []
  const matches = (x, e) =>
    x.kind === e.kind && (x.status == null || x.status === e.status) && (!x.url || x.url.test(e.rawUrl ?? '')) && (!x.text || x.text.test(e.rawText ?? ''))
  return {
    expect(spec) {
      if (!KINDS.includes(spec?.kind)) throw new Error(`qaGuard.expect: kind must be one of ${KINDS.join(', ')}`)
      if (!spec.url && !spec.text) throw new Error('qaGuard.expect: an expected failure needs a url or text matcher, never a blanket ignore')
      if (spec.kind === 'http' && spec.status == null) throw new Error('qaGuard.expect: an expected http failure needs its status')
      expected.push({ ...spec, hits: 0 })
    },
    record(e) {
      const x = expected.find((m) => matches(m, e))
      if (x) x.hits++
      events.push({
        kind: e.kind,
        class: e.kind === 'http' ? (e.status >= 500 ? 'server-error' : 'client-error') : e.kind === 'requestfailed' ? 'transport' : 'runtime',
        status: e.status,
        method: e.method,
        url: e.rawUrl ? sanitizeUrl(e.rawUrl) : undefined,
        text: e.rawText ? clip(redact(e.rawText)) : undefined,
        expected: !!x,
      })
    },
    verdict() {
      const unexpected = events.filter((e) => !e.expected)
      const missing = expected.filter((x) => !x.hits).map((x) => ({ kind: x.kind, status: x.status, url: x.url?.toString(), text: x.text?.toString() }))
      return { ok: !unexpected.length && !missing.length, unexpected, missing, expectedSeen: events.length - unexpected.length }
    },
    report() {
      const v = this.verdict()
      const line = (e) => `${e.class} ${e.kind}${e.status ? ` ${e.status}` : ''}${e.method ? ` ${e.method}` : ''}${e.url ? ` ${e.url}` : ''}${e.text ? ` — ${e.text}` : ''}`
      return [
        `qa-guard: ${v.ok ? 'ok' : 'FAIL'} · ${v.unexpected.length} unexpected · ${v.missing.length} expected-but-missing · ${v.expectedSeen} expected seen`,
        ...v.unexpected.map((e) => `unexpected: ${line(e)}`),
        ...v.missing.map((m) => `expected but never seen: ${JSON.stringify(m)}`),
      ].join('\n')
    },
  }
}

export function watchPage(page, guard) {
  page.on('pageerror', (err) => guard.record({ kind: 'pageerror', rawText: err?.message ?? String(err) }))
  page.on('console', (msg) => {
    // The browser echoes every failed load as a console error; the response / requestfailed events already carry them.
    if (msg.type() === 'error' && !/^Failed to load resource:/.test(msg.text()))
      guard.record({ kind: 'console', rawText: msg.text(), rawUrl: msg.location()?.url })
  })
  page.on('requestfailed', (req) => guard.record({ kind: 'requestfailed', method: req.method(), rawUrl: req.url(), rawText: req.failure()?.errorText }))
  page.on('response', (res) => {
    if (res.status() >= 400) guard.record({ kind: 'http', status: res.status(), method: res.request().method(), rawUrl: res.url() })
  })
}

export function pathPattern(pattern) {
  if (pattern instanceof RegExp) return pattern
  const src = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\?/g, '\\?')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/?]*')
    .replace(/\u0000/g, '.*')
  return new RegExp(`^${src}$`)
}

const SECRET_KEY = /token|secret|password|passwd|api[-_]?key|authorization|session|signature/i
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const fnv = (s) => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16).padStart(8, '0')
}

export function scrubJson(value) {
  if (Array.isArray(value)) return value.map(scrubJson)
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_KEY.test(k) && typeof v === 'string' ? '[redacted]' : scrubJson(v)]))
  if (typeof value !== 'string') return value
  return EMAIL.test(value) ? `user-${fnv(value.toLowerCase())}@example.test` : redact(value)
}

export function readFixture(dir, name) {
  const file = join(dir, `${name}.json`)
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined
}

export function writeFixture(dir, name, data) {
  const file = join(dir, `${name}.json`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
}

export function createApiMock({ fixturesDir, capture = false, read = readFixture, write = writeFixture }) {
  const mocks = []
  const calls = []
  const problems = []
  const target = (pattern, u) => (typeof pattern === 'string' && pattern.includes('?') ? `${u.pathname}${u.search}` : u.pathname)
  const find = (method, u) => mocks.findLast((m) => (m.method === '*' || m.method === method) && m.re.test(target(m.pattern, u)))
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  const parse = (text) => {
    try {
      return text ? JSON.parse(text) : undefined
    } catch {
      return text
    }
  }
  return {
    problems,
    mock(method, pattern, response) {
      const res = typeof response === 'string' ? { fixture: response } : response
      if (!res || (res.fixture == null && res.status == null)) throw new Error(`qaApi.mock ${method} ${pattern}: give a fixture name, { fixture, status?, transform? } or { status, body }`)
      mocks.push({ method: method.toUpperCase(), pattern, re: pathPattern(pattern), res })
    },
    fixture(name) {
      const data = read(fixturesDir, name)
      if (!data) throw new Error(`qaApi: no fixture ${name}.json in ${fixturesDir} — capture it with E2E_CAPTURE=1`)
      return structuredClone(data.body)
    },
    calls(method, pattern) {
      const re = pathPattern(pattern)
      return calls.filter((c) => c.method === method.toUpperCase() && re.test(typeof pattern === 'string' && pattern.includes('?') ? c.path : c.path.split('?')[0]))
    },
    async handle(route) {
      const req = route.request()
      const method = req.method()
      const u = new URL(req.url())
      calls.push({ method, path: `${u.pathname}${u.search}`, body: parse(req.postData()) })
      const m = find(method, u)
      if (!m) {
        problems.push(`unmocked ${method} ${u.pathname}`)
        return capture && method === 'GET' ? route.continue() : route.abort()
      }
      const { fixture, status, body, transform } = m.res
      if (fixture == null) return json(route, status, body)
      let data = read(fixturesDir, fixture)
      if (capture && method === 'GET') {
        const real = await route.fetch()
        const parsed = parse(await real.text())
        if (typeof parsed !== 'object' || parsed === null) {
          problems.push(`capture ${method} ${u.pathname}: response is not JSON, nothing saved`)
          return route.fulfill({ response: real })
        }
        data = { status: real.status(), body: scrubJson(parsed) }
        write(fixturesDir, fixture, data)
      }
      if (!data) {
        problems.push(
          capture
            ? `capture never sends ${method} ${u.pathname}: save its response as ${fixture}.json from a staging check first`
            : `missing fixture ${fixture}.json for ${method} ${u.pathname} — capture it with E2E_CAPTURE=1`,
        )
        return route.abort()
      }
      return json(route, status ?? data.status, transform ? transform(structuredClone(data.body)) : data.body)
    },
  }
}

function upsertShotRow(outDir, name, url) {
  const file = join(outDir, 'shots.md')
  const route = (() => {
    try {
      const u = new URL(url)
      return redact(`${u.pathname}${u.search}`)
    } catch {
      return redact(url)
    }
  })()
  const rows = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| file ')) : []
  const kept = rows.filter((l) => !l.startsWith(`| ${name}.png |`))
  writeFileSync(file, ['| file | route | page-state |', '|---|---|---|', ...kept, `| ${name}.png | ${route} | ${name} |`, ''].join('\n'))
}

export function extendQa(base, { expect, adapter, api, runId = process.env.JEASH_QA_RUN_ID ?? `qa-${Date.now()}`, outDir = '.jeash', viewport = { width: 1200, height: 936 } } = {}) {
  return base.extend({
    qaApi: [
      async ({ page }, use, testInfo) => {
        if (!api?.match || !api?.fixturesDir) throw new Error('qaApi needs extendQa(test, { api: { match: <RegExp on the request URL>, fixturesDir } })')
        const capture = api.capture ?? process.env.E2E_CAPTURE === '1'
        if (capture && process.env.JEASH_QA) throw new Error('qaApi: refusing E2E_CAPTURE inside a QA run; capturing fixtures is an authoring step')
        const mock = createApiMock({ fixturesDir: api.fixturesDir, capture })
        await page.route((url) => api.match.test(url.href), (route) => mock.handle(route))
        await use(mock)
        await testInfo.attach('qa-api', { body: mock.problems.join('\n') || 'every API call mocked', contentType: 'text/plain' })
        if (mock.problems.length) throw new Error(`qaApi: ${mock.problems.join('; ')}`)
      },
      { auto: !!api },
    ],
    qaGuard: [
      async ({ page }, use, testInfo) => {
        const guard = createGuard()
        watchPage(page, guard)
        await use(guard)
        const report = guard.report()
        await testInfo.attach('qa-guard', { body: report, contentType: 'text/plain' })
        if (!guard.verdict().ok) throw new Error(report)
      },
      { auto: true },
    ],
    qaData: async ({}, use, testInfo) => {
      if (!adapter) throw new Error('qaData needs a fixture adapter: extendQa(test, { adapter })')
      const id = `${runId}-${testInfo.testId}`
      const ledger = createLedger({ adapter, runId: id, file: join(outDir, `fixtures-${id}.json`) })
      try {
        await use(ledger)
      } finally {
        const { deleted, failures } = await ledger.cleanup()
        await testInfo.attach('qa-data', { body: `created ${ledger.records.length} · deleted ${deleted} · ledger ${ledger.file}`, contentType: 'text/plain' })
        if (failures.length)
          throw new Error(`qaData cleanup failed for ${failures.map((f) => `${f.kind}#${f.id}: ${f.error}`).join('; ')} — retry: node qa-support.mjs cleanup --ledger ${ledger.file} --adapter <module>`)
      }
    },
    qaShot: async ({ page }, use, testInfo) => {
      await use(async (name, { baseline = false, fullPage = false } = {}) => {
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) throw new Error(`qaShot: name "${name}" must be kebab-case <page>-<state>`)
        const size = page.viewportSize()
        if (size?.width !== viewport.width || size?.height !== viewport.height) await page.setViewportSize(viewport)
        mkdirSync(outDir, { recursive: true })
        const path = join(outDir, `${name}.png`)
        await page.screenshot({ path, fullPage })
        upsertShotRow(outDir, name, page.url())
        if (baseline) {
          if (!expect) throw new Error('qaShot baseline compare needs extendQa(test, { expect })')
          const writes = ['all', 'changed', 'missing'].includes(testInfo.config.updateSnapshots)
          if (writes && process.env.JEASH_QA)
            throw new Error(`qaShot: refusing updateSnapshots=${testInfo.config.updateSnapshots} in a QA run; approving a baseline is the owner's call, never QA's`)
          const approved = testInfo.snapshotPath(`${name}.png`, { kind: 'screenshot' })
          if (!writes && !existsSync(approved)) throw new Error(`qaShot: no approved baseline ${approved}; the owner approves one deliberately, QA never creates it`)
          await expect(page).toHaveScreenshot(`${name}.png`)
        }
        return path
      })
    },
  })
}

async function cli(argv) {
  const at = (f) => argv[argv.indexOf(f) + 1]
  if (argv[0] !== 'cleanup' || !argv.includes('--ledger') || !argv.includes('--adapter')) {
    console.error('usage: qa-support.mjs cleanup --ledger <fixtures-*.json> --adapter <adapter module>')
    process.exit(2)
  }
  const mod = await import(pathToFileURL(resolve(at('--adapter'))).href)
  const ledger = loadLedger(at('--ledger'), mod.default ?? mod)
  const { deleted, failures } = await ledger.cleanup()
  console.log(`cleanup ${ledger.file}: ${deleted}/${ledger.records.length} deleted${failures.map((f) => `\nFAILED ${f.kind}#${f.id}: ${f.error}`).join('')}`)
  process.exit(failures.length ? 1 : 0)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) cli(process.argv.slice(2))
