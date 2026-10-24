import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  Search,
  Check,
  AlertCircle,
  RefreshCw,
  Loader2,
  X,
  ExternalLink,
} from 'lucide-react';
import { useGetTeacherOptionsQuery } from '../../api/apiSlice';
import type { TeacherOption } from '@xconnect/contracts';

export interface TeacherSelectProps {
  value?: string;
  onChange: (teacherId: string, teacher?: TeacherOption | null) => void;
  departmentId?: string;
  includeInactive?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
}

export const TeacherSelect: React.FC<TeacherSelectProps> = ({
  value,
  onChange,
  departmentId,
  includeInactive = false,
  placeholder = 'Select a faculty member...',
  disabled = false,
  className = '',
  id,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const {
    data: teachers = [],
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useGetTeacherOptionsQuery({
    search: debouncedSearch.trim() || undefined,
    departmentId: departmentId || undefined,
    includeInactive,
    limit: 500,
  });

  // Find currently selected teacher option
  const selectedTeacher = useMemo(() => {
    return teachers.find((t) => t.id === value) || null;
  }, [teachers, value]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Focus search input when opening
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
      setHighlightedIndex(0);
    } else {
      setSearchTerm('');
      setDebouncedSearch('');
      setHighlightedIndex(-1);
    }
  }, [isOpen]);

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!isOpen) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < teachers.length - 1 ? prev + 1 : 0,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : teachers.length - 1,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < teachers.length) {
        const item = teachers[highlightedIndex];
        onChange(item.id, item);
        setIsOpen(false);
      }
    }
  };

  const handleSelect = (t: TeacherOption) => {
    onChange(t.id, t);
    setIsOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('', null);
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full ${className}`}
      onKeyDown={handleKeyDown}
    >
      {/* Trigger Button */}
      <button
        type="button"
        id={id}
        data-testid="teacher-select-trigger"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-left flex items-center justify-between transition focus:outline-none cursor-pointer ${
          disabled
            ? 'bg-slate-900/50 border-slate-800/50 text-slate-500 cursor-not-allowed'
            : isError
            ? 'bg-rose-950/20 border-rose-500/50 text-white focus:border-rose-500'
            : isOpen
            ? 'bg-slate-950 border-indigo-500 text-white ring-1 ring-indigo-500/20'
            : 'bg-slate-950 border-slate-800 text-white hover:border-slate-700'
        }`}
      >
        <span className="truncate flex items-center gap-2">
          {selectedTeacher ? (
            <>
              <span className="font-medium text-white">{selectedTeacher.name}</span>
              {selectedTeacher.shortCode && (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 font-mono font-bold">
                  {selectedTeacher.shortCode}
                </span>
              )}
              {selectedTeacher.department && (
                <span className="text-[11px] px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 font-mono">
                  {selectedTeacher.department.code}
                </span>
              )}
              {selectedTeacher.status !== 'ACTIVE' && (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 uppercase font-semibold">
                  Inactive
                </span>
              )}
            </>
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
        </span>

        <span className="flex items-center gap-1.5 shrink-0 ml-2">
          {selectedTeacher && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              onClick={handleClear}
              className="p-1 hover:text-white text-slate-400 rounded-md transition cursor-pointer"
              title="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute z-50 mt-1.5 w-full rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden backdrop-blur-xl animate-in fade-in-50 zoom-in-95 duration-150">
          {/* Search Box */}
          <div className="p-2.5 border-b border-slate-800/80 bg-slate-950/40">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search faculty by name..."
                className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
              {isFetching && (
                <Loader2 className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-indigo-400" />
              )}
            </div>
          </div>

          {/* 1. Loading State */}
          {isLoading ? (
            <div
              data-testid="teacher-select-loading"
              className="py-8 px-4 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs"
            >
              <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
              <span>Loading faculty options...</span>
            </div>
          ) : isError ? (
            /* 2. Error State with Retry Button */
            <div
              data-testid="teacher-select-error"
              className="p-4 bg-rose-500/10 border-b border-rose-500/20 text-xs text-rose-300 space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-rose-200">
                    Failed to load faculty options
                  </p>
                  <p className="text-[11px] text-rose-300/80 mt-0.5">
                    {(error as any)?.data?.message ||
                      (error as any)?.message ||
                      'An unexpected network error occurred.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => refetch()}
                className="w-full py-1.5 px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-medium text-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Loading</span>
              </button>
            </div>
          ) : teachers.length === 0 ? (
            /* 3. Empty State */
            <div
              data-testid="teacher-select-empty"
              className="py-8 px-4 text-center text-xs space-y-2 text-slate-400"
            >
              <p>No faculty members found.</p>
              {searchTerm ? (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="text-indigo-400 hover:text-indigo-300 underline font-medium cursor-pointer"
                >
                  Clear search term
                </button>
              ) : (
                <div className="pt-1">
                  <Link
                    to="/teachers"
                    className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-medium bg-indigo-500/10 px-3 py-1.5 rounded-lg border border-indigo-500/20"
                  >
                    <span>Manage Faculty Members</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              )}
            </div>
          ) : (
            /* 4. Populated State */
            <ul
              ref={listRef}
              role="listbox"
              data-testid="teacher-select-list"
              className="max-h-60 overflow-y-auto py-1 divide-y divide-slate-800/40"
            >
              {teachers.map((t, idx) => {
                const isSelected = t.id === value;
                const isHighlighted = idx === highlightedIndex;

                return (
                  <li
                    key={t.id}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(t)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`px-3.5 py-2.5 flex items-center justify-between text-xs transition cursor-pointer ${
                      isHighlighted
                        ? 'bg-indigo-600/15 text-white'
                        : isSelected
                        ? 'bg-slate-850/60 text-white'
                        : 'text-slate-300 hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-medium text-white truncate">{t.name}</span>
                      {t.shortCode && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 font-mono font-bold">
                          {t.shortCode}
                        </span>
                      )}
                      {t.department && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 font-mono">
                          {t.department.code}
                        </span>
                      )}
                      {t.status !== 'ACTIVE' && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 uppercase font-semibold">
                          Inactive
                        </span>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-indigo-400 shrink-0 ml-2" />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
