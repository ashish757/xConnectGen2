import * as React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState, AppDispatch } from '../../store/store';
import { performLogout } from '../../api/sessionManager';
import {
  useGetTeacherProfileQuery,
  useGetTeacherLecturesTodayQuery,
  useGetTeacherLecturesRangeQuery,
} from '../../api/apiSlice';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import {
  GraduationCap,
  LogOut,
  LayoutDashboard,
  FileQuestion,
  FileSpreadsheet,
  Calendar,
  KeyRound,
  Building,
  Mail,
  ChevronDown,
  X,
  User,
  BookOpen,
} from 'lucide-react';

interface TeacherNavbarProps {
  currentTab?: 'dashboard' | 'quizzes' | 'question-bank' | 'reports' | 'timetable';
}

export function TeacherNavbar({ currentTab }: TeacherNavbarProps) {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useSelector((state: RootState) => state.auth.user);

  const [isProfileOpen, setIsProfileOpen] = React.useState(false);
  const profileMenuRef = React.useRef<HTMLDivElement>(null);

  // Queries
  const { data: profile } = useGetTeacherProfileQuery(undefined, {
    skip: !user || user.role !== 'TEACHER',
    refetchOnMountOrArgChange: true,
  });
  const { data: todayLectures } = useGetTeacherLecturesTodayQuery(undefined, {
    skip: !user || user.role !== 'TEACHER',
    refetchOnMountOrArgChange: true,
  });

  // Calculate current week Monday to Saturday for fallback lookup
  const weekRange = React.useMemo(() => {
    const d = new Date();
    const day = d.getDay();
    const diff = (day + 6) % 7;
    const monday = new Date(d);
    monday.setDate(d.getDate() - diff);
    const saturday = new Date(monday);
    saturday.setDate(monday.getDate() + 5);
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      fromDate: `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`,
      toDate: `${saturday.getFullYear()}-${pad(saturday.getMonth() + 1)}-${pad(saturday.getDate())}`,
    };
  }, []);

  const { data: weekLectures } = useGetTeacherLecturesRangeQuery(weekRange, {
    skip: !user || user.role !== 'TEACHER',
  });

  // Close profile dropdown when clicking outside
  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target as Node)
      ) {
        setIsProfileOpen(false);
      }
    }
    if (isProfileOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isProfileOpen]);

  const handleLogout = async () => {
    await performLogout(dispatch);
    navigate('/login', { replace: true });
  };

  const active =
    currentTab ||
    (location.pathname.startsWith('/teacher/question-bank')
      ? 'question-bank'
      : location.pathname.startsWith('/teacher/quizzes')
      ? 'quizzes'
      : location.pathname.startsWith('/teacher/reports')
      ? 'reports'
      : location.pathname.startsWith('/teacher/timetable')
      ? 'timetable'
      : 'dashboard');

  // Derive Teacher Name
  const teacherName =
    profile?.name ||
    todayLectures?.[0]?.teacherName ||
    weekLectures?.[0]?.teacherName ||
    'Faculty Member';

  const teacherDepartment =
    profile?.department?.code ||
    (profile?.department as any)?.name ||
    (weekLectures?.[0] ? 'CSE' : 'Faculty');

  const teacherEmail = profile?.email;
  const teacherShortCode = profile?.shortCode;

  // Derive Initials
  const getInitials = (name: string) => {
    const parts = name.replace(/^Dr\.?\s+/i, '').replace(/^Prof\.?\s+/i, '').trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const initials = getInitials(teacherName);

  return (
    <header className="border-b-2 border-border bg-card/95 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-4">
          {/* Left Brand: xConnect + Faculty Portal badge (NO subtitle below) */}
          <div className="flex items-center gap-3">
            <Link
              to="/teacher"
              className="w-10 h-10 rounded-xl bg-primary/10 border-2 border-primary/30 flex items-center justify-center text-primary font-bold hover:opacity-90 transition-opacity shrink-0"
              aria-label="Teacher Dashboard Home"
            >
              <GraduationCap className="w-6 h-6" />
            </Link>
            <div className="flex items-center gap-2">
              <span className="font-bold text-foreground text-lg tracking-tight">
                xConnect
              </span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-bold border border-primary/20 tracking-wide">
                Faculty Portal
              </span>
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <nav
            aria-label="Teacher Navigation"
            className="hidden md:flex items-center gap-1 bg-muted/60 p-1 rounded-2xl border border-border"
          >
            <Link
              to="/teacher"
              aria-current={active === 'dashboard' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                active === 'dashboard'
                  ? 'bg-primary text-primary-foreground border border-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Dashboard</span>
            </Link>

            <Link
              to="/teacher/quizzes"
              aria-current={active === 'quizzes' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                active === 'quizzes'
                  ? 'bg-primary text-primary-foreground border border-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
              }`}
            >
              <FileQuestion className="w-4 h-4" />
              <span>Quizzes</span>
            </Link>

            <Link
              to="/teacher/question-bank"
              aria-current={active === 'question-bank' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                active === 'question-bank'
                  ? 'bg-primary text-primary-foreground border border-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>Question Bank</span>
            </Link>

            <Link
              to="/teacher/reports"
              aria-current={active === 'reports' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                active === 'reports'
                  ? 'bg-primary text-primary-foreground border border-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Reports</span>
            </Link>

            <Link
              to="/teacher/timetable"
              aria-current={active === 'timetable' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                active === 'timetable'
                  ? 'bg-primary text-primary-foreground border border-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
              }`}
            >
              <Calendar className="w-4 h-4" />
              <span>Timetable</span>
            </Link>
          </nav>

          {/* Right Side: Logged-in Teacher's Name + Profile Dropdown + Log out */}
          <div className="flex items-center gap-3">
            {/* Teacher Profile Popover Button */}
            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setIsProfileOpen((prev) => !prev)}
                className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl border-2 border-border bg-muted/40 hover:bg-muted/80 hover:border-foreground/30 transition-all text-left focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
                aria-expanded={isProfileOpen}
                aria-label="Teacher Profile Menu"
              >
                <div className="w-9 h-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold text-sm border border-primary/30 shrink-0">
                  {initials}
                </div>
                <div className="hidden sm:flex flex-col text-left leading-tight">
                  <span className="text-sm font-bold text-foreground truncate max-w-[160px] lg:max-w-[200px]">
                    {teacherName}
                  </span>
                  <span className="text-xs text-muted-foreground flex items-center gap-1 font-medium">
                    {teacherDepartment}
                    {teacherShortCode && (
                      <span className="text-primary font-mono font-semibold">({teacherShortCode})</span>
                    )}
                  </span>
                </div>
                <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 hidden sm:block" />
              </button>

              {/* Profile Dropdown Menu */}
              {isProfileOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-card border-2 border-border p-4 space-y-3 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="flex items-start justify-between border-b pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold text-sm border border-primary/20">
                        {initials}
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-foreground leading-tight">
                          {teacherName}
                        </h4>
                        <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                          <Building className="w-3 h-3" />
                          <span>{teacherDepartment} Department</span>
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setIsProfileOpen(false)}
                      className="text-muted-foreground hover:text-foreground p-1 rounded-md cursor-pointer"
                      aria-label="Close profile menu"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Profile Metadata */}
                  <div className="space-y-2 text-xs">
                    {teacherEmail && (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Mail className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="truncate">{teacherEmail}</span>
                      </div>
                    )}
                    {teacherShortCode && (
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span>Faculty Code:</span>
                        <Badge variant="outline" className="font-mono text-[11px] font-bold">
                          {teacherShortCode}
                        </Badge>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Account ID:</span>
                      <span className="font-mono text-[10px] text-muted-foreground/80">
                        {user?.userId.slice(0, 8)}...
                      </span>
                    </div>
                  </div>

                  {/* Quick Profile Actions */}
                  <div className="border-t pt-2.5 space-y-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setIsProfileOpen(false);
                        navigate('/teacher/profile');
                      }}
                      className="w-full justify-start gap-2 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
                    >
                      <User className="w-3.5 h-3.5 text-primary" />
                      <span>View Profile</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setIsProfileOpen(false);
                        navigate('/change-password');
                      }}
                      className="w-full justify-start gap-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>Change Password</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleLogout}
                      className="w-full justify-start gap-2 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Log out</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Standalone Logout Button */}
            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              className="gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground border-border/80 hover:border-border cursor-pointer"
              aria-label="Log out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Log out</span>
            </Button>
          </div>
        </div>

        {/* Mobile Navigation Strip (viewport < 768px) */}
        <nav
          aria-label="Mobile Teacher Navigation"
          className="md:hidden flex items-center justify-around py-2 border-t border-border/50 gap-1"
        >
          <Link
            to="/teacher"
            aria-current={active === 'dashboard' ? 'page' : undefined}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-1 rounded-xl text-xs font-medium transition-all text-center ${
              active === 'dashboard'
                ? 'bg-primary text-primary-foreground font-semibold border border-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
            <span>Dashboard</span>
          </Link>

          <Link
            to="/teacher/quizzes"
            aria-current={active === 'quizzes' ? 'page' : undefined}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-1 rounded-xl text-xs font-medium transition-all text-center ${
              active === 'quizzes'
                ? 'bg-primary text-primary-foreground font-semibold border border-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <FileQuestion className="w-3.5 h-3.5 shrink-0" />
            <span>Quizzes</span>
          </Link>

          <Link
            to="/teacher/question-bank"
            aria-current={active === 'question-bank' ? 'page' : undefined}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-1 rounded-xl text-xs font-medium transition-all text-center ${
              active === 'question-bank'
                ? 'bg-primary text-primary-foreground font-semibold border border-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>Bank</span>
          </Link>

          <Link
            to="/teacher/reports"
            aria-current={active === 'reports' ? 'page' : undefined}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-1 rounded-xl text-xs font-medium transition-all text-center ${
              active === 'reports'
                ? 'bg-primary text-primary-foreground font-semibold border border-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span>Reports</span>
          </Link>

          <Link
            to="/teacher/timetable"
            aria-current={active === 'timetable' ? 'page' : undefined}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-1 rounded-xl text-xs font-medium transition-all text-center ${
              active === 'timetable'
                ? 'bg-primary text-primary-foreground font-semibold border border-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>Timetable</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
