import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { DELETE_PATH, apply, createArchivedSessionDeleter, createDeleteRouteHandler } from '../index.js'

const temporaryRoots = []
process.on('exit', () => {
  for (const root of temporaryRoots) {
    try { fs.rmSync(root, { recursive: true, force: true }) } catch {}
  }
})

function tempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  temporaryRoots.push(dir)
  return path.join(fs.realpathSync(dir), '')
}

function writeSession(root, cwdName, sessionId, filename = 'session.v4.jsonl.zstd') {
  const directory = path.join(root, cwdName, sessionId)
  fs.mkdirSync(directory, { recursive: true })
  const file = path.join(directory, filename)
  fs.writeFileSync(file, 'session-bytes')
  return { directory, file }
}

function setup(options = {}) {
  const root = options.root ?? tempDir('sam-root-')
  const records = new Map()
  for (const entry of options.sessions ?? []) {
    const written = writeSession(root, entry.cwdName, entry.sessionId, entry.filename)
    records.set(entry.sessionId, {
      location: { kind: 'jsonl', path: written.file },
      directory: written.directory,
      ...(entry.snapshotExtra ?? {}),
    })
  }
  const archived = [...(options.archived ?? [])]
  const pinned = [...(options.pinned ?? [])]
  const workspaces = (options.workspaces ?? []).map(workspace => ({
    id: workspace.id,
    path: workspace.path ?? path.join(root, workspace.id),
    title: workspace.id,
    sessionIds: [...workspace.sessionIds],
    async detachSession(sessionId) {
      calls.push(['detach', workspace.id, sessionId])
      this.sessionIds = this.sessionIds.filter(id => id !== sessionId)
    },
  }))
  const calls = []
  const cacheRecords = new Set(options.cacheRecords ?? [])
  const liveSessions = new Map(options.liveSessions ?? [])
  const liveAgents = new Map(options.liveAgents ?? [])
  const activities = options.activities ?? {}
  let cacheFailure = options.cacheFailure === true
  const cacheTable = {
    async delete(sessionId) {
      calls.push(['cache.delete', sessionId])
      if (cacheFailure) throw new Error('simulated cache write failure')
      return cacheRecords.delete(sessionId)
    },
  }
  const ctx = {
    sessionPersistence: {
      config: options.config === null ? undefined : { root },
      async stat(sessionId) {
        calls.push(['stat', sessionId])
        if (!records.has(sessionId)) return undefined
        const record = records.get(sessionId)
        // A real cold lookup finds nothing once the session-owned artifact has been removed.
        if (record.location && typeof record.location.path === 'string' && !fs.existsSync(record.location.path)) return undefined
        const location = options.locationOverride?.[sessionId] ?? record.location
        return {
          header: { id: sessionId, cwd: path.join(root, 'proj') },
          location,
          ...(record.snapshotExtra ?? {}),
        }
      },
    },
    sessions: { get: id => liveSessions.get(id) },
    workspaceRegistry: {
      get archivedSessionIds() { return [...archived] },
      get pinnedSessionIds() { return [...pinned] },
      list() { return workspaces },
      async unarchiveSession(sessionId) {
        calls.push(['unarchive', sessionId])
        const at = archived.indexOf(sessionId)
        if (at !== -1) archived.splice(at, 1)
      },
      async unpinSession(sessionId) {
        calls.push(['unpin', sessionId])
        const at = pinned.indexOf(sessionId)
        if (at !== -1) pinned.splice(at, 1)
      },
    },
    async waterfall(event, request, next) {
      calls.push(['waterfall', event, request.sessionId])
      return activities[request.sessionId] ?? await next()
    },
    get(name) {
      if (name === 'agents') return { get: id => liveAgents.get(id) }
      if (name === 'storageDomain') {
        return { get: domain => domain === 'session_projcache' ? { table: table => table === 'sessions' ? cacheTable : undefined } : undefined }
      }
      if (name === 'sessionQuery') return options.sessionQuery
      if (name === 'sessionProjectionCache') return options.cacheService
      return undefined
    },
  }
  if (options.connection !== undefined) {
    const baseGet = ctx.get
    ctx.get = name => name === 'connection' ? options.connection : baseGet(name)
  }
  return {
    ctx,
    root,
    records,
    archived,
    pinned,
    workspaces,
    calls,
    cacheRecords,
    liveSessions,
    liveAgents,
    setCacheFailure(value) { cacheFailure = value },
    deleter: createArchivedSessionDeleter(ctx),
  }
}

