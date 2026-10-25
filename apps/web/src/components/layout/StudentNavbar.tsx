import * as React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState, AppDispatch } from '../../store/store';
import { performLogout } from '../../api/sessionManager';
import { useGetStudentProfileQuery } from '../../api/apiSlice';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import {
  GraduationCap,
  LogOut,
  LayoutDashboard,
  LayoutGrid,
  CalendarCheck,
  Calendar,
  FileQuestion,
  CircleHelp,
  KeyRound,
  Mail,
  ChevronDown,
  X,
  User,
  Hash,
  Users,
  Bell,
} from 'lucide-react';

interface StudentNavbarProps {
  currentTab?: 'dashboard' | 'timetable' | 'attendance' | 'quizzes' | 'profile';
  pageTitle?: string;
}

export function StudentNavbar({ currentTab, pageTitle }: StudentNavbarProps) {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useSelector((state: RootState) => state.auth.user);

  const [isProfileOpen, setIsProfileOpen] = React.useState(false);
  const profileMenuRef = React.useRef<HTMLDivElement>(null);

  const { data: profile } = useGetStudentProfileQuery(undefined, {
    skip: !user || user.role !== 'STUDENT',
    refetchOnMountOrArgChange: true,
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
    (location.pathname === '/student' || location.pathname === '/student/dashboard'
      ? 'dashboard'
      : location.pathname.startsWith('/student/timetable')
      ? 'timetable'
      : location.pathname.startsWith('/student/attendance')
      ? 'attendance'
      : location.pathname.startsWith('/student/quizzes')
      ? 'quizzes'
      : location.pathname.startsWith('/student/profile')
      ? 'profile'
      : 'dashboard');

  const studentName = profile?.name || 'Student';
  const admissionNumber = profile?.admissionNumber || '';
  const batchCode = profile?.batch?.code || '';
  const subGroup = profile?.subGroup ? `Group ${profile.subGroup}` : '';
  const studentEmail = profile?.collegeEmail || '';

  // Derive Initials
  const getInitials = (name: string) => {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const initials = getInitials(studentName);

  const formattedDate = React.useMemo(() => {
    return new Date().toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  }, []);

  const defaultTitle =
    active === 'dashboard'
      ? 'Academic Dashboard'
      : active === 'timetable'
      ? "Today's Schedule"
      : active === 'attendance'
      ? 'Attendance'
      : active === 'quizzes'
      ? 'Quizzes'
      : 'Student Profile';

  return (
    <>
      <header className="border-b-2 border-border bg-card/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="h-16 flex items-center justify-between gap-4">
            {/* Mobile Header (viewport < 768px): Icon + Title + Date. NO website name! */}
            <div className="flex md:hidden items-center gap-2.5">
              <div className="w-10 h-10 rounded-full bg-primary/10 border-2 border-primary/20 flex items-center justify-center text-primary shrink-0">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-sm font-bold text-foreground/90 tracking-tight">
                  {pageTitle || defaultTitle}
                </span>
                <span className="text-[11px] font-medium text-muted-foreground">
                  {formattedDate}
                </span>
              </div>
            </div>

            {/* Desktop Brand (viewport >= 768px): xConnect + Student Portal badge */}
            <div className="hidden md:flex items-center gap-3">
              <Link
                to="/student"
                className="w-10 h-10 rounded-xl bg-primary/10 border-2 border-primary/30 flex items-center justify-center text-primary font-bold hover:opacity-90 transition-opacity shrink-0"
                aria-label="Student Dashboard Home"
              >
                <GraduationCap className="w-6 h-6" />
              </Link>
              <div className="flex items-center gap-2">
                <span className="font-bold text-foreground text-lg tracking-tight">
                  xConnect
                </span>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-bold border border-primary/20 tracking-wide">
                  Student Portal
                </span>
              </div>
            </div>

            {/* Desktop Navigation Links */}
            <nav
              aria-label="Student Navigation"
              className="hidden md:flex items-center gap-1 bg-muted/60 p-1 rounded-2xl border-2 border-border"
            >
              <Link
                to="/student"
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
                to="/student/timetable"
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

              <Link
                to="/student/attendance"
                aria-current={active === 'attendance' ? 'page' : undefined}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                  active === 'attendance'
                    ? 'bg-primary text-primary-foreground border border-primary'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                }`}
              >
                <CalendarCheck className="w-4 h-4" />
                <span>Attendance</span>
              </Link>

              <Link
                to="/student/quizzes"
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
            </nav>

            {/* Right Side: Bell (mobile/desktop) + Profile Dropdown + Desktop-only Log out */}
            <div className="flex items-center gap-2 sm:gap-3">
              {/* Notification Bell matching reference */}
              <button
                type="button"
                className="w-9 h-9 rounded-full border-2 border-border bg-muted/30 hover:bg-muted/70 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
              </button>

              {/* Student Profile Popover Button */}
              <div className="relative" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsProfileOpen((prev) => !prev)}
                  className="flex items-center gap-2 p-0.5 sm:px-3 sm:py-1.5 rounded-full sm:rounded-xl border-2 border-border bg-muted/40 hover:bg-muted/80 hover:border-foreground/30 transition-all text-left focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
                  aria-expanded={isProfileOpen}
                  aria-label="Student Profile Menu"
                >
                  <div className="w-9 h-9 rounded-full sm:rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs sm:text-sm border border-primary/30 shrink-0">
                    {initials}
                  </div>
                  <div className="hidden sm:flex flex-col text-left leading-tight">
                    <span className="text-sm font-bold text-foreground truncate max-w-[160px] lg:max-w-[200px]">
                      {studentName}
                    </span>
                    <span className="text-xs text-muted-foreground flex items-center gap-1 font-medium">
                      {admissionNumber || (batchCode ? `Batch ${batchCode}` : 'Enrolled')}
                      {subGroup && (
                        <span className="text-primary font-semibold">({subGroup})</span>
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
                            {studentName}
                          </h4>
                          <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                            {admissionNumber ? (
                              <span className="font-mono font-semibold">{admissionNumber}</span>
                            ) : (
                              <span>Student</span>
                            )}
                            {batchCode && <span>• {batchCode}</span>}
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
                      {studentEmail && (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Mail className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="truncate">{studentEmail}</span>
                        </div>
                      )}
                      {admissionNumber && (
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Hash className="w-3 h-3 text-muted-foreground" />
                            <span>Roll / Admission:</span>
                          </span>
                          <Badge variant="outline" className="font-mono text-[11px] font-bold border-border">
                            {admissionNumber}
                          </Badge>
                        </div>
                      )}
                      {batchCode && (
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Users className="w-3 h-3 text-muted-foreground" />
                            <span>Batch:</span>
                          </span>
                          <span className="font-semibold text-foreground">
                            {batchCode} {subGroup ? `(${subGroup})` : ''}
                          </span>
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
                          navigate('/student/profile');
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

              {/* Standalone Logout Button: HIDDEN ON MOBILE (as logout is in profile menu) */}
              <Button
                variant="outline"
                size="sm"
                onClick={handleLogout}
                className="hidden md:inline-flex gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground border-2 border-border hover:border-foreground/40 cursor-pointer"
                aria-label="Log out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log out</span>
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* Floating Bottom Navigation Bar for Mobile (matching reference image) */}
      <nav
        aria-label="Mobile Student Navigation"
        className="md:hidden fixed bottom-3 left-4 right-4 max-w-sm sm:max-w-md mx-auto z-40 bg-card/95 backdrop-blur-md border-2 border-border rounded-full py-1.5 px-3 flex items-center justify-around"
      >
        <Link
          to="/student"
          aria-current={active === 'dashboard' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-full text-[10px] font-semibold transition-all ${
            active === 'dashboard'
              ? 'text-primary font-bold'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <LayoutGrid className="w-5 h-5 mb-0.5" />
          <span>Dashboard</span>
        </Link>

        <Link
          to="/student/timetable"
          aria-current={active === 'timetable' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-full text-[10px] font-semibold transition-all ${
            active === 'timetable'
              ? 'text-primary font-bold'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Calendar className="w-5 h-5 mb-0.5" />
          <span>Timetable</span>
        </Link>

        <Link
          to="/student/attendance"
          aria-current={active === 'attendance' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-full text-[10px] font-semibold transition-all ${
            active === 'attendance'
              ? 'text-primary font-bold'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <CalendarCheck className="w-5 h-5 mb-0.5" />
          <span>Attendance</span>
        </Link>

        <Link
          to="/student/quizzes"
          aria-current={active === 'quizzes' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-full text-[10px] font-semibold transition-all ${
            active === 'quizzes'
              ? 'text-primary font-bold'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <CircleHelp className="w-5 h-5 mb-0.5" />
          <span>Quizzes</span>
        </Link>
      </nav>
    </>
  );
}
