import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { useGetTimetableQuery, useGetBatchGroupsQuery } from '../api/apiSlice';
import { TimetableWeeklyGrid } from '../components/timetable/TimetableWeeklyGrid';

export const TimetableEditorPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: timetable, isLoading, refetch } = useGetTimetableQuery(id || '', {
    skip: !id,
  });
  const { data: batchGroupsData } = useGetBatchGroupsQuery({ pageSize: 100 });

  if (isLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
        <span className="text-sm font-medium">Loading timetable schedule...</span>
      </div>
    );
  }

  if (!timetable) {
    return (
      <div className="p-8 text-center text-slate-400 bg-slate-900 rounded-2xl border border-slate-800 space-y-4">
        <p>Timetable not found.</p>
        <button
          onClick={() => navigate('/timetables')}
          className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-semibold"
        >
          Back to Timetables
        </button>
      </div>
    );
  }

  // Check if branch of timetable has subgroups
  const branchHasSubgroups = (batchGroupsData?.items || []).some(
    (g) => g.branchId && g.branchId === timetable.batchId,
  );

  return (
    <div className="space-y-6 max-w-[1500px]">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate('/timetables')}
          className="p-2 hover:bg-slate-800 text-slate-400 hover:text-white rounded-xl transition cursor-pointer"
          title="Back to Timetables"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <span className="text-xs text-slate-400 uppercase font-semibold tracking-wider">
            Timetable Editor
          </span>
          <h1 className="text-lg font-bold text-white">{timetable.name}</h1>
        </div>
      </div>

      <TimetableWeeklyGrid
        timetable={timetable}
        onRefresh={refetch}
        branchHasSubgroups={branchHasSubgroups}
      />
    </div>
  );
};
