import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { StudentScorecardModal } from './StudentScorecardModal';
import authReducer from '../../store/authSlice';
import { apiSlice } from '../../api/apiSlice';
import { Role, AttemptStatus, type StudentQuizScoreCard } from '@xconnect/contracts';

const mockScorecard: StudentQuizScoreCard = {
  quizId: 'quiz-1',
  title: 'Data Structures Midterm',
  startsAt: new Date(Date.now() - 3600000).toISOString(),
  durationMinutes: 45,
  attemptStatus: AttemptStatus.SUBMITTED,
  score: 9,
  totalQuestions: 10,
  percentage: 90,
  rank: 2,
  totalParticipants: 35,
  startedAt: new Date(Date.now() - 3600000).toISOString(),
  submittedAt: new Date(Date.now() - 1200000).toISOString(),
};

function renderModal(props: { isOpen: boolean; onClose: () => void; quizId: string }) {
  const store = configureStore({
    reducer: {
      [apiSlice.reducerPath]: apiSlice.reducer,
      auth: authReducer,
    },
    middleware: (gdm) => gdm().concat(apiSlice.middleware) as any,
    preloadedState: {
      auth: {
        status: 'authenticated' as const,
        accessToken: 'mock.student.token',
        accessExpiresAt: new Date(Date.now() + 900000).toISOString(),
        user: {
          userId: 'student-123',
          role: Role.STUDENT,
          mustResetPassword: false,
        },
      },
    },
  });

  return render(
    <Provider store={store}>
      <StudentScorecardModal {...props} />
    </Provider>,
  );
}

describe('StudentScorecardModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/student/quizzes/quiz-1/result')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockScorecard), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.reject(new Error(`Unhandled URL: ${url}`));
    });
  });

  it('renders student score, accuracy percentage, and batch rank', async () => {
    renderModal({ isOpen: true, onClose: vi.fn(), quizId: 'quiz-1' });

    await waitFor(() => {
      expect(screen.getByText('Data Structures Midterm')).toBeInTheDocument();
      expect(screen.getByText(/90% Accuracy/i)).toBeInTheDocument();
    });

    expect(screen.getByText('#2')).toBeInTheDocument();
    expect(screen.getByText(/of 35 students/i)).toBeInTheDocument();
    expect(screen.getByText(/academic integrity/i)).toBeInTheDocument();
  });
});
