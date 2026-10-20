import * as React from 'react';
import { useCancelQuizMutation } from '../../api/apiSlice';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Alert, AlertDescription } from '../ui/alert';
import { X, AlertTriangle, Loader2 } from 'lucide-react';

interface QuizCancelModalProps {
  isOpen: boolean;
  onClose: () => void;
  quizId: string;
  quizTitle: string;
}

export function QuizCancelModal({
  isOpen,
  onClose,
  quizId,
  quizTitle,
}: QuizCancelModalProps) {
  const [reason, setReason] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [cancelQuiz, { isLoading }] = useCancelQuizMutation();

  React.useEffect(() => {
    if (isOpen) {
      setReason('');
      setErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    try {
      await cancelQuiz({
        id: quizId,
        reason: reason.trim() || undefined,
      }).unwrap();
      onClose();
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        'Failed to cancel quiz. Live or closed quizzes may have restrictions.';
      setErrorMsg(msg);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-card border rounded-2xl shadow-2xl p-6 space-y-5">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-full bg-destructive/10 text-destructive">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">Cancel Quiz</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Are you sure you want to cancel this quiz?
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1 text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-sm rounded-lg bg-muted/40 p-3 border font-medium text-foreground">
          &ldquo;{quizTitle}&rdquo;
        </div>

        <p className="text-xs text-muted-foreground">
          Cancelling will immediately prevent students from beginning or continuing this quiz session. This action cannot be undone.
        </p>

        {errorMsg && (
          <Alert variant="destructive" className="py-2.5">
            <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleConfirmCancel} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="cancel-reason" className="text-xs font-medium">
              Cancellation Reason (Optional, max 500 chars)
            </Label>
            <textarea
              id="cancel-reason"
              rows={3}
              placeholder="e.g. Rescheduled due to network outage or laboratory maintenance..."
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs shadow-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <div className="text-right text-[11px] text-muted-foreground">
              {reason.length}/500
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isLoading}
            >
              Keep Quiz
            </Button>
            <Button
              type="submit"
              variant="destructive"
              size="sm"
              disabled={isLoading}
              className="min-w-28"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                  Cancelling...
                </>
              ) : (
                'Cancel Quiz'
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
