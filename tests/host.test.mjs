import assert from 'node:assert/strict'
import { apply } from '../index.js'

class WorkspaceActiveSessionError extends Error {
  constructor(sessionId, activity) {
    super(`cannot archive session '${sessionId}': the session is active`)
    this.name = 'WorkspaceActiveSessionError'
    this.sessionId = sessionId
    this.activity = activity
  }
}

class WorkspaceUnknownSessionError extends Error {
  constructor(sessionId) {
    super(`unknown session '${sessionId}'`)
    this.name = 'WorkspaceUnknownSessionError'
    this.sessionId = sessionId
  }
}

function setup(options = {}) {
  const headers = new Map(Object.entries(options.headers ?? {}))
  const archived = options.archived ?? []
  const workspaces = options.workspaces ?? []
  const calls = []
  const active = new Set()
  let tool
  const ctx = {
    effect(fn) {
      const dispose = fn()
      assert.equal(typeof dispose, 'function')
    },
    tools: {
      register(definition) {
        tool = definition
        return () => {}
      },
    },
    sessions: {
      get(id) {
        return headers.has(id) && !headers.get(id)?.__persisted ? { header: headers.get(id), id } : undefined
      },
    },
    sessionPersistence: {
      async stat(id) {
        const header = headers.get(id)
        return header === undefined ? undefined : { header, revision: 'test' }
      },
    },
    workspaceRegistry: {
      get archivedSessionIds() {
        return archived.slice()
      },
      list() {
        return workspaces.map(workspace => ({
          id: workspace.id,
          path: workspace.path,
          title: workspace.title,
          sessionIds: workspace.sessionIds,
        }))
      },
      async archiveSession(id, archiveOptions = {}) {
        calls.push({ id, stopActivity: archiveOptions.stopActivity === true })
        if (active.has(id)) {
          throw new WorkspaceActiveSessionError(id, [{ kind: 'turn' }, { kind: 'subagent' }])
        }
        if (!headers.has(id)) throw new WorkspaceUnknownSessionError(id)
        if (!archived.includes(id)) archived.push(id)
      },
    },
    get(name) {
      if (name === 'workingDirectory') {
        return { get: session => session.header.cwd }
      }
      return undefined
    },
  }
  apply(ctx)
  assert.ok(tool !== undefined)
  return {
    tool,
    calls,
    headers,
    archived,
    active,
    async run(sessionIds, callerId = 'caller') {
      const agent = { session: { id: callerId, header: headers.get(callerId) } }
      const controller = new AbortController()
      return tool.execute({ session_ids: sessionIds }, { agent, signal: controller.signal })
    },
  }
}

const header = (id, cwd = '/work/a', parentSession = undefined) => ({
  id,
  cwd,
  ...(parentSession === undefined ? {} : { parentSession }),
})

// Update the fake live lookup so the caller session is available as a live session.
function fixtures(extra = {}) {
  return setup({
    headers: {
      caller: header('caller'),
      sibling: header('sibling'),
      child: header('child', '/work/a/sub', 'caller'),
      grandchild: header('grandchild', '/work/elsewhere', 'child'),
      outside: header('outside', '/work/b'),
      ...extra.headers,
    },
    workspaces: [
      { id: 'ws-a', path: '/work/a', title: 'Workspace A', sessionIds: ['caller', 'sibling'] },
      { id: 'ws-b', path: '/work/b', title: 'Workspace B', sessionIds: ['outside'] },
    ],
    ...extra,
  })
}

// 1. Archives same-workspace and derived targets without stopping them.
{
  const test = fixtures()
  test.active.add('sibling')
  const result = await test.run(['sibling', 'child', 'grandchild', 'outside', 'missing'])
  const byId = Object.fromEntries(result.results.map(item => [item.session_id, item]))
  assert.equal(byId.sibling.status, 'active')
  assert.equal(byId.child.status, 'archived')
  assert.equal(byId.grandchild.status, 'archived')
  assert.equal(byId.outside.status, 'outside_workspace')
  assert.equal(byId.missing.status, 'not_found')
  assert.deepEqual(result.summary, { archived: 2, already_archived: 0, failed: 3 })
  assert.deepEqual(test.calls, [
    { id: 'sibling', stopActivity: false },
    { id: 'child', stopActivity: false },
    { id: 'grandchild', stopActivity: false },
  ])
  assert.equal(result.results[0].session_id, 'sibling')
  assert.equal(byId.grandchild.message, undefined)
}

// 2. Already archived targets are idempotent and duplicate ids collapse.
{
  const test = fixtures({ archived: ['child'] })
  const result = await test.run(['child', 'child'])
  assert.equal(result.results.length, 1)
  assert.equal(result.results[0].status, 'already_archived')
  assert.equal(result.summary.already_archived, 1)
  assert.deepEqual(test.calls, [])
}

// 3. The caller is archived last with stopActivity and results keep request order.
{
  const test = fixtures()
  const result = await test.run(['caller', 'child'])
  assert.deepEqual(test.calls, [
    { id: 'child', stopActivity: false },
    { id: 'caller', stopActivity: true },
  ])
  assert.deepEqual(result.results.map(item => item.session_id), ['caller', 'child'])
  assert.deepEqual(result.results.map(item => item.status), ['archived', 'archived'])
}

// 4. A caller included with a failing earlier target still archives its other targets first.
{
  const test = fixtures()
  test.active.add('sibling')
  const result = await test.run(['caller', 'sibling'])
  assert.deepEqual(test.calls, [
    { id: 'sibling', stopActivity: false },
    { id: 'caller', stopActivity: true },
  ])
  assert.equal(result.results[0].status, 'archived')
  assert.equal(result.results[1].status, 'active')
  assert.deepEqual(result.summary, { archived: 1, already_archived: 0, failed: 1 })
}

// 5. A session with no workspace membership can still be target when it shares the directory.
{
  const test = setup({
    headers: {
      caller: header('caller', '/work/c'),
      sibling: header('sibling', '/work/c'),
    },
    workspaces: [],
  })
  const result = await test.run(['sibling'])
  assert.equal(result.results[0].status, 'archived')
}

// 6. A different workspace is refused unless the target is derived from the caller.
{
  const test = fixtures()
  const result = await test.run(['outside'])
  assert.equal(result.results[0].status, 'outside_workspace')
  assert.deepEqual(test.calls, [])
}

// 7. Invalid input is rejected.
{
  const test = fixtures()
  await assert.rejects(() => test.run([]), /at least one session id/)
  await assert.rejects(() => test.run([' ']), /must not be empty/)
  await assert.rejects(() => test.run(Array.from({ length: 21 }, (_, i) => `s${i}`)), /at most 20/)
  await assert.rejects(() => test.tool.execute({}, { agent: undefined, signal: new AbortController().signal }), /inside a session/)
}

console.log('host tests passed')
