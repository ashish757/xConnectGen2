import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  BatchPartitionSummary,
  BatchSectionDetail,
  ErrorCode,
  GetBatchPartitionsQuery,
  GetBatchPartitionsResponse,
  ListBatchSectionsQuery,
  ListBatchSectionsResponse,
  SetBatchSectionsPayload,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UserStatus } from '../generated/prisma/client';

const PARTITION_REGEX = /^[A-Z0-9_-]{1,30}$/;
const CODE_REGEX = /^[A-Z0-9_-]{1,30}$/;

@Injectable()
export class SectionService {
  private readonly logger = new Logger(SectionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async setBatchSections(payload: SetBatchSectionsPayload): Promise<{
    success: boolean;
    assignedCount: number;
    unassignedCount: number;
  }> {
    const { actor, batchId, partition, assignments } = payload;

    const cleanPartition = (partition || '').trim().toUpperCase();
    if (!PARTITION_REGEX.test(cleanPartition)) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Invalid partition format '${partition}'. Must be 1-20 uppercase alphanumeric or hyphen characters.`,
      });
    }

    const batch = await this.prisma.batch.findUnique({
      where: { id: batchId },
      select: { id: true, code: true },
    });

    if (!batch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${batchId}' not found`,
      });
    }

    let assignedCount = 0;
    let unassignedCount = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const item of assignments) {
        const studentId = item.studentId;
        const rawCode = item.code ? item.code.trim().toUpperCase() : null;

        if (rawCode) {
          if (!CODE_REGEX.test(rawCode)) {
            throw new RpcException({
              code: ErrorCode.VALIDATION_FAILED,
              message: `Invalid section code format '${item.code}' for student '${studentId}'`,
            });
          }

          await tx.studentSection.upsert({
            where: {
              studentId_partition: {
                studentId,
                partition: cleanPartition,
              },
            },
            create: {
              studentId,
              partition: cleanPartition,
              code: rawCode,
            },
            update: {
              code: rawCode,
            },
          });

          if (cleanPartition === 'LAB') {
            const sub = rawCode === 'G1' || rawCode === 'G2' ? rawCode : null;
            await tx.student.update({
              where: { id: studentId },
              data: { subGroup: sub as any },
            });
          }

          assignedCount++;
        } else {
          await tx.studentSection.deleteMany({
            where: {
              studentId,
              partition: cleanPartition,
            },
          });

          if (cleanPartition === 'LAB') {
            await tx.student.update({
              where: { id: studentId },
              data: { subGroup: null },
            });
          }

          unassignedCount++;
        }
      }

      await this.auditService.record(
        {
          actor,
          action: 'BATCH_SECTIONS_UPDATED',
          entityType: 'Batch',
          entityId: batch.id,
          summary: `Updated sections for partition ${cleanPartition} in batch ${batch.code} (${assignedCount} assigned, ${unassignedCount} cleared)`,
          changes: [
            { field: 'partition', to: cleanPartition },
            { field: 'assignedCount', to: assignedCount },
            { field: 'unassignedCount', to: unassignedCount },
          ],
        },
        tx,
      );
    });

    this.logger.log(
      `Updated sections for partition ${cleanPartition} in batch ${batch.code}: assigned=${assignedCount}, cleared=${unassignedCount}`,
    );

    return {
      success: true,
      assignedCount,
      unassignedCount,
    };
  }

  async listBatchSections(
    query: ListBatchSectionsQuery,
  ): Promise<ListBatchSectionsResponse> {
    const { batchId, partition } = query;
    const cleanPartition = (partition || '').trim().toUpperCase();

    const batch = await this.prisma.batch.findUnique({
      where: { id: batchId },
      select: { id: true },
    });

    if (!batch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${batchId}' not found`,
      });
    }

    const students = await this.prisma.student.findMany({
      where: {
        batchId,
        status: UserStatus.ACTIVE,
      },
      include: {
        sections: {
          where: { partition: cleanPartition },
        },
      },
      orderBy: { admissionNumber: 'asc' },
    });

    const sectionMap = new Map<
      string,
      Array<{ id: string; name: string; admissionNumber: string }>
    >();
    const unassignedStudents: Array<{
      id: string;
      name: string;
      admissionNumber: string;
    }> = [];

    for (const s of students) {
      const studentSummary = {
        id: s.id,
        name: s.name,
        admissionNumber: s.admissionNumber,
      };

      const sectionCode =
        s.sections.length > 0 && s.sections[0].code
          ? s.sections[0].code
          : cleanPartition === 'LAB' && s.subGroup
          ? String(s.subGroup)
          : null;

      if (sectionCode) {
        if (!sectionMap.has(sectionCode)) {
          sectionMap.set(sectionCode, []);
        }
        sectionMap.get(sectionCode)!.push(studentSummary);
      } else {
        unassignedStudents.push(studentSummary);
      }
    }

    const sections: BatchSectionDetail[] = Array.from(sectionMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, sList]) => ({
        code,
        studentCount: sList.length,
        students: sList,
      }));

    return {
      partition: cleanPartition,
      sections,
      unassignedStudents,
    };
  }

  async getBatchPartitions(
    query: GetBatchPartitionsQuery,
  ): Promise<GetBatchPartitionsResponse> {
    const { batchId } = query;

    const batch = await this.prisma.batch.findUnique({
      where: { id: batchId },
      select: { id: true },
    });

    if (!batch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${batchId}' not found`,
      });
    }

    const rows = await this.prisma.studentSection.findMany({
      where: {
        student: {
          batchId,
          status: UserStatus.ACTIVE,
        },
      },
      select: {
        partition: true,
        code: true,
      },
    });

    const partitionMap = new Map<string, Map<string, number>>();

    for (const r of rows) {
      if (!partitionMap.has(r.partition)) {
        partitionMap.set(r.partition, new Map());
      }
      const codeMap = partitionMap.get(r.partition)!;
      codeMap.set(r.code, (codeMap.get(r.code) || 0) + 1);
    }

    if (!partitionMap.has('LAB')) {
      partitionMap.set('LAB', new Map());
    }
    const labMap = partitionMap.get('LAB')!;
    if (!labMap.has('G1')) {
      const g1Count = await this.prisma.student.count({
        where: { batchId, subGroup: 'G1', status: UserStatus.ACTIVE },
      });
      labMap.set('G1', g1Count);
    }
    if (!labMap.has('G2')) {
      const g2Count = await this.prisma.student.count({
        where: { batchId, subGroup: 'G2', status: UserStatus.ACTIVE },
      });
      labMap.set('G2', g2Count);
    }

    const partitions: BatchPartitionSummary[] = Array.from(
      partitionMap.entries(),
    )
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([part, codeMap]) => ({
        partition: part,
        sections: Array.from(codeMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([code, studentCount]) => ({
            code,
            studentCount,
          })),
      }));

    return { partitions };
  }
}
