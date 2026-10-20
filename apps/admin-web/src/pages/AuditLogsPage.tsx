import React, { useState } from 'react';
import {
  ShieldAlert,
  Eye,
  Loader2,
  X,
  FileCode,
} from 'lucide-react';
import { useGetAuditLogsQuery } from '../api/apiSlice';
import type { AuditEntryItem } from '@xconnect/contracts';

export const AuditLogsPage: React.FC = () => {
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [actorIdFilter, setActorIdFilter] = useState('');
  const [fromFilter, setFromFilter] = useState('');
  const [toFilter, setToFilter] = useState('');

  const [selectedEntry, setSelectedEntry] = useState<AuditEntryItem | null>(null);

  const { data, isLoading } = useGetAuditLogsQuery({
    action: actionFilter || undefined,
    entityType: entityFilter || undefined,
    actorId: actorIdFilter || undefined,
    from: fromFilter ? new Date(fromFilter).toISOString() : undefined,
    to: toFilter ? new Date(toFilter).toISOString() : undefined,
  });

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
      </div>

      {/* Filter Bar */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-wrap items-center gap-3">
        <div>
          <label className="text-xs text-slate-400 block mb-1">Entity Type</label>
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Entities</option>
            <option value="DEPARTMENT">Department</option>
            <option value="CLUSTER">Cluster</option>
            <option value="BATCH">Batch</option>
            <option value="TEACHER">Teacher</option>
            <option value="STUDENT">Student</option>
            <option value="IMPORT">Import Job</option>
          </select>
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">Action Type</label>
          <input
            type="text"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            placeholder="e.g. STUDENT_CREATED"
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">Actor ID</label>
          <input
            type="text"
            value={actorIdFilter}
            onChange={(e) => setActorIdFilter(e.target.value)}
            placeholder="Actor UUID..."
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 placeholder-slate-500 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">From Date</label>
          <input
            type="date"
            value={fromFilter}
            onChange={(e) => setFromFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">To Date</label>
          <input
            type="date"
            value={toFilter}
            onChange={(e) => setToFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>
      </div>

      {/* Audit Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>Querying audit ledger...</span>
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
                      {log.summary}
                    </td>
                    <td className="px-5 py-4 text-right">
                      {log.changes?.length ? (
                        <button
                          onClick={() => setSelectedEntry(log)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-indigo-300 transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Diff ({log.changes.length})</span>
                        </button>
                      ) : (
                        <span className="text-slate-600 text-xs">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center text-slate-500 text-sm">
            No audit records match the selected filters.
          </div>
        )}
      </div>

      {/* State Diff Modal */}
      {selectedEntry && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative max-h-[85vh] flex flex-col">
            <button
              onClick={() => setSelectedEntry(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 mb-1">
              <FileCode className="w-5 h-5 text-indigo-400" />
              <h2 className="text-lg font-bold text-white">Audit Entry State Changes</h2>
            </div>
            <p className="text-xs text-slate-400 mb-4 font-mono">
              Action: <strong className="text-indigo-300">{selectedEntry.action}</strong> • Occurred:{' '}
              {new Date(selectedEntry.occurredAt).toLocaleString()}
            </p>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {selectedEntry.changes?.map((c, i) => (
                <div key={i} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 font-mono">
                    Field: <span className="text-indigo-400">{c.field}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                    <div className="p-2.5 rounded-lg bg-red-950/30 border border-red-500/20 text-red-300">
                      <span className="text-[10px] text-red-400 uppercase block mb-1">
                        Previous Value
                      </span>
                      <pre className="whitespace-pre-wrap break-all">
                        {c.from !== undefined ? JSON.stringify(c.from, null, 2) : 'null'}
                      </pre>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/20 text-emerald-300">
                      <span className="text-[10px] text-emerald-400 uppercase block mb-1">
                        New Value
                      </span>
                      <pre className="whitespace-pre-wrap break-all">
                        {c.to !== undefined ? JSON.stringify(c.to, null, 2) : 'null'}
                      </pre>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-800 mt-4">
              <button
                onClick={() => setSelectedEntry(null)}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
