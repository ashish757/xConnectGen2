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
    ADD_FROM_BANK: 'quiz.questions.add-from-bank',
    ADD_DIRECT: 'quiz.questions.add-direct',
    UPDATE_DIRECT: 'quiz.questions.update-direct',
    REMOVE: 'quiz.questions.remove',
    REORDER: 'quiz.questions.reorder',
  },
  PUBLISH: 'quiz.publish',
  SCHEDULE: 'quiz.schedule',
  UNSCHEDULE: 'quiz.unschedule',
  CANCEL: 'quiz.cancel',
  RESCHEDULE_PAST: 'quiz.reschedule-past',
  TEACHER: {
    CORRECT_KEY: 'quiz.teacher.correct-key',
    GET_RESULTS: 'quiz.teacher.get-results',
    GET_STUDENT_ATTEMPT_VIEW: 'quiz.teacher.get-student-attempt-view',
    UPDATE_NORMALIZATION: 'quiz.teacher.update-normalization',
  },
  STUDENT: {
    LIST: 'quiz.student.list',
    GET: 'quiz.student.get',
    START: 'quiz.student.start',
    SUBMIT: 'quiz.student.submit',
    SAVE_ANSWER: 'quiz.student.save-answer',
    GET_RESULT: 'quiz.student.get-result',
  },
  ATTENDANCE_CHANGED: 'quiz.attendance.changed',
} as const;

export const QUIZ_MESSAGES = QUIZ_PATTERNS;

// Shared Enums & Types
export enum QuizStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  CANCELLED = 'CANCELLED',
}

export enum AttendanceRule {
  NONE = 'NONE',
  ENFORCED = 'ENFORCED',
}

export enum QuizAttendanceState {
  NOT_APPLICABLE = 'NOT_APPLICABLE',
  UNMARKED = 'UNMARKED',
  MARKED = 'MARKED',
  FINAL = 'FINAL',
}

export enum AttendanceCheckStatus {
  CHECKED = 'CHECKED',
  SKIPPED = 'SKIPPED',
}

export enum VoidReason {
  ATTENDANCE = 'ATTENDANCE',
}

export interface LinkedLectureSummary {
  lectureId: string;
  lectureDate: string; // YYYY-MM-DD
  periodNumber: number;
  subjectCode: string;
  subjectName: string;
  startsAt: string;
  endsAt: string;
  room?: string | null;
}

export interface ValidateLectureForQuizInput {
  actor: ActorContext;
  lectureId: string;
}

export interface ValidateLectureForQuizResponse {
  lectureId: string;
  batchId: string;
  batchCode: string;
  subGroupKey: string;
  subGroup?: SubGroup | null;
  lectureDate: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  periodNumber: number;
  startsAt: string;
  endsAt: string;
  teacherId: string;
  teacherName: string;
  room?: string | null;
  status: string;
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
  batchId?: string;
  subGroup?: SubGroup | null;
  startsAt?: string | null;
  durationMinutes?: number | null;
  lectureId?: string | null;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  showImmediateResult?: boolean;
}

export interface UpdateQuizInput {
  actor: ActorContext;
  id: string;
  title?: string;
  batchId?: string;
  subGroup?: SubGroup | null;
  startsAt?: string | null;
  durationMinutes?: number | null;
  lectureId?: string | null;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  showImmediateResult?: boolean;
}

export interface ScheduleQuizInput {
  actor: ActorContext;
  id: string;
  startsAt: string;
  durationMinutes: number;
}

export interface ReschedulePastQuizInput {
  sourceQuizId: string;
  actor: ActorContext;
  title?: string;
  startsAt: string;
  durationMinutes: number;
  lectureId?: string | null;
  eligibleStudentIds: string[];
}

export interface UnscheduleQuizInput {
  actor: ActorContext;
  id: string;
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
  imageUrl?: string | null;
  isCorrect: boolean;
}

export interface ReplaceQuestionInput {
  text: string;
  imageUrl?: string | null;
  options: ReplaceOptionInput[];
}

export interface DirectOptionInput {
  id?: string;
  text: string;
  imageUrl?: string | null;
  isCorrect: boolean;
}

export interface AddDirectQuestionInput {
  actor: ActorContext;
  quizId: string;
  text: string;
  imageUrl?: string | null;
  options: DirectOptionInput[];
}

