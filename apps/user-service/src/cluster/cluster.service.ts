import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  AuditAction,
  AuditChange,
  ClusterResponse,
  CreateClusterInput,
  ErrorCode,
  ListClustersQuery,
  PaginatedResult,
  UpdateClusterInput,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class ClusterService {
  private readonly logger = new Logger(ClusterService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService?: AuditService,
  ) {}

  private async executeInTx<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    if (typeof this.prisma.$transaction === 'function') {
      return this.prisma.$transaction(fn);
    }
    return fn(this.prisma);
  }

  private mapResponse(cluster: {
    id: string;
    year: number;
    name: string;
    createdAt: Date;
    updatedAt: Date;
  }): ClusterResponse {
    return {
      id: cluster.id,
      year: cluster.year,
      name: cluster.name,
      createdAt: cluster.createdAt.toISOString(),
      updatedAt: cluster.updatedAt.toISOString(),
    };
  }

  async create(data: CreateClusterInput): Promise<ClusterResponse> {
    const existing = await this.prisma.cluster.findFirst({
      where: {
        year: data.year,
        name: data.name,
      },
    });

    if (existing) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Cluster with name '${data.name}' already exists for year ${data.year}`,
      });
    }

    const created = await this.executeInTx(async (tx) => {
      const cls = await tx.cluster.create({
        data: {
          year: data.year,
          name: data.name,
        },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.CLUSTER_CREATED,
            entityType: 'Cluster',
            entityId: cls.id,
            summary: `Created cluster ${cls.name} (${cls.year})`,
            changes: [
              { field: 'name', to: cls.name },
              { field: 'year', to: cls.year },
            ],
          },
          tx,
        );
      }
      return cls;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.CLUSTER.CREATE}, entityId: ${created.id}`,
    );
    return this.mapResponse(created);
  }

  async update(data: UpdateClusterInput): Promise<ClusterResponse> {
    const existing = await this.prisma.cluster.findUnique({
      where: { id: data.id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Cluster with ID '${data.id}' not found`,
      });
    }

    const newYear = data.year !== undefined ? data.year : existing.year;
    const newName = data.name !== undefined ? data.name : existing.name;

    if (data.year !== undefined || data.name !== undefined) {
      const duplicate = await this.prisma.cluster.findFirst({
        where: {
          id: { not: data.id },
          year: newYear,
          name: newName,
        },
      });

      if (duplicate) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cluster with name '${newName}' already exists for year ${newYear}`,
        });
      }
    }

    const changes: AuditChange[] = [];
    if (data.name !== undefined && data.name !== existing.name) {
      changes.push({ field: 'name', from: existing.name, to: data.name });
    }
    if (data.year !== undefined && data.year !== existing.year) {
      changes.push({ field: 'year', from: existing.year, to: data.year });
    }

    const updated = await this.executeInTx(async (tx) => {
      const cls = await tx.cluster.update({
        where: { id: data.id },
        data: {
          ...(data.year !== undefined ? { year: data.year } : {}),
          ...(data.name !== undefined ? { name: data.name } : {}),
        },
      });

      if (this.auditService && changes.length > 0) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.CLUSTER_UPDATED,
            entityType: 'Cluster',
            entityId: cls.id,
            summary: `Updated cluster ${cls.name}`,
            changes,
          },
          tx,
        );
      }
      return cls;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.CLUSTER.UPDATE}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async get(id: string): Promise<ClusterResponse> {
    const cluster = await this.prisma.cluster.findUnique({
      where: { id },
    });

    if (!cluster) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Cluster with ID '${id}' not found`,
      });
    }

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.CLUSTER.GET}, entityId: ${id}`,
    );
    return this.mapResponse(cluster);
  }

  async list(
    query: ListClustersQuery,
  ): Promise<PaginatedResult<ClusterResponse>> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: Prisma.ClusterWhereInput = {};
    if (query.year !== undefined) {
      where.year = query.year;
    }

    const [total, items] = await Promise.all([
      this.prisma.cluster.count({ where }),
      this.prisma.cluster.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [{ year: 'asc' }, { name: 'asc' }],
      }),
    ]);

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.CLUSTER.LIST}, count: ${items.length}`,
    );

    return {
      items: items.map((item) => this.mapResponse(item)),
      total,
      page,
      pageSize,
    };
  }
}
