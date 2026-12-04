import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Layers,
  Table2,
  RotateCcw,
} from 'lucide-react';
import type { ImportPreviewResponse } from '@xconnect/contracts';

interface ColumnMappingPanelProps {
  preview: ImportPreviewResponse;
  columnMapping: Record<string, string>;
  onChangeMapping: (sourceHeader: string, targetColumn: string) => void;
  onResetMapping: () => void;
  onSelectSheet?: (sheetName: string) => void;
  isLoadingSheet?: boolean;
  allowCustomSections?: boolean;
}

export const ColumnMappingPanel: React.FC<ColumnMappingPanelProps> = ({
  preview,
  columnMapping,
  onChangeMapping,
  onResetMapping,
  onSelectSheet,
  isLoadingSheet = false,
  allowCustomSections = false,
}) => {
  const mappedTargets = new Set(
    Object.values(columnMapping).filter((v) => v && v !== '__ignore__'),
  );

  // Special case: for timetable import, either teacher or teacher_email satisfies teacher requirement
  const isTargetSatisfied = (key: string): boolean => {
    if (mappedTargets.has(key)) return true;
    if (key === 'teacher' && mappedTargets.has('teacher_email')) return true;
    return false;
  };

  const requiredCols = preview.targetColumns.filter((c) => c.required);
  const missingRequired = requiredCols.filter((c) => !isTargetSatisfied(c.key));

  // Mapped DB columns that will actually be imported, for live DB preview
  const activeMappings = preview.headers
    .map((h) => ({ source: h, target: columnMapping[h] || '' }))
    .filter((m) => m.target && m.target !== '__ignore__');

  return (
    <div className="space-y-5 rounded-2xl bg-slate-900/70 border border-slate-800 p-5 shadow-xl">
      {/* Header & Sheet Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-indigo-400" />
            <span>Column Mapping &amp; File Preview</span>
            <span className="text-xs font-mono font-normal text-slate-400">
              ({preview.totalRows} data rows detected)
            </span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Map spreadsheet columns to database fields below. Reorder or remap any column without editing your Excel/CSV file.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {preview.sheets.length > 1 && onSelectSheet && (
            <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-400" />
              <span className="text-[11px] font-semibold text-slate-400">Sheet:</span>
              <select
                aria-label="Worksheet selector"
                disabled={isLoadingSheet}
                value={preview.selectedSheet}
                onChange={(e) => onSelectSheet(e.target.value)}
                className="bg-transparent text-xs text-white font-medium focus:outline-none cursor-pointer"
              >
                {preview.sheets.map((s) => (
                  <option key={s.name} value={s.name} className="bg-slate-900">
                    {s.name} ({s.rowCount} rows)
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={onResetMapping}
            className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Auto-Map</span>
          </button>
        </div>
      </div>

      {/* Required Fields Checklist */}
      <div className="space-y-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Required Database Fields
          </span>
          {missingRequired.length > 0 ? (
            <span className="text-xs text-amber-400 flex items-center gap-1 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                Map required field(s): {missingRequired.map((c) => c.label).join(', ')}
              </span>
            </span>
          ) : (
            <span className="text-xs text-emerald-400 flex items-center gap-1 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>All required fields mapped</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {requiredCols.map((col) => {
            const ok = isTargetSatisfied(col.key);
            return (
              <span
                key={col.key}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                  ok
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                }`}
              >
                {ok ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <AlertTriangle className="w-3 h-3" />
                )}
                <span>{col.label}</span>
                <span className="font-mono text-[10px] opacity-75">({col.key})</span>
              </span>
            );
          })}
        </div>
      </div>

      {/* Interactive Column Mapping List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
        {preview.headers.map((header) => {
          const currentTarget = columnMapping[header] || '';
          const sampleVal = preview.sampleRows[0]?.cells?.[header] || '';
          const isDuplicateTarget =
            currentTarget &&
            currentTarget !== '__ignore__' &&
            Object.entries(columnMapping).filter(
              ([k, v]) => k !== header && v === currentTarget,
            ).length > 0;

          return (
            <div
              key={header}
              className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                isDuplicateTarget
                  ? 'bg-amber-950/20 border-amber-500/40'
                  : currentTarget
                  ? 'bg-slate-950/70 border-slate-800'
                  : 'bg-slate-950/40 border-slate-800/60 opacity-80'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs font-mono font-semibold text-slate-200 truncate" title={header}>
                  {header}
                </div>
                <div className="text-[11px] text-slate-500 truncate" title={sampleVal}>
                  Sample: {sampleVal || <span className="italic">(empty)</span>}
                </div>
              </div>

              <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />

              <div className="w-48 shrink-0">
                <select
                  aria-label={`Map column ${header}`}
                  value={currentTarget}
                  onChange={(e) => onChangeMapping(header, e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-xs border bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 cursor-pointer ${
                    currentTarget
                      ? 'border-indigo-500/40 text-indigo-200'
                      : 'border-slate-700 text-slate-400'
                  }`}
                >
                  <option value="">— Ignore / Skip —</option>
                  {preview.targetColumns.map((tc) => (
                    <option key={tc.key} value={tc.key}>
                      {tc.label} ({tc.key}){tc.required ? ' *' : ''}
                    </option>
                  ))}
                  {allowCustomSections &&
                    currentTarget.startsWith('section_') &&
                    !preview.targetColumns.some((tc) => tc.key === currentTarget) && (
                      <option value={currentTarget}>{currentTarget} (Custom Partition)</option>
                    )}
                </select>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Preview Table of Mapped Rows */}
      {preview.sampleRows.length > 0 && activeMappings.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Table2 className="w-3.5 h-3.5 text-indigo-400" />
              <span>Mapped Data Preview (First {preview.sampleRows.length} rows)</span>
            </span>
            <span className="text-[11px] text-slate-500">
              {activeMappings.length} mapped column(s)
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 text-[11px] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-3 py-2 font-mono">#</th>
                  {activeMappings.map((m) => (
                    <th key={m.source} className="px-3 py-2 whitespace-nowrap">
                      <div className="font-semibold text-indigo-300">{m.target}</div>
                      <div className="text-[10px] font-mono text-slate-500">← {m.source}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                {preview.sampleRows.map((row) => (
                  <tr key={row.rowNumber} className="hover:bg-slate-900/40">
                    <td className="px-3 py-2 text-slate-500">{row.rowNumber}</td>
                    {activeMappings.map((m) => {
                      const val = row.cells[m.source] || '';
                      return (
                        <td key={m.source} className="px-3 py-2 whitespace-nowrap max-w-[180px] truncate">
                          {val ? (
                            <span className="text-slate-200">{val}</span>
                          ) : (
                            <span className="text-rose-400/80 italic">empty</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
