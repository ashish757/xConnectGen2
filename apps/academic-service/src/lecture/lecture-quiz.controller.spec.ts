import { LectureQuizController } from './lecture-quiz.controller';
import { LectureService } from './lecture.service';
import { Role } from '@xconnect/contracts';

describe('LectureQuizController', () => {
  let controller: LectureQuizController;
  let lectureService: { validateForQuiz: jest.Mock };

  beforeEach(() => {
    lectureService = {
      validateForQuiz: jest.fn(),
    };

    controller = new LectureQuizController(lectureService as unknown as LectureService);
  });

  it('delegates to lectureService.validateForQuiz', async () => {
    const mockResponse = {
      lectureId: 'lec-1',
      batchId: 'b-1',
      batchCode: 'ME202',
      subGroupKey: 'ALL',
      subGroup: null,
      lectureDate: '2026-10-21',
      subjectId: 'sub-1',
      subjectCode: 'ME101',
      subjectName: 'Thermodynamics',
      periodNumber: 1,
      startsAt: '2026-10-21T03:30:00.000Z',
      endsAt: '2026-10-21T04:20:00.000Z',
      teacherId: 'teacher-1',
      teacherName: 'Prof. Davis',
      status: 'SCHEDULED',
    };

    lectureService.validateForQuiz.mockResolvedValue(mockResponse);

    const actor = { userId: 'teacher-1', role: Role.TEACHER };
    const res = await controller.validateForQuiz({ lectureId: 'lec-1' }, actor);

    expect(lectureService.validateForQuiz).toHaveBeenCalledWith('lec-1', actor);
    expect(res).toEqual(mockResponse);
  });
});
