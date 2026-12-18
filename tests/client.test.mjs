import assert from 'node:assert/strict'
import fs from 'node:fs'

let definition
globalThis.window = {
  __ModuleLoader__: {
    load(value) {
      definition = value
    },
  },
}
await import('../client.js')
assert.equal(definition.id, '@carloskey/dsh-session-archive-manager')

const fakereact = {
  createElement: () => null,
  useEffect() {},
  useMemo(fn) { return fn() },
  useRef(value) { return { current: value } },
  useState(value) { return [typeof value === 'function' ? value() : value, () => {}] },
}
const plugin = definition.factory(name => {
  assert.equal(name, 'react')
  return fakereact
})
assert.deepEqual(plugin.inject, ['slots', 'locale', 'workspaces', 'sessions'])

const dictionaries = {}
const slots = { main: [], 'sidebar.panellist': [] }
const calls = []
let currentDictionary = null
const cleanups = []
const ctx = {
  effect(fn) {
    const dispose = fn()
    if (typeof dispose === 'function') cleanups.push(dispose)
    return dispose
  },
  locale: {
    register(namespace, values) {
      dictionaries[namespace] = values
      return () => {}
    },
    bind(namespace) {
      return key => {
        assert.ok(Object.hasOwn(dictionaries[namespace].zh, key), `missing key ${key}`)
        return dictionaries[namespace].zh[key]
      }
    },
  },
  workspaces: {
    async archiveSession(id) {
      calls.push(`archive:${id}`)
    },
    async unarchiveSession(id) {
      calls.push(`unarchive:${id}`)
      currentDictionary = id
    },
  },
  sessions: {
    async refresh() {
      calls.push('refresh-sessions')
    },
  },
  slots: {
    inject(slot, callback) {
      callback()
      return () => {}
    },
    register(options, component) {
      assert.ok(Object.hasOwn(slots, options.name), `unexpected slot ${options.name}`)
      slots[options.name].push({ options, component })
      return () => {}
    },
  },
}

plugin.apply(ctx)

// Locale dictionaries are complete in both directions.
for (const language of ['zh', 'en']) {
  assert.ok(dictionaries['session.archiveManager'][language], `missing ${language} dictionary`)
}
assert.deepEqual(
  Object.keys(dictionaries['session.archiveManager'].zh).sort(),
  Object.keys(dictionaries['session.archiveManager'].en).sort(),
)

// The main panel and the sidebar entry share one panel id; the entry renders its own icon.
assert.equal(slots.main.length, 1)
assert.equal(slots['sidebar.panellist'].length, 1)
assert.equal(slots.main[0].options.key, 'session-archive-manager')
assert.equal(slots.main[0].options.name, 'main')
assert.equal(slots['sidebar.panellist'][0].options.id, 'session-archive-manager')
assert.equal(slots['sidebar.panellist'][0].options.name, 'sidebar.panellist')
assert.equal(slots['sidebar.panellist'][0].options.label(), '会话管理')
assert.equal(typeof slots.main[0].component, 'function')
assert.equal(typeof slots['sidebar.panellist'][0].component, 'function')

// The page uses the official workspace archive/unarchive calls, an authenticated delete route, and a session-list refresh.
const injected = slots.main[0].options.inject()
assert.equal(typeof injected.archive, 'function')
assert.equal(typeof injected.unarchive, 'function')
await injected.archive('session-u')
await injected.unarchive('session-a')
assert.deepEqual(calls, ['archive:session-u', 'unarchive:session-a'])
await injected.refreshSessions()
assert.deepEqual(calls, ['archive:session-u', 'unarchive:session-a', 'refresh-sessions'])

const previousFetch = globalThis.fetch
let fetched = null
globalThis.fetch = async (url, init) => {
  fetched = { url, init }
  return {
    ok: true,
    status: 200,
    async json() {
      return {
        ok: true,
        results: [
          { session_id: 's1', status: 'deleted' },
          { session_id: 's2', status: 'in_use' },
        ],
        summary: { deleted: 1, failed: 1 },
      }
    },
  }
}
try {
  const response = await injected.deleteSessions(['s1', 's2'])
  assert.equal(fetched.url, '/api/session-archive-manager/sessions/delete')
  assert.equal(fetched.init.method, 'POST')
  assert.equal(fetched.init.credentials, 'same-origin')
  assert.equal(fetched.init.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(fetched.init.body), { session_ids: ['s1', 's2'] })
  assert.deepEqual(response.results.map(item => item.status), ['deleted', 'in_use'])
} finally {
  globalThis.fetch = previousFetch
}
assert.equal(typeof injected.reload, 'function')

// The browser half archives through the official Workspace service, follows the dashboard design tokens,
// and uses its own authenticated route for deletion.
const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
assert.ok(source.includes('ctx.workspaces.archiveSession(sessionId)'))
assert.ok(source.includes('function archiveOne(row)'))
assert.ok(source.includes('function archiveSelected()'))
assert.ok(source.includes('archiveSelected'))
assert.ok(source.includes('--sam-cyan'))
assert.ok(source.includes('linear-gradient(var(--sam-grid) 1px,transparent 1px)'))
assert.ok(source.includes('/api/session-archive-manager/sessions/delete'))
assert.ok(source.includes('deleteConfirmBody'))
assert.ok(source.includes("id: 'sam-workspace-filter'"))
assert.ok(source.includes('workspaceOptions'))
assert.ok(source.includes('scopedRows'))
assert.ok(source.includes('tabStats'))
assert.ok(source.includes('sam-stats'))
assert.ok(source.includes('renderStats'))
// Title search and pagination.
assert.ok(source.includes("const PAGE_SIZES = [10, 20, 50]"))
assert.ok(source.includes("const [pageSize, setPageSize] = useState(PAGE_SIZES[0])"))
assert.ok(source.includes("id: 'sam-search'"))
assert.ok(source.includes("id: 'sam-page-size'"))
assert.ok(source.includes('searchedRows'))
assert.ok(source.includes('pageRows'))
assert.ok(source.includes("t('pageInfo')"))
assert.ok(source.includes("t('emptySearchTitle')"))
assert.equal(dictionaries['session.archiveManager'].zh.pageInfo, '第 {page} / {pages} 页 · 共 {total} 条')
assert.equal(dictionaries['session.archiveManager'].en.pageInfo, 'Page {page} of {pages} · {total} total')
for (const forbidden of ['@deepseek-ai/dsh-client-ui-primitives', 'document.body', 'iframe']) {
  assert.equal(source.includes(forbidden), false, `unexpected ${forbidden}`)
}

console.log('client registration tests passed')
