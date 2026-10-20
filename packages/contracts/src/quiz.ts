import { PaginatedResult, SubGroup } from './admin';
import { ActorContext } from './auth';

// Message Patterns
export const QUIZ_PATTERNS = {
  CREATE_DRAFT: 'quiz.create-draft',
  UPDATE: 'quiz.update',
  GET: 'quiz.get',
  LIST: 'quiz.list',
  DELETE: 'quiz.delete',
  QUESTIONS: {
    REPLACE: 'quiz.questions.replace',
  },
  PUBLISH: 'quiz.publish',
  CANCEL: 'quiz.cancel',
} as const;

export const QUIZ_MESSAGES = QUIZ_PATTERNS;

// Shared Enums & Types
export enum QuizStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  CANCELLED = 'CANCELLED',
}

export type QuizDerivedState = 'SCHEDULED' | 'LIVE' | 'CLOSED';

export enum QuizDerivedStateEnum {
  SCHEDULED = 'SCHEDULED',
  LIVE = 'LIVE',
  CLOSED = 'CLOSED',
}

// Payload Interfaces (Plain interfaces carrying actor)
export interface CreateQuizDraftInput {
  actor: ActorContext;
  title: string;
  batchId: string;
  subGroup?: SubGroup | null;
  startsAt: string;
  durationMinutes: number;
}

export interface UpdateQuizInput {
  actor: ActorContext;
  id: string;
  title?: string;
  batchId?: string;
  subGroup?: SubGroup | null;
  startsAt?: string;
  durationMinutes?: number;
}

export interface GetQuizQuery {
  actor: ActorContext;
  id: string;
}

export interface ListQuizzesQuery {
  actor: ActorContext;
  status?: QuizStatus;
  derivedState?: QuizDerivedState;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface DeleteQuizInput {
  actor: ActorContext;
  id: string;
}

export interface ReplaceOptionInput {
  text: string;
  isCorrect: boolean;
}

export interface ReplaceQuestionInput {
  text: string;
  options: ReplaceOptionInput[];
}

export interface ReplaceQuizQuestionsInput {
  actor: ActorContext;
  quizId: string;
  questions: ReplaceQuestionInput[];
}

export interface PublishQuizInput {
  actor: ActorContext;
  id: string;
}

export interface CancelQuizInput {
  actor: ActorContext;
  id: string;
  reason?: string;
}

// Response Shapes
export interface QuizSummary {
  id: string;
  title: string;
  ownerTeacherId: string;
  batchId: string;
  batchCode: string;
  batchYear: number;
  subGroup?: SubGroup | null;
  startsAt: string;
  durationMinutes: number;
  status: QuizStatus;
  derivedState?: QuizDerivedState | null;
  publishedAt?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  questionCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface QuizOptionResponse {
  id: string;
  position: number;
  text: string;
  isCorrect: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QuizQuestionResponse {
  id: string;
  position: number;
  text: string;
  options: QuizOptionResponse[];
  createdAt: string;
  updatedAt: string;
}

export interface QuizDetailResponse extends QuizSummary {
  questions: QuizQuestionResponse[];
}

export type PaginatedQuizzesResponse = PaginatedResult<QuizSummary>;