function mockResponse() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    end(chunk) { if (chunk !== undefined) this.body += String(chunk) },
  }
}

function mockRequest({ method = 'POST', headers = { 'content-type': 'application/json' }, body = '' } = {}) {
  const req = Readable.from(body === '' ? [] : [Buffer.from(body)])
  req.method = method
  req.headers = headers
  return req
}

// 1. A full deletion removes the session-owned directory, cache, workspace membership, pin, and archive state.
{
  const test = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    pinned: ['s1'],
    cacheRecords: ['s1'],
    workspaces: [{ id: 'ws', sessionIds: ['s1', 's2'] }],
  })
  const result = await test.deleter(['s1'])
  assert.deepEqual(result, { results: [{ session_id: 's1', status: 'deleted' }], summary: { deleted: 1, failed: 0 } })
  assert.equal(fs.existsSync(path.join(test.root, 'proj', 's1')), false)
  assert.deepEqual(test.archived, [])
  assert.deepEqual(test.workspaces[0].sessionIds, ['s2'])
  assert.deepEqual(test.pinned, [])
  assert.equal(test.cacheRecords.has('s1'), false)
  assert.deepEqual(test.workspaces[0].sessionIds, ['s2'])
  const kinds = test.calls.map(call => call[0])
  assert.ok(kinds.includes('waterfall'))
  assert.ok(kinds.indexOf('cache.delete') < kinds.indexOf('unarchive'))
}

// 2. Unarchived sessions are refused before touching files or metadata.
{
  const test = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's2' }],
    archived: [],
    cacheRecords: ['s2'],
    workspaces: [{ id: 'ws', sessionIds: ['s2'] }],
  })
  const result = await test.deleter(['s2'])
  assert.equal(result.results[0].status, 'not_archived')
  assert.equal(fs.existsSync(path.join(test.root, 'proj', 's2')), true)
  assert.deepEqual(test.archived, [])
  assert.deepEqual(test.workspaces[0].sessionIds, ['s2'])
  assert.equal(test.cacheRecords.has('s2'), true)
}

// 3. A running activity family or a loaded Agent/Session refuses deletion.
{
  const active = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    activities: { s1: [{ kind: 'turn' }, { kind: 'subagent' }] },
  })
  assert.equal((await active.deleter(['s1'])).results[0].status, 'active')
  assert.equal(fs.existsSync(path.join(active.root, 'proj', 's1')), true)
  assert.deepEqual(active.archived, ['s1'])

  const loadedSession = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    liveSessions: [['s1', { id: 's1' }]],
  })
  assert.equal((await loadedSession.deleter(['s1'])).results[0].status, 'in_use')
  assert.equal(fs.existsSync(path.join(loadedSession.root, 'proj', 's1')), true)

  const loadedAgent = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    liveAgents: [['s1', { id: 's1' }]],
  })
  assert.equal((await loadedAgent.deleter(['s1'])).results[0].status, 'in_use')
  assert.equal(fs.existsSync(path.join(loadedAgent.root, 'proj', 's1')), true)
}

