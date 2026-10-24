import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../store/store';
import { useGetTeacherProfileQuery } from '../api/apiSlice';
import { TeacherNavbar } from '../components/layout/TeacherNavbar';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import {
  GraduationCap,
  Mail,
  Building,
  KeyRound,
  Calendar,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
  Phone,
  Shield,
  Hash,
} from 'lucide-react';

export function TeacherProfilePage() {
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);
  const { data: profile, isLoading, isError, refetch } = useGetTeacherProfileQuery();

  const getInitials = (name: string) => {
    const parts = name.replace(/^Dr\.?\s+/i, '').replace(/^Prof\.?\s+/i, '').trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const teacherName = profile?.name || 'Faculty Member';
  const initials = getInitials(teacherName);
  const departmentName = profile?.department?.name || 'Computer Science & Engineering';
  const departmentCode = profile?.department?.code || 'CSE';

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <TeacherNavbar />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Navigation Breadcrumb / Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/teacher')}
              className="gap-2 border-border/80 font-semibold text-xs cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </Button>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Faculty Profile</h1>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              className="gap-1.5 border-border/80 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="p-16 text-center text-muted-foreground flex flex-col items-center gap-3 border rounded-2xl bg-card">
            <RefreshCw className="w-7 h-7 animate-spin text-primary" />
            <span className="text-sm font-semibold">Loading profile information...</span>
          </div>
        ) : isError ? (
          <div className="p-12 text-center text-rose-500 text-sm border rounded-2xl bg-card">
            Failed to load profile details.
          </div>
        ) : (
          <div className="space-y-6">
            {/* Hero Card */}
            <div className="border-2 border-border/80 rounded-2xl bg-card p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div className="flex items-center gap-5">
                <div className="w-20 h-20 rounded-2xl bg-primary/10 border-2 border-primary/20 text-primary flex items-center justify-center font-bold text-2xl shrink-0">
                  {initials}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-xl sm:text-2xl font-bold text-foreground leading-tight">
                      {teacherName}
                    </h2>
                    <Badge variant="outline" className="bg-emerald-500/10 text-emerald-500 border-emerald-500/30 text-xs font-bold gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Active Faculty</span>
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground font-medium flex items-center gap-2">
                    <Building className="w-4 h-4 text-primary" />
                    <span>{departmentName} ({departmentCode})</span>
                  </p>
                  {profile?.shortCode && (
                    <p className="text-xs text-muted-foreground font-mono">
                      Faculty Code: <span className="font-bold text-foreground">{profile.shortCode}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap sm:flex-col gap-2 w-full sm:w-auto">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/teacher/timetable')}
                  className="gap-2 border-border/80 font-semibold text-xs cursor-pointer justify-start"
                >
                  <Calendar className="w-4 h-4 text-primary" />
                  <span>View Timetable</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/change-password')}
                  className="gap-2 border-border/80 font-semibold text-xs cursor-pointer justify-start"
                >
                  <KeyRound className="w-4 h-4 text-muted-foreground" />
                  <span>Change Password</span>
                </Button>
              </div>
            </div>

            {/* Information Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Academic & Department Details */}
              <div className="border-2 border-border/80 rounded-2xl bg-card p-6 space-y-4">
                <div className="border-b border-border/80 pb-3 flex items-center gap-2 font-bold text-base text-foreground">
                  <GraduationCap className="w-5 h-5 text-primary" />
                  <span>Academic Details</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium">Department</span>
                    <p className="font-semibold text-foreground">{departmentName}</p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium">Department Code</span>
                    <p className="font-semibold text-foreground font-mono">{departmentCode}</p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium">Faculty Short Code</span>
                    <p className="font-semibold text-foreground font-mono">
                      {profile?.shortCode || '—'}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium">Employee ID</span>
                    <p className="font-semibold text-foreground font-mono">
                      {profile?.employeeId || '—'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Contact & Account Security */}
              <div className="border-2 border-border/80 rounded-2xl bg-card p-6 space-y-4">
                <div className="border-b border-border/80 pb-3 flex items-center gap-2 font-bold text-base text-foreground">
                  <Shield className="w-5 h-5 text-primary" />
                  <span>Contact & Account</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                      <Mail className="w-3 h-3 text-muted-foreground" />
                      <span>Official Email</span>
                    </span>
                    <p className="font-semibold text-foreground truncate">
                      {profile?.email || '—'}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                      <Phone className="w-3 h-3 text-muted-foreground" />
                      <span>Phone Number</span>
                    </span>
                    <p className="font-semibold text-foreground">
                      {profile?.phone || '—'}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                      <Hash className="w-3 h-3 text-muted-foreground" />
                      <span>Account ID</span>
                    </span>
                    <p className="font-mono text-xs text-foreground/80 truncate">
                      {profile?.id || user?.userId || '—'}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium">Role</span>
                    <Badge variant="outline" className="font-semibold text-xs">
                      {user?.role || 'TEACHER'}
                    </Badge>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
