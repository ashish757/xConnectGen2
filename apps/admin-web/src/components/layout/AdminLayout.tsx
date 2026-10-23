import React from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  GitBranch,
  Layers,
  Boxes,
  GraduationCap,
  Users,
  UserCheck,
  FileSpreadsheet,
  ShieldAlert,
  HelpCircle,
  LogOut,
  Sparkles,
  KeyRound,
  BookOpen,
  ListChecks,
  CalendarDays,
  CalendarRange,
  Calendar,
  FileUp,
} from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { performLogout } from '../../api/sessionManager';

export const AdminLayout: React.FC = () => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const user = useAppSelector((state) => state.auth.user);

  const handleLogout = async () => {
    await performLogout(dispatch);
    navigate('/login');
  };

  const navItems = [
    {
      group: 'Overview',
      items: [
        { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      ],
    },
    {
      group: 'Academic Structure',
      items: [
        { to: '/departments', label: 'Departments', icon: Building2 },
        { to: '/branches', label: 'Branches', icon: GitBranch },
        { to: '/clusters', label: 'Clusters', icon: Layers },
        { to: '/batch-groups', label: 'Batch Groups', icon: Boxes },
        { to: '/batches', label: 'Batches', icon: GraduationCap },
        { to: '/subjects', label: 'Subjects', icon: BookOpen },
        { to: '/group-subjects', label: 'Group Subjects', icon: ListChecks },
      ],
    },
    {
      group: 'Timetables & Scheduling',
      items: [
        { to: '/timetables', label: 'Weekly Timetables', icon: CalendarDays },
        { to: '/day-overview', label: 'Day Matrix Overview', icon: CalendarRange },
        { to: '/teacher-week', label: 'Teacher Schedule', icon: UserCheck },
        { to: '/calendar', label: 'Academic Calendar', icon: Calendar },
      ],
    },
    {
      group: 'User Directory',
      items: [
        { to: '/teachers', label: 'Teachers', icon: UserCheck },
        { to: '/students', label: 'Students', icon: Users },
      ],
    },
    {
      group: 'Academics Oversight',
      items: [
        { to: '/quizzes', label: 'Quizzes & Results', icon: HelpCircle },
      ],
    },
    {
      group: 'Operations',
      items: [
        { to: '/imports', label: 'Bulk Imports', icon: FileSpreadsheet },
        { to: '/timetable-imports', label: 'Timetable Import', icon: FileUp },
      ],
    },
    {
      group: 'Governance',
      items: [
        { to: '/audit', label: 'Audit Trail', icon: ShieldAlert },
      ],
    },
  ];


  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100">
      {/* Sidebar */}
      <aside className="w-64 border-r border-slate-800/80 bg-slate-900/60 backdrop-blur-xl flex flex-col shrink-0">
        <div className="p-5 border-b border-slate-800/80 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-indigo-500/20 text-white font-black text-lg">
            x
          </div>
          <div>
            <div className="text-base font-bold tracking-tight flex items-center gap-1.5">
              <span>xConnect</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                Admin
              </span>
            </div>
            <p className="text-xs text-slate-400">Governance Portal</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {navItems.map((group) => (
            <div key={group.group}>
              <h3 className="px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                {group.group}
              </h3>
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/'}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 ${
                            isActive
                              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                              : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                          }`
                        }
                      >
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* User Card & Logout */}
        <div className="p-4 border-t border-slate-800/80 bg-slate-950/40">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="truncate">
                <p className="text-xs font-semibold text-slate-200 truncate">
                  {user?.role || 'SUPER_ADMIN'}
                </p>
                <p className="text-[10px] text-slate-400 truncate">
                  {user?.userId?.slice(0, 8) || 'Authenticated'}...
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <NavLink
                to="/change-password"
                title="Change Password"
                className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-indigo-500/10 rounded-lg transition-colors"
              >
                <KeyRound className="w-4 h-4" />
              </NavLink>
              <button
                onClick={handleLogout}
                title="Sign Out"
                className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <header className="h-14 border-b border-slate-800/80 bg-slate-900/40 backdrop-blur-md px-8 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <span className="text-slate-500">Portal /</span>
            <span className="text-slate-200 font-medium">Administration Hub</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Gateway Connected (Port 3100)
            </span>
          </div>
        </header>

        <div className="p-8 flex-1">
          <Outlet />
        </div>
      </main>
    </div>
  );
};
