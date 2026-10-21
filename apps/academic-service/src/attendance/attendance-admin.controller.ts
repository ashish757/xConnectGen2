import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  AttendanceEditLogItem,
  AttendancePolicyDto,
  AttendanceSessionResponse,
  ErrorCode,
} from '@xconnect/contracts';
import { AttendancePolicyService } from './attendance-policy.service';
import { AttendanceMarkingService } from './attendance-marking.service';
import { UpdateAttendancePolicyDto } from './dto/update-attendance-policy.dto';
import { AdminMarkAttendanceDto } from './dto/admin-mark-attendance.dto';
import { AdminEditAttendanceDto } from './dto/admin-edit-attendance.dto';
import { AttendanceHistoryDto } from './dto/attendance-history.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class AttendanceAdminController {
  constructor(
    private readonly attendancePolicyService: AttendancePolicyService,
    private readonly attendanceMarkingService: AttendanceMarkingService,
  ) {}

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.POLICY_GET)
  async getPolicy(
    @Actor() _actor: ActorContext,
  ): Promise<AttendancePolicyDto> {
    return this.attendancePolicyService.getPolicy();
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.POLICY_UPDATE)
  async updatePolicy(
    @Payload() dto: UpdateAttendancePolicyDto,
    @Actor() actor: ActorContext,
  ): Promise<AttendancePolicyDto> {
    return this.attendancePolicyService.updatePolicy(actor, dto);
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.MARK)
  async markOverride(
    @Payload() dto: AdminMarkAttendanceDto,
    @Actor() actor: ActorContext,
  ): Promise<AttendanceSessionResponse> {
    return this.attendanceMarkingService.markAdminAttendance(actor, dto);
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.EDIT)
  async editOverride(
    @Payload() dto: AdminEditAttendanceDto,
    @Actor() actor: ActorContext,
  ): Promise<AttendanceSessionResponse> {
    return this.attendanceMarkingService.editAdminAttendance(actor, dto);
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.HISTORY)
  async getHistory(
    @Payload() dto: AttendanceHistoryDto | { lectureId?: string; id?: string },
    @Actor() actor: ActorContext,
  ): Promise<AttendanceEditLogItem[]> {
    const lectureId = (dto as any)?.lectureId || (dto as any)?.id;
    if (!lectureId) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'lectureId is required',
      });
    }
    return this.attendanceMarkingService.getAttendanceHistory(actor, lectureId);
  }
}
