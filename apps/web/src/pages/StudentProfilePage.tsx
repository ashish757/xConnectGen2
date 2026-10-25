import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../store/store';
import {
  useGetStudentProfileQuery,
  useGetStudentAttendanceSummaryQuery,
} from '../api/apiSlice';
import { StudentNavbar } from '../components/layout/StudentNavbar';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import {
  GraduationCap,
  Mail,
  KeyRound,
  Calendar,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
  Percent,
  CalendarCheck,
  FileQuestion,
} from 'lucide-react';

export function StudentProfilePage() {
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);

  const {
    data: profile,
    isLoading,
    isError,
    refetch,
  } = useGetStudentProfileQuery();

  const { data: attendanceSummary } = useGetStudentAttendanceSummaryQuery();

  const getInitials = (name: string) => {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const studentName = profile?.name || 'Enrolled Student';
  const initials = getInitials(studentName);
  const admissionNumber = profile?.admissionNumber || 'N/A';
  const batchCode = profile?.batch?.code || 'N/A';
  const batchYear = profile?.batch?.year ? `Class of ${profile.batch.year}` : '';
  const subGroup = profile?.subGroup ? `Group ${profile.subGroup}` : 'Full Batch';

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <StudentNavbar />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 pb-24 md:pb-8">
        {/* Navigation Breadcrumb / Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/student')}
              className="gap-2 border-2 border-border font-bold text-xs cursor-pointer hover:bg-muted"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </Button>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground/90 tracking-tight">
              Student Profile
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              className="gap-1.5 border-2 border-border text-xs font-bold cursor-pointer hover:bg-muted"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="p-16 text-center text-muted-foreground flex flex-col items-center gap-3 border-2 border-border rounded-2xl bg-card">
            <RefreshCw className="w-7 h-7 animate-spin text-primary" />
            <span className="text-base font-bold">Loading student profile...</span>
          </div>
        ) : isError ? (
          <div className="p-12 text-center text-destructive font-semibold text-base border-2 border-destructive/40 rounded-2xl bg-destructive/5">
            Failed to load profile details. Please try refreshing.
          </div>
        ) : (
          <div className="space-y-6">
            {/* Hero Card */}
            <div className="border-2 border-border rounded-2xl bg-card p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div className="flex items-center gap-5">
                <div className="w-20 h-20 rounded-2xl bg-primary/10 border-2 border-primary/30 text-primary flex items-center justify-center font-bold text-2xl shrink-0">
                  {initials}
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-xl sm:text-2xl font-bold text-foreground/90 leading-tight">
                      {studentName}
                    </h2>
                    <Badge
                      variant="outline"
                      className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-2 border-emerald-500/40 text-xs font-bold gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{profile?.status || 'Active Student'}</span>
                    </Badge>
                  </div>
                  <p className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                    <span className="font-mono text-foreground font-bold">{admissionNumber}</span>
                    <span>•</span>
                    <span>Batch {batchCode}</span>
                    {subGroup && (
                      <>
                        <span>•</span>
                        <span className="text-primary font-bold">{subGroup}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/change-password')}
                className="gap-2 border-2 border-border font-bold text-xs shrink-0 cursor-pointer hover:bg-muted"
              >
                <KeyRound className="w-3.5 h-3.5 text-primary" />
                <span>Change Password</span>
              </Button>
            </div>

            {/* Quick Attendance Highlights Card */}
            {attendanceSummary && (
              <div className="border-2 border-border rounded-2xl bg-card p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <Percent className="w-4 h-4 text-primary" />
                    <span>Attendance Standing</span>
                  </h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate('/student/attendance')}
                    className="text-xs font-bold text-primary hover:underline h-7 px-2"
                  >
                    View Comprehensive Records →
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                  <div className="p-4 rounded-xl border-2 border-border bg-muted/30">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Overall Percentage
                    </span>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="text-3xl font-bold text-foreground/90">
                        {Math.round(attendanceSummary.overallPercentage)}%
                      </span>
                      {attendanceSummary.belowMinimum ? (
                        <Badge
                          variant="outline"
                          className="bg-destructive/10 text-destructive border-destructive/40 text-xs font-bold"
                        >
                          Shortage (&lt;75%)
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/40 text-xs font-bold"
                        >
                          Good Standing
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border-2 border-border bg-muted/30">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Minimum Required
                    </span>
                    <div className="text-3xl font-bold text-foreground/90 mt-1">
                      {attendanceSummary.minimumRequired}%
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border-2 border-border bg-muted/30">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Courses Enrolled
                    </span>
                    <div className="text-3xl font-bold text-foreground/90 mt-1">
                      {attendanceSummary.subjects.length}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Two Column Grid for Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Academic Information */}
              <div className="border-2 border-border rounded-2xl bg-card p-6 space-y-4">
                <h3 className="text-base font-bold text-foreground flex items-center gap-2 border-b-2 border-border pb-3">
                  <GraduationCap className="w-5 h-5 text-primary" />
                  <span>Academic Details</span>
                </h3>

                <div className="space-y-3.5 text-sm">
                  <div className="flex items-center justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground font-medium">Admission / Roll No:</span>
                    <span className="font-mono font-bold text-foreground">
                      {admissionNumber}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground font-medium">Batch Code:</span>
                    <span className="font-bold text-foreground">{batchCode}</span>
                  </div>

                  {batchYear && (
                    <div className="flex items-center justify-between py-1 border-b border-border/60">
                      <span className="text-muted-foreground font-medium">Graduation Year:</span>
                      <span className="font-bold text-foreground">{batchYear}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground font-medium">Sub-Group Assignment:</span>
                    <Badge variant="outline" className="font-bold text-xs border-border">
                      {subGroup}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between py-1">
                    <span className="text-muted-foreground font-medium">Enrollment Status:</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 capitalize">
                      {profile?.status?.toLowerCase() || 'Active'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Contact & Account Credentials */}
              <div className="border-2 border-border rounded-2xl bg-card p-6 space-y-4">
                <h3 className="text-base font-bold text-foreground flex items-center gap-2 border-b-2 border-border pb-3">
                  <Mail className="w-5 h-5 text-primary" />
                  <span>Contact & Account</span>
                </h3>

                <div className="space-y-3.5 text-sm">
                  <div className="flex items-center justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground font-medium">College Email:</span>
                    <span className="font-semibold text-foreground truncate max-w-[200px] sm:max-w-[240px]">
                      {profile?.collegeEmail || 'Not provided'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground font-medium">Phone Number:</span>
                    <span className="font-mono font-bold text-foreground">
                      {profile?.phone || 'Not provided'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground font-medium">User System ID:</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {user?.userId}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1">
                    <span className="text-muted-foreground font-medium">Account Role:</span>
                    <Badge variant="outline" className="font-bold text-xs border-border">
                      Student
                    </Badge>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Navigation Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div
                onClick={() => navigate('/student/timetable')}
                className="p-5 rounded-2xl border-2 border-border bg-card hover:border-primary/50 cursor-pointer transition-colors space-y-2"
              >
                <div className="flex items-center gap-2 text-primary font-bold text-base">
                  <Calendar className="w-5 h-5" />
                  <span>Weekly Timetable</span>
                </div>
                <p className="text-xs text-muted-foreground font-medium">
                  Check your scheduled periods, class timings, rooms, and faculty.
                </p>
              </div>

              <div
                onClick={() => navigate('/student/attendance')}
                className="p-5 rounded-2xl border-2 border-border bg-card hover:border-primary/50 cursor-pointer transition-colors space-y-2"
              >
                <div className="flex items-center gap-2 text-primary font-bold text-base">
                  <CalendarCheck className="w-5 h-5" />
                  <span>Attendance Records</span>
                </div>
                <p className="text-xs text-muted-foreground font-medium">
                  Review monthly calendar, subject breakdowns, and simulate attendance bunking.
                </p>
              </div>

              <div
                onClick={() => navigate('/student/quizzes')}
                className="p-5 rounded-2xl border-2 border-border bg-card hover:border-primary/50 cursor-pointer transition-colors space-y-2"
              >
                <div className="flex items-center gap-2 text-primary font-bold text-base">
                  <FileQuestion className="w-5 h-5" />
                  <span>Continuous Quizzes</span>
                </div>
                <p className="text-xs text-muted-foreground font-medium">
                  View scheduled and active quizzes, attempt assessments, and check results.
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
