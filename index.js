/**
 * Host half of the session archive manager bundle.
 *
 * Registers `archive_session`, which archives explicitly named sessions inside
 * the calling session's workspace (including derived subagent sessions), and
 * an authenticated page-only route that permanently deletes archived, inactive
 * sessions from local JSONL storage. The archive tool never deletes or
 * unarchives; the deletion route is never exposed to the model.
 */
import { randomUUID } from 'node:crypto'
import { lstat, realpath, rm } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'

export const name = 'session-archive-manager'
export const inject = ['tools', 'workspaceRegistry', 'sessions', 'sessionPersistence']

/** Same-origin endpoint the Session management page uses for permanent deletion. */
export const DELETE_PATH = '/api/session-archive-manager/sessions/delete'
const MAX_TARGETS = 20
const MAX_DELETE_TARGETS = 500
const MAX_DELETE_BODY_BYTES = 256 * 1024

const ARCHIVE_TOOL_DESCRIPTION = [
  'Archive one or more explicit sessions that belong to the calling session\'s workspace, including derived subagent sessions.',
  'Use this at the end of automation to archive related subtask sessions; the calling session does not have to be a target.',
  'Targets in a different workspace are refused. Running targets other than the calling session are not stopped and are reported as active.',
  'Already archived targets are reported as already_archived. If the calling session is included, it is archived last and stops this run.',
  'This tool only archives; it cannot unarchive sessions.',
].join(' ')

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    caller_session_id: { type: 'string', description: 'Session that called the tool.' },
    results: {
      type: 'array',
      description: 'One outcome per requested session id, in request order.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          session_id: { type: 'string' },
          // archived | already_archived | active | not_found | outside_workspace | error
          status: { type: 'string' },
          message: { type: 'string' },
        },
        required: ['session_id', 'status'],
      },
    },
    summary: {
      type: 'object',
      additionalProperties: false,
      properties: {
        archived: { type: 'integer' },
        already_archived: { type: 'integer' },
        failed: { type: 'integer' },
      },
      required: ['archived', 'already_archived', 'failed'],
    },
  },
  required: ['caller_session_id', 'results', 'summary'],
}

/** Render the canonical tool value as readable JSON for the model. */
function renderArchiveResult(_args, value) {
  return [{ type: 'text', text: JSON.stringify(value, null, 2) }]
}

