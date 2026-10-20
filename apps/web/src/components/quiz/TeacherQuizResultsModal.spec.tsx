import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { TeacherQuizResultsModal } from './TeacherQuizResultsModal';
import authReducer from '../../store/authSlice';
import { apiSlice } from '../../api/apiSlice';
import { Role, QuizStatus, type TeacherQuizResults } from '@xconnect/contracts';

const mockResults: TeacherQuizResults = {
  quiz: {
    id: 'quiz-1',
    title: 'Computer Networks Test',
    ownerTeacherId: 'teacher-123',
    batchId: 'batch-1',
    batchCode: 'CS-2024-A',
    batchYear: 2024,
    subGroup: null,
    startsAt: new Date(Date.now() - 7200000).toISOString(),
    durationMinutes: 60,
    status: QuizStatus.PUBLISHED,
    derivedState: 'CLOSED',
    questionCount: 2,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  summary: {
    totalEnrolled: 40,
    totalAttempts: 38,
    totalSubmitted: 38,
    averageScore: 1.8,
    highestScore: 2,
    lowestScore: 1,
  },
  questions: [
    {
      questionId: 'q1',
      position: 1,
      text: 'What protocol operates at Layer 4?',
      correctOptionId: 'opt-1',
      options: [
        { id: 'opt-1', position: 1, text: 'TCP', isCorrect: true, selectionCount: 30 },
        { id: 'opt-2', position: 2, text: 'IP', isCorrect: false, selectionCount: 8 },
      ],
      totalAnswered: 38,
      correctCount: 30,
      accuracyPercentage: 79,
    },
    {
      questionId: 'q2',
      position: 2,
      text: 'What is the default port for HTTP?',
      correctOptionId: 'opt-3',
      options: [
        { id: 'opt-3', position: 1, text: '80', isCorrect: true, selectionCount: 38 },
        { id: 'opt-4', position: 2, text: '443', isCorrect: false, selectionCount: 0 },
      ],
      totalAnswered: 38,
      correctCount: 38,
      accuracyPercentage: 100,
    },
  ],
  attempts: [
    {
      attemptId: 'att-1',
      studentId: 'student-1',
      admissionNumber: 'ADM-001',
      studentName: 'Alice Smith',
      collegeEmail: 'alice@college.edu',
      subGroup: null,
      status: 'SUBMITTED' as any,
      score: 2,
      totalQuestions: 2,
      percentage: 100,
      startedAt: new Date(Date.now() - 7200000).toISOString(),
      submittedAt: new Date(Date.now() - 5400000).toISOString(),
    },
    {
      studentId: 'student-2',
      admissionNumber: 'ADM-002',
      studentName: 'Bob Jones',
      collegeEmail: 'bob@college.edu',
      subGroup: null,
      status: 'NOT_ATTEMPTED',
      score: null,
      totalQuestions: 2,
      percentage: null,
      startedAt: null,
      submittedAt: null,
    },
  ],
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
        accessToken: 'mock.teacher.token',
        accessExpiresAt: new Date(Date.now() + 900000).toISOString(),
        user: {
          userId: 'teacher-123',
          role: Role.TEACHER,
          mustResetPassword: false,
        },
      },
    },
  });

  return {
    store,
    ...render(
      <Provider store={store}>
        <TeacherQuizResultsModal {...props} />
      </Provider>,
    ),
  };
}

describe('TeacherQuizResultsModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/questions/q1/key')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              quizId: 'quiz-1',
              questionId: 'q1',
              oldOptionId: 'opt-1',
              newOptionId: 'opt-2',
              attemptsUpdated: 38,
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
      }
      if (url.includes('/results')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockResults), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.reject(new Error(`Unhandled URL: ${url}`));
    });
  });

  it('renders summary statistics and question accuracy breakdown', async () => {
    renderModal({ isOpen: true, onClose: vi.fn(), quizId: 'quiz-1' });

    await waitFor(() => {
      expect(screen.getByText('Computer Networks Test')).toBeInTheDocument();
      expect(screen.getByText('CS-2024-A')).toBeInTheDocument();
    });

    expect(screen.getByText(/38 \/ 40/)).toBeInTheDocument();
    expect(screen.getByText(/What protocol operates at Layer 4\?/)).toBeInTheDocument();
    expect(screen.getByText(/30 \/ 38 correct/)).toBeInTheDocument();
  });

  it('switches to student submissions tab and renders student records', async () => {
    const user = userEvent.setup();
    renderModal({ isOpen: true, onClose: vi.fn(), quizId: 'quiz-1' });

    await waitFor(() => {
      expect(screen.getByText('Computer Networks Test')).toBeInTheDocument();
    });

    const studentsTab = screen.getByRole('button', { name: /student submissions/i });
    await user.click(studentsTab);

    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    expect(screen.getByText('ADM-001')).toBeInTheDocument();
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
    expect(screen.getByText('Not Attempted')).toBeInTheDocument();
  });

  it('opens key correction dialog and applies new answer key', async () => {
    const user = userEvent.setup();
    renderModal({ isOpen: true, onClose: vi.fn(), quizId: 'quiz-1' });

    await waitFor(() => {
      expect(screen.getByText(/What protocol operates at Layer 4\?/)).toBeInTheDocument();
    });

    const changeKeyButtons = screen.getAllByRole('button', { name: /change key/i });
    await user.click(changeKeyButtons[0]);

    expect(screen.getByText('Change Correct Answer Key')).toBeInTheDocument();
    expect(screen.getByText('Select New Correct Option:')).toBeInTheDocument();

    const applyBtn = screen.getByRole('button', { name: /apply & recalculate scores/i });
    await user.click(applyBtn);

    await waitFor(() => {
      expect(screen.getByText(/Answer key successfully updated!/i)).toBeInTheDocument();
    });
  });
});
