import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import {
  AddGroupSubjectPayload,
  AuditAction,
  CatalogBatchGroupsByIdsResponse,
  ErrorCode,
  GetGroupSubjectsPayload,
  GroupSubjectItem,
  GroupSubjectsGroupView,
  InvalidSlotReportItem,
  InvalidSlotsReportResponse,
  SERVICES,
  SetGroupSubjectsPayload,
  SwapGroupSubjectsPayload,
  TimetableStatus,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class GroupSubjectService {
  private readonly logger = new Logger(GroupSubjectService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
  ) {}

  private mapItem(row: any): GroupSubjectItem {
    return {
      id: row.id,
      batchGroupId: row.batchGroupId,
      batchGroupName: row.batchGroupName,
      subjectId: row.subjectId,
      subjectCode: row.subject?.code || '',
      subjectName: row.subject?.name || '',
      departmentId: row.subject?.departmentId,
      active: row.subject?.active ?? true,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async resolveBatchGroup(actor: any, groupId: string): Promise<{ id: string; name: string }> {
    try {
      const res = await firstValueFrom(
        this.userClient
          .send<CatalogBatchGroupsByIdsResponse>(
            USER_CATALOG_PATTERNS.BATCH_GROUPS.BY_IDS,
            { actor, ids: [groupId] },
          )
          .pipe(timeout(5000)),
      );

      const group = res?.groups?.find((g) => g.id === groupId);
      if (!group) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Batch group with ID '${groupId}' not found`,
        });
      }
      return group;
    } catch (err: any) {
      if (err instanceof RpcException) throw err;
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch group lookup failed for ID '${groupId}': ${err.message || 'not found'}`,
      });
    }
  }

  async get(payload: GetGroupSubjectsPayload): Promise<GroupSubjectItem[]> {
    const rows = await this.prisma.groupSubject.findMany({
      where: { batchGroupId: payload.batchGroupId },
      include: { subject: true },
      orderBy: { subject: { code: 'asc' } },
    });

    return rows.map((r) => this.mapItem(r));
  }

  async listAll(): Promise<GroupSubjectsGroupView[]> {
    const rows = await this.prisma.groupSubject.findMany({
      include: { subject: true },
      orderBy: [{ batchGroupName: 'asc' }, { subject: { code: 'asc' } }],
    });

    const groupsMap = new Map<string, { batchGroupId: string; batchGroupName: string; subjects: GroupSubjectItem[] }>();

    for (const row of rows) {
      if (!groupsMap.has(row.batchGroupId)) {
        groupsMap.set(row.batchGroupId, {
          batchGroupId: row.batchGroupId,
          batchGroupName: row.batchGroupName,
          subjects: [],
        });
      }
      groupsMap.get(row.batchGroupId)!.subjects.push(this.mapItem(row));
    }

    return Array.from(groupsMap.values());
  }

  async set(payload: SetGroupSubjectsPayload): Promise<GroupSubjectItem[]> {
    const group = await this.resolveBatchGroup(payload.actor, payload.batchGroupId);
    const uniqueSubjectIds = Array.from(new Set(payload.subjectIds || []));

    // Validate all subjects exist and are active
    if (uniqueSubjectIds.length > 0) {
      const subjects = await this.prisma.subject.findMany({
        where: { id: { in: uniqueSubjectIds } },
      });

      const foundMap = new Map(subjects.map((s) => [s.id, s]));
      for (const sId of uniqueSubjectIds) {
        const sub = foundMap.get(sId);
        if (!sub) {
          throw new RpcException({
            code: ErrorCode.NOT_FOUND,
            message: `Subject with ID '${sId}' not found`,
          });
        }
        if (!sub.active) {
          throw new RpcException({
            code: ErrorCode.CONFLICT,
            message: `Subject '${sub.code}' (${sub.name}) is inactive and cannot be assigned to group subjects`,
          });
        }
      }
    }

    const previousRows = await this.prisma.groupSubject.findMany({
      where: { batchGroupId: payload.batchGroupId },
      select: { subjectId: true },
    });
    const previousSubjectIds = previousRows.map((r) => r.subjectId);

    await this.prisma.$transaction(async (tx) => {
      await tx.groupSubject.deleteMany({
        where: { batchGroupId: payload.batchGroupId },
      });

      if (uniqueSubjectIds.length > 0) {
        await tx.groupSubject.createMany({
          data: uniqueSubjectIds.map((sId) => ({
            batchGroupId: group.id,
            batchGroupName: group.name,
            subjectId: sId,
          })),
        });
      }

      await this.auditService.record(
        {
          actor: payload.actor,
          action: AuditAction.GROUP_SUBJECTS_SET,
          entityType: 'GroupSubject',
          entityId: group.id,
          summary: `Updated subject list for batch group ${group.name} (${uniqueSubjectIds.length} subjects)`,
          changes: [
            {
              field: 'subjectIds',
              from: previousSubjectIds,
              to: uniqueSubjectIds,
            },
          ],
        },
        tx,
      );
    });

    return this.get(payload);
  }

  async add(payload: AddGroupSubjectPayload): Promise<GroupSubjectItem[]> {
    const group = await this.resolveBatchGroup(payload.actor, payload.batchGroupId);

    const subject = await this.prisma.subject.findUnique({
      where: { id: payload.subjectId },
    });

    if (!subject) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Subject with ID '${payload.subjectId}' not found`,
      });
    }

    if (!subject.active) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Subject '${subject.code}' (${subject.name}) is inactive and cannot be added`,
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.groupSubject.upsert({
        where: {
          batchGroupId_subjectId: {
            batchGroupId: group.id,
            subjectId: subject.id,
          },
        },
        create: {
          batchGroupId: group.id,
          batchGroupName: group.name,
          subjectId: subject.id,
        },
        update: {
          batchGroupName: group.name,
        },
      });

      await this.auditService.record(
        {
          actor: payload.actor,
          action: AuditAction.GROUP_SUBJECT_ADDED,
          entityType: 'GroupSubject',
          entityId: group.id,
          summary: `Added subject ${subject.code} to batch group ${group.name}`,
          changes: [{ field: 'subjectId', to: subject.id }],
        },
        tx,
      );
    });

    return this.get({ actor: payload.actor, batchGroupId: payload.batchGroupId });
  }

  async swap(payload: SwapGroupSubjectsPayload): Promise<{ success: boolean; message: string }> {
    if (payload.group1Id === payload.group2Id) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Cannot swap a group with itself',
      });
    }

    const [group1, group2] = await Promise.all([
      this.resolveBatchGroup(payload.actor, payload.group1Id),
      this.resolveBatchGroup(payload.actor, payload.group2Id),
    ]);

    const [group1Subjects, group2Subjects] = await Promise.all([
      this.prisma.groupSubject.findMany({
        where: { batchGroupId: group1.id },
        select: { subjectId: true },
      }),
      this.prisma.groupSubject.findMany({
        where: { batchGroupId: group2.id },
        select: { subjectId: true },
      }),
    ]);

    const group1SubjectIds = group1Subjects.map((s) => s.subjectId);
    const group2SubjectIds = group2Subjects.map((s) => s.subjectId);

    await this.prisma.$transaction(async (tx) => {
      await tx.groupSubject.deleteMany({
        where: { batchGroupId: { in: [group1.id, group2.id] } },
      });

      if (group2SubjectIds.length > 0) {
        await tx.groupSubject.createMany({
          data: group2SubjectIds.map((sId) => ({
            batchGroupId: group1.id,
            batchGroupName: group1.name,
            subjectId: sId,
          })),
        });
      }

      if (group1SubjectIds.length > 0) {
        await tx.groupSubject.createMany({
          data: group1SubjectIds.map((sId) => ({
            batchGroupId: group2.id,
            batchGroupName: group2.name,
            subjectId: sId,
          })),
        });
      }

      await this.auditService.record(
        {
          actor: payload.actor,
          action: AuditAction.GROUP_SUBJECTS_SWAPPED,
          entityType: 'GroupSubject',
          entityId: `${group1.id}_${group2.id}`,
          summary: `Swapped subject lists between ${group1.name} and ${group2.name}`,
          changes: [
            {
              field: 'group1SubjectIds',
              from: group1SubjectIds,
              to: group2SubjectIds,
            },
            {
              field: 'group2SubjectIds',
              from: group2SubjectIds,
              to: group1SubjectIds,
            },
          ],
        },
        tx,
      );
    });

    return {
      success: true,
      message: `Successfully swapped subject lists between ${group1.name} and ${group2.name}`,
    };
  }

  async reportInvalidSlots(): Promise<InvalidSlotsReportResponse> {
    const activeTimetables = await this.prisma.timetable.findMany({
      where: {
        status: TimetableStatus.ACTIVE,
        batchGroupId: { not: null },
      },
      include: {
        slots: {
          include: {
            subject: true,
          },
        },
      },
    });

    const distinctGroupIds = Array.from(
      new Set(activeTimetables.map((t) => t.batchGroupId).filter(Boolean) as string[]),
    );

    const groupSubjects = await this.prisma.groupSubject.findMany({
      where: {
        batchGroupId: { in: distinctGroupIds },
      },
      select: {
        batchGroupId: true,
        subjectId: true,
      },
    });

    const allowedMap = new Map<string, Set<string>>();
    for (const gs of groupSubjects) {
      if (!allowedMap.has(gs.batchGroupId)) {
        allowedMap.set(gs.batchGroupId, new Set());
      }
      allowedMap.get(gs.batchGroupId)!.add(gs.subjectId);
    }

    const invalidSlots: InvalidSlotReportItem[] = [];

    for (const tt of activeTimetables) {
      if (!tt.batchGroupId) continue;
      const allowed = allowedMap.get(tt.batchGroupId) || new Set<string>();

      for (const slot of tt.slots) {
        if (!allowed.has(slot.subjectId)) {
          invalidSlots.push({
            slotId: slot.id,
            timetableId: tt.id,
            timetableName: tt.name,
            batchId: tt.batchId,
            batchCode: tt.batchCode,
            batchGroupId: tt.batchGroupId,
            batchGroupName: tt.batchGroupName,
            dayOfWeek: slot.dayOfWeek,
            periodNumber: slot.periodNumber,
            subjectId: slot.subjectId,
            subjectCode: slot.subject?.code || slot.subjectCode,
            subjectName: slot.subject?.name || slot.subjectName,
          });
        }
      }
    }

    return {
      count: invalidSlots.length,
      invalidSlots,
    };
  }
}
