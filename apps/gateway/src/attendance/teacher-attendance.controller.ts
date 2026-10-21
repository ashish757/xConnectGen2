import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, Roles } from '@xconnect/common';
import { AttendanceSessionResponse, Role } from '@xconnect/contracts';
import { TeacherLectureGatewayService } from './teacher-lecture.service';
import { MarkAttendanceRequestDto } from './dto/mark-attendance-request.dto';
import { EditAttendanceRequestDto } from './dto/edit-attendance-request.dto';

@Roles(Role.TEACHER)
@Controller('teacher/attendance')
export class TeacherAttendanceController {
  constructor(
    private readonly teacherLectureService: TeacherLectureGatewayService,
  ) {}

  @Post(':lectureId')
  async markAttendance(
    @Param('lectureId', new ParseUUIDPipe()) lectureId: string,
    @Body() body: MarkAttendanceRequestDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AttendanceSessionResponse> {
    return this.teacherLectureService.markAttendance(lectureId, body, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Put(':lectureId')
  async editAttendance(
    @Param('lectureId', new ParseUUIDPipe()) lectureId: string,
    @Body() body: EditAttendanceRequestDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AttendanceSessionResponse> {
    return this.teacherLectureService.editAttendance(lectureId, body, {
      userId: user.userId,
      role: user.role,
    });
  }
}
