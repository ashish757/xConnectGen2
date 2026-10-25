import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { AddQuestionsFromBankModal } from './AddQuestionsFromBankModal';
import authReducer from '../../store/authSlice';
import { apiSlice } from '../../api/apiSlice';
import { Role } from '@xconnect/contracts';

const mockSubjects = [
  {
    id: 'sub-1',
    code: 'CS101',
    name: 'Data Structures',
    credits: 4,
    department: 'CSE',
    taughtByMe: true,
  },
];

const mockBankQuestions = {
  items: [
    {
      id: 'q-bank-1',
      subjectCode: 'CS101',
      subjectName: 'Data Structures',
      unit: 1,
      authorTeacherId: 'teacher-1',
      authorName: 'Prof. Turing',
      isPrivate: false,
      text: 'What is a stack? LIFO or FIFO?',
      options: [
        { id: 'opt-1', text: 'LIFO', isCorrect: true },
        { id: 'opt-2', text: 'FIFO', isCorrect: false },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'q-bank-2',
      subjectCode: 'CS101',
      subjectName: 'Data Structures',
      unit: 2,
      authorTeacherId: 'teacher-1',
      authorName: 'Prof. Turing',
      isPrivate: false,
      text: 'What is a queue? LIFO or FIFO?',
      options: [
        { id: 'opt-3', text: 'FIFO', isCorrect: true },
        { id: 'opt-4', text: 'LIFO', isCorrect: false },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ],
  total: 2,
  page: 1,
  pageSize: 20,
  totalPages: 1,
};

function renderAddFromBankModal(props: Partial<Parameters<typeof AddQuestionsFromBankModal>[0]> = {}) {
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
          userId: 'teacher-1',
          role: Role.TEACHER,
          mustResetPassword: false,
        },
      },
    },
  });

  const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    quizId: 'quiz-123',
    quizTitle: 'CS101 Midterm Quiz',
    defaultSubjectCode: 'CS101',
    existingQuestionsCount: 0,
    existingBankQuestionIds: ['q-bank-2'], // q-bank-2 is already in this quiz
    onQuestionsAdded: vi.fn(),
    ...props,
  };

  return {
    ...render(
      <Provider store={store}>
        <AddQuestionsFromBankModal {...defaultProps} />
      </Provider>,
    ),
    props: defaultProps,
  };
}

describe('AddQuestionsFromBankModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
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

      if (url.includes('/questions/from-bank')) {
        return Promise.resolve(
          new Response(JSON.stringify({ addedCount: 1 }), {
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

  it('renders bank questions with checkbox and marks already imported questions as disabled', async () => {
    renderAddFromBankModal();

    await waitFor(() => {
      expect(screen.getByText(/what is a stack\? lifo or fifo\?/i)).toBeInTheDocument();
      expect(screen.getByText(/what is a queue\? lifo or fifo\?/i)).toBeInTheDocument();
    });

    // Check that q-bank-2 has "Already in Quiz" indicator
    expect(screen.getByText(/already in quiz/i)).toBeInTheDocument();
  });

  it('allows selecting available questions and submits via Add Questions button', async () => {
    const user = userEvent.setup();
    const { props } = renderAddFromBankModal();

    await waitFor(() => {
      expect(screen.getByText(/what is a stack\? lifo or fifo\?/i)).toBeInTheDocument();
    });

    // Click question 1 row or checkbox
    const q1Text = screen.getByText(/what is a stack\? lifo or fifo\?/i);
    await user.click(q1Text);

    // The submit button text should reflect 1 selected question
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /add selected \(1\)/i })).toBeInTheDocument();
    });

    // Click submit
    const submitBtn = screen.getByRole('button', { name: /add selected \(1\)/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(props.onQuestionsAdded).toHaveBeenCalled();
      expect(props.onClose).toHaveBeenCalled();
    });
  });
});
