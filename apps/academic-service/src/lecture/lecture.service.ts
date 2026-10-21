import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { DateTime } from 'luxon';
import {
  BatchGroup,
  CancelReason,
  ErrorCode,
  GetLecturePayload,
  LectureResponse,
  LectureSource,
  LectureStatus,
  ListLecturesPayload,
  ListLecturesResponse,
  SlotKind,
  SubGroup,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import {
  LectureStatus as PrismaLectureStatus,
} from '../generated/prisma/client';

export const MAX_LECTURE_QUERY_DAYS = 62;

@Injectable()
export class LectureService {
  constructor(private readonly prisma: PrismaService) {}

  mapLectureResponse(lecture: any): LectureResponse {
    return {
      id: lecture.id,
      batchId: lecture.batchId,
      batchCode: lecture.batchCode,
      batchGroup: lecture.batchGroup as BatchGroup,
      subGroupKey: lecture.subGroupKey,
      subGroup: (lecture.subGroup as SubGroup) || null,
      lectureDate: lecture.lectureDate.toISOString().slice(0, 10),
      periodNumber: lecture.periodNumber,
      durationPeriods: lecture.durationPeriods,
      startsAt: lecture.startsAt.toISOString(),
      endsAt: lecture.endsAt.toISOString(),
      subjectId: lecture.subjectId,
      subjectCode: lecture.subjectCode,
      subjectName: lecture.subjectName,
      teacherId: lecture.teacherId,
      teacherName: lecture.teacherName,
      room: lecture.room,
      kind: lecture.kind as SlotKind,
      status: lecture.status as LectureStatus,
      cancelReason: (lecture.cancelReason as CancelReason) || null,
      source: lecture.source as LectureSource,
      timetableId: lecture.timetableId,
      slotId: lecture.slotId,
      version: lecture.version,
      createdAt: lecture.createdAt.toISOString(),
      updatedAt: lecture.updatedAt.toISOString(),
    };
  }

  async list(payload: ListLecturesPayload): Promise<ListLecturesResponse> {
    const page = payload.page || 1;
    const pageSize = payload.pageSize || 50;
    const skip = (page - 1) * pageSize;

    if (payload.fromDate && payload.toDate) {
      if (payload.toDate < payload.fromDate) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'toDate cannot be before fromDate',
        });
      }

      const d1 = DateTime.fromISO(payload.fromDate);
      const d2 = DateTime.fromISO(payload.toDate);
      const diffDays = Math.ceil(d2.diff(d1, 'days').days);
      if (diffDays > MAX_LECTURE_QUERY_DAYS) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Date range cannot exceed ${MAX_LECTURE_QUERY_DAYS} days`,
        });
      }
    }

    const where: any = {};
    if (payload.batchId) where.batchId = payload.batchId;
    if (payload.teacherId) where.teacherId = payload.teacherId;
    if (payload.status) where.status = payload.status as PrismaLectureStatus;

    if (payload.fromDate || payload.toDate) {
      where.lectureDate = {};
      if (payload.fromDate) {
        where.lectureDate.gte = new Date(`${payload.fromDate}T00:00:00.000Z`);
      }
      if (payload.toDate) {
        where.lectureDate.lte = new Date(`${payload.toDate}T00:00:00.000Z`);
      }
    }

    const [lectures, total] = await Promise.all([
      this.prisma.lecture.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [
          { lectureDate: 'asc' },
          { periodNumber: 'asc' },
          { subGroupKey: 'asc' },
        ],
      }),
      this.prisma.lecture.count({ where }),
    ]);

    return {
      items: lectures.map((l) => this.mapLectureResponse(l)),
      total,
      page,
      pageSize,
    };
  }

  async get(payload: GetLecturePayload): Promise<LectureResponse> {
    const lecture = await this.prisma.lecture.findUnique({
      where: { id: payload.id },
    });

    if (!lecture) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Lecture with id '${payload.id}' not found`,
      });
    }

    return this.mapLectureResponse(lecture);
  }

  async listByBatch(
    batchId: string,
    fromDate: string,
    toDate: string,
  ): Promise<LectureResponse[]> {
    const d1 = DateTime.fromISO(fromDate);
    const d2 = DateTime.fromISO(toDate);
    const diffDays = Math.ceil(d2.diff(d1, 'days').days);
    if (diffDays > MAX_LECTURE_QUERY_DAYS) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Date range cannot exceed ${MAX_LECTURE_QUERY_DAYS} days`,
      });
    }

    const lectures = await this.prisma.lecture.findMany({
      where: {
        batchId,
        lectureDate: {
          gte: new Date(`${fromDate}T00:00:00.000Z`),
          lte: new Date(`${toDate}T00:00:00.000Z`),
        },
      },
      orderBy: [
        { lectureDate: 'asc' },
        { periodNumber: 'asc' },
        { subGroupKey: 'asc' },
      ],
    });

    return lectures.map((l) => this.mapLectureResponse(l));
  }

  async listByTeacher(
    teacherId: string,
    fromDate: string,
    toDate: string,
  ): Promise<LectureResponse[]> {
    const d1 = DateTime.fromISO(fromDate);
    const d2 = DateTime.fromISO(toDate);
    const diffDays = Math.ceil(d2.diff(d1, 'days').days);
    if (diffDays > MAX_LECTURE_QUERY_DAYS) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Date range cannot exceed ${MAX_LECTURE_QUERY_DAYS} days`,
      });
    }

    const lectures = await this.prisma.lecture.findMany({
      where: {
        teacherId,
        lectureDate: {
          gte: new Date(`${fromDate}T00:00:00.000Z`),
          lte: new Date(`${toDate}T00:00:00.000Z`),
        },
      },
      orderBy: [
        { lectureDate: 'asc' },
        { startsAt: 'asc' },
      ],
    });

    return lectures.map((l) => this.mapLectureResponse(l));
  }
}
