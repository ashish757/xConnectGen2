import { ReconciliationService } from './reconciliation.service';
import {
  ACADEMIC_ATTENDANCE_PATTERNS,
  AttendanceRecordStatus,
  AttendanceRule,
  AttemptStatus,
  LectureAttendanceSessionState,
  QuizAttendanceState,
  Role,
  VoidReason,
} from '@xconnect/contracts';
import { of, throwError } from 'rxjs';

describe('ReconciliationService', () => {
  let service: ReconciliationService;
  let prisma: any;
  let academicClient: any;

  beforeEach(() => {
    prisma = {
      quiz: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      attempt: {
        update: jest.fn(),
      },
      $transaction: jest.fn((callback) => callback(prisma)),
    };

    academicClient = {
      send: jest.fn(),
    };

    service = new ReconciliationService(prisma as any, academicClient as any);
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  describe('reconcileQuiz', () => {
    it('returns gracefully if quiz is not found', async () => {
      prisma.quiz.findUnique.mockResolvedValue(null);

      await service.reconcileQuiz('missing-quiz');
      expect(prisma.quiz.update).not.toHaveBeenCalled();
    });

    it('sets NOT_APPLICABLE and restores scores for unlinked or non-enforced quiz', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'standalone-quiz',
        attendanceRule: AttendanceRule.NONE,
        lectureId: null,
        attempts: [
          {
            id: 'att-1',
            score: 5,
            countedScore: 0,
            voidReason: VoidReason.ATTENDANCE,
          },
        ],
      });

      await service.reconcileQuiz('standalone-quiz');

      expect(prisma.quiz.update).toHaveBeenCalledWith({
        where: { id: 'standalone-quiz' },
        data: { attendanceState: QuizAttendanceState.NOT_APPLICABLE },
      });
      expect(prisma.attempt.update).toHaveBeenCalledWith({
        where: { id: 'att-1' },
        data: {
          countedScore: 5,
          voidReason: null,
        },
      });
    });

    it('reconciles linked quiz: voids absent/leave attempts, keeps present/exempt/unmarked attempts, and updates attendance state', async () => {
      const quiz = {
        id: 'quiz-linked',
        attendanceRule: AttendanceRule.ENFORCED,
        lectureId: 'lecture-100',
        ownerTeacherId: 'teacher-1',
        questions: [
          {
            id: 'q1',
            options: [
              { id: 'opt1', isCorrect: true },
              { id: 'opt2', isCorrect: false },
            ],
          },
          {
            id: 'q2',
            options: [
              { id: 'opt3', isCorrect: false },
              { id: 'opt4', isCorrect: true },
            ],
          },
        ],
        attempts: [
          {
            id: 'att-absent',
            studentId: 'student-absent',
            status: AttemptStatus.SUBMITTED,
            score: 2,
            countedScore: 2,
            voidReason: null,
            responses: [
              { questionId: 'q1', selectedOptionId: 'opt1' },
              { questionId: 'q2', selectedOptionId: 'opt4' },
            ],
          },
          {
            id: 'att-leave',
            studentId: 'student-leave',
            status: AttemptStatus.SUBMITTED,
            score: 1,
            countedScore: 1,
            voidReason: null,
            responses: [
              { questionId: 'q1', selectedOptionId: 'opt1' },
              { questionId: 'q2', selectedOptionId: 'opt3' },
            ],
          },
          {
            id: 'att-present',
            studentId: 'student-present',
            status: AttemptStatus.SUBMITTED,
            score: 2,
            countedScore: 0,
            voidReason: VoidReason.ATTENDANCE,
            responses: [
              { questionId: 'q1', selectedOptionId: 'opt1' },
              { questionId: 'q2', selectedOptionId: 'opt4' },
            ],
          },
          {
            id: 'att-exempt',
            studentId: 'student-exempt',
            status: AttemptStatus.TIMED_OUT,
            score: 1,
            countedScore: null,
            voidReason: null,
            responses: [
              { questionId: 'q1', selectedOptionId: 'opt2' },
              { questionId: 'q2', selectedOptionId: 'opt4' },
            ],
          },
          {
            id: 'att-unmarked',
            studentId: 'student-unmarked',
            status: AttemptStatus.SUBMITTED,
            score: 2,
            countedScore: 2,
            voidReason: null,
            responses: [
              { questionId: 'q1', selectedOptionId: 'opt1' },
              { questionId: 'q2', selectedOptionId: 'opt4' },
            ],
          },
          {
            id: 'att-in-progress',
            studentId: 'student-active',
            status: AttemptStatus.IN_PROGRESS,
            score: null,
            countedScore: null,
            voidReason: null,
            responses: [],
          },
        ],
      };

      prisma.quiz.findUnique.mockResolvedValue(quiz);

      academicClient.send.mockReturnValue(
        of({
          lectureId: 'lecture-100',
          sessionState: LectureAttendanceSessionState.MARKED,
          statuses: {
            'student-absent': AttendanceRecordStatus.ABSENT,
            'student-leave': AttendanceRecordStatus.LEAVE,
            'student-present': AttendanceRecordStatus.PRESENT,
            'student-exempt': AttendanceRecordStatus.EXEMPT,
          },
        }),
      );

      await service.reconcileQuiz('quiz-linked');

      expect(academicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ATTENDANCE_PATTERNS.STATUSES_FOR_LECTURE,
        {
          lectureId: 'lecture-100',
          actor: { userId: 'teacher-1', role: Role.TEACHER },
        },
      );

      // Verify quiz attendance state set to MARKED
      expect(prisma.quiz.update).toHaveBeenCalledWith({
        where: { id: 'quiz-linked' },
        data: { attendanceState: QuizAttendanceState.MARKED },
      });

      // att-absent: rawScore 2, countedScore 0, voidReason ATTENDANCE
      expect(prisma.attempt.update).toHaveBeenCalledWith({
        where: { id: 'att-absent' },
        data: {
          score: 2,
          countedScore: 0,
          voidReason: VoidReason.ATTENDANCE,
        },
      });

      // att-leave: rawScore 1, countedScore 0, voidReason ATTENDANCE
      expect(prisma.attempt.update).toHaveBeenCalledWith({
        where: { id: 'att-leave' },
        data: {
          score: 1,
          countedScore: 0,
          voidReason: VoidReason.ATTENDANCE,
        },
      });

      // att-present: rawScore 2, countedScore restored to 2, voidReason null
      expect(prisma.attempt.update).toHaveBeenCalledWith({
        where: { id: 'att-present' },
        data: {
          score: 2,
          countedScore: 2,
          voidReason: null,
        },
      });

      // att-exempt: rawScore 1, countedScore 1, voidReason null
      expect(prisma.attempt.update).toHaveBeenCalledWith({
        where: { id: 'att-exempt' },
        data: {
          score: 1,
          countedScore: 1,
          voidReason: null,
        },
      });

      // att-unmarked: rawScore 2, countedScore 2, voidReason null
      expect(prisma.attempt.update).toHaveBeenCalledWith({
        where: { id: 'att-unmarked' },
        data: {
          score: 2,
          countedScore: 2,
          voidReason: null,
        },
      });

      // att-in-progress: should NOT be reconciled
      expect(prisma.attempt.update).not.toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'att-in-progress' },
        }),
      );
    });

    it('recomputes raw scores dynamically when answer keys have changed', async () => {
      const quiz = {
        id: 'quiz-linked',
        attendanceRule: AttendanceRule.ENFORCED,
        lectureId: 'lecture-100',
        ownerTeacherId: 'teacher-1',
        questions: [
          {
            id: 'q1',
            // Key changed: opt2 is now correct instead of opt1
            options: [
              { id: 'opt1', isCorrect: false },
              { id: 'opt2', isCorrect: true },
            ],
          },
        ],
        attempts: [
          {
            id: 'att-1',
            studentId: 'student-present',
            status: AttemptStatus.SUBMITTED,
            score: 1, // old score
            countedScore: 1,
            voidReason: null,
            responses: [{ questionId: 'q1', selectedOptionId: 'opt2' }],
          },
        ],
      };

      prisma.quiz.findUnique.mockResolvedValue(quiz);
      academicClient.send.mockReturnValue(
        of({
          lectureId: 'lecture-100',
          sessionState: LectureAttendanceSessionState.FINAL,
          statuses: {
            'student-present': AttendanceRecordStatus.PRESENT,
          },
        }),
      );

      await service.reconcileQuiz('quiz-linked');

      expect(prisma.quiz.update).toHaveBeenCalledWith({
        where: { id: 'quiz-linked' },
        data: { attendanceState: QuizAttendanceState.FINAL },
      });
      expect(prisma.attempt.update).toHaveBeenCalledWith({
        where: { id: 'att-1' },
        data: {
          score: 1,
          countedScore: 1,
          voidReason: null,
        },
      });
    });

    it('fails gracefully and does not throw when academic service errors out', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-linked',
        attendanceRule: AttendanceRule.ENFORCED,
        lectureId: 'lecture-100',
        ownerTeacherId: 'teacher-1',
        attempts: [],
        questions: [],
      });
      academicClient.send.mockReturnValue(
        throwError(() => new Error('Connection refused')),
      );

      await expect(service.reconcileQuiz('quiz-linked')).resolves.not.toThrow();
      expect(prisma.quiz.update).not.toHaveBeenCalled();
    });
  });

  describe('handleAttendanceChanged', () => {
    it('finds linked quizzes and reconciles each one', async () => {
      prisma.quiz.findMany.mockResolvedValue([
        { id: 'quiz-1' },
        { id: 'quiz-2' },
      ]);
      const reconcileSpy = jest
        .spyOn(service, 'reconcileQuiz')
        .mockResolvedValue(undefined);

      await service.handleAttendanceChanged('lecture-55');

      expect(prisma.quiz.findMany).toHaveBeenCalledWith({
        where: { lectureId: 'lecture-55' },
        select: { id: true },
      });
      expect(reconcileSpy).toHaveBeenCalledWith('quiz-1');
      expect(reconcileSpy).toHaveBeenCalledWith('quiz-2');
    });
  });

  describe('reconcileClosedQuizzesJob', () => {
    it('reconciles candidate quizzes that have closed', async () => {
      const now = new Date();
      const closedStartsAt = new Date(now.getTime() - 60 * 60 * 1000); // 1 hour ago
      const stillOpenStartsAt = new Date(now.getTime() - 10 * 60 * 1000); // 10 mins ago

      prisma.quiz.findMany.mockResolvedValue([
        {
          id: 'closed-quiz',
          startsAt: closedStartsAt,
          durationMinutes: 30, // closed 30 mins ago
        },
        {
          id: 'still-open-quiz',
          startsAt: stillOpenStartsAt,
          durationMinutes: 60, // still open for 50 mins
        },
      ]);

      const reconcileSpy = jest
        .spyOn(service, 'reconcileQuiz')
        .mockResolvedValue(undefined);

      await service.reconcileClosedQuizzesJob();

      expect(reconcileSpy).toHaveBeenCalledWith('closed-quiz');
      expect(reconcileSpy).not.toHaveBeenCalledWith('still-open-quiz');
    });
  });
});
