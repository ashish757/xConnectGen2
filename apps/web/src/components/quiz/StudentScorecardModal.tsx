import { useGetStudentQuizResultQuery } from '../../api/apiSlice';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import {
  X,
  Award,
  Clock,
  Trophy,
  Loader2,
  AlertCircle,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';

interface StudentScorecardModalProps {
  isOpen: boolean;
  onClose: () => void;
  quizId: string;
}

export function StudentScorecardModal({
  isOpen,
  onClose,
  quizId,
}: StudentScorecardModalProps) {
  const { data: scorecard, isLoading, error } = useGetStudentQuizResultQuery(quizId, {
    skip: !isOpen || !quizId,
  });

  if (!isOpen) return null;

  const isVoided = Boolean(
    scorecard &&
      (scorecard.voidReason ||
        (scorecard.voidMessage && scorecard.voidMessage.length > 0) ||
        (scorecard.countedScore === 0 && (scorecard.rawScore ?? scorecard.score) > 0))
  );

  const voidMessage =
    scorecard?.voidMessage ||
    (isVoided ? 'Not counted: marked absent for this lecture' : null);

  const isProvisional = Boolean(
    scorecard && (scorecard.isProvisional || scorecard.provisionalNote)
  );

  const provisionalNote =
    scorecard?.provisionalNote ||
    (isProvisional ? 'Results are provisional until attendance is finalised' : null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-card border rounded-3xl shadow-2xl overflow-hidden p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center text-primary font-bold">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Performance Scorecard
              </h2>
              <p className="text-xs text-muted-foreground">
                Official Continuous Evaluation
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground"
            aria-label="Close scorecard"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isLoading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
            <span className="text-xs">Fetching scorecard...</span>
          </div>
        ) : error || !scorecard ? (
          <div className="py-8 text-center space-y-2">
            <AlertCircle className="w-8 h-8 text-destructive mx-auto" />
            <p className="text-xs text-muted-foreground">
              Unable to load scorecard. Please try again later.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Title & Badge */}
            <div className="text-center space-y-1">
              <h3 className="text-lg font-bold text-foreground">
                {scorecard.title}
              </h3>
              <div className="flex items-center justify-center gap-2">
                <Badge variant="outline" className="text-xs font-medium">
                  {scorecard.attemptStatus === 'SUBMITTED' ? 'Submitted' : 'Timed Out'}
                </Badge>
                {isVoided && (
                  <Badge variant="destructive" className="text-xs font-semibold">
                    Voided
                  </Badge>
                )}
                {isProvisional && (
                  <Badge variant="secondary" className="text-xs font-medium text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20">
                    Provisional
                  </Badge>
                )}
              </div>
            </div>

            {/* Voided Alert Message */}
            {isVoided && (
              <div
                role="alert"
                aria-label="Attendance void notice"
                className="p-3.5 bg-destructive/10 border border-destructive/20 rounded-2xl flex items-start gap-3 text-destructive"
              >
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-destructive" />
                <div className="space-y-0.5 text-left">
                  <div className="text-xs font-bold">Attendance Notice</div>
                  <div className="text-xs text-destructive/90 font-medium">
                    {voidMessage}
                  </div>
                </div>
              </div>
            )}

            {/* Provisional Note */}
            {isProvisional && !isVoided && (
              <div
                role="note"
                aria-label="Provisional result note"
                className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-2xl flex items-start gap-2.5 text-amber-700 dark:text-amber-400 text-xs text-left"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <div>
                  <span className="font-semibold">Provisional: </span>
                  <span>{provisionalNote}</span>
                </div>
              </div>
            )}

            {/* Score Ring / Hero Metric */}
            <div
              className={`border rounded-2xl p-6 text-center space-y-2 ${
                isVoided
                  ? 'bg-destructive/5 border-destructive/20'
                  : 'bg-gradient-to-b from-primary/15 via-primary/5 to-transparent'
              }`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Counted Score
              </div>
              <div className="text-4xl sm:text-5xl font-extrabold text-foreground tracking-tight">
                {scorecard.countedScore !== undefined && scorecard.countedScore !== null
                  ? scorecard.countedScore
                  : isVoided
                  ? 0
                  : scorecard.score}{' '}
                <span className="text-xl sm:text-2xl font-normal text-muted-foreground">
                  / {scorecard.totalQuestions}
                </span>
              </div>

              {isVoided ? (
                <div className="space-y-0.5 pt-1">
                  <div className="text-xs font-semibold text-destructive">
                    Raw Score: {scorecard.rawScore ?? scorecard.score} / {scorecard.totalQuestions}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Zero counted score due to lecture absence
                  </div>
                </div>
              ) : (
                <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                  {scorecard.percentage}% Accuracy
                </div>
              )}
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-muted/20 border rounded-xl space-y-1 text-center">
                <div className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
                  <Trophy className="w-3.5 h-3.5 text-amber-500" />
                  <span>Batch Rank</span>
                </div>
                <div className="text-lg font-bold text-foreground">
                  #{scorecard.rank}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  of {scorecard.totalParticipants} students
                </div>
              </div>

              <div className="p-3 bg-muted/20 border rounded-xl space-y-1 text-center">
                <div className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
                  <Clock className="w-3.5 h-3.5 text-sky-500" />
                  <span>Completed At</span>
                </div>
                <div className="text-xs font-semibold text-foreground pt-1">
                  {scorecard.submittedAt
                    ? new Date(scorecard.submittedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '—'}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {scorecard.submittedAt
                    ? new Date(scorecard.submittedAt).toLocaleDateString()
                    : 'Auto-finalized'}
                </div>
              </div>
            </div>

            {/* Integrity Notice */}
            <div className="p-3 bg-muted/40 rounded-xl flex items-start gap-2.5 text-xs text-muted-foreground text-left">
              <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <span>
                To preserve academic integrity and prevent answer dissemination, correct keys are not published to student accounts.
              </span>
            </div>

            <Button onClick={onClose} className="w-full text-xs">
              Close Scorecard
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
