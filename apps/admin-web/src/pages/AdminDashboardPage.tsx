import React from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  UserCheck,
  GraduationCap,
  Building2,
  FileSpreadsheet,
  ShieldAlert,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import {
  useGetStudentsQuery,
  useGetTeachersQuery,
  useGetBatchesQuery,
  useGetDepartmentsQuery,
  useGetImportJobsQuery,
} from '../api/apiSlice';

export const AdminDashboardPage: React.FC = () => {
  const { data: studentsData, isLoading: loadingStudents } = useGetStudentsQuery({ pageSize: 1 });
  const { data: teachersData, isLoading: loadingTeachers } = useGetTeachersQuery({ pageSize: 1 });
  const { data: batchesData, isLoading: loadingBatches } = useGetBatchesQuery({ pageSize: 5 });
  const { data: departmentsData, isLoading: loadingDepts } = useGetDepartmentsQuery({ pageSize: 1 });
  const { data: importsData, isLoading: loadingImports } = useGetImportJobsQuery({ pageSize: 5 });

  const metrics = [
    {
      label: 'Enrolled Students',
      value: loadingStudents ? '...' : studentsData?.total ?? 0,
      icon: Users,
      color: 'from-blue-600 to-cyan-500',
      badge: 'Active Roster',
      to: '/students',
    },
    {
      label: 'Faculty Members',
      value: loadingTeachers ? '...' : teachersData?.total ?? 0,
      icon: UserCheck,
      color: 'from-indigo-600 to-indigo-400',
      badge: 'Academic Staff',
      to: '/teachers',
    },
    {
      label: 'Academic Batches',
      value: loadingBatches ? '...' : batchesData?.total ?? 0,
      icon: GraduationCap,
      color: 'from-purple-600 to-pink-500',
      badge: 'Configured',
      to: '/batches',
    },
    {
      label: 'Departments',
      value: loadingDepts ? '...' : departmentsData?.total ?? 0,
      icon: Building2,
      color: 'from-emerald-600 to-teal-400',
      badge: 'Branches',
      to: '/departments',
    },
  ];

  return (
    <div className="space-y-8 max-w-7xl">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-indigo-950/60 via-slate-900 to-slate-900 border border-indigo-500/20 backdrop-blur-sm">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            System Administration Dashboard
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage academic hierarchies, student & teacher identities, batch enrollments, and audit logs.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/imports"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition shadow-lg shadow-indigo-600/20 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Launch Bulk Import</span>
          </Link>
          <Link
            to="/audit"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium transition border border-slate-700/60 cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Audit Trail</span>
          </Link>
        </div>
      </div>

      {/* Metric KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <Link
              key={m.label}
              to={m.to}
              className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 hover:border-slate-700 transition group flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700/50">
                  {m.badge}
                </span>
                <div
                  className={`w-9 h-9 rounded-xl bg-gradient-to-tr ${m.color} flex items-center justify-center text-white shadow-md`}
                >
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div>
                <p className="text-2xl font-bold text-white tracking-tight">{m.value}</p>
                <div className="flex items-center justify-between mt-1">
                  <p className="text-xs text-slate-400">{m.label}</p>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-indigo-400 group-hover:translate-x-0.5 transition" />
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Grid: Recent Batches & Recent Import Jobs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Batches */}
        <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800/80">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-indigo-400" />
              <span>Configured Batches</span>
            </h2>
            <Link to="/batches" className="text-xs text-indigo-400 hover:text-indigo-300 font-medium">
              View All →
            </Link>
          </div>

          {loadingBatches ? (
            <div className="py-8 text-center text-sm text-slate-500">Loading batches...</div>
          ) : batchesData?.items?.length ? (
            <div className="space-y-2.5">
              {batchesData.items.slice(0, 4).map((b) => (
                <div
                  key={b.id}
                  className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/60 flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold text-sm text-slate-200">{b.code}</div>
                    <div className="text-xs text-slate-400">
                      Year {b.year} {b.batchGroup ? `• Group ${b.batchGroup}` : ''}
                    </div>
                  </div>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                      b.status === 'ACTIVE'
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        : 'bg-slate-800 text-slate-400 border border-slate-700'
                    }`}
                  >
                    {b.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-slate-500">No batches configured yet.</div>
          )}
        </div>

        {/* Recent Bulk Imports */}
        <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800/80">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-cyan-400" />
              <span>Recent Bulk Imports</span>
            </h2>
            <Link to="/imports" className="text-xs text-cyan-400 hover:text-cyan-300 font-medium">
              Import Hub →
            </Link>
          </div>

          {loadingImports ? (
            <div className="py-8 text-center text-sm text-slate-500">Loading import history...</div>
          ) : importsData?.items?.length ? (
            <div className="space-y-2.5">
              {importsData.items.slice(0, 4).map((job) => (
                <div
                  key={job.id}
                  className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/60 flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold text-sm text-slate-200 truncate max-w-[200px]">
                      {job.fileName}
                    </div>
                    <div className="text-xs text-slate-400">
                      {job.type} • {job.totalRows} rows
                    </div>
                  </div>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                      job.status === 'COMPLETED'
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        : job.status === 'CANCELLED'
                        ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                        : 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20'
                    }`}
                  >
                    {job.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-slate-500">No bulk imports staged yet.</div>
          )}
        </div>
      </div>
    </div>
  );
};
