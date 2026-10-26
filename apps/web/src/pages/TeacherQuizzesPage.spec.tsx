import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { TeacherQuizzesPage } from './TeacherQuizzesPage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { Role, QuizStatus } from '@xconnect/contracts';

const mockQuizzes = {
  items: [
    {
      id: 'quiz-1',
      title: 'Database Systems Midterm',
      ownerTeacherId: 'teacher-123',
      batchId: 'batch-1',
      batchCode: 'CS-2024-A',
      batchYear: 2024,
      subGroup: null,
      startsAt: new Date(Date.now() + 3600000).toISOString(),
      durationMinutes: 60,
      status: QuizStatus.DRAFT,
      derivedState: null,
      questionCount: 5,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'quiz-2',
      title: 'Operating Systems Live Quiz',
      ownerTeacherId: 'teacher-123',
      batchId: 'batch-1',
      batchCode: 'CS-2024-A',
      batchYear: 2024,
      subGroup: null,
      startsAt: new Date(Date.now() - 60000).toISOString(),
      durationMinutes: 45,
      status: QuizStatus.PUBLISHED,
      derivedState: 'LIVE',
      questionCount: 10,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ],
  total: 2,
  page: 1,
  pageSize: 100,
  totalPages: 1,
};

function renderTeacherQuizzes(initialState?: any, initialEntry = '/teacher/quizzes') {
  const store = configureStore({
    reducer: {
      [apiSlice.reducerPath]: apiSlice.reducer,
      auth: authReducer,
    },
    middleware: (gdm) => gdm().concat(apiSlice.middleware),
    preloadedState: {
      auth: {
        status: 'authenticated',
        accessToken: 'mock.token',
        accessExpiresAt: new Date(Date.now() + 900000).toISOString(),
        user: {
          userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          role: Role.TEACHER,
          mustResetPassword: false,
        },
        ...initialState,
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/teacher/quizzes" element={<TeacherQuizzesPage />} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('TeacherQuizzesPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/question-bank/subjects')) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/question-bank')) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: [], total: 0, page: 1, pageSize: 12 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/quizzes')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockQuizzes), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/catalog/batches')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  id: 'batch-1',
                  code: 'CS-2024-A',
                  year: 2024,
                  batchGroup: 'A',
                  department: { code: 'CSE', name: 'Computer Science' },
                },
              ],
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
      }
      if (url.includes('/teacher/lectures') || url.includes('/teacher/profile')) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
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

  it('renders quizzes list without KPI summary cards', async () => {
    renderTeacherQuizzes();

    expect(screen.getByText(/Quiz Authoring & Sessions/i)).toBeInTheDocument();
    // Verify KPI summary cards are removed
    expect(screen.queryByText(/Live Right Now/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Total Managed/i)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Database Systems Midterm')).toBeInTheDocument();
      expect(screen.getByText('Operating Systems Live Quiz')).toBeInTheDocument();
    });

    expect(screen.getAllByText(/Draft/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Live Now/i)).toBeInTheDocument();
  });

  it('opens the QuizModal when Create New Quiz button is clicked', async () => {
    const user = userEvent.setup();
    renderTeacherQuizzes();

    const createBtn = screen.getByRole('button', { name: /create new quiz/i });
    await user.click(createBtn);

    expect(
      screen.getByRole('heading', { name: /create new quiz draft/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/quiz title/i)).toBeInTheDocument();
  });

  it('filters quizzes when clicking Drafts status tab', async () => {
    const user = userEvent.setup();
    renderTeacherQuizzes();

    await waitFor(() => {
      expect(screen.getByText('Database Systems Midterm')).toBeInTheDocument();
      expect(screen.getByText('Operating Systems Live Quiz')).toBeInTheDocument();
    });

    const draftsTab = screen.getByRole('button', { name: /^drafts$/i });
    await user.click(draftsTab);

    expect(screen.getByText('Database Systems Midterm')).toBeInTheDocument();
    expect(screen.queryByText('Operating Systems Live Quiz')).not.toBeInTheDocument();
  });

  it('opens questions modal when Questions button is clicked', async () => {
    const user = userEvent.setup();
    renderTeacherQuizzes();

    await waitFor(() => {
      expect(screen.getByText('Database Systems Midterm')).toBeInTheDocument();
    });

    const questionsButtons = screen.getAllByRole('button', { name: /^questions$/i });
    await user.click(questionsButtons[0]);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /quiz questions/i }),
      ).toBeInTheDocument();
    });
  });

  it('switches between Quiz Sessions and Question Bank sub-tabs', async () => {
    const user = userEvent.setup();
    renderTeacherQuizzes();

    // Default tab is Quiz Sessions
    expect(screen.getByText(/Quiz Authoring & Sessions/i)).toBeInTheDocument();

    // Click Question Bank primary sub-tab
    const qbTab = screen.getByTestId('tab-question-bank');
    await user.click(qbTab);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /^question bank$/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByPlaceholderText(/search question statements or formulas/i)).toBeInTheDocument();

    // Click Quiz Sessions sub-tab to switch back
    const quizzesTab = screen.getByTestId('tab-quizzes');
    await user.click(quizzesTab);

    expect(screen.getByText(/Quiz Authoring & Sessions/i)).toBeInTheDocument();
  });

  it('renders Question Bank sub-section directly when ?tab=bank query param is present', async () => {
    renderTeacherQuizzes(undefined, '/teacher/quizzes?tab=bank');

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /^question bank$/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByPlaceholderText(/search question statements or formulas/i)).toBeInTheDocument();
  });
});
