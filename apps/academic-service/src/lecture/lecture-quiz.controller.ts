import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_INTERNAL_PATTERNS,
  ACADEMIC_LECTURE_PATTERNS,
  ActorContext,
  Role,
  ValidateLectureForQuizResponse,
} from '@xconnect/contracts';
import { LectureService } from './lecture.service';
import { ValidateLectureForQuizDto } from './dto/validate-lecture-for-quiz.dto';
import { Actor, AllowedRoles } from '../common/decorators';

@AllowedRoles(Role.TEACHER, Role.SUPER_ADMIN)
@Controller()
export class LectureQuizController {
  constructor(private readonly lectureService: LectureService) {}

  @MessagePattern(ACADEMIC_LECTURE_PATTERNS.VALIDATE_FOR_QUIZ)
  @MessagePattern(ACADEMIC_INTERNAL_PATTERNS.VALIDATE_FOR_QUIZ)
  async validateForQuiz(
    @Payload() dto: ValidateLectureForQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<ValidateLectureForQuizResponse> {
    return this.lectureService.validateForQuiz(dto.lectureId, actor);
  }
}