/** Validate, trim, and de-duplicate requested ids while preserving their order. */
function normalizeTargets(value, max = MAX_TARGETS) {
  if (!Array.isArray(value)) throw new Error('session_ids must be an array of session id strings')
  const ids = []
  const seen = new Set()
  for (const raw of value) {
    if (typeof raw !== 'string') throw new Error('session_ids must contain only session id strings')
    const id = raw.trim()
    if (id === '') throw new Error('session id must not be empty')
    if (seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  if (ids.length === 0) throw new Error('session_ids must contain at least one session id')
  if (ids.length > max) throw new Error(`at most ${max} sessions can be processed in one call`)
  return ids
}

/** Read a live session's header, or the header of a persisted session without resuming it. */
async function loadHeader(ctx, sessionId) {
  const live = ctx.sessions.get(sessionId)
  if (live !== undefined) return live.header
  const snapshot = await ctx.sessionPersistence.stat(sessionId)
  return snapshot?.header
}

/** Resolve a path for comparison; a missing path still gets a stable absolute fallback. */
async function canonicalPath(path) {
  if (typeof path !== 'string' || path.trim() === '') return null
  const absolute = resolve(path)
  try {
    return await realpath(absolute)
  } catch {
    return absolute
  }
}

/** Whether the target's durable parent chain passes through the caller. */
async function isDerivedFrom(ctx, targetId, targetHeader, callerId) {
  let header = targetHeader
  const visited = new Set([targetId])
  while (header?.parentSession !== undefined) {
    const parentId = header.parentSession
    if (parentId === callerId) return true
    if (visited.has(parentId)) return false
    visited.add(parentId)
    header = await loadHeader(ctx, parentId)
  }
  return false
}

/** The caller's effective directory, preferring the workspace and working directory over the header. */
async function callerDirectory(ctx, agent) {
  const workspaces = ctx.workspaceRegistry.list()
  const workspace = workspaces.find(candidate => candidate.sessionIds.includes(agent.session.id))
  if (workspace !== undefined) return { workspace, directory: workspace.path }
  const workingDirectory = ctx.get('workingDirectory')
  let directory
  if (workingDirectory !== undefined && typeof workingDirectory.get === 'function') {
    try {
      directory = workingDirectory.get(agent.session)
    } catch {
      directory = undefined
    }
  }
  if (directory === undefined) directory = agent.session.header.cwd
  return { workspace: undefined, directory }
}

/**
 * A target qualifies when it is a derived session of the caller, when both
 * sessions are accounted to the same workspace, or when both resolve to the
 * same directory (which covers unaccounted sessions sharing a workspace).
 */
async function withinCallerScope(ctx, caller, targetId, targetHeader) {
  if (await isDerivedFrom(ctx, targetId, targetHeader, caller.id)) return true
  const workspaces = ctx.workspaceRegistry.list()
  const callerWorkspace = caller.workspace
  if (callerWorkspace !== undefined) {
    if (callerWorkspace.sessionIds.includes(targetId)) return true
    const targetWorkspace = workspaces.find(candidate => candidate.sessionIds.includes(targetId))
    if (targetWorkspace !== undefined && targetWorkspace.id !== callerWorkspace.id) return false
  }
  const callerDir = await canonicalPath(caller.directory)
  const targetDir = await canonicalPath(targetHeader?.cwd)
  return callerDir !== null && targetDir !== null && callerDir === targetDir
}

/** Translate a native archive failure into one per-target result. */
function archiveFailure(sessionId, error) {
  const name = error && typeof error === 'object' ? error.name : undefined
  if (name === 'WorkspaceActiveSessionError') {
    const activity = Array.isArray(error.activity)
      ? error.activity.map(item => item?.kind).filter(kind => typeof kind === 'string')
      : []
    const detail = activity.length > 0 ? ` (${[...new Set(activity)].join(', ')})` : ''
    return {
      session_id: sessionId,
      status: 'active',
      message: `The session still has running work${detail}; it was not archived and was not stopped.`,
    }
  }
  if (name === 'WorkspaceUnknownSessionError') {
    return {
      session_id: sessionId,
      status: 'not_found',
      message: 'No live or persisted session has this id.',
    }
  }
  const message = error instanceof Error ? error.message : String(error)
  return { session_id: sessionId, status: 'error', message: message.slice(0, 500) }
}

/** Create the tool definition bound to the plugin's Host context. */
export function createArchiveTool(ctx) {
  return {
    name: 'archive_session',
    description: ARCHIVE_TOOL_DESCRIPTION,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        session_ids: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Explicit session ids to archive, in any order (1-20, duplicates are ignored). Targets must be in the calling session\'s workspace or be derived from the calling session. The calling session is allowed; it is moved to the end and stops this run.',
        },
      },
      required: ['session_ids'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderArchiveResult },
    async execute(args, exec) {
      const agent = exec.agent
      if (agent === undefined) throw new Error('archive_session must be called from inside a session')
      const callerId = agent.session.id
      const ids = normalizeTargets(args?.session_ids)
      const archived = new Set(ctx.workspaceRegistry.archivedSessionIds)
      const callerInfo = await callerDirectory(ctx, agent)
      const caller = { id: callerId, workspace: callerInfo.workspace, directory: callerInfo.directory }
      const results = new Map()
      const requested = ids.slice()

      const processTarget = async (sessionId) => {
        exec.signal.throwIfAborted()
        let header
        try {
          header = await loadHeader(ctx, sessionId)
        } catch (error) {
          results.set(sessionId, archiveFailure(sessionId, error))
          return
        }
        if (header === undefined) {
          results.set(sessionId, {
            session_id: sessionId,
            status: 'not_found',
            message: 'No live or persisted session has this id.',
          })
          return
        }
        let allowed
        try {
          allowed = await withinCallerScope(ctx, caller, sessionId, header)
        } catch (error) {
          results.set(sessionId, archiveFailure(sessionId, error))
          return
        }
        if (!allowed) {
          results.set(sessionId, {
            session_id: sessionId,
            status: 'outside_workspace',
            message: 'The target is neither in the calling session\'s workspace nor derived from the calling session.',
          })
          return
        }
        if (archived.has(sessionId)) {
          results.set(sessionId, { session_id: sessionId, status: 'already_archived' })
          return
        }
        try {
          // Other sessions are never force-stopped: running work refuses the archive.
          await ctx.workspaceRegistry.archiveSession(sessionId)
          results.set(sessionId, { session_id: sessionId, status: 'archived' })
        } catch (error) {
          results.set(sessionId, archiveFailure(sessionId, error))
        }
      }

      // Process the calling session last so earlier targets are archived before this run is stopped.
      for (const sessionId of requested) {
        if (sessionId === callerId) continue
        await processTarget(sessionId)
      }
      if (requested.includes(callerId)) {
        exec.signal.throwIfAborted()
        if (archived.has(callerId)) {
          results.set(callerId, { session_id: callerId, status: 'already_archived' })
        } else {
          try {
            // The caller must archive and stop itself: stopActivity is only used for this exact case.
            await ctx.workspaceRegistry.archiveSession(callerId, { stopActivity: true })
            results.set(callerId, { session_id: callerId, status: 'archived' })
          } catch (error) {
            results.set(callerId, archiveFailure(callerId, error))
          }
        }
      }

      const ordered = ids.map(id => results.get(id)).filter(result => result !== undefined)
      const archivedCount = ordered.filter(result => result.status === 'archived').length
      const alreadyCount = ordered.filter(result => result.status === 'already_archived').length
      return {
        caller_session_id: callerId,
        results: ordered,
        summary: {
          archived: archivedCount,
          already_archived: alreadyCount,
          failed: ordered.length - archivedCount - alreadyCount,
        },
      }
    },
  }
}

