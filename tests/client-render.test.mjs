import assert from 'node:assert/strict'

// Render the registered main panel with a minimal element tree so structure bugs
// (for example a search field nested inside a <select>) fail in CI.
let definition
globalThis.window = {
  __ModuleLoader__: {
    load(value) {
      definition = value
    },
  },
}
await import('../client.js')

const react = {
  createElement(type, props, ...children) {
    return {
      type,
      props: props ?? {},
      children: children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false),
    }
  },
  useEffect() {},
  useMemo(fn) {
    return fn()
  },
  useRef(value) {
    return { current: value }
  },
  useState(value) {
    return [typeof value === 'function' ? value() : value, () => {}]
  },
}

const plugin = definition.factory(name => {
  assert.equal(name, 'react')
  return react
})

let dictionaries
let component
const ctx = {
  effect(fn) {
    return fn()
  },
  locale: {
    register(namespace, values) {
      dictionaries = values
      return () => {}
    },
    bind() {
      return key => dictionaries.zh[key] ?? key
    },
  },
  slots: {
    inject(slot, callback) {
      callback()
      return () => {}
    },
    register(options, value) {
      if (options.name === 'main') component = value
      return () => {}
    },
  },
  workspaces: {},
  sessions: {},
  tools: {},
  workspaceRegistry: {},
  sessionPersistence: {},
  get() {},
}
plugin.apply(ctx)
assert.equal(typeof component, 'function')

const ids = ['session-a', 'session-b', 'session-c']
const byId = {
  'session-a': { displayTitle: 'Alpha session', cwd: '/tmp/workspace', updatedAt: 1790000000000, running: false, origin: 'main' },
  'session-b': { displayTitle: 'Beta session', cwd: '/tmp/workspace', updatedAt: 1789990000000, running: false, origin: 'main' },
  'session-c': { displayTitle: 'Gamma session', cwd: '/tmp/workspace', updatedAt: 1789980000000, running: false, origin: 'main' },
}
const sessions = { phase: 'ready', ids, byId }
const workspaceState = {
  phase: 'ready',
  state: 'ready',
  items: [{ id: 'ws', workspaceId: 'ws', title: 'Workspace', path: '/tmp/workspace', sessionIds: ids }],
  archivedSessionIds: ['session-a'],
}
const tree = component({
  useSessions: selector => selector(sessions),
  useWorkspaces: selector => selector(workspaceState),
  t: key => dictionaries.zh[key] ?? key,
  archive: async () => {},
  unarchive: async () => {},
  deleteSessions: async () => ({ ok: true, results: [] }),
  refreshSessions: async () => {},
  reload: () => {},
})

const entries = []
function walk(node, parent) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, parent)
    return
  }
  if (typeof node !== 'object') return
  entries.push({ node, parent })
  if (node.children) for (const child of node.children) walk(child, node)
}
walk(tree, null)

const find = predicate => entries.find(entry => predicate(entry.node))
const hasAncestor = (entry, ancestor) => {
  let node = entry.node
  const parentOf = new Map(entries.map(item => [item.node, item.parent]))
  while (node) {
    if (node === ancestor.node) return true
    node = parentOf.get(node) ?? null
  }
  return false
}
const textOf = node => {
  const chunks = []
  const visit = value => {
    if (value === null || value === undefined) return
    if (typeof value === 'string') {
      chunks.push(value)
      return
    }
    if (Array.isArray(value)) {
      for (const child of value) visit(child)
      return
    }
    if (value.children) visit(value.children)
  }
  visit(node)
  return chunks.join('')
}

const filterbar = find(node => node.props?.className === 'sam-filterbar')
const workspaceSelect = find(node => node.type === 'select' && node.props?.id === 'sam-workspace-filter')
const searchInput = find(node => node.type === 'input' && node.props?.id === 'sam-search')
const searchBox = find(node => node.props?.className === 'sam-search')
const pageSizeSelect = find(node => node.type === 'select' && node.props?.id === 'sam-page-size')
const searchLabel = find(node => node.type === 'label' && node.props?.htmlFor === 'sam-search')

assert.ok(filterbar)
assert.ok(workspaceSelect)
assert.ok(searchInput)
assert.ok(searchBox)
assert.ok(pageSizeSelect)
assert.ok(searchLabel)
assert.ok(hasAncestor(searchInput, searchBox))
assert.ok(hasAncestor(searchBox, filterbar))
assert.ok(hasAncestor(searchLabel, filterbar))
assert.equal(hasAncestor(searchInput, workspaceSelect), false)
assert.equal(hasAncestor(searchBox, workspaceSelect), false)
assert.equal(hasAncestor(searchLabel, workspaceSelect), false)
assert.deepEqual(
  workspaceSelect.node.children.map(child => child.props?.value),
  ['', 'ws'],
  'the workspace select must contain only options',
)
assert.equal(searchInput.node.props.placeholder, '按会话名称搜索…')
assert.deepEqual(pageSizeSelect.node.children.map(child => child.props?.value), [10, 20, 50])
const pageInfo = find(node => node.props?.className === 'sam-pagination-info')
assert.ok(pageInfo)
assert.equal(textOf(pageInfo.node), '第 1 / 1 页 · 共 3 条')
const tableRows = entries.filter(entry => entry.node.type === 'tr')
assert.equal(tableRows.length, 4, 'header plus three session rows')

console.log('client render tests passed')
