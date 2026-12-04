import React from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Filter,
  PlusCircle,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ImportJobStatus,
  ImportPlannedAction,
  ImportRowStatus,
  type ImportJobSummary,
} from '@xconnect/contracts';

export interface RowFilterState {
  status: ImportRowStatus | '';
  plannedAction: ImportPlannedAction | '';
  errorCode: string;
  errorField: string;
  search: string;
  sortBy: 'rowNumber' | 'status' | 'plannedAction';
  sortOrder: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

interface ImportSummaryAndFilterBarProps {
  jobStatus?: ImportJobStatus;
  summary?: ImportJobSummary;
  filters: RowFilterState;
  onChangeFilters: (next: Partial<RowFilterState>) => void;
  onResetFilters: () => void;
  onRemoveAllErrors?: () => void;
  isRemovingErrors?: boolean;
  totalRowsFallback?: number;
  validRowsFallback?: number;
  errorRowsFallback?: number;
  removedRowsFallback?: number;
}

export const ImportSummaryAndFilterBar: React.FC<ImportSummaryAndFilterBarProps> = ({
  jobStatus,
  summary,
  filters,
  onChangeFilters,
  onResetFilters,
  onRemoveAllErrors,
  isRemovingErrors = false,
  totalRowsFallback = 0,
  validRowsFallback = 0,
  errorRowsFallback = 0,
  removedRowsFallback = 0,
}) => {
  const totalRows = summary?.totalRows ?? totalRowsFallback;
  const validRows = summary?.validRows ?? validRowsFallback;
  const errorRows = summary?.errorRows ?? errorRowsFallback;
  const removedRows = summary?.removedRows ?? removedRowsFallback;

  const hasActiveFilter = Boolean(
    filters.status ||
      filters.plannedAction ||
      filters.errorCode ||
      filters.errorField ||
      filters.search.trim(),
  );

  return (
    <div className="space-y-3">
      {/* Short Validation & Planned Action Summary */}
      <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Validation &amp; DB Preview Summary
            </span>

            {summary && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onChangeFilters({
                      status: ImportRowStatus.VALID,
                      plannedAction:
                        filters.plannedAction === ImportPlannedAction.INSERT
                          ? ''
                          : ImportPlannedAction.INSERT,
                      page: 1,
                    })
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                    filters.plannedAction === ImportPlannedAction.INSERT
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                  }`}
                >
                  <PlusCircle className="w-3 h-3" />
                  <span>{summary.insertCount} New Insert(s)</span>
                </button>

                {summary.updateCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeFilters({
                        status: ImportRowStatus.VALID,
                        plannedAction:
                          filters.plannedAction === ImportPlannedAction.UPDATE
                            ? ''
                            : ImportPlannedAction.UPDATE,
                        page: 1,
                      })
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                      filters.plannedAction === ImportPlannedAction.UPDATE
                        ? 'bg-sky-600 text-white border-sky-500'
                        : 'bg-sky-500/10 text-sky-300 border-sky-500/30 hover:bg-sky-500/20'
                    }`}
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{summary.updateCount} Update(s)</span>
                  </button>
                )}
              </>
            )}
          </div>

          {jobStatus === ImportJobStatus.STAGED && errorRows > 0 && onRemoveAllErrors && (
            <button
              type="button"
              onClick={onRemoveAllErrors}
              disabled={isRemovingErrors}
              className="px-3 py-1 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove All {errorRows} Error Row(s)</span>
            </button>
          )}
        </div>

        {/* Short Issue Breakdown Pills */}
        {summary && summary.issues.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 items-center">
            <span className="text-[11px] text-slate-400 mr-1">Click an issue to filter:</span>
            {summary.issues.map((issue) => {
              const active =
                filters.errorCode === issue.code && filters.errorField === issue.field;
              return (
                <button
                  key={`${issue.code}-${issue.field}`}
                  type="button"
                  onClick={() =>
                    onChangeFilters({
                      status: active ? '' : ImportRowStatus.ERROR,
                      plannedAction: '',
                      errorCode: active ? '' : issue.code,
                      errorField: active ? '' : issue.field,
                      page: 1,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                    active
                      ? 'bg-rose-600 text-white border-rose-500 shadow-sm'
                      : 'bg-rose-500/10 text-rose-300 border-rose-500/25 hover:bg-rose-500/20'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>{issue.label}</span>
                </button>
              );
            })}
          </div>
        ) : summary && errorRows === 0 ? (
          <p className="text-xs text-emerald-400">
            No missing fields or formatting issues detected across {totalRows} rows.
          </p>
        ) : null}
      </div>

      {/* Advanced Data-Table Filter & Search Bar */}
      <div className="p-3.5 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Status Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider mr-1 flex items-center gap-1">
              <Filter className="w-3.5 h-3.5" />
              <span>Status:</span>
            </span>
            <button
              type="button"
              onClick={() => onChangeFilters({ status: '', page: 1 })}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                filters.status === ''
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-white bg-slate-950/60'
              }`}
            >
              All ({totalRows})
            </button>
            <button
              type="button"
              onClick={() => onChangeFilters({ status: ImportRowStatus.ERROR, page: 1 })}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                filters.status === ImportRowStatus.ERROR
                  ? 'bg-rose-600 text-white'
                  : 'text-rose-400 hover:bg-rose-500/10 bg-slate-950/60'
              }`}
            >
              Errors ({errorRows})
            </button>
            <button
              type="button"
              onClick={() => onChangeFilters({ status: ImportRowStatus.VALID, page: 1 })}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                filters.status === ImportRowStatus.VALID
                  ? 'bg-emerald-600 text-white'
                  : 'text-emerald-400 hover:bg-emerald-500/10 bg-slate-950/60'
              }`}
            >
              Valid ({validRows})
            </button>
            {removedRows > 0 && (
              <button
                type="button"
                onClick={() => onChangeFilters({ status: ImportRowStatus.REMOVED, page: 1 })}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  filters.status === ImportRowStatus.REMOVED
                    ? 'bg-slate-600 text-white'
                    : 'text-slate-400 hover:text-white bg-slate-950/60'
                }`}
              >
                Removed ({removedRows})
              </button>
            )}
          </div>

          {/* Search Box */}
          <div className="relative min-w-[260px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => onChangeFilters({ search: e.target.value, page: 1 })}
              placeholder="Search all rows (name, ID, email, batch, error...)"
              className="w-full pl-8 pr-8 py-1.5 bg-slate-950 border border-slate-700/80 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            />
            {filters.search && (
              <button
                type="button"
                onClick={() => onChangeFilters({ search: '', page: 1 })}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Secondary Advanced Filters Row */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
          {/* Planned Action Filter */}
          <select
            aria-label="Filter by planned action"
            value={filters.plannedAction}
            onChange={(e) =>
              onChangeFilters({
                plannedAction: e.target.value as ImportPlannedAction | '',
                page: 1,
              })
            }
            className="px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value="">Action: All</option>
            <option value={ImportPlannedAction.INSERT}>New Inserts (INSERT)</option>
            <option value={ImportPlannedAction.UPDATE}>Updates (UPDATE)</option>
          </select>

          {/* Error Type / Code Filter */}
          <select
            aria-label="Filter by error type"
            value={filters.errorCode}
            onChange={(e) =>
              onChangeFilters({
                errorCode: e.target.value,
                status: e.target.value ? ImportRowStatus.ERROR : filters.status,
                page: 1,
              })
            }
            className="px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value="">Issue Type: All</option>
            {(summary?.availableErrorCodes || []).map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>

          {/* Error Field Filter */}
          <select
            aria-label="Filter by error field"
            value={filters.errorField}
            onChange={(e) =>
              onChangeFilters({
                errorField: e.target.value,
                status: e.target.value ? ImportRowStatus.ERROR : filters.status,
                page: 1,
              })
            }
            className="px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value="">Problem Field: All</option>
            {(summary?.availableErrorFields || []).map((field) => (
              <option key={field} value={field}>
                Field: {field}
              </option>
            ))}
          </select>

          {/* Sort */}
          <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl px-2 py-1">
            <ArrowUpDown className="w-3 h-3 text-slate-400" />
            <select
              aria-label="Sort rows by"
              value={`${filters.sortBy}:${filters.sortOrder}`}
              onChange={(e) => {
                const [sortBy, sortOrder] = e.target.value.split(':') as [
                  'rowNumber' | 'status' | 'plannedAction',
                  'asc' | 'desc',
                ];
                onChangeFilters({ sortBy, sortOrder, page: 1 });
              }}
              className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="rowNumber:asc" className="bg-slate-900">Row # (Asc)</option>
              <option value="rowNumber:desc" className="bg-slate-900">Row # (Desc)</option>
              <option value="status:asc" className="bg-slate-900">Status (Errors First)</option>
              <option value="plannedAction:asc" className="bg-slate-900">Action (Insert First)</option>
            </select>
          </div>

          {/* Page Size */}
          <select
            aria-label="Rows per page"
            value={filters.pageSize}
            onChange={(e) =>
              onChangeFilters({ pageSize: Number(e.target.value), page: 1 })
            }
            className="px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value={20}>20 / page</option>
            <option value={50}>50 / page</option>
            <option value={100}>100 / page</option>
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={onResetFilters}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 flex items-center gap-1 transition cursor-pointer ml-auto"
            >
              <X className="w-3 h-3" />
              <span>Clear Filters</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