// 4. Unknown storage layouts and paths outside the configured root are refused without deleting anything.
{
  const test = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    locationOverride: { s1: { kind: 'sqlite', path: path.join('other', 's1') } },
  })
  const result = await test.deleter(['s1'])
  assert.equal(result.results[0].status, 'unsupported')
  assert.equal(fs.existsSync(path.join(test.root, 'proj', 's1')), true)
  assert.deepEqual(test.archived, ['s1'])

  const root = tempDir('sam-root-')
  const outside = tempDir('sam-outside-')
  const escaped = writeSession(outside, 'proj', 's1')
  const escape = setup({
    root,
    archived: ['s1'],
    locationOverride: { s1: { kind: 'jsonl', path: escaped.file } },
  })
  // Even if stat returns a location under another root, its containing directory is outside config.root.
  // The helper's stat only returns records it knows, so give it a record with an overridden location.
  const statRecord = { location: { kind: 'jsonl', path: escaped.file } }
  escape.records.set('s1', statRecord)
  const escapeResult = await escape.deleter(['s1'])
  assert.equal(escapeResult.results[0].status, 'unsupported')
  assert.equal(fs.existsSync(escaped.file), true)

  const noConfig = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    config: null,
  })
  assert.equal((await noConfig.deleter(['s1'])).results[0].status, 'unsupported')
  assert.equal(fs.existsSync(path.join(noConfig.root, 'proj', 's1')), true)
}

// 5. A missing snapshot after files were already removed still cleans the archived metadata.
{
  const test = setup({
    archived: ['ghost'],
    pinned: ['ghost'],
    cacheRecords: ['ghost'],
    workspaces: [{ id: 'ws', sessionIds: ['ghost', 'other'] }],
  })
  const result = await test.deleter(['ghost'])
  assert.equal(result.results[0].status, 'deleted')
  assert.deepEqual(test.archived, [])
  assert.deepEqual(test.pinned, [])
  assert.equal(test.cacheRecords.has('ghost'), false)
  assert.deepEqual(test.workspaces[0].sessionIds, ['other'])
}

// 6. A cache failure keeps the archive entry and allows a cleanup retry after the files are gone.
{
  const test = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    cacheRecords: ['s1'],
    cacheFailure: true,
    workspaces: [{ id: 'ws', sessionIds: ['s1'] }],
  })
  const first = await test.deleter(['s1'])
  assert.equal(first.results[0].status, 'error')
  assert.match(first.results[0].message, /cleanup was incomplete/i)
  assert.equal(fs.existsSync(path.join(test.root, 'proj', 's1')), false)
  assert.deepEqual(test.archived, ['s1'])
  assert.deepEqual(test.workspaces[0].sessionIds, ['s1'])
  assert.equal(test.cacheRecords.has('s1'), true)

  test.setCacheFailure(false)
  const second = await test.deleter(['s1'])
  assert.deepEqual(second, { results: [{ session_id: 's1', status: 'deleted' }], summary: { deleted: 1, failed: 0 } })
  assert.deepEqual(test.archived, [])
  assert.deepEqual(test.workspaces[0].sessionIds, [])
  assert.equal(test.cacheRecords.has('s1'), false)
}

// 7. Batch results are ordered per request and report per-item outcomes.
{
  const test = setup({
    sessions: [
      { cwdName: 'proj', sessionId: 's1' },
      { cwdName: 'proj', sessionId: 's2' },
    ],
    archived: ['s1', 's3'],
    workspaces: [{ id: 'ws', sessionIds: ['s1', 's2', 's3'] }],
  })
  const result = await test.deleter(['s3', 's2', 's1', 's3'])
  assert.deepEqual(result.results.map(item => [item.session_id, item.status]), [
    ['s3', 'deleted'],
    ['s2', 'not_archived'],
    ['s1', 'deleted'],
  ])
  assert.deepEqual(result.summary, { deleted: 2, failed: 1 })
  assert.equal(fs.existsSync(path.join(test.root, 'proj', 's2')), true)
}