/* ------------------------------------------------------------------ *
 * Permanent deletion of archived Sessions (page-only; no model tool)
 * ------------------------------------------------------------------ */

/** Readable error text for per-session cleanup reporting. */
function errorText(error) {
  return (error instanceof Error ? error.message : String(error)).slice(0, 300)
}

/** Validate that a JSONL-backed Session lives in its own directory under the persistence root. */
async function validateJsonlSessionDirectory(ctx, snapshot) {
  const location = snapshot.location
  if (location === undefined || location === null || location.kind !== 'jsonl' || typeof location.path !== 'string') {
    return { ok: false, status: 'unsupported', message: 'Only local JSONL session storage is supported.' }
  }
  const config = ctx.sessionPersistence.config
  if (config === undefined || config === null || typeof config.root !== 'string' || config.root.trim() === '') {
    return { ok: false, status: 'unsupported', message: 'The session persistence root is unavailable, so deletion is refused.' }
  }
  try {
    const rootCanonical = await realpath(resolve(config.root))
    const artifactPath = resolve(location.path)
    const sessionDir = dirname(artifactPath)
    const directoryStats = await lstat(sessionDir)
    if (directoryStats.isSymbolicLink() || !directoryStats.isDirectory()) {
      return { ok: false, status: 'unsupported', message: 'The session directory has an unexpected layout.' }
    }
    const sessionDirCanonical = await realpath(sessionDir)
    const rel = relative(rootCanonical, sessionDirCanonical)
    const segments = rel.split(sep).filter(Boolean)
    if (rel === '' || isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`) || segments.length !== 2) {
      return { ok: false, status: 'unsupported', message: 'The session directory is not in the supported persistence layout.' }
    }
    const artifactStats = await lstat(artifactPath)
    if (artifactStats.isSymbolicLink() || !artifactStats.isFile()) {
      return { ok: false, status: 'unsupported', message: 'The session log has an unexpected layout.' }
    }
    const artifactCanonical = await realpath(artifactPath)
    if (dirname(artifactCanonical) !== sessionDirCanonical) {
      return { ok: false, status: 'unsupported', message: 'The session log does not belong to its session directory.' }
    }
    // The session owns this whole directory (log generations, lock, and future per-session files).
    return { ok: true, directory: sessionDirCanonical }
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return { ok: false, status: 'error', message: 'The session files could not be found; the storage layout may have changed.' }
    }
    return { ok: false, status: 'error', message: `Could not inspect session storage: ${errorText(error)}` }
  }
}

/**
 * Drop the Session's durable projection checkpoint when the owning cache is
 * open. A mounted projection-cache service must expose its open domain; a
 * composition without that service has no checkpoint to remove.
 */
async function removeProjectionCacheRecord(ctx, sessionId) {
  const cacheService = typeof ctx.get === 'function' ? ctx.get('sessionProjectionCache') : undefined
  const cacheMounted = cacheService !== undefined && cacheService !== null
  const facilities = typeof ctx.get === 'function' ? ctx.get('storageDomain') : undefined
  if (facilities === undefined || facilities === null || typeof facilities.get !== 'function') {
    if (cacheMounted) throw new Error('projection cache storage is unavailable')
    return false
  }
  const domain = facilities.get('session_projcache')
  if (domain === undefined || domain === null) {
    if (cacheMounted) throw new Error('projection cache domain is unavailable')
    return false
  }
  const table = domain.table('sessions')
  if (table === undefined || typeof table.delete !== 'function') {
    throw new Error('the projection cache table is unavailable')
  }
  await table.delete(sessionId)
  return true
}

/**
 * Trigger the Host search index's own reconciliation now, so removed Sessions
 * leave the derived SQLite index with this deletion instead of on a later
 * user search. A composition without search, or with search disabled, has no
 * index to clean and is skipped.
 */
async function reconcileSearchIndex(ctx) {
  const query = typeof ctx.get === 'function' ? ctx.get('sessionQuery') : undefined
  if (query === undefined || query === null || typeof query.searchSessions !== 'function') return false
  try {
    await query.searchSessions({ query: `sam-index-cleanup-${randomUUID()}`, limit: 1 })
    return true
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'SESSION_QUERY_SEARCH_DISABLED') return false
    throw error
  }
}

/** Remove the Session from its Workspace account, preserving every other Session in that Workspace. */
async function detachSessionFromWorkspaces(ctx, sessionId) {
  for (const workspace of ctx.workspaceRegistry.list()) {
    if (workspace.sessionIds.includes(sessionId) && typeof workspace.detachSession === 'function') {
      await workspace.detachSession(sessionId)
    }
  }
}

/**
 * Remove every direct derived record and the archive/workspace accounting.
 * The archive membership is removed last: a failure earlier leaves the Session
 * retired-viewable so the same deletion can be retried after the Session files
 * are already gone.
 */
async function cleanupArchivedMetadata(ctx, sessionId) {
  const failures = []
  try {
    await removeProjectionCacheRecord(ctx, sessionId)
  } catch (error) {
    failures.push(`projection cache: ${errorText(error)}`)
  }
  if (failures.length === 0) {
    try {
      await detachSessionFromWorkspaces(ctx, sessionId)
    } catch (error) {
      failures.push(`workspace membership: ${errorText(error)}`)
    }
  }
  if (failures.length === 0) {
    try {
      await ctx.workspaceRegistry.unpinSession(sessionId)
    } catch (error) {
      failures.push(`pin record: ${errorText(error)}`)
    }
  }
  if (failures.length === 0) {
    try {
      await reconcileSearchIndex(ctx)
    } catch (error) {
      failures.push(`search index: ${errorText(error)}`)
    }
  }
  if (failures.length === 0) {
    try {
      await ctx.workspaceRegistry.unarchiveSession(sessionId)
    } catch (error) {
      failures.push(`archive record: ${errorText(error)}`)
    }
  }
  return failures
}

/**
 * Create the permanent-deletion operation used only by the authenticated page
 * route. Targets must still be archived, have no running work, and have no
 * live Agent or Session in this Host. Only local JSONL session storage is
 * accepted; the Session-owned directory is removed only after its location is
 * proven to be a two-level directory under the configured persistence root.
 */
export function createArchivedSessionDeleter(ctx) {
  return async function deleteArchivedSessions(rawIds) {
    const ids = normalizeTargets(rawIds, MAX_DELETE_TARGETS)
    const results = []
    let deleted = 0

    for (const sessionId of ids) {
      if (!ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)) {
        results.push({ session_id: sessionId, status: 'not_archived', message: 'Only archived sessions can be deleted.' })
        continue
      }

      if (typeof ctx.waterfall === 'function') {
        let activity
        try {
          activity = await ctx.waterfall('workspace/session-activity', { sessionId }, () => Promise.resolve([]))
        } catch (error) {
          results.push({ session_id: sessionId, status: 'error', message: `Could not check session activity: ${errorText(error)}` })
          continue
        }
        if (Array.isArray(activity) && activity.length > 0) {
          const kinds = [...new Set(activity.map(item => item && typeof item === 'object' ? item.kind : undefined).filter(kind => typeof kind === 'string'))]
          results.push({
            session_id: sessionId,
            status: 'active',
            message: `The session still has running work${kinds.length > 0 ? ` (${kinds.join(', ')})` : ''}.`,
          })
          continue
        }
      }

      const agents = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
      const agent = agents !== undefined && agents !== null && typeof agents.get === 'function' ? agents.get(sessionId) : undefined
      if (agent !== undefined || ctx.sessions.get(sessionId) !== undefined) {
        results.push({
          session_id: sessionId,
          status: 'in_use',
          message: 'The session is still loaded in the host; try again after it is released.',
        })
        continue
      }

      let snapshot
      try {
        snapshot = await ctx.sessionPersistence.stat(sessionId)
      } catch (error) {
        results.push({ session_id: sessionId, status: 'error', message: `Could not read session storage: ${errorText(error)}` })
        continue
      }

      const hadFiles = snapshot !== undefined
      if (snapshot !== undefined) {
        const layout = await validateJsonlSessionDirectory(ctx, snapshot)
        if (!layout.ok) {
          results.push({ session_id: sessionId, status: layout.status, message: layout.message })
          continue
        }
        // Re-check synchronously at the last instant before rm: no await separates these guards from the delete call.
        if (!ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)) {
          results.push({ session_id: sessionId, status: 'not_archived', message: 'Only archived sessions can be deleted.' })
          continue
        }
        const agentsNow = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
        const agentNow = agentsNow !== undefined && agentsNow !== null && typeof agentsNow.get === 'function' ? agentsNow.get(sessionId) : undefined
        if (agentNow !== undefined || ctx.sessions.get(sessionId) !== undefined) {
          results.push({
            session_id: sessionId,
            status: 'in_use',
            message: 'The session is still loaded in the host; try again after it is released.',
          })
          continue
        }
        try {
          await rm(layout.directory, { recursive: true, force: false })
        } catch (error) {
          if (!(error && typeof error === 'object' && error.code === 'ENOENT')) {
            results.push({ session_id: sessionId, status: 'error', message: `Could not delete session files: ${errorText(error)}` })
            continue
          }
        }
      }

      const failures = await cleanupArchivedMetadata(ctx, sessionId)
      if (failures.length > 0) {
        results.push({
          session_id: sessionId,
          status: 'error',
          message: `${hadFiles ? 'Session files were deleted, but cleanup' : 'Cleanup'} was incomplete: ${failures.join('; ')}`,
        })
        continue
      }
      deleted += 1
      results.push({ session_id: sessionId, status: 'deleted' })
    }

    return { results, summary: { deleted, failed: results.length - deleted } }
  }
}

/** Read and parse a bounded JSON request body from the Node HTTP handler. */
async function readJsonBody(req, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > limit) {
      const error = new Error('Request body is too large.')
      error.code = 'BODY_TOO_LARGE'
      throw error
    }
    chunks.push(buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return null
  try {
    return JSON.parse(text)
  } catch {
    const error = new Error('Request body must be valid JSON.')
    error.code = 'INVALID_JSON'
    throw error
  }
}

/** Write one JSON response without caching. */
function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(payload)
}

/**
 * Ask Connection to apply its Host/Origin fence and authenticated-Peer
 * admission. DSH 0.3 exposes `connection.admit()` returning a PeerAdmission;
 * earlier 0.2 builds also offer `connection.requestRejection()`. Both are
 * supported, and every unavailable or malformed answer fails closed.
 * @returns the rejection status, or undefined when the request is admitted.
 */
function requestRejectionStatus(connection, req) {
  if (connection === undefined || connection === null) return 403
  try {
    if (typeof connection.admit === 'function') {
      const admission = connection.admit(req)
      if (admission !== null && typeof admission === 'object' && 'rejection' in admission) {
        return typeof admission.rejection === 'number' ? admission.rejection : 403
      }
      if (admission !== null && typeof admission === 'object' && 'peer' in admission) return undefined
      return 403
    }
    if (typeof connection.requestRejection === 'function') {
      const rejection = connection.requestRejection(req)
      return rejection === 401 || rejection === 403 ? rejection : rejection === undefined ? undefined : 403
    }
  } catch {
    return 403
  }
  return 403
}

/**
 * Node HTTP handler for permanent deletion. It uses Connection's official
 * Host/Origin + authenticated-Peer admission before accepting any body.
 * DSH 0.3's WebServer authenticates a `required` route before dispatch and
 * passes the admitted Peer as the third argument; earlier builds pass none,
 * so the handler asks Connection directly in that case.
 */
export function createDeleteRouteHandler(ctx) {
  const deleteArchivedSessions = createArchivedSessionDeleter(ctx)
  return async function handleDelete(req, res, peer) {
    try {
      const rejection = peer !== undefined && peer !== null
        ? undefined
        : requestRejectionStatus(typeof ctx.get === 'function' ? ctx.get('connection') : undefined, req)
      if (rejection !== undefined) {
        const code = rejection === 401 ? 'unauthorized' : rejection === 503 ? 'unavailable' : 'forbidden'
        const message = rejection === 401
          ? 'Authentication is required.'
          : rejection === 503
            ? 'Authentication is temporarily unavailable.'
            : 'This request is not allowed.'
        sendJson(res, rejection, { ok: false, code, message })
        return
      }
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST')
        sendJson(res, 405, { ok: false, code: 'method_not_allowed', message: 'Use POST.' })
        return
      }
      const contentType = typeof req.headers['content-type'] === 'string' ? req.headers['content-type'].toLowerCase() : ''
      if (!contentType.startsWith('application/json')) {
        sendJson(res, 415, { ok: false, code: 'unsupported_media_type', message: 'Use application/json.' })
        return
      }
      let body
      try {
        body = await readJsonBody(req, MAX_DELETE_BODY_BYTES)
      } catch (error) {
        if (error && typeof error === 'object' && error.code === 'BODY_TOO_LARGE') {
          sendJson(res, 413, { ok: false, code: 'body_too_large', message: 'Request body is too large.' })
          return
        }
        sendJson(res, 400, { ok: false, code: 'invalid_json', message: 'Request body must be valid JSON.' })
        return
      }
      let ids
      try {
        ids = normalizeTargets(body?.session_ids, MAX_DELETE_TARGETS)
      } catch (error) {
        sendJson(res, 400, { ok: false, code: 'invalid_request', message: errorText(error) })
        return
      }
      const outcome = await deleteArchivedSessions(ids)
      sendJson(res, 200, { ok: true, ...outcome })
    } catch {
      sendJson(res, 500, { ok: false, code: 'internal_error', message: 'Session deletion failed.' })
    }
  }
}

/** Register the archive tool and the authenticated page deletion route. */
export function apply(ctx) {
  ctx.effect(() => ctx.tools.register(createArchiveTool(ctx)), 'session-archive-manager: archive_session tool')

  const handleDelete = createDeleteRouteHandler(ctx)
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer', 'connection'], (sctx) => {
      sctx.effect(() => sctx.webServer.register({
        kind: 'exact',
        path: DELETE_PATH,
        handler: (req, res, peer) => handleDelete(req, res, peer),
      }), `session-archive-manager: POST ${DELETE_PATH}`)
    })
  }
}
