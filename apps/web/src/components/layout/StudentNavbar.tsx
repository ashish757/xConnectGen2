import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../store/store';
import { performLogout } from '../../api/sessionManager';
import { Button } from '../ui/button';
import {
  GraduationCap,
  LogOut,
  CalendarCheck,
  Calendar,
  FileQuestion,
} from 'lucide-react';

interface StudentNavbarProps {
  currentTab?: 'quizzes' | 'attendance' | 'timetable';
}

export function StudentNavbar({ currentTab }: StudentNavbarProps) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useSelector((state: RootState) => state.auth.user);

  const handleLogout = async () => {
    await performLogout(dispatch);
    navigate('/login', { replace: true });
  };

  const active =
    currentTab ||
    (location.pathname.startsWith('/student/attendance')
      ? 'attendance'
      : location.pathname.startsWith('/student/timetable')
      ? 'timetable'
      : 'quizzes');

  return (
    <header className="border-b bg-card/75 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-4">
          {/* Logo & Portal Badge */}
          <div className="flex items-center gap-3">
            <Link
              to="/student"
              className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary font-bold shadow-sm hover:opacity-90 transition-opacity"
              aria-label="Student Home"
            >
              <GraduationCap className="w-6 h-6" />
            </Link>
            <div>
              <div className="font-bold text-foreground text-base tracking-tight flex items-center gap-2">
                <span>xConnect</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                  Student Portal
                </span>
              </div>
              <div className="text-[11px] text-muted-foreground hidden sm:block">
                Academic Management & Continuous Evaluation
              </div>
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <nav
            aria-label="Student Navigation"
            className="hidden md:flex items-center gap-1 bg-muted/40 p-1 rounded-2xl border"
          >
            <Link
              to="/student"
              aria-current={active === 'quizzes' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                active === 'quizzes'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
              }`}
            >
              <FileQuestion className="w-4 h-4" />
              <span>Quizzes</span>
            </Link>

            <Link
              to="/student/attendance"
              aria-current={active === 'attendance' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                active === 'attendance'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
              }`}
            >
              <CalendarCheck className="w-4 h-4" />
              <span>Attendance</span>
            </Link>

            <Link
              to="/student/timetable"
              aria-current={active === 'timetable' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                active === 'timetable'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
              }`}
            >
              <Calendar className="w-4 h-4" />
              <span>Timetable</span>
            </Link>
          </nav>

          {/* Right side: User & Logout */}
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-xs font-semibold text-foreground">
                Student
              </span>
              <span className="text-[11px] text-muted-foreground font-mono">
                {user?.userId ? `${user.userId.slice(0, 8)}...` : 'Enrolled'}
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              aria-label="Log out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Log out</span>
            </Button>
          </div>
        </div>

        {/* Mobile Navigation Strip (mobile-first 360px) */}
        <nav
          aria-label="Mobile Student Navigation"
          className="md:hidden flex items-center justify-around py-2 border-t border-border/50 gap-1"
        >
          <Link
            to="/student"
            aria-current={active === 'quizzes' ? 'page' : undefined}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-medium transition-all text-center ${
              active === 'quizzes'
                ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <FileQuestion className="w-3.5 h-3.5 shrink-0" />
            <span>Quizzes</span>
          </Link>

          <Link
            to="/student/attendance"
            aria-current={active === 'attendance' ? 'page' : undefined}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-medium transition-all text-center ${
              active === 'attendance'
                ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Attendance</span>
          </Link>

          <Link
            to="/student/timetable"
            aria-current={active === 'timetable' ? 'page' : undefined}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-medium transition-all text-center ${
              active === 'timetable'
                ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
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
