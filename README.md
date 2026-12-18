# Session archive manager

English | [简体中文](README.zh.md)

[![DeepSeek Harness plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-35e0ff?style=flat-square)](https://github.com/carloskey/dsh-session-archive-manager)
[![GitHub release](https://img.shields.io/github/v/release/carloskey/dsh-session-archive-manager?style=flat-square)](https://github.com/carloskey/dsh-session-archive-manager/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-43f0a5?style=flat-square)](LICENSE)

A DeepSeek Harness plugin that adds an `archive_session` agent tool and a sci-fi **Session management** console. Its visual language follows [`dsh-automation-dashboard`](https://github.com/carloskey/dsh-automation-dashboard): deep navy gradients, a fine grid, cyan/amber/green semantic tones, monospace readouts, and glowing panels.

Automation archives sessions with the tool. The page manages every session by title search, archive state, and workspace, with paginated lists, single and batch archive and unarchive, plus permanent single and batch deletion of archived sessions. Deletion and unarchiving are page-only and are never exposed to models; the archive tool remains available to automation.

## Features

- **Session management page**: a global sidebar entry with `All`, `Unarchived`, `Archived`, and `Statistics` tabs. Rows show title, workspace, last update, and archive status.
- **Workspace filter**: the `Workspace` selector applies to all list tabs and the statistics tab. Tab counts, rows, search results, and batch actions all follow the current workspace. Ungrouped sessions get their own option when present.
- **Title search**: the search box matches a case-insensitive substring of each session's display title. It applies to all tabs, including the statistics tab, and combines with the workspace and tab filters. Clearing the search restores the full list; whitespace-only input is treated as empty.
- **Pagination**: list tabs show 10 rows per page by default; choose 10, 20, or 50 per page. The pager shows the current page and total matching sessions with Previous/Next buttons. The statistics tab is not paginated. Changing the tab, workspace filter, search, or page size returns to page 1.
- **Archive**: unarchived rows have a single `Archive` action; selected unarchived sessions can be archived in bulk from `All` or `Unarchived`. This uses the official Workspace archive service, so the state matches the tool and the native sidebar. Running sessions are refused with a reason and are never force-stopped from the page.
- **Unarchive**: archived rows have a single `Unarchive` action; selected archived sessions can be unarchived in bulk. Unarchived sessions cannot be unarchived.
- **Permanent deletion (irreversible)**: archived rows have a single `Delete` action; selected archived sessions can be deleted in bulk. A confirmation dialog lists the targets and states that deletion cannot be undone. Unarchived sessions cannot be deleted.
- **Selection and bulk actions**: every row in the list tabs has a checkbox. The header checkbox selects all rows on the current page; selections survive paging, and each bulk button acts only on the matching kind among all selected rows in the current tab, workspace, and search filter, showing its count: `Archive selected (n)` for unarchived rows, `Unarchive selected (n)` and `Delete selected (n)` for archived rows. Changing the tab, workspace, or search clears the selection.
- **Statistics tab**: read-only, follows the workspace and search filters, and includes overview KPIs, workspace comparison, session type, last-updated distribution, and action hints.
- **`archive_session` tool**: automation archives explicitly named sessions in the calling session's workspace, typically derived subtask sessions; the caller does not have to be a target. It shares the native archive state.

## Tool semantics

`archive_session({ session_ids: string[] })`

- `session_ids` names explicit session ids: 1–20 per call, duplicates ignored. Title matching and "archive everything" are not supported.
- A target must either:
  - belong to the calling session's workspace, or
  - be derived from the calling session (its `parentSession` chain leads back to the caller, e.g. a subagent session).
- Running targets are not force-stopped: an active target returns `active` and is not archived; other targets are unaffected.
- Already archived targets return `already_archived`; missing targets return `not_found`; out-of-scope targets return `outside_workspace`.
- The caller may include itself: it is processed last and archived with native `stopActivity`, which stops this automation run after earlier targets have been handled.
- The tool only archives; it cannot unarchive or delete.

The result contains per-target outcomes and summary counts:

```json
{
  "caller_session_id": "…",
  "results": [
    { "session_id": "…", "status": "archived" },
    { "session_id": "…", "status": "active", "message": "…" }
  ],
  "summary": { "archived": 1, "already_archived": 0, "failed": 1 }
}
```

## Page behavior

- Archive uses the official `workspaces.archiveSession` without `stopActivity`; running sessions (own turn, subagents, background jobs, active schedules) are refused and reported with a localized reason. Bulk archive runs item by item; partial failures keep the failed rows and show a reason; successful ids leave the selection and move to the archived view.
- Unarchive uses the official `workspaces.unarchiveSession`; a session returns to the unarchived list at its original workspace position (native behavior).
- Bulk unarchive runs item by item. Partial failures keep the failed rows and show a reason; successful ids leave the selection.
- The search box filters by display title without changing archive state; no matches show a dedicated empty state. Lists are paginated client-side with 10/20/50 page sizes; page size and page are held in the page component, not persisted.
- Archive state, workspaces, new sessions, and renames update from Host events. Deletion also refreshes the client session list. The header shows an updated time and a `Refresh` button.
- If an id remains in the archive set but has no session record, the page shows a `Session record unavailable` row so it can still be unarchived or cleaned up.

### Permanent deletion details

Deletion uses the same-origin endpoint `POST /api/session-archive-manager/sessions/delete`. The route is registered as a required WebServer route: DSH 0.3 authenticates it and passes the admitted Peer to the handler, which the Host accepts without re-checking. On builds that supply no Peer (DSH 0.2), the handler falls back to `ctx.connection.admit()` (or the older `requestRejection()` shape) for the Host/Origin check and authenticated Peer. After admitting the request, the Host checks method, `Content-Type`, body size (256 KiB), JSON shape, and target count (1–500). No model tool can call this endpoint.

Before deleting, each target is re-validated:

- It must still be archived (`not_archived` otherwise).
- It must have no running work (`workspace/session-activity` must be empty; `active` otherwise).
- No Agent or Session may be loaded for it in this Host (`in_use` otherwise; retry later).
- If persisted, the store must be local JSONL and the log must live in its session-owned directory exactly two levels below the persistence root (`<root>/<project>/<session>/`); otherwise `unsupported`. A failed validation deletes nothing. Archive membership and loaded state are checked again synchronously immediately before `rm`.

After a successful delete, cleanup runs in this order:

1. Remove the whole session-owned directory (log generations, lock file, and other per-session files).
2. Delete the session's record from the `session_projcache` projection-cache domain.
3. Detach the session from its workspace and drop its pin record.
4. Trigger the Host search index's own reconciliation through `ctx.sessionQuery.searchSessions()` so removed sessions leave the derived SQLite index in the same deletion. Compositions without search, or with search disabled, skip this step.
5. Remove the archive record last and return per-target outcomes. Bulk deletion proceeds item by item and reports failures; successful items stay deleted.

Notes:

- Deletion never cascades to other sessions (including derived children), never deletes workspace files, and does not clean shared attachments referenced by derived sessions.
- If files are removed but later metadata cleanup fails, the session stays in the archive set and the result is `error`; the page then shows an unavailable archived row that can be deleted again to finish cleanup. Search index reconciliation failures are handled the same way, so success is never reported while index residue may remain.
- Only the default local JSONL layout is supported. Unrecognized layouts are refused rather than cleaned speculatively.
- Only this Host process is checked. Do not delete a session while another DSH process uses the same persistence root and still has it open.

## Statistics definitions

The `Statistics` tab is read-only and follows the workspace filter:

- **Overview KPIs**: total sessions, unarchived, archived, archive rate (archived / total, rounded to an integer percent), and running count.
- **Workspace comparison**: workspaces ordered by session count in the current scope, with total, unarchived, archived, and archive rate. Sessions without a workspace are grouped as `No workspace`.
- **Session type**: main sessions, derived subagent sessions (`origin=subagent` or a `parentId`), and archived entries with unavailable metadata.
- **Last-updated distribution**: up to 7 days, 8–30 days, 31–90 days, and over 90 days; an extra bucket appears when update time is unknown. This uses session `updatedAt`, not creation time.
- **Action hints**: archived and deletable count; unarchived sessions not updated for over 30 days that are not running; archived entries with missing session records. Hints are display-only and never trigger actions.

## Installation

1. In DSH, open **Plugins** and choose **Add plugin**; provide this repository URL or a local checkout of it.
2. Enable the plugin and refresh the page. A `Session management` entry appears in the left sidebar.
3. Alternatively, pin the repository to a release tag and install that local checkout.

## Usage

1. From an automation task, call `archive_session` with the target session ids.
2. Open `Session management`:
   - use `All` or `Unarchived` to select unarchived sessions and batch-archive them;
   - use `All` or `Archived` to select archived sessions and batch-unarchive or batch-delete them;
   - use the top `Workspace` selector to narrow a region;
   - open `Statistics` for read-only analysis of the current scope.

## Development and tests

There is no build step; both halves are directly loaded ES modules. Node.js 22+ is required.

```sh
npm test          # Host, deletion, and client registration tests
npm run check     # syntax checks + all tests
```

Tests use only Node built-ins, so no dependency install is needed.

## Known limits

- Archive and unarchive rely on the Host's `workspaces.archiveSession` / `workspaces.unarchiveSession`; deletion depends on the local `dsh-session-persistence-jsonl` directory layout and the `session_projcache` domain. If a future DSH changes these internals, the plugin refuses layouts it cannot recognize instead of deleting speculatively.
- Only the current Host process is checked; do not run deletion while another DSH process uses the same persistence root and still has the session open.
- Creation/archive-time trends, message counts, and token counts are not included; they need additional Host aggregation.
- The sci-fi visuals follow the fixed palette of `dsh-automation-dashboard` and ship both light and dark variable sets. In the Host's dark theme it appears as the deep-navy neon dashboard in the reference design.

## License

[MIT](LICENSE) © carloskey
