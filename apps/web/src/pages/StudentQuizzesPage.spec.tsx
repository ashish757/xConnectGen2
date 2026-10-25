import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { StudentQuizzesPage } from './StudentQuizzesPage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { Role, QuizStatus } from '@xconnect/contracts';

const mockStudentQuizzes = [
  {
    id: 'quiz-live-1',
    title: 'Operating Systems Live Test',
    batchCode: 'CS-2024-A',
    batchYear: 2024,
    subGroup: null,
    startsAt: new Date(Date.now() - 60000).toISOString(),
    durationMinutes: 45,
    status: QuizStatus.PUBLISHED,
    derivedState: 'LIVE',
    questionCount: 5,
    attemptStatus: 'NOT_STARTED',
    score: null,
    totalQuestions: null,
    startedAt: null,
    submittedAt: null,
  },
  {
    id: 'quiz-upcoming-2',
    title: 'Computer Networks Upcoming Test',
    batchCode: 'CS-2024-A',
    batchYear: 2024,
    subGroup: null,
    startsAt: new Date(Date.now() + 3600000).toISOString(),
    durationMinutes: 60,
    status: QuizStatus.PUBLISHED,
    derivedState: 'SCHEDULED',
    questionCount: 10,
    attemptStatus: 'NOT_STARTED',
    score: null,
    totalQuestions: null,
    startedAt: null,
    submittedAt: null,
  },
];

function renderStudentQuizzes(initialState?: any) {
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
          userId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
          role: Role.STUDENT,
          mustResetPassword: false,
        },
        ...initialState,
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/student/quizzes']}>
        <Routes>
          <Route path="/student/quizzes" element={<StudentQuizzesPage />} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('StudentQuizzesPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/student/quizzes/quiz-live-1/start')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: 'quiz-live-1',
              title: 'Operating Systems Live Test',
              batchCode: 'CS-2024-A',
              batchYear: 2024,
              startsAt: new Date(Date.now() - 60000).toISOString(),
              durationMinutes: 45,
              derivedState: 'LIVE',
              questions: [
                {
                  id: 'q1',
                  position: 1,
                  text: 'What is a process?',
                  options: [
                    { id: 'o1', position: 1, text: 'A program in execution' },
                    { id: 'o2', position: 2, text: 'A hardware device' },
                  ],
                },
              ],
              attempt: {
                id: 'attempt-1',
                startedAt: new Date().toISOString(),
                status: 'IN_PROGRESS',
              },
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
      }
      if (url.includes('/student/quizzes/quiz-live-1')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: 'quiz-live-1',
              title: 'Operating Systems Live Test',
              batchCode: 'CS-2024-A',
              batchYear: 2024,
              startsAt: new Date(Date.now() - 60000).toISOString(),
              durationMinutes: 45,
              derivedState: 'LIVE',
              questions: [
                {
                  id: 'q1',
                  position: 1,
                  text: 'What is a process?',
                  options: [
                    { id: 'o1', position: 1, text: 'A program in execution' },
                    { id: 'o2', position: 2, text: 'A hardware device' },
                  ],
                },
              ],
              attempt: {
                id: 'attempt-1',
                startedAt: new Date().toISOString(),
                status: 'IN_PROGRESS',
              },
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
      }
      if (url.includes('/student/quizzes')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockStudentQuizzes), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });
  });

  it('renders academic quizzes page header, stats and live/upcoming tests', async () => {
    renderStudentQuizzes();

    expect(screen.getByText(/Student Portal/i)).toBeInTheDocument();
    expect(screen.getByText(/Academic Quizzes/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Operating Systems Live Test')).toBeInTheDocument();
      expect(
        screen.getByText('Computer Networks Upcoming Test'),
      ).toBeInTheDocument();
    });

    expect(screen.getAllByText(/Live/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Upcoming/i).length).toBeGreaterThan(0);
    expect(
      screen.getByRole('button', { name: /(start|take) test now/i }),
    ).toBeInTheDocument();
  });

  it('opens taking view when Start Test Now is clicked', async () => {
    const user = userEvent.setup();
    renderStudentQuizzes();

    await waitFor(() => {
      expect(screen.getByText('Operating Systems Live Test')).toBeInTheDocument();
    });

    const startBtn = screen.getByRole('button', { name: /(start|take) test now/i });
    await user.click(startBtn);

    await waitFor(() => {
      expect(screen.getByText('What is a process?')).toBeInTheDocument();
      expect(
        screen.getByText('A program in execution'),
      ).toBeInTheDocument();
    });
  });
});
