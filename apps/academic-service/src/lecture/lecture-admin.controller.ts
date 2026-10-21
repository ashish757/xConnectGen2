import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  ApplyTimetableFromResponse,
  GenerateLecturesResponse,
  LectureResponse,
  ListLecturesResponse,
} from '@xconnect/contracts';
import { LectureGenerationService } from './lecture-generation.service';
import { LectureService } from './lecture.service';
import { GenerateLecturesRangeDto } from './dto/generate-lectures-range.dto';
import { ApplyTimetableFromDto } from './dto/apply-timetable-from.dto';
import { ListLecturesDto } from './dto/list-lectures.dto';
import { GetLectureDto } from './dto/get-lecture.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class LectureAdminController {
  constructor(
    private readonly lectureGenService: LectureGenerationService,
    private readonly lectureService: LectureService,
  ) {}

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.LECTURE.GENERATE_RANGE)
  @MessagePattern('academic.lecture.generate-range')
  async generateRange(
    @Payload() dto: GenerateLecturesRangeDto,
    @Actor() actor: ActorContext,
  ): Promise<GenerateLecturesResponse> {
    return this.lectureGenService.generateRange({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.APPLY_FROM)
  @MessagePattern('academic.timetable.apply-from')
  async applyTimetableFrom(
    @Payload() dto: ApplyTimetableFromDto,
    @Actor() actor: ActorContext,
  ): Promise<ApplyTimetableFromResponse> {
    return this.lectureGenService.applyTimetableFrom({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.LECTURE.LIST)
  async list(
    @Payload() dto: ListLecturesDto,
    @Actor() actor: ActorContext,
  ): Promise<ListLecturesResponse> {
    return this.lectureService.list({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.LECTURE.GET)
  async get(
    @Payload() dto: GetLectureDto,
    @Actor() actor: ActorContext,
  ): Promise<LectureResponse> {
    return this.lectureService.get({ ...dto, actor });
  }
}
