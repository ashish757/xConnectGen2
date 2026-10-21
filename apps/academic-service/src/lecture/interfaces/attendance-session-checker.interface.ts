import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export const ATTENDANCE_SESSION_CHECKER = 'ATTENDANCE_SESSION_CHECKER';

/**
 * Interface for checking if a lecture has an active attendance session.
 * As required by Task A5 / Part C: pattern changes and overrides cannot touch lectures
 * that already have an attendance session.
 */
export interface IAttendanceSessionChecker {
  hasAttendanceSession(lectureId: string): Promise<boolean>;
  hasAnyAttendanceSession(lectureIds: string[]): Promise<Set<string>>;
}

export class DefaultAttendanceSessionChecker implements IAttendanceSessionChecker {
  async hasAttendanceSession(_lectureId: string): Promise<boolean> {
    return false;
  }

  async hasAnyAttendanceSession(_lectureIds: string[]): Promise<Set<string>> {
    return new Set<string>();
  }
}

@Injectable()
export class PrismaAttendanceSessionChecker implements IAttendanceSessionChecker {
  constructor(private readonly prisma: PrismaService) {}

  async hasAttendanceSession(lectureId: string): Promise<boolean> {
    const session = await this.prisma.attendanceSession.findUnique({
      where: { lectureId },
      select: { id: true },
    });
    return !!session;
  }

  async hasAnyAttendanceSession(lectureIds: string[]): Promise<Set<string>> {
    if (lectureIds.length === 0) {
      return new Set<string>();
    }
    const sessions = await this.prisma.attendanceSession.findMany({
      where: { lectureId: { in: lectureIds } },
      select: { lectureId: true },
    });
    return new Set(sessions.map((s) => s.lectureId));
  }
}
