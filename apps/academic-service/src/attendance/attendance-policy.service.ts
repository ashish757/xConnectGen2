import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  ActorContext,
  AttendancePolicyDto,
  AuditChange,
  ErrorCode,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UpdateAttendancePolicyDto } from './dto/update-attendance-policy.dto';

export const DEFAULT_POLICY_ID = 'default-policy';

@Injectable()
export class AttendancePolicyService {
  private readonly logger = new Logger(AttendancePolicyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Retrieves the current attendance policy.
   * If no policy exists in the database, initialises and returns the default row.
   */
  async getPolicy(): Promise<AttendancePolicyDto> {
    let policy = await this.prisma.attendancePolicy.findFirst({
      orderBy: { createdAt: 'asc' },
    });

    if (!policy) {
      policy = await this.prisma.attendancePolicy.create({
        data: {
          id: DEFAULT_POLICY_ID,
          exemptExcludedFromTotal: true,
          leaveCountsAsPresent: false,
          minimumPercentage: 75.0,
          maxBackdateDays: 30,
        },
      });
    }

    return this.mapToDto(policy);
  }

  /**
   * Updates attendance policy parameters with validation and audit logging.
   */
  async updatePolicy(
    actor: ActorContext,
    dto: UpdateAttendancePolicyDto,
  ): Promise<AttendancePolicyDto> {
    if (
      dto.minimumPercentage !== undefined &&
      (dto.minimumPercentage < 0 || dto.minimumPercentage > 100)
    ) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'minimumPercentage must be between 0 and 100',
      });
    }

    if (
      dto.maxBackdateDays !== undefined &&
      (dto.maxBackdateDays < 1 || dto.maxBackdateDays > 365)
    ) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'maxBackdateDays must be between 1 and 365',
      });
    }

    const current = await this.getPolicy();

    const updated = await this.prisma.attendancePolicy.update({
      where: { id: current.id },
      data: {
        exemptExcludedFromTotal:
          dto.exemptExcludedFromTotal !== undefined
            ? dto.exemptExcludedFromTotal
            : undefined,
        leaveCountsAsPresent:
          dto.leaveCountsAsPresent !== undefined
            ? dto.leaveCountsAsPresent
            : undefined,
        minimumPercentage:
          dto.minimumPercentage !== undefined
            ? dto.minimumPercentage
            : undefined,
        maxBackdateDays:
          dto.maxBackdateDays !== undefined ? dto.maxBackdateDays : undefined,
      },
    });

    const changes: AuditChange[] = [];
    if (
      dto.exemptExcludedFromTotal !== undefined &&
      dto.exemptExcludedFromTotal !== current.exemptExcludedFromTotal
    ) {
      changes.push({
        field: 'exemptExcludedFromTotal',
        from: current.exemptExcludedFromTotal,
        to: updated.exemptExcludedFromTotal,
      });
    }
    if (
      dto.leaveCountsAsPresent !== undefined &&
      dto.leaveCountsAsPresent !== current.leaveCountsAsPresent
    ) {
      changes.push({
        field: 'leaveCountsAsPresent',
        from: current.leaveCountsAsPresent,
        to: updated.leaveCountsAsPresent,
      });
    }
    if (
      dto.minimumPercentage !== undefined &&
      dto.minimumPercentage !== current.minimumPercentage
    ) {
      changes.push({
        field: 'minimumPercentage',
        from: current.minimumPercentage,
        to: updated.minimumPercentage,
      });
    }
    if (
      dto.maxBackdateDays !== undefined &&
      dto.maxBackdateDays !== current.maxBackdateDays
    ) {
      changes.push({
        field: 'maxBackdateDays',
        from: current.maxBackdateDays,
        to: updated.maxBackdateDays,
      });
    }

    await this.auditService.record({
      actor,
      action: 'ATTENDANCE_POLICY_UPDATE',
      entityType: 'AttendancePolicy',
      entityId: updated.id,
      summary: `Updated attendance policy (min: ${updated.minimumPercentage}%, backdate: ${updated.maxBackdateDays}d)`,
      changes,
    });

    return this.mapToDto(updated);
  }

  private mapToDto(policy: any): AttendancePolicyDto {
    return {
      id: policy.id,
      exemptExcludedFromTotal: policy.exemptExcludedFromTotal,
      leaveCountsAsPresent: policy.leaveCountsAsPresent,
      minimumPercentage: Number(policy.minimumPercentage),
      maxBackdateDays: policy.maxBackdateDays,
      createdAt: policy.createdAt.toISOString(),
      updatedAt: policy.updatedAt.toISOString(),
    };
  }
}
