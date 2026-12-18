/**
 * Browser half of the session archive manager bundle.
 *
 * A global sidebar entry opens a management page in the `main` panel. The
 * page reads the official Session and Workspace client stores through the
 * slot's standard hooks, calls the official Workspace client service to
 * archive and unarchive sessions, and calls the plugin's authenticated Host
 * route to permanently delete archived sessions. Deletion is page-only, and
 * no model tool can delete or unarchive sessions; the model-facing archive
 * tool is registered by the Host half of this bundle.
 */
window.__ModuleLoader__.load({
  id: '@carloskey/dsh-session-archive-manager',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React

    const NS = 'session.archiveManager'
    const PANEL_ID = 'session-archive-manager'
    const DELETE_PATH = '/api/session-archive-manager/sessions/delete'
    const UNGROUPED_FILTER = '__ungrouped__'
    const PAGE_SIZES = [10, 20, 50]

    const zh = {
      panel: '会话管理',
      title: '会话管理',
      subtitle: '查看全部会话，按会话名称搜索，并按归档状态和工作区筛选；列表分页显示。可以单独或批量归档、取消归档会话；删除会永久移除已归档会话的日志和相关缓存，无法恢复。',
      tabsLabel: '会话筛选',
      workspaceFilterLabel: '工作区',
      allWorkspaces: '全部工作区',
      tabAll: '全部',
      tabArchived: '已归档',
      tabUnarchived: '未归档',
      tabStats: '统计',
      statsEmptyTitle: '当前筛选范围内没有会话',
      statsEmptyHint: '调整工作区或搜索关键字，或开始对话后再查看统计。',
      statsKpiTotal: '总会话',
      statsKpiUnarchived: '未归档',
      statsKpiArchived: '已归档',
      statsKpiRate: '归档率',
      statsKpiRateHint: '已归档 / 总会话',
      statsKpiRunning: '运行中',
      statsKpiRunningHint: '当前有运行中的工作',
      statsWorkspacesTitle: '工作区对比',
      statsWorkspacesHint: '按当前工作区与搜索关键字筛选显示，按会话数从多到少排列。',
      statsTypesTitle: '会话类型',
      statsTypesHint: '主会话与派生会话（子任务）的归档情况。',
      statsActivityTitle: '最近更新时间分布',
      statsActivityHint: '按距今天数分桶，用于识别长期未活跃的会话；不是创建时间。',
      statsActionsTitle: '行动提示',
      statsActionsHint: '只读提示，不会自动执行归档或删除。',
      colType: '类型',
      colTotal: '总数',
      colUnarchived: '未归档',
      colArchived: '已归档',
      colRate: '归档率',
      typeMain: '主会话',
      typeDerived: '派生子会话',
      typeUnknown: '信息不可用',
      bucketWeek: '7 天内',
      bucketMonth: '8–30 天',
      bucketQuarter: '31–90 天',
      bucketOlder: '90 天以上',
      bucketUnknown: '更新时间未知',
      legendArchived: '已归档',
      legendUnarchived: '未归档',
      hintArchivedCleanup: '已归档可清理',
      hintArchivedCleanupDesc: '可在「已归档」页签中单个或批量删除',
      hintOldUnarchived: '长期未活跃的未归档候选',
      hintOldUnarchivedDesc: '超过 30 天未更新且当前未运行',
      hintAnomalies: '异常归档条目',
      hintAnomaliesDesc: '在归档集合中但找不到会话记录',
      colSession: '会话',
      colWorkspace: '所属工作区',
      colUpdated: '最近更新',
      colStatus: '状态',
      colActions: '操作',
      searchLabel: '搜索',
      searchPlaceholder: '按会话名称搜索…',
      clearSearch: '清空搜索',
      emptySearchTitle: '没有匹配的会话',
      emptySearchHint: '换一个关键字，或调整工作区、页签筛选。',
      pageSizeLabel: '每页',
      pageInfo: '第 {page} / {pages} 页 · 共 {total} 条',
      previousPage: '上一页',
      nextPage: '下一页',
      selectAll: '全选当前页的会话',
      selectRow: '选择会话：{title}',
      selectedCount: '已选择 {n} 个会话',
      selectHint: '勾选会话后可批量归档、取消归档或删除',
      archive: '归档',
      archiving: '归档中…',
      archiveRow: '归档：{title}',
      archiveSelected: '归档所选（{n}）',
      archivingSelected: '正在归档…',
      archivingProgress: '正在归档… {done}/{total}',
      archiveReasonActive: '会话仍有运行中的工作，请先停止后再归档',
      archiveReasonNotFound: '找不到该会话',
      noticeArchived: '已归档：{title}',
      noticeArchiveFailed: '归档失败：{reason}',
      noticeArchiveBatchDone: '已归档 {n} 个会话。',
      noticeArchiveBatchPartial: '{ok} 个成功，{failed} 个失败：{reason}',
      noticeArchiveBatchAllFailed: '{n} 个归档失败：{reason}',
      unarchiveSelected: '取消归档所选（{n}）',
      unarchivingSelected: '正在取消归档…',
      unarchivingProgress: '正在取消归档… {done}/{total}',
      reloadPage: '刷新页面',
      refresh: '刷新',
      refreshing: '刷新中…',
      updatedAt: '更新于',
      noticeRefreshFailed: '刷新失败：{reason}',
      unarchive: '取消归档',
      unarchiving: '取消归档中…',
      unarchiveRow: '取消归档：{title}',
      delete: '删除',
      deleting: '正在删除…',
      deleteSelected: '删除所选（{n}）',
      deleteRow: '删除会话：{title}',
      deleteConfirmTitleSingle: '删除这个已归档会话？',
      deleteConfirmTitleBatch: '删除 {n} 个已归档会话？',
      deleteConfirmBody: '删除会永久移除所选会话的日志、投影缓存，以及归档和工作区记录，无法恢复。工作区文件和其他会话不会被删除。',
      deleteConfirmMore: '另有 {n} 个会话',
      deleteConfirmCancel: '取消',
      deleteConfirmSingle: '删除会话',
      deleteConfirmBatch: '删除 {n} 个会话',
      deleteConfirmBusy: '正在删除…',
      deleteRequestFailed: '删除失败：{reason}',
      noticeDeleteSingle: '已删除会话：{title}',
      noticeDeleted: '已删除 {n} 个会话。',
      noticeDeletePartial: '{ok} 个已删除，{failed} 个失败：{reason}',
      noticeDeleteAllFailed: '{n} 个删除失败：{reason}',
      deleteReasonNotArchived: '会话已不再归档',
      deleteReasonActive: '会话仍有运行中的工作',
      deleteReasonInUse: '会话仍被宿主加载，请稍后重试',
      deleteReasonUnsupported: '会话存储布局不受支持',
      deleteReasonFailed: '删除失败',
      statusArchived: '已归档',
      statusUnarchived: '未归档',
      ungrouped: '未归入工作区',
      missingTitle: '会话记录不可用',
      loading: '正在加载会话…',
      loadErrorTitle: '读取归档状态失败',
      loadErrorHint: '请刷新页面重试。',
      emptyAllTitle: '还没有会话',
      emptyAllHint: '开始对话后，会话会出现在这里。',
      emptyUnarchivedTitle: '没有未归档的会话',
      emptyUnarchivedHint: '已归档的会话可以在「已归档」页签中查看。',
      emptyArchivedTitle: '没有已归档的会话',
      emptyArchivedHint: '自动化调用 archive_session 归档会话，或在会话菜单中选择归档后，会话会出现在这里。',
      noticeUnarchived: '已取消归档：{title}',
      noticeBatchDone: '已取消归档 {n} 个会话。',
      noticeBatchPartial: '{ok} 个成功，{failed} 个失败：{reason}',
      noticeBatchAllFailed: '{n} 个失败：{reason}',
      noticeFailed: '取消归档失败：{reason}',
      dismiss: '关闭提示',
      none: '—',
    }

    const en = {
      panel: 'Session management',
      title: 'Session management',
      subtitle: 'Browse all sessions, search by session title, and filter by archive state and workspace; lists are paginated. Archive or unarchive sessions one at a time or in bulk; deleting permanently removes archived session logs and caches and cannot be undone.',
      tabsLabel: 'Filter sessions',
      workspaceFilterLabel: 'Workspace',
      allWorkspaces: 'All workspaces',
      tabAll: 'All',
      tabArchived: 'Archived',
      tabUnarchived: 'Unarchived',
      tabStats: 'Statistics',
      statsEmptyTitle: 'No sessions in this filter',
      statsEmptyHint: 'Adjust the workspace or search keyword, or check again after starting a conversation.',
      statsKpiTotal: 'Total sessions',
      statsKpiUnarchived: 'Unarchived',
      statsKpiArchived: 'Archived',
      statsKpiRate: 'Archive rate',
      statsKpiRateHint: 'Archived / total',
      statsKpiRunning: 'Running',
      statsKpiRunningHint: 'Currently have running work',
      statsWorkspacesTitle: 'Workspace comparison',
      statsWorkspacesHint: 'Shown for the current workspace and keyword filters, ordered by session count.',
      statsTypesTitle: 'Session type',
      statsTypesHint: 'Archive status for main sessions and derived subtask sessions.',
      statsActivityTitle: 'Last updated distribution',
      statsActivityHint: 'Buckets by age in days to spot long-inactive sessions; this is not creation time.',
      statsActionsTitle: 'Action hints',
      statsActionsHint: 'Read-only hints; nothing is archived or deleted automatically.',
      colType: 'Type',
      colTotal: 'Total',
      colUnarchived: 'Unarchived',
      colArchived: 'Archived',
      colRate: 'Archive rate',
      typeMain: 'Main session',
      typeDerived: 'Derived subagent session',
      typeUnknown: 'Unavailable metadata',
      bucketWeek: 'Up to 7 days',
      bucketMonth: '8–30 days',
      bucketQuarter: '31–90 days',
      bucketOlder: 'Over 90 days',
      bucketUnknown: 'Update time unknown',
      legendArchived: 'Archived',
      legendUnarchived: 'Unarchived',
      hintArchivedCleanup: 'Archived and deletable',
      hintArchivedCleanupDesc: 'Delete one or more from the Archived tab',
      hintOldUnarchived: 'Long-inactive unarchived candidates',
      hintOldUnarchivedDesc: 'Not updated for over 30 days and not running',
      hintAnomalies: 'Archived entries with missing records',
      hintAnomaliesDesc: 'Present in the archive set but no session record was found',
      colSession: 'Session',
      colWorkspace: 'Workspace',
      colUpdated: 'Last updated',
      colStatus: 'Status',
      colActions: 'Actions',
      searchLabel: 'Search',
      searchPlaceholder: 'Search session titles…',
      clearSearch: 'Clear search',
      emptySearchTitle: 'No matching sessions',
      emptySearchHint: 'Try another keyword, or adjust the workspace and tab filters.',
      pageSizeLabel: 'Per page',
      pageInfo: 'Page {page} of {pages} · {total} total',
      previousPage: 'Previous',
      nextPage: 'Next',
      selectAll: 'Select all sessions on this page',
      selectRow: 'Select session: {title}',
      selectedCount: '{n} selected',
      selectHint: 'Select sessions to archive, unarchive, or delete them in bulk',
      archive: 'Archive',
      archiving: 'Archiving…',
      archiveRow: 'Archive: {title}',
      archiveSelected: 'Archive selected ({n})',
      archivingSelected: 'Archiving…',
      archivingProgress: 'Archiving… {done}/{total}',
      archiveReasonActive: 'the session still has running work; stop it before archiving',
      archiveReasonNotFound: 'the session was not found',
      noticeArchived: 'Archived: {title}',
      noticeArchiveFailed: 'Could not archive: {reason}',
      noticeArchiveBatchDone: 'Archived {n} sessions.',
      noticeArchiveBatchPartial: '{ok} succeeded, {failed} failed: {reason}',
      noticeArchiveBatchAllFailed: '{n} failed to archive: {reason}',
      unarchiveSelected: 'Unarchive selected ({n})',
      unarchivingSelected: 'Unarchiving…',
      unarchivingProgress: 'Unarchiving… {done}/{total}',
      reloadPage: 'Refresh page',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      updatedAt: 'Updated',
      noticeRefreshFailed: 'Could not refresh: {reason}',
      unarchive: 'Unarchive',
      unarchiving: 'Unarchiving…',
      unarchiveRow: 'Unarchive: {title}',
      delete: 'Delete',
      deleting: 'Deleting…',
      deleteSelected: 'Delete selected ({n})',
      deleteRow: 'Delete session: {title}',
      deleteConfirmTitleSingle: 'Delete this archived session?',
      deleteConfirmTitleBatch: 'Delete {n} archived sessions?',
      deleteConfirmBody: 'Deleting permanently removes the selected sessions\' logs, projection caches, and archive and workspace records. It cannot be undone. Workspace files and other sessions are not deleted.',
      deleteConfirmMore: '{n} more sessions',
      deleteConfirmCancel: 'Cancel',
      deleteConfirmSingle: 'Delete session',
      deleteConfirmBatch: 'Delete {n} sessions',
      deleteConfirmBusy: 'Deleting…',
      deleteRequestFailed: 'Deletion failed: {reason}',
      noticeDeleteSingle: 'Deleted: {title}',
      noticeDeleted: 'Deleted {n} sessions.',
      noticeDeletePartial: '{ok} deleted, {failed} failed: {reason}',
      noticeDeleteAllFailed: '{n} failed to delete: {reason}',
      deleteReasonNotArchived: 'the session is no longer archived',
      deleteReasonActive: 'the session still has running work',
      deleteReasonInUse: 'the session is still loaded by the host; try again later',
      deleteReasonUnsupported: 'the session storage layout is not supported',
      deleteReasonFailed: 'deletion failed',
      statusArchived: 'Archived',
      statusUnarchived: 'Unarchived',
      ungrouped: 'No workspace',
      missingTitle: 'Session record unavailable',
      loading: 'Loading sessions…',
      loadErrorTitle: 'Could not read archive state',
      loadErrorHint: 'Refresh the page and try again.',
      emptyAllTitle: 'No sessions yet',
      emptyAllHint: 'Sessions appear here after you start a conversation.',
      emptyUnarchivedTitle: 'No unarchived sessions',
      emptyUnarchivedHint: 'Archived sessions are available in the Archived tab.',
      emptyArchivedTitle: 'No archived sessions',
      emptyArchivedHint: 'Sessions appear here after archive_session archives them or you archive a session from its menu.',
      noticeUnarchived: 'Unarchived: {title}',
      noticeBatchDone: 'Unarchived {n} sessions.',
      noticeBatchPartial: '{ok} succeeded, {failed} failed: {reason}',
      noticeBatchAllFailed: '{n} failed: {reason}',
      noticeFailed: 'Could not unarchive: {reason}',
      dismiss: 'Dismiss message',
      none: '—',
    }

    const CSS = `
.sam-page{--sam-scheme:light;--sam-bg-1:#f3f7fd;--sam-bg-2:#eaf1fa;--sam-bg-3:#e2ebf7;--sam-grid:rgba(64,104,166,.07);--sam-line:rgba(58,96,154,.16);--sam-line-2:rgba(58,96,154,.26);--sam-line-3:rgba(58,96,154,.36);--sam-line-soft:rgba(58,96,154,.09);--sam-card-1:rgba(255,255,255,.94);--sam-card-2:rgba(247,251,255,.92);--sam-panel-1:rgba(255,255,255,.82);--sam-panel-2:rgba(245,250,255,.62);--sam-t1:#102238;--sam-t2:#22374f;--sam-t3:#4a617d;--sam-t4:#687d99;--sam-cyan:#0b7f96;--sam-amber:#96600a;--sam-green:#0b7a4e;--sam-magenta:#b3245c;--sam-slate:#5c708c;--sam-cyan-glow:rgba(11,127,150,.22);--sam-green-glow:rgba(11,122,78,.22);--sam-amber-glow:rgba(150,96,10,.22);--sam-magenta-glow:rgba(179,36,92,.2);--sam-accent-text:#0a6f86;--sam-err-text:#a3184f;--sam-err-text-2:#8c1243;--sam-red:#c0243a;--sam-red-glow:rgba(192,36,58,.45);--sam-scrim:rgba(16,34,56,.32);--sam-card-line:linear-gradient(160deg,rgba(58,96,154,.26),rgba(58,96,154,.08) 45%,rgba(58,96,154,.18));--sam-card-line-hover:linear-gradient(160deg,rgba(16,120,170,.55),rgba(16,120,170,.18) 45%,rgba(16,120,170,.4));--sam-card-line-hot:linear-gradient(160deg,rgba(11,127,150,.55),rgba(11,127,150,.12) 45%,rgba(11,127,150,.3));--sam-mono:ui-monospace,SFMono-Regular,"JetBrains Mono","Cascadia Mono",Menlo,Consolas,monospace;position:relative;display:flex;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;color:var(--sam-t2);color-scheme:var(--sam-scheme);font-family:inherit;background:radial-gradient(130% 100% at 50% -20%,var(--sam-bg-1) 0%,var(--sam-bg-2) 48%,var(--sam-bg-3) 100%)}
[data-ds-dark-theme] .sam-page{--sam-scheme:dark;--sam-bg-1:#0e1a2e;--sam-bg-2:#080e1a;--sam-bg-3:#060a12;--sam-grid:rgba(110,170,255,.055);--sam-line:rgba(110,170,255,.14);--sam-line-2:rgba(110,170,255,.22);--sam-line-3:rgba(110,170,255,.32);--sam-line-soft:rgba(110,170,255,.1);--sam-card-1:rgba(13,21,36,.94);--sam-card-2:rgba(9,14,26,.9);--sam-panel-1:rgba(12,20,34,.78);--sam-panel-2:rgba(9,15,26,.58);--sam-t1:#eaf3ff;--sam-t2:#cfe0f7;--sam-t3:#8fa3c0;--sam-t4:#7d8fab;--sam-cyan:#35e0ff;--sam-amber:#ffc266;--sam-green:#43f0a5;--sam-magenta:#ff4f9a;--sam-slate:#8296b4;--sam-cyan-glow:rgba(53,224,255,.5);--sam-green-glow:rgba(67,240,165,.8);--sam-amber-glow:rgba(255,194,102,.5);--sam-magenta-glow:rgba(255,79,154,.35);--sam-accent-text:#8fe6ff;--sam-err-text:#ff9dc2;--sam-err-text-2:#ffc2d9;--sam-red:#ff5a63;--sam-red-glow:rgba(255,90,99,.55);--sam-scrim:rgba(2,6,12,.72);--sam-card-line:linear-gradient(160deg,rgba(96,170,255,.3),rgba(96,170,255,.07) 45%,rgba(96,170,255,.18));--sam-card-line-hover:linear-gradient(160deg,rgba(120,210,255,.62),rgba(120,210,255,.15) 45%,rgba(120,210,255,.36));--sam-card-line-hot:linear-gradient(160deg,rgba(53,224,255,.72),rgba(53,224,255,.16) 45%,rgba(53,224,255,.42))}
.sam-page *,.sam-page *::before,.sam-page *::after{box-sizing:border-box}
.sam-grid{position:absolute;inset:0;pointer-events:none;background-image:linear-gradient(var(--sam-grid) 1px,transparent 1px),linear-gradient(90deg,var(--sam-grid) 1px,transparent 1px);background-size:34px 34px;-webkit-mask-image:radial-gradient(78% 66% at 50% 16%,#000 28%,transparent 100%);mask-image:radial-gradient(78% 66% at 50% 16%,#000 28%,transparent 100%)}
.sam-scroll{position:relative;z-index:1;flex:1;min-width:0;min-height:0;overflow-y:auto;scrollbar-gutter:stable}
.sam-shell{max-width:1080px;margin:0 auto;padding:22px clamp(18px,3vw,40px) 40px;display:flex;flex-direction:column;gap:16px}
.sam-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
.sam-brand{display:flex;align-items:flex-start;gap:11px;min-width:0}
.sam-brand-mark{flex:none;width:9px;height:9px;margin-top:6px;border-radius:50%;background:var(--sam-cyan);box-shadow:0 0 12px var(--sam-cyan)}
.sam-title{margin:0;border-radius:3px;font-size:15px;font-weight:600;line-height:21px;letter-spacing:.13em;color:var(--sam-t1)}
.sam-title:focus{outline:none}
.sam-title:focus-visible{outline:2px solid var(--sam-cyan);outline-offset:4px}
.sam-subtitle{margin:2px 0 0;max-width:76ch;font-size:11px;line-height:17px;letter-spacing:.03em;color:var(--sam-t3)}
.sam-head-meta{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sam-stamp{font-family:var(--sam-mono);font-size:10px;line-height:16px;letter-spacing:.06em;color:var(--sam-t3);white-space:nowrap}
.sam-refresh{appearance:none;font:inherit;font-size:11px;line-height:16px;padding:4px 10px;border-radius:2px;border:1px solid var(--sam-line-2);background:transparent;color:var(--sam-t3);cursor:pointer;transition:color .18s ease,border-color .18s ease,background .18s ease}
.sam-refresh:hover:not(:disabled){color:var(--sam-t1);border-color:var(--sam-cyan);background:color-mix(in srgb,var(--sam-cyan) 8%,transparent)}
.sam-refresh:disabled{opacity:.45;cursor:default}
.sam-filterbar{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.sam-filter-label{font-family:var(--sam-mono);font-size:10px;line-height:16px;letter-spacing:.14em;text-transform:uppercase;color:var(--sam-t3)}
.sam-select{font:inherit;font-size:11.5px;line-height:16px;padding:5px 10px;border-radius:2px;border:1px solid var(--sam-line-2);background:var(--sam-card-2);color:var(--sam-t2);cursor:pointer;max-width:min(340px,100%);transition:border-color .18s ease,box-shadow .18s ease}
.sam-select:hover:not(:disabled),.sam-select:focus-visible{border-color:var(--sam-cyan);box-shadow:0 0 0 1px color-mix(in srgb,var(--sam-cyan) 30%,transparent)}
.sam-select:disabled{opacity:.55;cursor:default}
.sam-search{position:relative;display:inline-flex;align-items:center;min-width:min(260px,100%);flex:1 1 220px;max-width:360px}
.sam-search-input{width:100%;font:inherit;font-size:11.5px;line-height:16px;padding:5px 26px 5px 10px;border-radius:2px;border:1px solid var(--sam-line-2);background:var(--sam-card-2);color:var(--sam-t2);transition:border-color .18s ease,box-shadow .18s ease}
.sam-search-input::placeholder{color:var(--sam-t4)}
.sam-search-input:hover:not(:disabled),.sam-search-input:focus-visible{outline:none;border-color:var(--sam-cyan);box-shadow:0 0 0 1px color-mix(in srgb,var(--sam-cyan) 30%,transparent)}
.sam-search-input:disabled{opacity:.55;cursor:default}
.sam-search-clear{position:absolute;right:5px;appearance:none;border:0;border-radius:2px;background:transparent;color:var(--sam-t3);font:inherit;font-size:14px;line-height:1;padding:2px 4px;cursor:pointer}
.sam-search-clear:hover:not(:disabled){color:var(--sam-t1)}
.sam-search-clear:disabled{opacity:.45;cursor:default}
.sam-tabs{display:flex;align-items:center;gap:2px;border-bottom:1px solid var(--sam-line)}
.sam-tab{appearance:none;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;padding:9px 12px;border-radius:2px 2px 0 0;background:transparent;color:var(--sam-t3);font:inherit;font-size:12px;font-weight:500;line-height:1.4;letter-spacing:.08em;display:inline-flex;align-items:center;gap:7px;cursor:pointer;transition:color .15s ease,background .15s ease,border-color .15s ease}
.sam-tab:hover:not(:disabled){color:var(--sam-t2);background:color-mix(in srgb,var(--sam-cyan) 6%,transparent)}
.sam-tab[aria-pressed="true"]{color:var(--sam-t1);border-bottom-color:var(--sam-cyan);text-shadow:0 0 14px color-mix(in srgb,var(--sam-cyan) 35%,transparent)}
.sam-tab:disabled{opacity:.5;cursor:default}
.sam-count{min-width:20px;height:18px;padding:0 6px;border-radius:2px;border:1px solid var(--sam-line-2);background:color-mix(in srgb,var(--sam-panel-2) 70%,transparent);color:var(--sam-t3);font-family:var(--sam-mono);font-size:10px;font-weight:500;line-height:1;display:inline-flex;align-items:center;justify-content:center;font-variant-numeric:tabular-nums}
.sam-tab[aria-pressed="true"] .sam-count{border-color:color-mix(in srgb,var(--sam-cyan) 45%,var(--sam-line-2));color:var(--sam-cyan);background:color-mix(in srgb,var(--sam-cyan) 10%,transparent)}
.sam-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;min-height:30px;padding:0 2px}
.sam-toolbar-text{font-family:var(--sam-mono);font-size:10.5px;line-height:16px;letter-spacing:.04em;color:var(--sam-t3)}
.sam-toolbar-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sam-pagination{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:10px;padding:0 2px}
.sam-pagination-info{font-family:var(--sam-mono);font-size:10.5px;line-height:16px;letter-spacing:.04em;color:var(--sam-t3)}
.sam-pagination-controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sam-pagination-controls .sam-select{padding:4px 8px;max-width:90px}
.sam-btn{appearance:none;font:inherit;font-size:11.5px;font-weight:500;line-height:16px;padding:6px 12px;border-radius:2px;border:1px solid var(--sam-line-2);background:linear-gradient(180deg,var(--sam-panel-1),var(--sam-panel-2));color:var(--sam-t2);cursor:pointer;white-space:nowrap;transition:border-color .18s ease,color .18s ease,background .18s ease,box-shadow .18s ease}
.sam-btn:hover:not(:disabled){border-color:var(--sam-cyan);color:var(--sam-t1);box-shadow:0 0 14px color-mix(in srgb,var(--sam-cyan) 16%,transparent)}
.sam-btn:disabled{opacity:.42;cursor:not-allowed;box-shadow:none}
.sam-btn-small{padding:4px 9px;font-size:11px;line-height:15px}
.sam-btn-batch{border-color:color-mix(in srgb,var(--sam-cyan) 45%,var(--sam-line-2));color:var(--sam-accent-text);background:color-mix(in srgb,var(--sam-cyan) 8%,var(--sam-card-2))}
.sam-btn-danger{border-color:color-mix(in srgb,var(--sam-red) 45%,var(--sam-line-2));color:var(--sam-err-text);background:color-mix(in srgb,var(--sam-red) 7%,var(--sam-card-2))}
.sam-btn-danger:hover:not(:disabled){border-color:var(--sam-red);box-shadow:0 0 14px var(--sam-red-glow)}
.sam-notice{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:9px 12px;border:1px solid var(--sam-line);border-left:2px solid var(--sam-cyan);border-radius:2px;background:linear-gradient(90deg,var(--sam-panel-1),var(--sam-panel-2));font-size:11.5px;line-height:17px;color:var(--sam-t2);overflow-wrap:anywhere}
.sam-notice.success{border-left-color:var(--sam-green)}
.sam-notice.error{border-left-color:var(--sam-red)}
.sam-notice.error .sam-notice-text{color:var(--sam-err-text)}
.sam-dismiss{appearance:none;flex:none;border:0;border-radius:2px;background:transparent;color:var(--sam-t3);font:inherit;font-size:16px;line-height:1.1;padding:0 2px;cursor:pointer}
.sam-dismiss:hover{color:var(--sam-t1)}
.sam-table-wrap{border:1px solid var(--sam-line);border-radius:2px;background:linear-gradient(180deg,var(--sam-panel-1),var(--sam-panel-2));overflow:hidden;box-shadow:0 10px 30px color-mix(in srgb,var(--sam-bg-3) 18%,transparent)}
.sam-table-scroll{overflow-x:auto}
.sam-table{width:100%;min-width:920px;border-collapse:separate;border-spacing:0;table-layout:fixed}
.sam-table th{padding:9px 12px;text-align:left;font-family:var(--sam-mono);font-size:9.5px;font-weight:500;line-height:14px;letter-spacing:.12em;text-transform:uppercase;color:var(--sam-t3);background:color-mix(in srgb,var(--sam-panel-2) 80%,transparent);border-bottom:1px solid var(--sam-line);white-space:nowrap}
.sam-table td{padding:11px 12px;vertical-align:middle;border-bottom:1px solid var(--sam-line-soft)}
.sam-table tbody tr:last-child td{border-bottom:0}
.sam-table tbody tr:hover td{background:color-mix(in srgb,var(--sam-cyan) 4%,transparent)}
.sam-table tbody tr.sam-row-selected td{background:color-mix(in srgb,var(--sam-cyan) 8%,transparent)}
.sam-check-cell{text-align:center !important;padding-left:8px !important;padding-right:8px !important}
.sam-check{width:14px;height:14px;margin:0;accent-color:var(--sam-cyan);cursor:pointer;vertical-align:middle}
.sam-check:disabled{cursor:not-allowed}
.sam-session-title{font-size:12.5px;font-weight:500;line-height:18px;color:var(--sam-t1);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sam-session-id{margin-top:2px;font-family:var(--sam-mono);font-size:9.5px;line-height:13px;color:var(--sam-t4);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sam-workspace{font-size:11.5px;line-height:16px;color:var(--sam-t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sam-updated{font-family:var(--sam-mono);font-size:10px;line-height:15px;color:var(--sam-t3);white-space:nowrap;font-variant-numeric:tabular-nums}
.sam-badge{display:inline-flex;align-items:center;gap:6px;padding:2px 7px;border-radius:2px;border:1px solid var(--sam-line-2);font-family:var(--sam-mono);font-size:9.5px;font-weight:500;line-height:14px;letter-spacing:.04em;white-space:nowrap;color:var(--sam-t3);background:color-mix(in srgb,var(--sam-slate) 8%,transparent)}
.sam-badge.archived{color:var(--sam-green);border-color:color-mix(in srgb,var(--sam-green) 42%,var(--sam-line-2));background:color-mix(in srgb,var(--sam-green) 10%,transparent)}
.sam-badge-dot{width:5px;height:5px;border-radius:50%;background:currentColor;flex:none}
.sam-badge.archived .sam-badge-dot{box-shadow:0 0 8px var(--sam-green-glow)}
.sam-action{text-align:right}
.sam-row-actions{display:flex;align-items:center;justify-content:flex-end;gap:6px;white-space:nowrap}
.sam-action-placeholder{color:var(--sam-t4);font-size:11px}
.sam-state{min-height:250px;padding:36px 20px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;text-align:center;border:1px solid var(--sam-line);border-radius:2px;background:linear-gradient(180deg,var(--sam-panel-1),var(--sam-panel-2))}
.sam-state-icon{color:var(--sam-t3);opacity:.8;margin-bottom:2px}
.sam-state-title{font-size:12.5px;font-weight:500;line-height:19px;color:var(--sam-t1)}
.sam-state-hint{max-width:56ch;font-size:11px;line-height:17px;color:var(--sam-t3)}
.sam-state .sam-btn{margin-top:8px}
.sam-spinner{width:18px;height:18px;margin-bottom:2px;border-radius:50%;border:2px solid var(--sam-line-2);border-top-color:var(--sam-cyan);animation:sam-spin .8s linear infinite}
@keyframes sam-spin{to{transform:rotate(360deg)}}
.sam-dialog-layer{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px;background:var(--sam-scrim);backdrop-filter:blur(4px);overscroll-behavior:contain}
.sam-dialog{width:min(480px,100%);max-height:min(82vh,660px);display:flex;flex-direction:column;gap:12px;padding:20px;border:1px solid var(--sam-line-3);border-radius:2px;background:linear-gradient(165deg,var(--sam-card-1),var(--sam-card-2));color:var(--sam-t2);box-shadow:0 24px 70px var(--sam-scrim);clip-path:polygon(0 0,calc(100% - 14px) 0,100% 14px,100% 100%,14px 100%,0 calc(100% - 14px))}
.sam-dialog:focus{outline:none}
.sam-dialog-title{margin:0;font-size:15px;line-height:21px;font-weight:600;letter-spacing:.04em;color:var(--sam-t1);overflow-wrap:anywhere}
.sam-dialog-body{margin:0;font-size:11.5px;line-height:18px;color:var(--sam-t3)}
.sam-dialog-list{margin:0;padding:9px 12px;list-style:none;display:flex;flex-direction:column;gap:5px;max-height:190px;overflow-y:auto;border:1px solid var(--sam-line);border-radius:2px;background:color-mix(in srgb,var(--sam-panel-2) 82%,transparent);font-size:11.5px;line-height:17px;color:var(--sam-t2)}
.sam-dialog-list li{overflow-wrap:anywhere}
.sam-dialog-more{color:var(--sam-t3);font-family:var(--sam-mono);font-size:10px}
.sam-dialog-error{margin:0;padding:8px 10px;border:1px solid color-mix(in srgb,var(--sam-red) 45%,var(--sam-line));border-left:2px solid var(--sam-red);border-radius:2px;color:var(--sam-err-text);font-size:11.5px;line-height:17px;overflow-wrap:anywhere;background:color-mix(in srgb,var(--sam-red) 7%,transparent)}
.sam-dialog-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.sam-stats{display:flex;flex-direction:column;gap:16px}
.sam-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
.sam-kpi{position:relative;display:flex;flex-direction:column;gap:4px;min-width:0;padding:12px 14px;border:1px solid var(--sam-line);border-radius:2px;background:linear-gradient(165deg,var(--sam-card-1),var(--sam-card-2));overflow:hidden}
.sam-kpi::before{content:"";position:absolute;left:0;top:0;width:42px;height:2px;background:var(--sam-cyan);box-shadow:0 0 12px var(--sam-cyan-glow)}
.sam-kpi-accent::before{background:var(--sam-green);box-shadow:0 0 12px var(--sam-green-glow)}
.sam-kpi-label{font-family:var(--sam-mono);font-size:9.5px;line-height:14px;letter-spacing:.12em;text-transform:uppercase;color:var(--sam-t3)}
.sam-kpi-value{font-family:var(--sam-mono);font-size:26px;line-height:1.15;font-weight:600;letter-spacing:-.02em;color:var(--sam-t1);font-variant-numeric:tabular-nums;text-shadow:0 0 18px var(--sam-cyan-glow)}
.sam-kpi-hint{font-size:10px;line-height:15px;color:var(--sam-t4)}
.sam-meter{height:4px;margin-top:2px;border-radius:1px;background:var(--sam-line-soft);overflow:hidden}
.sam-meter-fill{height:100%;border-radius:1px;background:var(--sam-cyan);box-shadow:0 0 8px var(--sam-cyan-glow)}
.sam-stats-section{position:relative;display:flex;flex-direction:column;gap:11px;min-width:0;padding:14px 16px;border:1px solid var(--sam-line);border-radius:2px;background:linear-gradient(180deg,var(--sam-panel-1),var(--sam-panel-2))}
.sam-stats-section::before{content:"";position:absolute;left:16px;top:-1px;width:32px;height:2px;background:var(--sam-cyan);box-shadow:0 0 10px var(--sam-cyan-glow)}
.sam-stats-head{display:flex;flex-direction:column;gap:2px}
.sam-stats-title{margin:0;font-family:var(--sam-mono);font-size:10px;line-height:15px;font-weight:500;letter-spacing:.16em;text-transform:uppercase;color:var(--sam-t3)}
.sam-stats-sub{margin:0;font-size:10.5px;line-height:16px;color:var(--sam-t4)}
.sam-stats-table-wrap{border:1px solid var(--sam-line);border-radius:2px;overflow-x:auto;background:color-mix(in srgb,var(--sam-panel-2) 76%,transparent)}
.sam-stats-table{width:100%;min-width:560px;border-collapse:collapse;font-size:11.5px}
.sam-stats-table th{padding:8px 10px;text-align:left;font-family:var(--sam-mono);font-size:9px;font-weight:500;line-height:14px;letter-spacing:.1em;text-transform:uppercase;color:var(--sam-t3);background:color-mix(in srgb,var(--sam-panel-2) 80%,transparent);border-bottom:1px solid var(--sam-line);white-space:nowrap}
.sam-stats-table td{padding:8px 10px;border-bottom:1px solid var(--sam-line-soft);white-space:nowrap;color:var(--sam-t2)}
.sam-stats-table tbody tr:last-child td{border-bottom:0}
.sam-stats-table th.sam-stats-num,.sam-stats-table td.sam-stats-num{text-align:right;font-family:var(--sam-mono);font-size:10.5px;font-variant-numeric:tabular-nums;color:var(--sam-t1)}
.sam-stats-table td.sam-stats-name{white-space:normal;overflow-wrap:anywhere;min-width:140px;color:var(--sam-t1)}
.sam-rate{display:inline-flex;align-items:center;gap:8px;min-width:124px}
.sam-rate-track{flex:1;min-width:56px;height:5px;border-radius:1px;background:var(--sam-line-soft);overflow:hidden}
.sam-rate-fill{height:100%;border-radius:1px;background:var(--sam-green);box-shadow:0 0 8px var(--sam-green-glow)}
.sam-rate-value{min-width:38px;text-align:right;font-family:var(--sam-mono);font-size:10px;color:var(--sam-t2);font-variant-numeric:tabular-nums}
.sam-age-list{display:flex;flex-direction:column;gap:10px}
.sam-age-row{display:grid;grid-template-columns:92px minmax(0,1fr) 172px;gap:12px;align-items:center}
.sam-age-label{font-family:var(--sam-mono);font-size:10px;line-height:15px;letter-spacing:.04em;color:var(--sam-t2);white-space:nowrap}
.sam-age-track{display:flex;height:14px;border-radius:1px;background:var(--sam-line-soft);overflow:hidden}
.sam-age-seg{height:100%}
.sam-age-seg.archived{background:var(--sam-green);box-shadow:0 0 10px var(--sam-green-glow)}
.sam-age-seg.unarchived{background:var(--sam-amber);box-shadow:0 0 10px var(--sam-amber-glow)}
.sam-age-numbers{font-family:var(--sam-mono);font-size:10px;line-height:15px;color:var(--sam-t3);white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums}
.sam-legend{display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:10px;line-height:15px;color:var(--sam-t3)}
.sam-legend-item{display:inline-flex;align-items:center;gap:5px}
.sam-legend-dot{width:7px;height:7px;border-radius:50%;flex:none}
.sam-legend-dot.archived{background:var(--sam-green);box-shadow:0 0 8px var(--sam-green-glow)}
.sam-legend-dot.unarchived{background:var(--sam-amber);box-shadow:0 0 8px var(--sam-amber-glow)}
.sam-hints{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}
.sam-hint{display:flex;flex-direction:column;gap:3px;padding:10px 12px;border:1px solid var(--sam-line);border-left:2px solid var(--sam-cyan);border-radius:2px;background:color-mix(in srgb,var(--sam-panel-2) 78%,transparent)}
.sam-hint-green{border-left-color:var(--sam-green)}
.sam-hint-amber{border-left-color:var(--sam-amber)}
.sam-hint-red{border-left-color:var(--sam-red)}
.sam-hint-value{font-family:var(--sam-mono);font-size:21px;line-height:1.2;font-weight:600;color:var(--sam-t1);font-variant-numeric:tabular-nums;text-shadow:0 0 16px var(--sam-cyan-glow)}
.sam-hint-green .sam-hint-value{color:var(--sam-green);text-shadow:0 0 16px var(--sam-green-glow)}
.sam-hint-amber .sam-hint-value{color:var(--sam-amber);text-shadow:0 0 16px var(--sam-amber-glow)}
.sam-hint-red .sam-hint-value{color:var(--sam-red);text-shadow:0 0 16px var(--sam-red-glow)}
.sam-hint-label{font-size:11.5px;font-weight:500;line-height:16px;color:var(--sam-t2)}
.sam-hint-desc{font-size:10px;line-height:15px;color:var(--sam-t4)}
.sam-page button:focus-visible,.sam-page input:focus-visible,.sam-page select:focus-visible{outline:2px solid var(--sam-cyan);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.sam-spinner{animation-duration:2s}.sam-tab,.sam-btn,.sam-refresh,.sam-select{transition:none}}
@media (max-width:640px){.sam-shell{padding:18px 14px 36px;gap:14px}.sam-age-row{grid-template-columns:78px minmax(0,1fr)}.sam-age-numbers{grid-column:2;text-align:left}}
`
    function fill(template, vars) {
      let text = template
      if (vars) {
        for (const key of Object.keys(vars)) text = text.split(`{${key}}`).join(String(vars[key]))
      }
      return text
    }

    function failureText(error) {
      let text = ''
      if (error && typeof error === 'object') {
        const rpc = error.rpcError
        if (rpc && typeof rpc.message === 'string' && rpc.message.length > 0) text = rpc.message
        else if (typeof error.message === 'string' && error.message.length > 0) text = error.message
      }
      if (text === '') text = String(error)
      for (const prefix of ['workspace session unarchive failed: ', 'workspace session archive failed: ']) {
        if (text.startsWith(prefix)) text = text.slice(prefix.length)
      }
      return text.slice(0, 300)
    }

    function archiveFailureText(error, t) {
      const rpc = error && typeof error === 'object' ? error.rpcError : undefined
      const code = rpc && typeof rpc === 'object' && typeof rpc.code === 'string' ? rpc.code : undefined
      if (code === 'workspace/session-active') return t('archiveReasonActive')
      if (code === 'session/not-found') return t('archiveReasonNotFound')
      return failureText(error)
    }

    function deleteFailureText(result, t) {
      switch (result && result.status) {
        case 'not_archived':
          return t('deleteReasonNotArchived')
        case 'active':
          return t('deleteReasonActive')
        case 'in_use':
          return t('deleteReasonInUse')
        case 'unsupported':
          return t('deleteReasonUnsupported')
        default:
          return (result && typeof result.message === 'string' && result.message.length > 0)
            ? result.message.slice(0, 300)
            : t('deleteReasonFailed')
      }
    }

    function formatUpdated(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—'
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return '—'
      const pad = n => String(n).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    function formatClock(value) {
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return '--:--:--'
      const pad = n => String(n).padStart(2, '0')
      return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    }

    function normalizePath(path) {
      if (typeof path !== 'string') return ''
      return path.replace(/[\\/]+$/u, '') || path
    }

    function tailName(path) {
      if (typeof path !== 'string' || path === '') return ''
      const parts = path.split(/[\\/]+/u).filter(Boolean)
      return parts.length > 0 ? parts[parts.length - 1] : path
    }

    function workspaceKey(workspace) {
      if (workspace === undefined || workspace === null) return null
      if (typeof workspace.workspaceId === 'string' && workspace.workspaceId !== '') return workspace.workspaceId
      if (typeof workspace.id === 'string' && workspace.id !== '') return workspace.id
      return typeof workspace.path === 'string' && workspace.path !== '' ? workspace.path : null
    }

    function ArchiveIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 18
      const active = Boolean(props && props.active)
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': true,
        style: { display: 'block', opacity: active ? 1 : 0.82 },
      },
      h('path', {
        d: 'M4.5 8.2V6.8c0-.9.7-1.6 1.6-1.6h11.8c.9 0 1.6.7 1.6 1.6v1.4H4.5Z',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M5.6 8.2h12.8v8.9c0 1-.8 1.8-1.8 1.8H7.4c-1 0-1.8-.8-1.8-1.8V8.2Z',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M9.2 11.8h5.6M12 14v3.3m-1.9-1.2L12 18l1.9-1.9',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function EmptyArt() {
      return h('div', { className: 'sam-state-icon', 'aria-hidden': true },
        h('svg', { width: 40, height: 40, viewBox: '0 0 24 24', fill: 'none' },
          h('path', {
            d: 'M4.5 8.2V6.8c0-.9.7-1.6 1.6-1.6h11.8c.9 0 1.6.7 1.6 1.6v1.4H4.5Z',
            stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round',
          }),
          h('path', {
            d: 'M5.6 8.2h12.8v8.9c0 1-.8 1.8-1.8 1.8H7.4c-1 0-1.8-.8-1.8-1.8V8.2Z',
            stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round',
          }),
          h('path', {
            d: 'M9.2 12h5.6',
            stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round',
          })))
    }

    function StateBlock({ spinner, title, hint, onRetry, retryLabel }) {
      return h('div', {
        className: 'sam-state',
        role: spinner ? 'status' : undefined,
        'aria-live': spinner ? 'polite' : undefined,
      },
      spinner ? h('div', { className: 'sam-spinner', 'aria-hidden': true }) : h(EmptyArt),
      h('div', { className: 'sam-state-title' }, title),
      hint ? h('div', { className: 'sam-state-hint' }, hint) : null,
      typeof onRetry === 'function'
        ? h('button', { type: 'button', className: 'sam-btn', onClick: onRetry }, retryLabel)
        : null)
    }

    function SelectAllCheckbox({ checked, indeterminate, disabled, onChange, label }) {
      const ref = useRef(null)
      useEffect(() => {
        if (ref.current !== null) ref.current.indeterminate = Boolean(indeterminate)
      }, [indeterminate, checked])
      return h('input', {
        ref,
        type: 'checkbox',
        className: 'sam-check',
        checked: Boolean(checked),
        disabled: Boolean(disabled),
        onChange,
        'aria-label': label,
      })
    }

    function SessionArchiveManagerPage(props) {
      const t = props.t
      const sessions = props.useSessions(snapshot => snapshot)
      const workspaceState = props.useWorkspaces(snapshot => snapshot)
      const archive = props.archive
      const unarchive = props.unarchive
      const reload = props.reload
      const deleteSessions = props.deleteSessions
      const refreshSessions = props.refreshSessions

      const [tab, setTab] = useState('all')
      const [workspaceFilter, setWorkspaceFilter] = useState('')
      const [searchTerm, setSearchTerm] = useState('')
      const [page, setPage] = useState(1)
      const [pageSize, setPageSize] = useState(PAGE_SIZES[0])
      const [selected, setSelected] = useState(() => new Set())
      const [rowBusy, setRowBusy] = useState(() => new Set())
      const [batchBusy, setBatchBusy] = useState(false)
      const [batchAction, setBatchAction] = useState(null)
      const [batchProgress, setBatchProgress] = useState(null)
      const [deleteDialog, setDeleteDialog] = useState(null)
      const [deletedLocally, setDeletedLocally] = useState(() => new Set())
      const [refreshing, setRefreshing] = useState(false)
      const [updatedAt, setUpdatedAt] = useState(() => Date.now())
      const [notice, setNotice] = useState(null)
      const aliveRef = useRef(true)
      const headingRef = useRef(null)
      const dialogRef = useRef(null)
      const cancelRef = useRef(null)
      const deleteTriggerRef = useRef(null)
      const restoreFocusRef = useRef(false)
      const noticeTimerRef = useRef(null)

      useEffect(() => {
        aliveRef.current = true
        return () => {
          aliveRef.current = false
          if (noticeTimerRef.current !== null) {
            clearTimeout(noticeTimerRef.current)
            noticeTimerRef.current = null
          }
        }
      }, [])

      useEffect(() => {
        setUpdatedAt(Date.now())
      }, [sessions.ids, sessions.byId, workspaceState.archivedSessionIds, workspaceState.items])

      const dialogOpen = deleteDialog !== null
      const dialogBusy = deleteDialog !== null && deleteDialog.busy === true

      // Move focus into the confirmation dialog on open, and back to its cancel button if a request fails.
      useEffect(() => {
        if (dialogOpen && !dialogBusy && cancelRef.current !== null) cancelRef.current.focus()
      }, [dialogOpen, dialogBusy])

      // After the dialog closes, return focus to its trigger when that control still exists; otherwise use the heading.
      useEffect(() => {
        if (dialogOpen || !restoreFocusRef.current) return
        restoreFocusRef.current = false
        const trigger = deleteTriggerRef.current
        deleteTriggerRef.current = null
        if (trigger !== null && trigger.isConnected && !trigger.disabled && typeof trigger.focus === 'function') {
          try {
            trigger.focus({ preventScroll: true })
          } catch {
            trigger.focus()
          }
          return
        }
        focusHeading()
      }, [dialogOpen])

      const archivedSet = useMemo(
        () => new Set(workspaceState.archivedSessionIds),
        [workspaceState.archivedSessionIds],
      )

      const rows = useMemo(() => {
        const allIds = []
        const seen = new Set()
        for (const id of sessions.ids) {
          if (seen.has(id) || deletedLocally.has(id)) continue
          seen.add(id)
          allIds.push(id)
        }
        for (const id of workspaceState.archivedSessionIds) {
          if (seen.has(id) || deletedLocally.has(id)) continue
          seen.add(id)
          allIds.push(id)
        }

        const direct = new Map()
        const byPath = new Map()
        for (const workspace of workspaceState.items) {
          for (const id of workspace.sessionIds) {
            if (!direct.has(id)) direct.set(id, workspace)
          }
          byPath.set(normalizePath(workspace.path), workspace)
        }
        const cache = new Map()
        const workspaceFor = (id, trail) => {
          if (cache.has(id)) return cache.get(id)
          const own = direct.get(id)
          if (own !== undefined) {
            cache.set(id, own)
            return own
          }
          const path = trail === undefined ? new Set() : trail
          if (path.has(id)) return undefined
          path.add(id)
          const entry = sessions.byId[id]
          let match
          if (entry !== undefined && typeof entry.parentId === 'string') match = workspaceFor(entry.parentId, path)
          if (match === undefined && entry !== undefined && typeof entry.cwd === 'string') {
            match = byPath.get(normalizePath(entry.cwd))
          }
          cache.set(id, match)
          return match
        }

        const list = allIds.map(id => {
          const entry = sessions.byId[id]
          const missing = entry === undefined
          const workspace = workspaceFor(id)
          const cwd = !missing && typeof entry.cwd === 'string' ? entry.cwd : ''
          const workspaceLabel = workspace !== undefined
            ? workspace.title
            : (cwd !== '' ? (tailName(cwd) || cwd) : t('ungrouped'))
          return {
            id,
            title: missing ? t('missingTitle') : (entry.displayTitle || entry.title || workspaceLabel || id),
            workspaceId: workspaceKey(workspace),
            workspaceLabel: workspaceLabel || t('ungrouped'),
            workspacePath: workspace !== undefined ? workspace.path : cwd,
            updatedAt: !missing && typeof entry.updatedAt === 'number' ? entry.updatedAt : 0,
            archived: archivedSet.has(id),
            missing,
            running: !missing && entry.running === true,
            type: missing ? 'unknown' : (entry.origin === 'subagent' || typeof entry.parentId === 'string') ? 'derived' : 'main',
          }
        })
        list.sort((left, right) => (right.updatedAt - left.updatedAt)
          || String(left.title).localeCompare(String(right.title))
          || left.id.localeCompare(right.id))
        return list
      }, [sessions.ids, sessions.byId, workspaceState.items, workspaceState.archivedSessionIds, archivedSet, deletedLocally, t])

      const workspaceOptions = useMemo(() => {
        const options = []
        const seen = new Set()
        for (const workspace of workspaceState.items) {
          const value = workspaceKey(workspace)
          if (value === null || seen.has(value)) continue
          seen.add(value)
          options.push({ value, label: workspace.title || tailName(workspace.path) || value })
        }
        if (rows.some(row => row.workspaceId === null)) {
          options.push({ value: UNGROUPED_FILTER, label: t('ungrouped') })
        }
        return options
      }, [workspaceState.items, rows, t])

      // A workspace filter that disappeared from the workspace list resets to All workspaces.
      useEffect(() => {
        if (workspaceFilter === '') return
        if (!workspaceOptions.some(option => option.value === workspaceFilter)) setWorkspaceFilter('')
      }, [workspaceFilter, workspaceOptions])

      const scopedRows = useMemo(() => {
        if (workspaceFilter === '') return rows
        if (workspaceFilter === UNGROUPED_FILTER) return rows.filter(row => row.workspaceId === null)
        return rows.filter(row => row.workspaceId === workspaceFilter)
      }, [rows, workspaceFilter])

      const searchKeyword = searchTerm.trim().toLocaleLowerCase()
      const searchedRows = useMemo(() => {
        if (searchKeyword === '') return scopedRows
        return scopedRows.filter(row => String(row.title).toLocaleLowerCase().includes(searchKeyword))
      }, [scopedRows, searchKeyword])

      const counts = useMemo(() => {
        let archived = 0
        for (const row of searchedRows) if (row.archived) archived += 1
        return { all: searchedRows.length, archived, unarchived: searchedRows.length - archived }
      }, [searchedRows])

      const stats = useMemo(() => {
        const now = Date.now()
        const day = 24 * 60 * 60 * 1000
        let archived = 0
        let running = 0
        let oldUnarchived = 0
        let anomalies = 0
        const typeMap = {
          main: { count: 0, archived: 0, unarchived: 0 },
          derived: { count: 0, archived: 0, unarchived: 0 },
          unknown: { count: 0, archived: 0, unarchived: 0 },
        }
        const workspaceMap = new Map()
        const buckets = [
          { key: 'week', label: t('bucketWeek'), archived: 0, unarchived: 0 },
          { key: 'month', label: t('bucketMonth'), archived: 0, unarchived: 0 },
          { key: 'quarter', label: t('bucketQuarter'), archived: 0, unarchived: 0 },
          { key: 'older', label: t('bucketOlder'), archived: 0, unarchived: 0 },
          { key: 'unknown', label: t('bucketUnknown'), archived: 0, unarchived: 0 },
        ]
        for (const row of searchedRows) {
          if (row.archived) archived += 1
          if (row.running) running += 1
          if (row.archived && row.missing) anomalies += 1
          const ageDays = row.updatedAt > 0 ? (now - row.updatedAt) / day : null
          if (!row.archived && !row.running && ageDays !== null && ageDays > 30) oldUnarchived += 1

          const type = typeMap[row.type] ?? typeMap.unknown
          type.count += 1
          if (row.archived) type.archived += 1
          else type.unarchived += 1

          const workspaceValue = row.workspaceId === null ? UNGROUPED_FILTER : row.workspaceId
          let workspace = workspaceMap.get(workspaceValue)
          if (workspace === undefined) {
            workspace = {
              key: workspaceValue,
              label: row.workspaceId === null ? t('ungrouped') : row.workspaceLabel,
              count: 0,
              archived: 0,
              unarchived: 0,
            }
            workspaceMap.set(workspaceValue, workspace)
          }
          workspace.count += 1
          if (row.archived) workspace.archived += 1
          else workspace.unarchived += 1

          let bucket
          if (ageDays === null) bucket = buckets[4]
          else if (ageDays <= 7) bucket = buckets[0]
          else if (ageDays <= 30) bucket = buckets[1]
          else if (ageDays <= 90) bucket = buckets[2]
          else bucket = buckets[3]
          if (row.archived) bucket.archived += 1
          else bucket.unarchived += 1
        }
        const total = searchedRows.length
        const rate = total === 0 ? 0 : Math.round((archived / total) * 100)
        const roundRate = (part, whole) => whole === 0 ? 0 : Math.round((part / whole) * 100)
        const workspaces = [...workspaceMap.values()]
          .sort((left, right) => (right.count - left.count)
            || (right.archived - left.archived)
            || String(left.label).localeCompare(String(right.label)))
        const types = [
          { key: 'main', label: t('typeMain'), ...typeMap.main },
          { key: 'derived', label: t('typeDerived'), ...typeMap.derived },
        ]
        if (typeMap.unknown.count > 0) types.push({ key: 'unknown', label: t('typeUnknown'), ...typeMap.unknown })
        const visibleBuckets = buckets.filter(bucket => bucket.key !== 'unknown' || bucket.archived + bucket.unarchived > 0)
        const maxBucket = Math.max(1, ...visibleBuckets.map(bucket => bucket.archived + bucket.unarchived))
        return {
          total,
          archived,
          unarchived: total - archived,
          rate,
          running,
          workspaces,
          types: types.map(type => ({ ...type, rate: roundRate(type.archived, type.count) })),
          buckets: visibleBuckets,
          maxBucket,
          oldUnarchived,
          anomalies,
        }
      }, [searchedRows, t])

      const visibleRows = useMemo(
        () => tab === 'stats'
          ? []
          : searchedRows.filter(row => tab === 'all' ? true : tab === 'archived' ? row.archived : !row.archived),
        [searchedRows, tab],
      )
      const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize))
      const currentPage = Math.min(page, totalPages)
      const pageRows = useMemo(() => {
        const start = (currentPage - 1) * pageSize
        return visibleRows.slice(start, start + pageSize)
      }, [visibleRows, currentPage, pageSize])

      // Keep the page state aligned when data shrinks below the current page.
      useEffect(() => {
        if (page !== currentPage) setPage(currentPage)
      }, [page, currentPage])

      const archivedVisible = useMemo(() => visibleRows.filter(row => row.archived), [visibleRows])
      const unarchivedVisible = useMemo(() => visibleRows.filter(row => !row.archived), [visibleRows])
      const selectedArchivedVisibleCount = useMemo(
        () => archivedVisible.reduce((count, row) => count + (selected.has(row.id) ? 1 : 0), 0),
        [archivedVisible, selected],
      )
      const selectedUnarchivedVisibleCount = useMemo(
        () => unarchivedVisible.reduce((count, row) => count + (selected.has(row.id) ? 1 : 0), 0),
        [unarchivedVisible, selected],
      )
      const selectedVisibleCount = selectedArchivedVisibleCount + selectedUnarchivedVisibleCount
      const rowIdSet = useMemo(() => new Set(visibleRows.map(row => row.id)), [visibleRows])

      // Selection survives paging, but is pruned once its session leaves the current tab/search/workspace filter.
      useEffect(() => {
        setSelected(previous => {
          if (previous.size === 0) return previous
          let changed = false
          const next = new Set()
          for (const id of previous) {
            if (rowIdSet.has(id)) next.add(id)
            else changed = true
          }
          return changed ? next : previous
        })
      }, [rowIdSet])

      // Deleted rows stay hidden until the Host archive follow confirms they left the archive set.
      useEffect(() => {
        setDeletedLocally(previous => {
          if (previous.size === 0) return previous
          let changed = false
          const next = new Set()
          for (const id of previous) {
            if (archivedSet.has(id)) next.add(id)
            else changed = true
          }
          return changed ? next : previous
        })
      }, [archivedSet])

      const workspaceFailed = workspaceState.state === 'error' || Boolean(workspaceState.error)
      // A failed workspace pull may keep `phase` at pending; surface the error instead of spinning forever.
      const loading = !workspaceFailed && (sessions.phase !== 'ready' || workspaceState.phase !== 'ready')
      const busy = batchBusy || rowBusy.size > 0 || deleteDialog !== null || refreshing
      const showSelectionColumn = tab !== 'stats' && visibleRows.length > 0
      const showToolbar = tab !== 'stats' && visibleRows.length > 0
      const allSelected = pageRows.length > 0 && pageRows.every(row => selected.has(row.id))
      const someSelected = pageRows.some(row => selected.has(row.id))

      function clearNotice() {
        if (noticeTimerRef.current !== null) {
          clearTimeout(noticeTimerRef.current)
          noticeTimerRef.current = null
        }
        setNotice(null)
      }

      function showNotice(kind, text) {
        if (noticeTimerRef.current !== null) {
          clearTimeout(noticeTimerRef.current)
          noticeTimerRef.current = null
        }
        setNotice({ kind, text })
        if (kind === 'success') {
          noticeTimerRef.current = setTimeout(() => {
            noticeTimerRef.current = null
            if (aliveRef.current) setNotice(null)
          }, 5000)
        }
      }

      function focusHeading() {
        const node = headingRef.current
        if (node === null || typeof node.focus !== 'function') return
        try {
          node.focus({ preventScroll: true })
        } catch {
          node.focus()
        }
      }

      function selectTab(next) {
        if (next === tab || busy) return
        setTab(next)
        setPage(1)
        setSelected(new Set())
        clearNotice()
      }

      function selectWorkspace(next) {
        if (next === workspaceFilter || busy) return
        setWorkspaceFilter(next)
        setPage(1)
        setSelected(new Set())
        clearNotice()
      }

      function selectSearch(next) {
        if (next === searchTerm || busy) return
        setSearchTerm(next)
        setPage(1)
        setSelected(new Set())
        clearNotice()
      }

      function selectPageSize(next) {
        if (!PAGE_SIZES.includes(next) || next === pageSize) return
        setPageSize(next)
        setPage(1)
      }

      async function refreshNow() {
        if (busy) return
        setRefreshing(true)
        try {
          if (typeof refreshSessions === 'function') await refreshSessions()
          if (aliveRef.current) {
            setUpdatedAt(Date.now())
            clearNotice()
          }
        } catch (error) {
          if (aliveRef.current) showNotice('error', fill(t('noticeRefreshFailed'), { reason: failureText(error) }))
        } finally {
          if (aliveRef.current) setRefreshing(false)
        }
      }

      function toggleRow(id) {
        setSelected(previous => {
          const next = new Set(previous)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        })
      }

      function toggleAll() {
        const ids = pageRows.map(row => row.id)
        setSelected(previous => {
          const next = new Set(previous)
          const remove = ids.length > 0 && ids.every(id => next.has(id))
          for (const id of ids) {
            if (remove) next.delete(id)
            else next.add(id)
          }
          return next
        })
      }

      function openDeleteDialog(rowsToDelete, trigger) {
        if (busy || rowsToDelete.length === 0) return
        clearNotice()
        deleteTriggerRef.current = trigger ?? null
        restoreFocusRef.current = false
        setDeleteDialog({
          rows: rowsToDelete.map(row => ({ id: row.id, title: row.title })),
          busy: false,
          error: null,
        })
      }

      function closeDeleteDialog() {
        if (dialogBusy) return
        restoreFocusRef.current = true
        setDeleteDialog(null)
      }

      function handleDialogKeyDown(event) {
        if (deleteDialog === null) return
        if (event.key === 'Escape') {
          if (deleteDialog.busy) return
          event.preventDefault()
          closeDeleteDialog()
          return
        }
        if (event.key !== 'Tab') return
        const root = dialogRef.current
        if (root === null) return
        const focusable = root.querySelectorAll(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        )
        if (focusable.length === 0) {
          event.preventDefault()
          return
        }
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        const active = typeof document !== 'undefined' ? document.activeElement : null
        if (event.shiftKey && (active === first || (active !== null && !root.contains(active)))) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && (active === last || (active !== null && !root.contains(active)))) {
          event.preventDefault()
          first.focus()
        }
      }

      async function confirmDelete() {
        if (deleteDialog === null || deleteDialog.busy) return
        const targets = deleteDialog.rows
        const ids = targets.map(row => row.id)
        setDeleteDialog(previous => previous === null ? previous : { ...previous, busy: true, error: null })
        let response
        try {
          response = await deleteSessions(ids)
        } catch (error) {
          if (aliveRef.current) {
            setDeleteDialog(previous => previous === null ? previous : { ...previous, busy: false, error: failureText(error) })
          }
          return
        }
        if (!aliveRef.current) return

        const results = Array.isArray(response && response.results) ? response.results : []
        const succeeded = []
        const failed = []
        const seen = new Set()
        for (const result of results) {
          if (result === null || typeof result !== 'object' || typeof result.session_id !== 'string') continue
          seen.add(result.session_id)
          if (result.status === 'deleted') succeeded.push(result.session_id)
          else failed.push(result)
        }
        for (const target of targets) {
          if (!seen.has(target.id)) failed.push({ session_id: target.id, status: 'error', message: t('deleteReasonFailed') })
        }
        if (succeeded.length > 0) {
          setDeletedLocally(previous => {
            const next = new Set(previous)
            for (const id of succeeded) next.add(id)
            return next
          })
          setSelected(previous => {
            const next = new Set(previous)
            for (const id of succeeded) next.delete(id)
            return next.size === previous.size ? previous : next
          })
        }
        if (typeof refreshSessions === 'function') {
          try {
            await refreshSessions()
          } catch {
            // The next list refresh reconciles; the Host deletion has already been reported.
          }
        }
        if (!aliveRef.current) return
        restoreFocusRef.current = true
        setDeleteDialog(null)
        if (failed.length === 0) {
          showNotice('success', targets.length === 1
            ? fill(t('noticeDeleteSingle'), { title: targets[0].title })
            : fill(t('noticeDeleted'), { n: succeeded.length }))
        } else if (succeeded.length === 0) {
          showNotice('error', fill(t('noticeDeleteAllFailed'), { n: failed.length, reason: deleteFailureText(failed[0], t) }))
        } else {
          showNotice('error', fill(t('noticeDeletePartial'), {
            ok: succeeded.length,
            failed: failed.length,
            reason: deleteFailureText(failed[0], t),
          }))
        }
      }

      async function archiveOne(row) {
        if (busy) return
        clearNotice()
        setRowBusy(previous => new Set(previous).add(row.id))
        try {
          await archive(row.id)
          if (!aliveRef.current) return
          setSelected(previous => {
            if (!previous.has(row.id)) return previous
            const next = new Set(previous)
            next.delete(row.id)
            return next
          })
          showNotice('success', fill(t('noticeArchived'), { title: row.title }))
          focusHeading()
        } catch (error) {
          if (aliveRef.current) showNotice('error', fill(t('noticeArchiveFailed'), { reason: archiveFailureText(error, t) }))
        } finally {
          if (aliveRef.current) {
            setRowBusy(previous => {
              if (!previous.has(row.id)) return previous
              const next = new Set(previous)
              next.delete(row.id)
              return next
            })
          }
        }
      }

      async function archiveSelected() {
        const rowsToArchive = unarchivedVisible.filter(row => selected.has(row.id))
        if (rowsToArchive.length === 0 || busy) return
        clearNotice()
        setBatchBusy(true)
        setBatchAction('archive')
        setBatchProgress({ done: 0, total: rowsToArchive.length })
        const succeeded = []
        const failed = []
        for (const row of rowsToArchive) {
          if (!aliveRef.current) return
          try {
            await archive(row.id)
            succeeded.push(row.id)
          } catch (error) {
            failed.push({ id: row.id, reason: archiveFailureText(error, t) })
          }
          if (!aliveRef.current) return
          setBatchProgress({ done: succeeded.length + failed.length, total: rowsToArchive.length })
        }
        if (!aliveRef.current) return
        if (succeeded.length > 0) {
          setSelected(previous => {
            const next = new Set(previous)
            for (const id of succeeded) next.delete(id)
            return next.size === previous.size ? previous : next
          })
        }
        if (failed.length === 0) {
          showNotice('success', fill(t('noticeArchiveBatchDone'), { n: succeeded.length }))
        } else if (succeeded.length === 0) {
          showNotice('error', fill(t('noticeArchiveBatchAllFailed'), { n: failed.length, reason: failed[0].reason }))
        } else {
          showNotice('error', fill(t('noticeArchiveBatchPartial'), {
            ok: succeeded.length,
            failed: failed.length,
            reason: failed[0].reason,
          }))
        }
        setBatchBusy(false)
        setBatchAction(null)
        setBatchProgress(null)
        focusHeading()
      }

      async function unarchiveOne(row) {
        if (busy) return
        clearNotice()
        setRowBusy(previous => new Set(previous).add(row.id))
        try {
          await unarchive(row.id)
          if (!aliveRef.current) return
          setSelected(previous => {
            if (!previous.has(row.id)) return previous
            const next = new Set(previous)
            next.delete(row.id)
            return next
          })
          showNotice('success', fill(t('noticeUnarchived'), { title: row.title }))
          focusHeading()
        } catch (error) {
          if (aliveRef.current) showNotice('error', fill(t('noticeFailed'), { reason: failureText(error) }))
        } finally {
          if (aliveRef.current) {
            setRowBusy(previous => {
              if (!previous.has(row.id)) return previous
              const next = new Set(previous)
              next.delete(row.id)
              return next
            })
          }
        }
      }

      async function unarchiveSelected() {
        const ids = archivedVisible.filter(row => selected.has(row.id)).map(row => row.id)
        if (ids.length === 0 || busy) return
        clearNotice()
        setBatchBusy(true)
        setBatchAction('unarchive')
        setBatchProgress({ done: 0, total: ids.length })
        const succeeded = []
        const failed = []
        for (const id of ids) {
          if (!aliveRef.current) return
          try {
            await unarchive(id)
            succeeded.push(id)
          } catch (error) {
            failed.push({ id, reason: failureText(error) })
          }
          if (!aliveRef.current) return
          setBatchProgress({ done: succeeded.length + failed.length, total: ids.length })
        }
        if (!aliveRef.current) return
        if (succeeded.length > 0) {
          setSelected(previous => {
            const next = new Set(previous)
            for (const id of succeeded) next.delete(id)
            return next.size === previous.size ? previous : next
          })
        }
        if (failed.length === 0) {
          showNotice('success', fill(t('noticeBatchDone'), { n: succeeded.length }))
        } else if (succeeded.length === 0) {
          showNotice('error', fill(t('noticeBatchAllFailed'), { n: failed.length, reason: failed[0].reason }))
        } else {
          showNotice('error', fill(t('noticeBatchPartial'), {
            ok: succeeded.length,
            failed: failed.length,
            reason: failed[0].reason,
          }))
        }
        setBatchBusy(false)
        setBatchAction(null)
        setBatchProgress(null)
        focusHeading()
      }

      const tabEntries = [
        { key: 'all', label: t('tabAll'), count: counts.all },
        { key: 'unarchived', label: t('tabUnarchived'), count: counts.unarchived },
        { key: 'archived', label: t('tabArchived'), count: counts.archived },
        { key: 'stats', label: t('tabStats'), count: null },
      ]

      let emptyTitle = t('emptyAllTitle')
      let emptyHint = t('emptyAllHint')
      if (tab === 'unarchived') {
        emptyTitle = t('emptyUnarchivedTitle')
        emptyHint = t('emptyUnarchivedHint')
      } else if (tab === 'archived') {
        emptyTitle = t('emptyArchivedTitle')
        emptyHint = t('emptyArchivedHint')
      }
      if (searchKeyword !== '') {
        emptyTitle = t('emptySearchTitle')
        emptyHint = t('emptySearchHint')
      }

      const columns = []
      if (showSelectionColumn) columns.push(h('col', { key: 'check', style: { width: '42px' } }))
      columns.push(h('col', { key: 'session' }))
      columns.push(h('col', { key: 'workspace', style: { width: '170px' } }))
      columns.push(h('col', { key: 'updated', style: { width: '132px' } }))
      columns.push(h('col', { key: 'status', style: { width: '104px' } }))
      columns.push(h('col', { key: 'actions', style: { width: '184px' } }))

      const headerCells = []
      if (showSelectionColumn) {
        headerCells.push(h('th', { key: 'check', scope: 'col', className: 'sam-check-cell' },
          pageRows.length > 0
            ? h(SelectAllCheckbox, {
              checked: allSelected,
              indeterminate: someSelected && !allSelected,
              disabled: busy,
              onChange: toggleAll,
              label: t('selectAll'),
            })
            : null))
      }
      headerCells.push(h('th', { key: 'session', scope: 'col' }, t('colSession')))
      headerCells.push(h('th', { key: 'workspace', scope: 'col' }, t('colWorkspace')))
      headerCells.push(h('th', { key: 'updated', scope: 'col' }, t('colUpdated')))
      headerCells.push(h('th', { key: 'status', scope: 'col' }, t('colStatus')))
      headerCells.push(h('th', { key: 'actions', scope: 'col', className: 'sam-action' }, t('colActions')))

      const bodyRows = pageRows.map(row => {
        const rowSelected = selected.has(row.id)
        const cells = []
        if (showSelectionColumn) {
          cells.push(h('td', { key: 'check', className: 'sam-check-cell' },
            h('input', {
              type: 'checkbox',
              className: 'sam-check',
              checked: rowSelected,
              disabled: busy,
              onChange: () => toggleRow(row.id),
              'aria-label': fill(t('selectRow'), { title: row.title }),
            })))
        }
        cells.push(h('td', { key: 'session' },
          h('div', { className: 'sam-session-title', title: row.title }, row.title),
          h('div', { className: 'sam-session-id', title: row.id }, row.id)))
        cells.push(h('td', { key: 'workspace' },
          h('div', { className: 'sam-workspace', title: row.workspacePath || row.workspaceLabel }, row.workspaceLabel)))
        cells.push(h('td', { key: 'updated' },
          h('span', { className: 'sam-updated' }, formatUpdated(row.updatedAt))))
        cells.push(h('td', { key: 'status' },
          h('span', { className: row.archived ? 'sam-badge archived' : 'sam-badge unarchived' },
            h('span', { className: 'sam-badge-dot', 'aria-hidden': true }),
            row.archived ? t('statusArchived') : t('statusUnarchived'))))
        cells.push(h('td', { key: 'actions', className: 'sam-action' },
          row.archived
            ? h('div', { className: 'sam-row-actions' },
              h('button', {
                type: 'button',
                className: 'sam-btn sam-btn-small',
                disabled: busy,
                onClick: () => { void unarchiveOne(row) },
                'aria-label': fill(t('unarchiveRow'), { title: row.title }),
              }, rowBusy.has(row.id) ? t('unarchiving') : t('unarchive')),
              h('button', {
                type: 'button',
                className: 'sam-btn sam-btn-small sam-btn-danger',
                disabled: busy,
                onClick: event => openDeleteDialog([row], event.currentTarget),
                'aria-label': fill(t('deleteRow'), { title: row.title }),
              }, t('delete')))
            : h('div', { className: 'sam-row-actions' },
              h('button', {
                type: 'button',
                className: 'sam-btn sam-btn-small',
                disabled: busy,
                onClick: () => { void archiveOne(row) },
                'aria-label': fill(t('archiveRow'), { title: row.title }),
              }, rowBusy.has(row.id) ? t('archiving') : t('archive')))))
        return h('tr', { key: row.id, className: rowSelected ? 'sam-row-selected' : undefined }, cells)
      })

      const tableHead = h('thead', null, h('tr', null, headerCells))
      const tableBody = h('tbody', null, bodyRows)
      const tableElement = h('table', { className: 'sam-table' },
        h('colgroup', null, columns),
        tableHead,
        tableBody)
      const table = h('div', { className: 'sam-table-wrap' },
        h('div', { className: 'sam-table-scroll' }, tableElement))
      const pagination = tab !== 'stats' && visibleRows.length > 0
        ? h('div', { className: 'sam-pagination' },
          h('span', { className: 'sam-pagination-info' },
            fill(t('pageInfo'), { page: currentPage, pages: totalPages, total: visibleRows.length })),
          h('div', { className: 'sam-pagination-controls' },
            h('label', { htmlFor: 'sam-page-size', className: 'sam-filter-label' }, t('pageSizeLabel')),
            h('select', {
              id: 'sam-page-size',
              className: 'sam-select',
              value: pageSize,
              disabled: busy,
              onChange: event => selectPageSize(Number(event.target.value)),
            }, PAGE_SIZES.map(size => h('option', { key: size, value: size }, String(size)))),
            h('button', {
              type: 'button',
              className: 'sam-btn sam-btn-small',
              disabled: busy || currentPage <= 1,
              onClick: () => setPage(Math.max(1, currentPage - 1)),
            }, t('previousPage')),
            h('button', {
              type: 'button',
              className: 'sam-btn sam-btn-small',
              disabled: busy || currentPage >= totalPages,
              onClick: () => setPage(Math.min(totalPages, currentPage + 1)),
            }, t('nextPage'))))
        : null

      function rateCell(rate) {
        const width = Math.max(0, Math.min(100, rate))
        return h('span', { className: 'sam-rate' },
          h('span', { className: 'sam-rate-track', 'aria-hidden': true },
            h('span', { className: 'sam-rate-fill', style: { width: `${width}%` } })),
          h('span', { className: 'sam-rate-value' }, `${rate}%`))
      }

      function renderStats() {
        if (stats.total === 0) {
          return h(StateBlock, { title: t('statsEmptyTitle'), hint: t('statsEmptyHint') })
        }
        const kpi = (label, value, options = {}) => h('div', {
          className: options.accent ? 'sam-kpi sam-kpi-accent' : 'sam-kpi',
        },
        h('div', { className: 'sam-kpi-label' }, label),
        h('div', { className: 'sam-kpi-value' }, String(value)),
        options.hint ? h('div', { className: 'sam-kpi-hint' }, options.hint) : null,
        typeof options.meter === 'number'
          ? h('div', { className: 'sam-meter', 'aria-hidden': true },
            h('div', { className: 'sam-meter-fill', style: { width: `${Math.max(0, Math.min(100, options.meter))}%` } }))
          : null)
        const sectionHead = (title, hint) => h('div', { className: 'sam-stats-head' },
          h('h2', { className: 'sam-stats-title' }, title),
          h('p', { className: 'sam-stats-sub' }, hint))
        const tableHeadRow = columns => h('thead', null, h('tr', null, columns.map(column => h('th', {
          key: column.key,
          scope: 'col',
          className: column.num ? 'sam-stats-num' : undefined,
        }, column.label))))
        const workspaceRows = stats.workspaces.map(workspace => h('tr', { key: workspace.key },
          h('td', { className: 'sam-stats-name' }, workspace.label),
          h('td', { className: 'sam-stats-num' }, String(workspace.count)),
          h('td', { className: 'sam-stats-num' }, String(workspace.unarchived)),
          h('td', { className: 'sam-stats-num' }, String(workspace.archived)),
          h('td', null, rateCell(Math.round((workspace.archived / workspace.count) * 100)))))
        const typeRows = stats.types.map(type => h('tr', { key: type.key },
          h('td', { className: 'sam-stats-name' }, type.label),
          h('td', { className: 'sam-stats-num' }, String(type.count)),
          h('td', { className: 'sam-stats-num' }, String(type.unarchived)),
          h('td', { className: 'sam-stats-num' }, String(type.archived)),
          h('td', null, rateCell(type.rate))))
        const activityRows = stats.buckets.map(bucket => {
          const archivedWidth = (bucket.archived / stats.maxBucket) * 100
          const unarchivedWidth = (bucket.unarchived / stats.maxBucket) * 100
          return h('div', { className: 'sam-age-row', key: bucket.key },
            h('div', { className: 'sam-age-label' }, bucket.label),
            h('div', { className: 'sam-age-track', 'aria-hidden': true },
              bucket.archived > 0
                ? h('span', { className: 'sam-age-seg archived', style: { width: `${archivedWidth}%` } })
                : null,
              bucket.unarchived > 0
                ? h('span', { className: 'sam-age-seg unarchived', style: { width: `${unarchivedWidth}%` } })
                : null),
            h('div', { className: 'sam-age-numbers' },
              `${t('legendArchived')} ${bucket.archived} · ${t('legendUnarchived')} ${bucket.unarchived}`))
        })
        const hint = (value, label, desc, tone) => h('div', { className: `sam-hint sam-hint-${tone}` },
          h('div', { className: 'sam-hint-value' }, String(value)),
          h('div', { className: 'sam-hint-label' }, label),
          h('div', { className: 'sam-hint-desc' }, desc))
        return h('div', { className: 'sam-stats' },
          h('div', { className: 'sam-kpis' },
            kpi(t('statsKpiTotal'), stats.total),
            kpi(t('statsKpiUnarchived'), stats.unarchived),
            kpi(t('statsKpiArchived'), stats.archived, { accent: true }),
            kpi(t('statsKpiRate'), `${stats.rate}%`, { hint: t('statsKpiRateHint'), meter: stats.rate }),
            kpi(t('statsKpiRunning'), stats.running, { hint: t('statsKpiRunningHint') })),
          h('section', { className: 'sam-stats-section' },
            sectionHead(t('statsWorkspacesTitle'), t('statsWorkspacesHint')),
            h('div', { className: 'sam-stats-table-wrap' },
              h('table', { className: 'sam-stats-table' },
                tableHeadRow([
                  { key: 'workspace', label: t('workspaceFilterLabel') },
                  { key: 'total', label: t('colTotal'), num: true },
                  { key: 'unarchived', label: t('colUnarchived'), num: true },
                  { key: 'archived', label: t('colArchived'), num: true },
                  { key: 'rate', label: t('colRate') },
                ]),
                h('tbody', null, workspaceRows)))),
          h('section', { className: 'sam-stats-section' },
            sectionHead(t('statsTypesTitle'), t('statsTypesHint')),
            h('div', { className: 'sam-stats-table-wrap' },
              h('table', { className: 'sam-stats-table' },
                tableHeadRow([
                  { key: 'type', label: t('colType') },
                  { key: 'total', label: t('colTotal'), num: true },
                  { key: 'unarchived', label: t('colUnarchived'), num: true },
                  { key: 'archived', label: t('colArchived'), num: true },
                  { key: 'rate', label: t('colRate') },
                ]),
                h('tbody', null, typeRows)))),
          h('section', { className: 'sam-stats-section' },
            sectionHead(t('statsActivityTitle'), t('statsActivityHint')),
            h('div', { className: 'sam-legend' },
              h('span', { className: 'sam-legend-item' },
                h('span', { className: 'sam-legend-dot archived', 'aria-hidden': true }),
                t('legendArchived')),
              h('span', { className: 'sam-legend-item' },
                h('span', { className: 'sam-legend-dot unarchived', 'aria-hidden': true }),
                t('legendUnarchived'))),
            h('div', { className: 'sam-age-list' }, activityRows)),
          h('section', { className: 'sam-stats-section' },
            sectionHead(t('statsActionsTitle'), t('statsActionsHint')),
            h('div', { className: 'sam-hints' },
              hint(stats.archived, t('hintArchivedCleanup'), t('hintArchivedCleanupDesc'), 'green'),
              hint(stats.oldUnarchived, t('hintOldUnarchived'), t('hintOldUnarchivedDesc'), 'amber'),
              hint(stats.anomalies, t('hintAnomalies'), t('hintAnomaliesDesc'), 'red'))))
      }

      let content
      if (loading) {
        content = h(StateBlock, { spinner: true, title: t('loading') })
      } else if (tab === 'stats') {
        content = renderStats()
      } else if (workspaceFailed && visibleRows.length === 0) {
        content = h(StateBlock, {
          title: t('loadErrorTitle'),
          hint: t('loadErrorHint'),
          onRetry: reload,
          retryLabel: t('reloadPage'),
        })
      } else if (visibleRows.length === 0) {
        content = h(StateBlock, { title: emptyTitle, hint: emptyHint })
      } else {
        content = h('div', { className: 'sam-list' }, table, pagination)
      }

      const dialogRows = deleteDialog !== null ? deleteDialog.rows : []
      const dialogTitle = deleteDialog === null
        ? ''
        : (dialogRows.length === 1
          ? t('deleteConfirmTitleSingle')
          : fill(t('deleteConfirmTitleBatch'), { n: dialogRows.length }))
      const dialogConfirmLabel = dialogBusy
        ? t('deleteConfirmBusy')
        : (dialogRows.length === 1 ? t('deleteConfirmSingle') : fill(t('deleteConfirmBatch'), { n: dialogRows.length }))
      const visibleDialogRows = dialogRows.slice(0, 8)
      const deleteDialogElement = deleteDialog === null
        ? null
        : h('div', {
          className: 'sam-dialog-layer',
          onMouseDown: event => {
            if (event.target === event.currentTarget && !dialogBusy) closeDeleteDialog()
          },
        },
        h('div', {
          ref: dialogRef,
          className: 'sam-dialog',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': 'sam-delete-title',
          'aria-describedby': 'sam-delete-body',
          tabIndex: -1,
          onKeyDown: handleDialogKeyDown,
        },
        h('h2', { id: 'sam-delete-title', className: 'sam-dialog-title' }, dialogTitle),
        h('p', { id: 'sam-delete-body', className: 'sam-dialog-body' }, t('deleteConfirmBody')),
        h('ul', { className: 'sam-dialog-list' },
          visibleDialogRows.map(row => h('li', { key: row.id }, row.title)),
          dialogRows.length > visibleDialogRows.length
            ? h('li', { key: 'more', className: 'sam-dialog-more' }, fill(t('deleteConfirmMore'), { n: dialogRows.length - visibleDialogRows.length }))
            : null),
        deleteDialog.error !== null && deleteDialog.error !== undefined
          ? h('p', { className: 'sam-dialog-error', role: 'alert' }, fill(t('deleteRequestFailed'), { reason: deleteDialog.error }))
          : null,
        h('div', { className: 'sam-dialog-actions' },
          h('button', {
            ref: cancelRef,
            type: 'button',
            className: 'sam-btn',
            disabled: dialogBusy,
            onClick: closeDeleteDialog,
          }, t('deleteConfirmCancel')),
          h('button', {
            type: 'button',
            className: 'sam-btn sam-btn-danger',
            disabled: dialogBusy,
            onClick: () => { void confirmDelete() },
          }, dialogConfirmLabel))))

      return h('div', { className: 'sam-page' },
        h('style', null, CSS),
        h('div', { className: 'sam-grid', 'aria-hidden': true }),
        h('div', { className: 'sam-scroll' },
          h('div', { className: 'sam-shell', 'aria-hidden': deleteDialog !== null ? 'true' : undefined },
            h('header', { className: 'sam-header' },
              h('div', { className: 'sam-brand' },
                h('span', { className: 'sam-brand-mark', 'aria-hidden': true }),
                h('div', null,
                  h('h1', { ref: headingRef, tabIndex: -1, className: 'sam-title' }, t('title')),
                  h('p', { className: 'sam-subtitle' }, t('subtitle')))),
              h('div', { className: 'sam-head-meta' },
                h('span', { className: 'sam-stamp' }, `${t('updatedAt')} ${formatClock(updatedAt)}`),
                h('button', {
                  type: 'button',
                  className: 'sam-refresh',
                  disabled: busy,
                  onClick: () => { void refreshNow() },
                }, refreshing ? t('refreshing') : t('refresh')))),
            h('div', { className: 'sam-filterbar' },
            h('label', { htmlFor: 'sam-workspace-filter', className: 'sam-filter-label' }, t('workspaceFilterLabel')),
            h('select', {
              id: 'sam-workspace-filter',
              className: 'sam-select',
              value: workspaceFilter,
              disabled: busy,
              onChange: event => selectWorkspace(event.target.value),
            },
            h('option', { value: '' }, t('allWorkspaces')),
            workspaceOptions.map(option => h('option', { key: option.value, value: option.value }, option.label))),
            h('label', { htmlFor: 'sam-search', className: 'sam-filter-label' }, t('searchLabel')),
            h('div', { className: 'sam-search' },
              h('input', {
                id: 'sam-search',
                type: 'search',
                className: 'sam-search-input',
                value: searchTerm,
                placeholder: t('searchPlaceholder'),
                disabled: busy,
                onChange: event => selectSearch(event.target.value),
                'aria-label': t('searchLabel'),
              }),
              searchTerm !== ''
                ? h('button', {
                  type: 'button',
                  className: 'sam-search-clear',
                  disabled: busy,
                  onClick: () => selectSearch(''),
                  'aria-label': t('clearSearch'),
                }, '×')
                : null)),
          h('div', { className: 'sam-tabs', role: 'group', 'aria-label': t('tabsLabel') },
            tabEntries.map(entry => h('button', {
              key: entry.key,
              type: 'button',
              'aria-pressed': tab === entry.key,
              className: 'sam-tab',
              disabled: busy,
              onClick: () => selectTab(entry.key),
            },
            entry.label,
            entry.count !== null ? h('span', { className: 'sam-count' }, String(entry.count)) : null))),
          notice !== null
            ? h('div', {
              className: `sam-notice ${notice.kind}`,
              role: notice.kind === 'error' ? 'alert' : 'status',
              'aria-live': notice.kind === 'error' ? 'assertive' : 'polite',
            },
            h('span', { className: 'sam-notice-text' }, notice.text),
            h('button', {
              type: 'button',
              className: 'sam-dismiss',
              'aria-label': t('dismiss'),
              onClick: clearNotice,
            }, '×'))
            : null,
          workspaceFailed && !loading
            ? h('div', { className: 'sam-notice error', role: 'alert' },
              h('span', { className: 'sam-notice-text' }, `${t('loadErrorTitle')}: ${t('loadErrorHint')}`),
              h('button', { type: 'button', className: 'sam-btn sam-btn-small', onClick: reload }, t('reloadPage')))
            : null,
          showToolbar
            ? h('div', { className: 'sam-toolbar' },
              h('span', { className: 'sam-toolbar-text' },
                selectedVisibleCount > 0 ? fill(t('selectedCount'), { n: selectedVisibleCount }) : t('selectHint')),
              h('div', { className: 'sam-toolbar-actions' },
                h('button', {
                  type: 'button',
                  className: 'sam-btn sam-btn-batch',
                  disabled: selectedUnarchivedVisibleCount === 0 || busy,
                  onClick: () => { void archiveSelected() },
                }, batchBusy && batchAction === 'archive'
                  ? (batchProgress !== null ? fill(t('archivingProgress'), batchProgress) : t('archivingSelected'))
                  : fill(t('archiveSelected'), { n: selectedUnarchivedVisibleCount })),
                h('button', {
                  type: 'button',
                  className: 'sam-btn sam-btn-batch',
                  disabled: selectedArchivedVisibleCount === 0 || busy,
                  onClick: () => { void unarchiveSelected() },
                }, batchBusy && batchAction === 'unarchive'
                  ? (batchProgress !== null ? fill(t('unarchivingProgress'), batchProgress) : t('unarchivingSelected'))
                  : fill(t('unarchiveSelected'), { n: selectedArchivedVisibleCount })),
                h('button', {
                  type: 'button',
                  className: 'sam-btn sam-btn-danger',
                  disabled: selectedArchivedVisibleCount === 0 || busy,
                  onClick: event => openDeleteDialog(archivedVisible.filter(row => selected.has(row.id)), event.currentTarget),
                }, fill(t('deleteSelected'), { n: selectedArchivedVisibleCount }))))
            : null,
          h('div', {
            className: 'sam-content',
            'aria-busy': busy || loading,
          }, content))),
        deleteDialogElement)
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'session-archive-manager: locale dictionaries')
      const t = ctx.locale.bind(NS)

      async function deleteSessionsRemote(sessionIds) {
        const response = await fetch(DELETE_PATH, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_ids: sessionIds }),
        })
        let payload = null
        try {
          payload = await response.json()
        } catch {
          payload = null
        }
        if (!response.ok) {
          const error = new Error(
            payload !== null && typeof payload.message === 'string' && payload.message.length > 0
              ? payload.message
              : `HTTP ${response.status}`,
          )
          error.code = payload !== null ? payload.code : undefined
          throw error
        }
        if (payload === null || payload.ok !== true || !Array.isArray(payload.results)) {
          throw new Error(t('deleteReasonFailed'))
        }
        return payload
      }

      const injected = {
        archive: sessionId => ctx.workspaces.archiveSession(sessionId),
        unarchive: sessionId => ctx.workspaces.unarchiveSession(sessionId),
        deleteSessions: sessionIds => deleteSessionsRemote(sessionIds),
        refreshSessions: () => ctx.sessions.refresh(),
        reload: () => {
          if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
            window.location.reload()
          }
        },
      }

      ctx.effect(() => {
        const disposers = []
        disposers.push(ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => injected,
        }, SessionArchiveManagerPage)))
        disposers.push(ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 22,
          locale: NS,
          label: () => t('panel'),
        }, ArchiveIcon)))
        return () => {
          for (const dispose of disposers) {
            try {
              dispose()
            } catch {
              // The slot may already be gone while the client is tearing down.
            }
          }
        }
      }, 'session-archive-manager: slots')
    }

    return { apply, inject: ['slots', 'locale', 'workspaces', 'sessions'] }
  },
})