// 8. The page route applies admission, method, media type, JSON, and request validation before deleting.
{
  let rejection
  const test = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    cacheRecords: ['s1'],
    workspaces: [{ id: 'ws', sessionIds: ['s1'] }],
    // DSH 0.3 exposes connection.admit(); requestRejection no longer exists there.
    connection: {
      admit: () => rejection === undefined ? { peer: { id: 'test-peer' } } : { rejection },
    },
  })
  const handler = createDeleteRouteHandler(test.ctx)
  assert.equal(DELETE_PATH, '/api/session-archive-manager/sessions/delete')

  let res = mockResponse()
  rejection = 401
  await handler(mockRequest({ body: JSON.stringify({ session_ids: ['s1'] }) }), res)
  assert.equal(res.statusCode, 401)
  assert.equal(JSON.parse(res.body).code, 'unauthorized')
  assert.deepEqual(test.archived, ['s1'])

  rejection = undefined
  res = mockResponse()
  await handler(mockRequest({ method: 'GET' }), res)
  assert.equal(res.statusCode, 405)
  assert.equal(res.headers.allow, 'POST')

  res = mockResponse()
  await handler(mockRequest({ headers: { 'content-type': 'text/plain' }, body: '{}' }), res)
  assert.equal(res.statusCode, 415)

  res = mockResponse()
  await handler(mockRequest({ body: '{bad json' }), res)
  assert.equal(res.statusCode, 400)
  assert.equal(JSON.parse(res.body).code, 'invalid_json')

  res = mockResponse()
  await handler(mockRequest({ body: JSON.stringify({ session_ids: [] }) }), res)
  assert.equal(res.statusCode, 400)
  assert.equal(JSON.parse(res.body).code, 'invalid_request')

  res = mockResponse()
  await handler(mockRequest({ body: JSON.stringify({ session_ids: ['s1'] }) }), res)
  assert.equal(res.statusCode, 200)
  const payload = JSON.parse(res.body)
  assert.equal(payload.ok, true)
  assert.deepEqual(payload.results, [{ session_id: 's1', status: 'deleted' }])
  assert.equal(fs.existsSync(path.join(test.root, 'proj', 's1')), false)
  assert.deepEqual(test.archived, [])
}

// 9. apply registers the archive tool and one exact authenticated route when webServer/connection are present.
{
  const routes = []
  let tool
  const ctx = {
    effect(fn) { return fn() },
    tools: { register(definition) { tool = definition; return () => {} } },
    inject(names, callback) {
      assert.deepEqual(names, ['webServer', 'connection'])
      callback({
        get(name) { return name === 'connection' ? { requestRejection: () => undefined } : undefined },
        effect(fn) { return fn() },
        webServer: { register(route) { routes.push(route); return () => {} } },
      })
    },
  }
  apply(ctx)
  assert.equal(typeof tool.execute, 'function')
  assert.equal(routes.length, 1)
  assert.equal(routes[0].kind, 'exact')
  assert.equal(routes[0].path, DELETE_PATH)
  assert.equal(typeof routes[0].handler, 'function')
  assert.equal(typeof createDeleteRouteHandler, 'function')
}

// 10. Search index reconciliation is invoked after files and direct caches are removed.
{
  const queries = []
  const test = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    cacheRecords: ['s1'],
    workspaces: [{ id: 'ws', sessionIds: ['s1'] }],
    sessionQuery: {
      async searchSessions(request) {
        queries.push(request)
        return { items: [], hasMore: false }
      },
    },
  })
  const result = await test.deleter(['s1'])
  assert.equal(result.results[0].status, 'deleted')
  assert.equal(queries.length, 1)
  assert.match(queries[0].query, /^sam-index-cleanup-/)
  assert.equal(queries[0].limit, 1)
  assert.deepEqual(test.archived, [])
  const kinds = test.calls.map(call => call[0])
  assert.ok(kinds.indexOf('cache.delete') < kinds.indexOf('unarchive'))

  const disabled = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    cacheRecords: ['s1'],
    sessionQuery: {
      async searchSessions() {
        const error = new Error('search is disabled')
        error.code = 'SESSION_QUERY_SEARCH_DISABLED'
        throw error
      },
    },
  })
  assert.equal((await disabled.deleter(['s1'])).results[0].status, 'deleted')

  const failing = setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    cacheRecords: ['s1'],
    workspaces: [{ id: 'ws', sessionIds: ['s1'] }],
    sessionQuery: {
      async searchSessions() {
        throw new Error('index reconciliation failed')
      },
    },
  })
  const failed = await failing.deleter(['s1'])
  assert.equal(failed.results[0].status, 'error')
  assert.match(failed.results[0].message, /search index/)
  assert.equal(fs.existsSync(path.join(failing.root, 'proj', 's1')), false)
  assert.deepEqual(failing.archived, ['s1'])
  // Earlier idempotent cleanup steps may already be done; the archive entry stays so the delete can be retried.
  assert.deepEqual(failing.workspaces[0].sessionIds, [])
}

