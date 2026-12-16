import { PaginatedResult } from './admin';
import { ActorContext } from './auth';

// Message Patterns for Question Bank
export const BANK_PATTERNS = {
  CREATE: 'bank.create',
  UPDATE: 'bank.update',
  GET: 'bank.get',
  LIST: 'bank.list',
  DELETE: 'bank.delete',
  COUNTS_BY_SUBJECT: 'bank.counts-by-subject',
  SAMPLE: 'bank.sample',
} as const;

export const BANK_MESSAGES = BANK_PATTERNS;

export enum BankDifficulty {
  EASY = 'EASY',
  MEDIUM = 'MEDIUM',
  HARD = 'HARD',
}

export interface BankOptionInput {
  text: string;
  imageUrl?: string | null;
  isCorrect: boolean;
}

export interface BankOptionResponse {
  id: string;
  position: number;
  text: string;
  imageUrl?: string | null;
  isCorrect: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBankQuestionInput {
  actor: ActorContext;
  text: string;
  imageUrl?: string | null;
  subjectCode: string;
  unit: number;
  difficulty: BankDifficulty;
  isPrivate?: boolean;
  options: BankOptionInput[];
}

export interface UpdateBankQuestionInput {
  actor: ActorContext;
  id: string;
  text?: string;
  imageUrl?: string | null;
  subjectCode?: string;
  unit?: number;
  difficulty?: BankDifficulty;
  isPrivate?: boolean;
  options?: BankOptionInput[];
}

export interface GetBankQuestionQuery {
  actor: ActorContext;
  id: string;
}

export interface ListBankQuestionsQuery {
  actor: ActorContext;
  subjectCode?: string;
  unit?: number;
  units?: number[];
  difficulty?: BankDifficulty;
  search?: string;
  onlyMine?: boolean;
  page?: number;
  pageSize?: number;
}

export interface DeleteBankQuestionInput {
  actor: ActorContext;
  id: string;
}

export interface BankQuestionSummary {
  id: string;
  text: string;
  imageUrl?: string | null;
  subjectCode: string;
  subjectName: string;
  unit: number;
  difficulty: BankDifficulty;
  isPrivate: boolean;
  authorTeacherId: string;
  authorName: string;
  collegeId: string;
  optionsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BankQuestionDetail extends BankQuestionSummary {
  options: BankOptionResponse[];
}

export type PaginatedBankQuestionsResponse = PaginatedResult<BankQuestionDetail>;

export interface BankDifficultyCounts {
  subjectCode: string;
  EASY: number;
  MEDIUM: number;
  HARD: number;
  total: number;
}

export interface SampleBankQuestionsInput {
  actor: ActorContext;
  subjectCode: string;
  easyCount: number;
  mediumCount: number;
  hardCount: number;
  excludeIds?: string[];
}
