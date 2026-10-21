import React, { useState } from 'react';
import {
  ShieldAlert,
  Eye,
  Loader2,
  X,
  FileCode,
  Layers,
  BookOpen,
} from 'lucide-react';
import {
  useGetAuditLogsQuery,
  useGetAcademicAuditLogsQuery,
} from '../api/apiSlice';
import type { AuditEntryItem } from '@xconnect/contracts';

export const AuditLogsPage: React.FC = () => {
  const [domain, setDomain] = useState<'identity' | 'academic'>('identity');
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [actorIdFilter, setActorIdFilter] = useState('');
  const [fromFilter, setFromFilter] = useState('');
  const [toFilter, setToFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [selectedEntry, setSelectedEntry] = useState<AuditEntryItem | null>(null);

  const queryParams = {
    action: actionFilter || undefined,
    entityType: entityFilter || undefined,
    actorId: actorIdFilter || undefined,
    from: fromFilter ? new Date(fromFilter).toISOString() : undefined,
    to: toFilter ? new Date(toFilter).toISOString() : undefined,
    page,
    pageSize,
  };

  const { data: userAuditData, isLoading: loadingUserAudit } = useGetAuditLogsQuery(
    queryParams,
    { skip: domain !== 'identity' },
  );

  const { data: academicAuditData, isLoading: loadingAcademicAudit } = useGetAcademicAuditLogsQuery(
    queryParams,
    { skip: domain !== 'academic' },
  );

  const data = domain === 'identity' ? userAuditData : academicAuditData;
  const isLoading = domain === 'identity' ? loadingUserAudit : loadingAcademicAudit;
  const totalPages = Math.ceil((data?.total || 0) / pageSize);

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 text-indigo-400" />
            <span>Immutable Audit Trail</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Complete cryptographic audit ledger tracking all administrator operations and state diffs.
          </p>
        </div>

        {/* Domain Toggle */}
        <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 p-1 rounded-xl">
          <button
            onClick={() => {
              setDomain('identity');
              setEntityFilter('');
              setActionFilter('');
              setPage(1);
            }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              domain === 'identity'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>User & Identity Service</span>
          </button>
          <button
            onClick={() => {
              setDomain('academic');
              setEntityFilter('');
              setActionFilter('');
              setPage(1);
            }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              domain === 'academic'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Academic Operations</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-wrap items-center gap-3">
        <div>
          <label className="text-xs text-slate-400 block mb-1">Entity Type</label>
          <select
            value={entityFilter}
            onChange={(e) => {
              setEntityFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Entities</option>
            {domain === 'identity' ? (
              <>
                <option value="DEPARTMENT">Department</option>
                <option value="CLUSTER">Cluster</option>
                <option value="BATCH">Batch</option>
                <option value="TEACHER">Teacher</option>
                <option value="STUDENT">Student</option>
                <option value="IMPORT">Import Job</option>
              </>
            ) : (
              <>
                <option value="TIMETABLE">Timetable</option>
                <option value="SLOT">Timetable Slot</option>
                <option value="LECTURE">Lecture</option>
                <option value="OVERRIDE">Day / Slot Override</option>
                <option value="CALENDAR_DAY">Calendar Day</option>
                <option value="ATTENDANCE_SESSION">Attendance Session</option>
                <option value="ATTENDANCE_RECORD">Attendance Record</option>
                <option value="ATTENDANCE_POLICY">Attendance Policy</option>
                <option value="TIMETABLE_IMPORT">Timetable Import</option>
              </>
            )}
          </select>
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">Action Type</label>
          <input
            type="text"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            placeholder={domain === 'identity' ? 'e.g. STUDENT_CREATED' : 'e.g. LECTURE_GENERATED'}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">Actor ID</label>
          <input
            type="text"
            value={actorIdFilter}
            onChange={(e) => {
              setActorIdFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Actor UUID..."
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 placeholder-slate-500 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">From Date</label>
          <input
            type="date"
            value={fromFilter}
            onChange={(e) => {
              setFromFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">To Date</label>
          <input
            type="date"
            value={toFilter}
            onChange={(e) => {
              setToFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>
      </div>

      {/* Audit Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>Querying audit ledger ({domain === 'identity' ? 'User Service' : 'Academic Service'})...</span>
          </div>
        ) : data?.items?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Timestamp</th>
                  <th className="px-5 py-3.5 font-semibold">Action</th>
                  <th className="px-5 py-3.5 font-semibold">Entity</th>
                  <th className="px-5 py-3.5 font-semibold">Actor</th>
                  <th className="px-5 py-3.5 font-semibold">Summary</th>
                  <th className="px-5 py-3.5 font-semibold text-right">State Diff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {data.items.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/30 transition">
                    <td className="px-5 py-4 text-xs font-mono text-slate-400 whitespace-nowrap">
                      {new Date(log.occurredAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-4">
                      <span className="font-mono text-xs px-2.5 py-0.5 rounded-full font-semibold bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 whitespace-nowrap">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-300 whitespace-nowrap">
                      <span className="font-semibold text-white">{log.entityType}</span>
                      {log.entityId && (
                        <span className="font-mono text-slate-500 block">
                          {log.entityId.slice(0, 8)}...
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-xs">
                      <span className="text-slate-300 font-semibold">{log.actorRole}</span>
                      <span className="font-mono text-slate-500 block">
                        {log.actorId.slice(0, 8)}...
                      </span>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-300 max-w-xs truncate">
                      {log.summary || 'Operation recorded'}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        onClick={() => setSelectedEntry(log)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-4 border-t border-slate-800/80 text-xs text-slate-400 bg-slate-950/40">
                <span>
                  Showing {((page - 1) * pageSize) + 1} to {Math.min(page * pageSize, data?.total || 0)} of {data?.total || 0} audit entries
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-700 transition cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="px-2 font-medium text-slate-300">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-700 transition cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="py-16 text-center text-slate-500 text-sm">
            No audit records found in {domain === 'identity' ? 'User Service' : 'Academic Service'} ledger matching criteria.
          </div>
        )}
      </div>

      {/* Audit Detail Modal */}
      {selectedEntry && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative max-h-[85vh] flex flex-col">
            <button
              onClick={() => setSelectedEntry(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <FileCode className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white font-mono">
                  {selectedEntry.action}
                </h2>
                <p className="text-xs text-slate-400 font-mono">
                  {selectedEntry.id} · {new Date(selectedEntry.occurredAt).toUTCString()}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-4 p-4 rounded-xl bg-slate-950 border border-slate-800/80 text-xs">
              <div>
                <span className="text-slate-500 block">Domain Ledger:</span>
                <span className="font-semibold text-slate-200">
                  {domain === 'identity' ? 'User & Identity Service' : 'Academic Operations'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Actor:</span>
                <span className="font-semibold text-slate-200">
                  {selectedEntry.actorRole} ({selectedEntry.actorId})
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Entity:</span>
                <span className="font-semibold text-slate-200">
                  {selectedEntry.entityType} ({selectedEntry.entityId || 'N/A'})
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Occurred At:</span>
                <span className="font-mono text-slate-200 truncate block text-xs">
                  {new Date(selectedEntry.occurredAt).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Summary
                </h3>
                <p className="text-sm text-slate-200 p-3 rounded-xl bg-slate-950 border border-slate-800">
                  {selectedEntry.summary || 'No summary recorded'}
                </p>
              </div>

              {selectedEntry.changes && selectedEntry.changes.length > 0 ? (
                <div>
                  <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Field Changes ({selectedEntry.changes.length})
                  </h3>
                  <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-900/80 text-slate-400 font-semibold border-b border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3">Field</th>
                          <th className="py-2.5 px-3">Previous Value</th>
                          <th className="py-2.5 px-3">New Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono">
                        {selectedEntry.changes.map((change, idx) => (
                          <tr key={idx} className="hover:bg-slate-900/40">
                            <td className="py-2.5 px-3 font-semibold text-indigo-300">{change.field}</td>
                            <td className="py-2.5 px-3 text-rose-300/90 break-all max-w-[200px]">
                              {typeof change.from === 'object'
                                ? JSON.stringify(change.from)
                                : String(change.from ?? 'null')}
                            </td>
                            <td className="py-2.5 px-3 text-emerald-300/90 break-all max-w-[200px]">
                              {typeof change.to === 'object'
                                ? JSON.stringify(change.to)
                                : String(change.to ?? 'null')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/60 text-xs text-slate-500 italic">
                  No individual field diffs recorded for this action.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
