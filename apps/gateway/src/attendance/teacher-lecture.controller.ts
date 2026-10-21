import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, Roles } from '@xconnect/common';
import {
  LectureRosterResponse,
  Role,
  TeacherLectureItem,
} from '@xconnect/contracts';
import { TeacherLectureGatewayService } from './teacher-lecture.service';
import { TeacherLecturesRangeQueryDto } from './dto/teacher-lectures-range-query.dto';

@Roles(Role.TEACHER)
@Controller('teacher/lectures')
export class TeacherLectureController {
  constructor(
    private readonly teacherLectureService: TeacherLectureGatewayService,
  ) {}

  @Get('today')
  async getLecturesToday(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TeacherLectureItem[]> {
    return this.teacherLectureService.getLecturesToday({
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('pending')
  async getLecturesPending(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TeacherLectureItem[]> {
    return this.teacherLectureService.getLecturesPending({
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('range')
  async getLecturesRange(
    @Query() query: TeacherLecturesRangeQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TeacherLectureItem[]> {
    return this.teacherLectureService.getLecturesRange(query, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get(':lectureId/roster')
  async getLectureRoster(
    @Param('lectureId', new ParseUUIDPipe()) lectureId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LectureRosterResponse> {
    return this.teacherLectureService.getLectureRoster(lectureId, {
      userId: user.userId,
      role: user.role,
    });
  }
}