// 11. Both the DSH 0.3 admit() contract and the legacy requestRejection contract are accepted,
// and the route fails closed when Connection is unavailable or its rejection is 503.
{
  const base = () => setup({
    sessions: [{ cwdName: 'proj', sessionId: 's1' }],
    archived: ['s1'],
    cacheRecords: ['s1'],
    workspaces: [{ id: 'ws', sessionIds: ['s1'] }],
  })

  // DSH 0.3 WebServer already admitted a required route and passes its Peer; the route must accept it
  // without needing Connection at all.
  const peerRoute = base()
  let res = mockResponse()
  await createDeleteRouteHandler(peerRoute.ctx)(mockRequest({ body: JSON.stringify({ session_ids: ['s1'] }) }), res, { id: 'webserver-peer' })
  assert.equal(res.statusCode, 200)
  assert.equal(JSON.parse(res.body).results[0].status, 'deleted')

  // admit() without requestRejection, matching DSH 0.3, when no Peer is supplied.
  const modern = base()
  modern.ctx.get = name => name === 'connection' ? { admit: () => ({ peer: { id: 'owner' } }) } : undefined
  res = mockResponse()
  await createDeleteRouteHandler(modern.ctx)(mockRequest({ body: JSON.stringify({ session_ids: ['s1'] }) }), res)
  assert.equal(res.statusCode, 200)
  assert.equal(JSON.parse(res.body).results[0].status, 'deleted')

  // Legacy requestRejection-only Connection (DSH 0.2) still works.
  const legacy = base()
  legacy.ctx.get = name => name === 'connection' ? { requestRejection: () => undefined } : undefined
  res = mockResponse()
  await createDeleteRouteHandler(legacy.ctx)(mockRequest({ body: JSON.stringify({ session_ids: ['s1'] }) }), res)
  assert.equal(res.statusCode, 200)
  assert.equal(JSON.parse(res.body).results[0].status, 'deleted')

  // No Connection service at all fails closed.
  const missing = base()
  res = mockResponse()
  await createDeleteRouteHandler(missing.ctx)(mockRequest({ body: JSON.stringify({ session_ids: ['s1'] }) }), res)
  assert.equal(res.statusCode, 403)
  assert.equal(JSON.parse(res.body).code, 'forbidden')
  assert.deepEqual(missing.archived, ['s1'])

  // A 503 admission rejection is forwarded.
  const unavailable = base()
  unavailable.ctx.get = name => name === 'connection' ? { admit: () => ({ rejection: 503 }) } : undefined
  res = mockResponse()
  await createDeleteRouteHandler(unavailable.ctx)(mockRequest({ body: JSON.stringify({ session_ids: ['s1'] }) }), res)
  assert.equal(res.statusCode, 503)
  assert.equal(JSON.parse(res.body).code, 'unavailable')
  assert.deepEqual(unavailable.archived, ['s1'])

  // A throwing admit() fails closed.
  const throwing = base()
  throwing.ctx.get = name => name === 'connection' ? { admit: () => { throw new Error('boom') } } : undefined
  res = mockResponse()
  await createDeleteRouteHandler(throwing.ctx)(mockRequest({ body: JSON.stringify({ session_ids: ['s1'] }) }), res)
  assert.equal(res.statusCode, 403)
  assert.deepEqual(throwing.archived, ['s1'])
}

console.log('delete tests passed')
