import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { DateTime } from 'luxon';
import {
  ActorContext,
  BatchGroup,
  CancelReason,
  ErrorCode,
  GetLecturePayload,
  LectureResponse,
  LectureSource,
  LectureStatus,
  ListLecturesPayload,
  ListLecturesResponse,
  Role,
  SlotKind,
  SubGroup,
  ValidateLectureForQuizResponse,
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
      sectionPartition: lecture.sectionPartition || null,
      sectionCode: lecture.sectionCode || null,
      lectureDate: lecture.lectureDate.toISOString().slice(0, 10),
      periodNumber: lecture.periodNumber,
      durationPeriods: lecture.durationPeriods,
      blockId: lecture.blockId || null,
      blockIndex: lecture.blockIndex ?? null,
      blockSize: lecture.blockSize ?? 1,
      startsAt: lecture.startsAt.toISOString(),
      endsAt: lecture.endsAt.toISOString(),
      subjectId: lecture.subjectId,
      subjectCode: lecture.subjectCode,
      subjectName: lecture.subjectName,
      teacherId: lecture.teacherId,
      teacherName: lecture.teacherName,
      room: lecture.roomLabel || lecture.room || null,
      roomLabel: lecture.roomLabel || lecture.room || null,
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

    const fromDate = (payload as any).date || payload.fromDate;
    const toDate = (payload as any).date || payload.toDate;

    if (fromDate || toDate) {
      where.lectureDate = {};
      if (fromDate) {
        where.lectureDate.gte = new Date(`${fromDate}T00:00:00.000Z`);
      }
      if (toDate) {
        where.lectureDate.lte = new Date(`${toDate}T00:00:00.000Z`);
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

  async validateForQuiz(
    lectureId: string,
    actor: ActorContext,
  ): Promise<ValidateLectureForQuizResponse> {
    const lecture = await this.prisma.lecture.findUnique({
      where: { id: lectureId },
    });

    if (!lecture) {
      throw new RpcException({
        code: ErrorCode.LECTURE_NOT_FOUND,
        message: `Lecture with ID '${lectureId}' not found`,
      });
    }

    let targetLecture = lecture;
    if (lecture.blockId && lecture.blockIndex && lecture.blockIndex > 1) {
      const firstInBlock = await this.prisma.lecture.findFirst({
        where: { blockId: lecture.blockId, blockIndex: 1 },
      });
      if (firstInBlock) {
        targetLecture = firstInBlock;
      }
    }

    if (actor.role === Role.TEACHER && targetLecture.teacherId !== actor.userId) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this lecture',
      });
    }

    if (targetLecture.status === PrismaLectureStatus.CANCELLED) {
      throw new RpcException({
        code: ErrorCode.LECTURE_CANCELLED,
        message: `Lecture on ${targetLecture.lectureDate.toISOString().slice(0, 10)} (period ${targetLecture.periodNumber}) is cancelled`,
      });
    }

    return {
      lectureId: targetLecture.id,
      batchId: targetLecture.batchId,
      batchCode: targetLecture.batchCode,
      subGroupKey: targetLecture.subGroupKey,
      subGroup: (targetLecture.subGroup as SubGroup) || null,
      lectureDate: targetLecture.lectureDate.toISOString().slice(0, 10),
      subjectId: targetLecture.subjectId,
      subjectCode: targetLecture.subjectCode,
      subjectName: targetLecture.subjectName,
      periodNumber: targetLecture.periodNumber,
      startsAt: targetLecture.startsAt.toISOString(),
      endsAt: targetLecture.endsAt.toISOString(),
      teacherId: targetLecture.teacherId,
      teacherName: targetLecture.teacherName,
      room: targetLecture.room,
      status: targetLecture.status,
    };
  }
}
