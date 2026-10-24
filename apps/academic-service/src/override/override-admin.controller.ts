import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  LectureResponse,
  OverrideRevertDayResponse,
} from '@xconnect/contracts';
import { OverrideService } from './override.service';
import { ChangeTeacherDto } from './dto/change-teacher.dto';
import { ChangeSubjectDto } from './dto/change-subject.dto';
import { ChangeRoomDto } from './dto/change-room.dto';
import { SwapLecturesDto } from './dto/swap-lectures.dto';
import { MoveLectureDto } from './dto/move-lecture.dto';
import { CancelLectureDto } from './dto/cancel-lecture.dto';
import { AddExtraLectureDto } from './dto/add-extra-lecture.dto';
import { RevertDayDto } from './dto/revert-day.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class OverrideAdminController {
  constructor(private readonly overrideService: OverrideService) {}

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CHANGE_TEACHER)
  async changeTeacher(
    @Payload() dto: ChangeTeacherDto,
    @Actor() actor: ActorContext,
  ): Promise<LectureResponse> {
    return this.overrideService.changeTeacher({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CHANGE_SUBJECT)
  async changeSubject(
    @Payload() dto: ChangeSubjectDto,
    @Actor() actor: ActorContext,
  ): Promise<LectureResponse> {
    return this.overrideService.changeSubject({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CHANGE_ROOM)
  async changeRoom(
    @Payload() dto: ChangeRoomDto,
    @Actor() actor: ActorContext,
  ): Promise<LectureResponse> {
    return this.overrideService.changeRoom({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.SWAP_LECTURES)
  async swapLectures(
    @Payload() dto: SwapLecturesDto,
    @Actor() actor: ActorContext,
  ): Promise<{ lecture1: LectureResponse; lecture2: LectureResponse }> {
    return this.overrideService.swapLectures({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.MOVE_LECTURE)
  async moveLecture(
    @Payload() dto: MoveLectureDto,
    @Actor() actor: ActorContext,
  ): Promise<LectureResponse> {
    return this.overrideService.moveLecture({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CANCEL_LECTURE)
  async cancelLecture(
    @Payload() dto: CancelLectureDto,
    @Actor() actor: ActorContext,
  ): Promise<LectureResponse> {
    return this.overrideService.cancelLecture({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.ADD_EXTRA_LECTURE)
  async addExtraLecture(
    @Payload() dto: AddExtraLectureDto,
    @Actor() actor: ActorContext,
  ): Promise<LectureResponse> {
    return this.overrideService.addExtraLecture({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.REVERT_DAY)
  async revertDay(
    @Payload() dto: RevertDayDto,
    @Actor() actor: ActorContext,
  ): Promise<OverrideRevertDayResponse> {
    return this.overrideService.revertDay({ ...dto, actor });
  }
}
