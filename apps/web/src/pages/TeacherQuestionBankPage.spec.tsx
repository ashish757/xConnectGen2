import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { TeacherQuestionBankPage } from './TeacherQuestionBankPage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { Role } from '@xconnect/contracts';

const mockTeacherId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

const mockSubjects = [
  {
    id: 'sub-1',
    code: 'CS101',
    name: 'Data Structures',
    credits: 4,
    department: 'CSE',
    taughtByMe: true,
  },
  {
    id: 'sub-2',
    code: 'MATH201',
    name: 'Linear Algebra',
    credits: 3,
    department: 'MATH',
    taughtByMe: false,
  },
];

const mockBankQuestions = {
  items: [
    {
      id: 'q-1',
      subjectCode: 'CS101',
      subjectName: 'Data Structures',
      unit: 2,
      authorTeacherId: mockTeacherId,
      authorName: 'Prof. Alan Turing',
      isPrivate: false,
      text: 'What is the time complexity of binary search? Solve $\\log_2(n)$.',
      options: [
        { id: 'opt-1', text: '$O(\\log n)$', isCorrect: true },
        { id: 'opt-2', text: '$O(n)$', isCorrect: false },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'q-2',
      subjectCode: 'MATH201',
      subjectName: 'Linear Algebra',
      unit: 1,
      authorTeacherId: 'other-teacher-id',
      authorName: 'Prof. Carl Gauss',
      isPrivate: false,
      text: 'Find the eigenvalues of matrix $A$.',
      options: [
        { id: 'opt-3', text: '$\\lambda = 1, 2$', isCorrect: true },
        { id: 'opt-4', text: '$\\lambda = 0$', isCorrect: false },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ],
  total: 2,
  page: 1,
  pageSize: 12,
  totalPages: 1,
};

function renderQuestionBankPage() {
  const store = configureStore({
    reducer: {
      [apiSlice.reducerPath]: apiSlice.reducer,
      auth: authReducer,
    } as any,
    middleware: (gdm: any) => gdm().concat(apiSlice.middleware) as any,
    preloadedState: {
      auth: {
        status: 'authenticated',
        accessToken: 'mock.token',
        accessExpiresAt: new Date(Date.now() + 900000).toISOString(),
        user: {
          userId: mockTeacherId,
          role: Role.TEACHER,
          mustResetPassword: false,
        },
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/teacher/question-bank']}>
        <Routes>
          <Route
            path="/teacher/question-bank"
            element={<TeacherQuestionBankPage />}
          />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('TeacherQuestionBankPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : (input as Request).url;

        if (url.includes('/question-bank/subjects')) {
          return Promise.resolve(
            new Response(JSON.stringify(mockSubjects), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }

        if (url.includes('/question-bank')) {
          return Promise.resolve(
            new Response(JSON.stringify(mockBankQuestions), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }

        if (url.includes('/teachers/me') || url.includes('/profile')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                id: mockTeacherId,
                name: 'Prof. Alan Turing',
                email: 'turing@xconnect.edu',
                department: 'CSE',
              }),
              {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              },
            ),
          );
        }

        return Promise.resolve(
          new Response(JSON.stringify({}), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      },
    );
  });

  it('renders Question Bank header, subject options, and question cards with math', async () => {
    renderQuestionBankPage();

    expect(
      screen.getByRole('heading', { name: /question bank/i }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByText(/what is the time complexity of binary search/i),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/find the eigenvalues of matrix/i),
      ).toBeInTheDocument();
    });

    // Check author badges & subject
    expect(screen.getAllByText('Prof. Alan Turing').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Prof. Carl Gauss')).toBeInTheDocument();
    expect(screen.getByText('CS101')).toBeInTheDocument();
    expect(screen.getByText('MATH201')).toBeInTheDocument();
  });

  it('shows edit and delete buttons for own questions, and read-only for shared questions', async () => {
    renderQuestionBankPage();

    await waitFor(() => {
      expect(
        screen.getByText(/what is the time complexity of binary search/i),
      ).toBeInTheDocument();
    });

    // Own question has edit and delete buttons
    expect(screen.getByTitle('Edit Question')).toBeInTheDocument();
    expect(screen.getByTitle('Delete Question')).toBeInTheDocument();

    // Other question has Read-only label
    expect(screen.getByText('Read-only')).toBeInTheDocument();
  });

  it('opens create question modal with math palette when clicking Add Question', async () => {
    const user = userEvent.setup();
    renderQuestionBankPage();

    await waitFor(() => {
      expect(
        screen.getByText(/what is the time complexity of binary search/i),
      ).toBeInTheDocument();
    });

    const addBtn = screen.getByRole('button', { name: /^add question$/i });
    await user.click(addBtn);

    // Check if modal was mounted
    await waitFor(() => {
      expect(screen.getByText(/add question to bank/i)).toBeInTheDocument();
    });

    // Check that math toolbar structure tab and visual editor are present
    const structureTab = screen.getByRole('button', { name: /structure/i });
    expect(structureTab).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /visual editor/i })).toBeInTheDocument();

    // Expand the structure symbols palette by clicking Structure tab
    await user.click(structureTab);

    // Click sqrt symbol button
    const sqrtBtn = screen.getByRole('button', { name: '√x' });
    expect(sqrtBtn).toBeInTheDocument();
    await user.click(sqrtBtn);

    // Textarea should now contain $\sqrt{x}$
    const textarea = screen.getByPlaceholderText(/type your question statement/i) as HTMLTextAreaElement;
    expect(textarea.value).toContain('$\\sqrt{x}$');
  });

  it('filters questions by clicking unit buttons', async () => {
    const user = userEvent.setup();
    renderQuestionBankPage();

    await waitFor(() => {
      expect(
        screen.getByText(/what is the time complexity of binary search/i),
      ).toBeInTheDocument();
    });

    // Find Unit 2 button in filter bar
    const unit2Btn = screen.getByRole('button', { name: 'Unit 2' });
    expect(unit2Btn).toBeInTheDocument();
    await user.click(unit2Btn);

    // Button should show active state
    await waitFor(() => {
      expect(unit2Btn.className).toContain('bg-primary');
    });
  });
});