export interface UpdateDirectQuestionInput {
  actor: ActorContext;
  quizId: string;
  questionId: string;
  text?: string;
  imageUrl?: string | null;
  options?: DirectOptionInput[];
}

export interface ReplaceQuizQuestionsInput {
  actor: ActorContext;
  quizId: string;
  questions: ReplaceQuestionInput[];
}

export interface AddQuestionsFromBankInput {
  actor: ActorContext;
  quizId: string;
  bankQuestionIds: string[];
}

export interface RemoveQuizQuestionInput {
  actor: ActorContext;
  quizId: string;
  questionId: string;
}

export interface ReorderQuizQuestionsInput {
  actor: ActorContext;
  quizId: string;
  questionIds: string[];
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

export interface QuizSummary {
  id: string;
  title: string;
  ownerTeacherId: string;
  batchId: string;
  batchCode: string;
  batchYear: number;
  subGroup?: SubGroup | null;
  startsAt?: string | null;
  durationMinutes?: number | null;
  status: QuizStatus;
  derivedState?: QuizDerivedState | null;
  publishedAt?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  showImmediateResult?: boolean;
  normalizedMaxMarks?: number | null;
  parentQuizId?: string | null;
  eligibleStudentIds?: string[];
  questionCount?: number;
  lectureId?: string | null;
  lectureDate?: string | null;
  attendanceRule?: AttendanceRule;
  subjectCode?: string | null;
  subjectName?: string | null;
  periodNumber?: number | null;
  linkedLecture?: LinkedLectureSummary | null;
  attendanceState?: QuizAttendanceState;
  createdAt: string;
  updatedAt: string;
}

export interface QuizOptionResponse {
  id: string;
  position: number;
  text: string;
  imageUrl?: string | null;
  isCorrect: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QuizQuestionResponse {
  id: string;
  position: number;
  text: string;
  imageUrl?: string | null;
  bankQuestionId?: string | null;
  options: QuizOptionResponse[];
  createdAt: string;
  updatedAt: string;
}

export interface QuizDetailResponse extends QuizSummary {
  questions: QuizQuestionResponse[];
}

export type PaginatedQuizzesResponse = PaginatedResult<QuizSummary>;

export enum AttemptStatus {
  IN_PROGRESS = 'IN_PROGRESS',
  SUBMITTED = 'SUBMITTED',
  TIMED_OUT = 'TIMED_OUT',
}

// Student Quiz Interfaces
export interface StudentQuizAnswerInput {
  questionId: string;
  selectedOptionId: string;
}

export interface StartQuizInput {
  actor: ActorContext;
  quizId: string;
}

export interface SubmitQuizInput {
  actor: ActorContext;
  quizId: string;
  answers: StudentQuizAnswerInput[];
}

export interface StudentQuizSummary {
  id: string;
  title: string;
  batchCode: string;
  batchYear: number;
  subGroup?: SubGroup | null;
  startsAt: string;
  durationMinutes: number;
  status: QuizStatus;
  derivedState: QuizDerivedState;
  questionCount: number;
  attemptStatus: AttemptStatus | 'NOT_STARTED';
  lectureId?: string | null;
  lectureDate?: string | null;
  attendanceRule?: AttendanceRule;
  subjectCode?: string | null;
  subjectName?: string | null;
  periodNumber?: number | null;
  linkedLecture?: LinkedLectureSummary | null;
  score?: number | null;
  totalQuestions?: number | null;
  startedAt?: string | null;
  submittedAt?: string | null;
}

export interface StudentQuestionOption {
  id: string;
  position: number;
  text: string;
  imageUrl?: string | null;
}

export interface StudentQuizQuestion {
  id: string;
  position: number;
  text: string;
  imageUrl?: string | null;
  options: StudentQuestionOption[];
}

export interface StudentQuizDetail {
  id: string;
  title: string;
  batchCode: string;
  batchYear: number;
  subGroup?: SubGroup | null;
  startsAt: string;
  durationMinutes: number;
  derivedState: QuizDerivedState;
  lectureId?: string | null;
  lectureDate?: string | null;
  attendanceRule?: AttendanceRule;
  subjectCode?: string | null;
  subjectName?: string | null;
  periodNumber?: number | null;
  linkedLecture?: LinkedLectureSummary | null;
  questions: StudentQuizQuestion[];
  attempt?: {
    id: string;
    startedAt: string;
    submittedAt?: string | null;
    status: AttemptStatus;
    score?: number | null;
    totalQuestions?: number | null;
    responses?: Array<{
      questionId: string;
      selectedOptionId?: string | null;
    }>;
  } | null;
}

export interface StudentQuizResult {
  attemptId: string;
  quizId: string;
  status: AttemptStatus;
  score: number;
  totalQuestions: number;
  percentage: number;
  submittedAt: string;
}

export interface SaveAnswerInput {
  actor: ActorContext;
  quizId: string;
  questionId: string;
  selectedOptionId: string;
}

export interface CorrectKeyInput {
  actor: ActorContext;
  quizId: string;
  questionId: string;
  newOptionId: string;
}

export interface GetQuizResultsQuery {
  actor: ActorContext;
  quizId: string;
}

export interface GetStudentQuizResultQuery {
  actor: ActorContext;
  quizId: string;
}

export interface KeyCorrectionResult {
  success: boolean;
  quizId: string;
  questionId: string;
  oldOptionId: string;
  newOptionId: string;
  attemptsUpdated: number;
}

export interface UpdateQuizNormalizationInput {
  quizId: string;
  actor: ActorContext;
  normalizedMaxMarks: number | null;
}

export interface TeacherQuestionOptionStats {
  id: string;
  position: number;
  text: string;
  isCorrect: boolean;
  selectionCount: number;
}

export interface TeacherQuestionAnalysis {
  questionId: string;
  position: number;
  text: string;
  correctOptionId: string;
  options: TeacherQuestionOptionStats[];
  totalAnswered: number;
  correctCount: number;
  accuracyPercentage: number;
}

export interface TeacherAttemptDetail {
  attemptId?: string | null;
  studentId: string;
  admissionNumber: string;
  studentName: string;
  collegeEmail?: string | null;
  subGroup?: SubGroup | null;
  status: AttemptStatus | 'NOT_ATTEMPTED';
  score?: number | null;
  rawScore?: number | null;
  countedScore?: number | null;
  voidReason?: string | null;
  attendanceStatus?: string | null;
  totalQuestions?: number | null;
  percentage?: number | null;
  startedAt?: string | null;
  submittedAt?: string | null;
  responses?: {
    questionId: string;
    selectedOptionId?: string | null;
    isCorrect?: boolean | null;
  }[];
}

export interface TeacherQuizResults {
  quiz: QuizSummary;
  attendanceState?: QuizAttendanceState;
  isProvisional?: boolean;
  summary: {
    totalEnrolled: number;
    totalAttempts: number;
    totalSubmitted: number;
    averageScore: number;
    highestScore: number;
    lowestScore: number;
  };
  questions: TeacherQuestionAnalysis[];
  attempts: TeacherAttemptDetail[];
}

export interface StudentQuizScoreCard {
  quizId: string;
  title: string;
  startsAt: string;
  durationMinutes: number;
  attemptStatus: AttemptStatus;
  score: number;
  rawScore?: number;
  countedScore?: number;
  voidReason?: string | null;
  voidMessage?: string | null;
  isProvisional?: boolean;
  provisionalNote?: string | null;
  attendanceState?: QuizAttendanceState;
  totalQuestions: number;
  percentage: number;
  rank: number;
  totalParticipants: number;
  startedAt: string;
  submittedAt?: string | null;
}

export interface GetTeacherStudentAttemptViewQuery {
  actor: ActorContext;
  quizId: string;
  studentId: string;
}

export interface TeacherStudentAttemptOptionView {
  id: string;
  position: number;
  originalPosition: number;
  text: string;
  imageUrl?: string | null;
  isCorrect: boolean;
}

export interface TeacherStudentAttemptQuestionView {
  id: string;
  position: number;
  originalPosition: number;
  text: string;
  imageUrl?: string | null;
  selectedOptionId: string | null;
  correctOptionId: string;
  options: TeacherStudentAttemptOptionView[];
}

export interface TeacherStudentAttemptView {
  quizId: string;
  quizTitle: string;
  studentId: string;
  attemptId: string;
  status: AttemptStatus;
  startedAt: string;
  submittedAt: string | null;
  score: number | null;
  totalQuestions: number;
  questions: TeacherStudentAttemptQuestionView[];
}
