import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ACADEMIC_CATALOG_PATTERNS,
  ActorContext,
  BANK_PATTERNS,
  BankDifficulty,
  BankDifficultyCounts,
  BankOptionResponse,
  BankQuestionDetail,
  CatalogListSubjectsResponse,
  CatalogTeachersByIdsResponse,
  CreateBankQuestionInput,
  DeleteBankQuestionInput,
  ErrorCode,
  GetBankQuestionQuery,
  ListBankQuestionsQuery,
  PaginatedBankQuestionsResponse,
  Role,
  SERVICES,
  SampleBankQuestionsInput,
  USER_CATALOG_PATTERNS,
  UpdateBankQuestionInput,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class BankService {
  private readonly logger = new Logger(BankService.name);
  private readonly defaultTimeoutMs: number;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  private async getTeacherName(actor: ActorContext): Promise<string> {
    try {
      const res = await firstValueFrom(
        this.userClient
          .send<CatalogTeachersByIdsResponse>(
            USER_CATALOG_PATTERNS.TEACHERS.BY_IDS,
            {
              teacherIds: [actor.userId],
              actor,
            },
          )
          .pipe(timeout(this.defaultTimeoutMs)),
      );

      const teacher = res?.teachers?.[0];
      if (teacher && teacher.name) {
        return teacher.name;
      }
    } catch {
      this.logger.warn(`Could not fetch teacher profile for ${actor.userId}`);
    }

    return 'Faculty';
  }

  private async getSubjectName(
    subjectCode: string,
    actor: ActorContext,
  ): Promise<string> {
    try {
      const res = await firstValueFrom(
        this.academicClient
          .send<CatalogListSubjectsResponse>(
            ACADEMIC_CATALOG_PATTERNS.SUBJECTS.LIST,
            { actor },
          )
          .pipe(timeout(this.defaultTimeoutMs)),
      );

      const subject = res?.items?.find(
        (s) => s.code.toLowerCase() === subjectCode.toLowerCase(),
      );

      if (subject) {
        return subject.name;
      }
    } catch {
      this.logger.warn(`Could not validate subject code ${subjectCode}`);
    }

    // Fallback to code if subject name lookup fails
    return subjectCode;
  }

  private validateOptions(options: Array<{ text: string; isCorrect: boolean }>): void {
    if (!options || options.length < 2 || options.length > 6) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'A question must have between 2 and 6 options',
      });
    }

    const correctCount = options.filter((o) => o.isCorrect === true).length;
    if (correctCount !== 1) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Exactly one option must be marked as correct',
      });
    }

    for (const opt of options) {
      if (!opt.text || !opt.text.trim()) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Option text cannot be empty',
        });
      }
    }
  }

  private mapQuestionDetail(q: any): BankQuestionDetail {
    const options: BankOptionResponse[] = (q.options || []).map((o: any) => ({
      id: o.id,
      position: o.position,
      text: o.text,
      imageUrl: o.imageUrl ?? null,
      isCorrect: o.isCorrect,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
    }));

    return {
      id: q.id,
      text: q.text,
      imageUrl: q.imageUrl ?? null,
      subjectCode: q.subjectCode,
      subjectName: q.subjectName,
      unit: q.unit,
      difficulty: (q.difficulty as BankDifficulty) ?? BankDifficulty.MEDIUM,
      isPrivate: q.isPrivate,
      authorTeacherId: q.authorTeacherId,
      authorName: q.authorName,
      collegeId: q.collegeId,
      optionsCount: options.length,
      options,
      createdAt: q.createdAt.toISOString(),
      updatedAt: q.updatedAt.toISOString(),
    };
  }

  async create(input: CreateBankQuestionInput): Promise<BankQuestionDetail> {
    if (!input.text || !input.text.trim()) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Question text must not be empty',
      });
    }

    if (!input.subjectCode || !input.subjectCode.trim()) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Subject code must not be empty',
      });
    }

    if (!input.unit || input.unit < 1 || input.unit > 5) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Unit must be between 1 and 5',
      });
    }

    this.validateOptions(input.options);

    const [authorName, subjectName] = await Promise.all([
      this.getTeacherName(input.actor),
      this.getSubjectName(input.subjectCode.trim(), input.actor),
    ]);

    const created = await this.prisma.bankQuestion.create({
      data: {
        text: input.text.trim(),
        imageUrl: input.imageUrl || null,
        subjectCode: input.subjectCode.trim().toUpperCase(),
        subjectName,
        unit: input.unit,
        difficulty: input.difficulty ?? BankDifficulty.MEDIUM,
        isPrivate: input.isPrivate ?? false,
        authorTeacherId: input.actor.userId,
        authorName,
        options: {
          create: input.options.map((opt, idx) => ({
            position: idx + 1,
            text: opt.text.trim(),
            imageUrl: opt.imageUrl || null,
            isCorrect: opt.isCorrect,
          })),
        },
      },
      include: {
        options: {
          orderBy: { position: 'asc' },
        },
      },
    });

    this.logger.log(
      `Operation: ${BANK_PATTERNS.CREATE}, questionId: ${created.id}`,
    );

    return this.mapQuestionDetail(created);
  }

  async update(input: UpdateBankQuestionInput): Promise<BankQuestionDetail> {
    const existing = await this.prisma.bankQuestion.findUnique({
      where: { id: input.id },
      include: { options: true },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Question with ID '${input.id}' not found in question bank`,
      });
    }

    if (
      existing.authorTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have permission to edit this question',
      });
    }

    const data: any = {};

    if (input.text !== undefined) {
      if (!input.text.trim()) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Question text must not be empty',
        });
      }
      data.text = input.text.trim();
    }

    if (input.imageUrl !== undefined) {
      data.imageUrl = input.imageUrl || null;
    }

    if (input.unit !== undefined) {
      if (input.unit < 1 || input.unit > 5) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Unit must be between 1 and 5',
        });
      }
      data.unit = input.unit;
    }

    if (input.isPrivate !== undefined) {
      data.isPrivate = input.isPrivate;
    }

    if (input.difficulty !== undefined) {
      data.difficulty = input.difficulty;
    }

    if (input.subjectCode !== undefined && input.subjectCode.trim() !== existing.subjectCode) {
      data.subjectCode = input.subjectCode.trim().toUpperCase();
      data.subjectName = await this.getSubjectName(data.subjectCode, input.actor);
    }

    if (input.options) {
      this.validateOptions(input.options);

      await this.prisma.$transaction(async (tx) => {
        await tx.bankOption.deleteMany({
          where: { bankQuestionId: input.id },
        });

        for (let idx = 0; idx < input.options!.length; idx++) {
          const opt = input.options![idx];
          await tx.bankOption.create({
            data: {
              bankQuestionId: input.id,
              position: idx + 1,
              text: opt.text.trim(),
              imageUrl: opt.imageUrl || null,
              isCorrect: opt.isCorrect,
            },
          });
        }

        if (Object.keys(data).length > 0) {
          await tx.bankQuestion.update({
            where: { id: input.id },
            data,
          });
        }
      });
    } else if (Object.keys(data).length > 0) {
      await this.prisma.bankQuestion.update({
        where: { id: input.id },
        data,
      });
    }

    const updated = await this.prisma.bankQuestion.findUnique({
      where: { id: input.id },
      include: {
        options: {
          orderBy: { position: 'asc' },
        },
      },
    });

    this.logger.log(
      `Operation: ${BANK_PATTERNS.UPDATE}, questionId: ${input.id}`,
    );

    return this.mapQuestionDetail(updated);
  }

  async get(query: GetBankQuestionQuery): Promise<BankQuestionDetail> {
    const question = await this.prisma.bankQuestion.findUnique({
      where: { id: query.id },
      include: {
        options: {
          orderBy: { position: 'asc' },
        },
      },
    });

    if (!question) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Question with ID '${query.id}' not found in question bank`,
      });
    }

    if (
      question.isPrivate &&
      question.authorTeacherId !== query.actor.userId &&
      query.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'This question is private to its author',
      });
    }

    return this.mapQuestionDetail(question);
  }

  async list(query: ListBankQuestionsQuery): Promise<PaginatedBankQuestionsResponse> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: any = {};

    // Visibility filter
    if (query.actor.role !== Role.SUPER_ADMIN) {
      if (query.onlyMine) {
        where.authorTeacherId = query.actor.userId;
      } else {
        where.OR = [
          { isPrivate: false },
          { authorTeacherId: query.actor.userId },
        ];
      }
    } else if (query.onlyMine) {
      where.authorTeacherId = query.actor.userId;
    }

    // Subject filter
    if (query.subjectCode && query.subjectCode.trim()) {
      where.subjectCode = query.subjectCode.trim().toUpperCase();
    }

    // Unit filter (single or multi-select)
    if (query.units && Array.isArray(query.units) && query.units.length > 0) {
      where.unit = { in: query.units.map(Number) };
    } else if (query.unit) {
      where.unit = Number(query.unit);
    }

    // Difficulty filter
    if (query.difficulty) {
      where.difficulty = query.difficulty;
    }

    // Text search filter
    if (query.search && query.search.trim()) {
      where.text = {
        contains: query.search.trim(),
        mode: 'insensitive',
      };
    }

    const [total, items] = await Promise.all([
      this.prisma.bankQuestion.count({ where }),
      this.prisma.bankQuestion.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          options: {
            orderBy: { position: 'asc' },
          },
        },
      }),
    ]);

    this.logger.log(
      `Operation: ${BANK_PATTERNS.LIST}, count: ${items.length}, total: ${total}`,
    );

    return {
      items: items.map((q) => this.mapQuestionDetail(q)),
      total,
      page,
      pageSize,
    };
  }

  async delete(input: DeleteBankQuestionInput): Promise<{ success: boolean; id: string }> {
    const existing = await this.prisma.bankQuestion.findUnique({
      where: { id: input.id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Question with ID '${input.id}' not found in question bank`,
      });
    }

    if (
      existing.authorTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have permission to delete this question',
      });
    }

    await this.prisma.bankQuestion.delete({
      where: { id: input.id },
    });

    this.logger.log(
      `Operation: ${BANK_PATTERNS.DELETE}, questionId: ${input.id}`,
    );

    return {
      success: true,
      id: input.id,
    };
  }

  private buildVisibilityWhere(actor: ActorContext): Record<string, any> {
    if (actor.role === Role.SUPER_ADMIN) {
      return {};
    }
    return {
      OR: [{ isPrivate: false }, { authorTeacherId: actor.userId }],
    };
  }

  async getCountsBySubject(
    subjectCode: string,
    actor: ActorContext,
  ): Promise<BankDifficultyCounts> {
    const normalizedSubject = (subjectCode || '').trim().toUpperCase();
    if (!normalizedSubject) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'subjectCode is required',
      });
    }

    const grouped = await this.prisma.bankQuestion.groupBy({
      by: ['difficulty'],
      where: {
        ...this.buildVisibilityWhere(actor),
        subjectCode: normalizedSubject,
      },
      _count: { _all: true },
    });

    const counts: BankDifficultyCounts = {
      subjectCode: normalizedSubject,
      EASY: 0,
      MEDIUM: 0,
      HARD: 0,
      total: 0,
    };

    for (const row of grouped) {
      const diff = row.difficulty as BankDifficulty;
      const c = row._count._all;
      if (diff === BankDifficulty.EASY) counts.EASY = c;
      else if (diff === BankDifficulty.MEDIUM) counts.MEDIUM = c;
      else if (diff === BankDifficulty.HARD) counts.HARD = c;
      counts.total += c;
    }

    return counts;
  }

  async sampleQuestions(
    input: SampleBankQuestionsInput,
  ): Promise<BankQuestionDetail[]> {
    const normalizedSubject = (input.subjectCode || '').trim().toUpperCase();
    if (!normalizedSubject) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'subjectCode is required',
      });
    }

    const requestedTotal =
      (input.easyCount || 0) + (input.mediumCount || 0) + (input.hardCount || 0);
    if (requestedTotal <= 0) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Total requested questions must be at least 1',
      });
    }

    const tiers: Array<{ difficulty: BankDifficulty; count: number; label: string }> = [
      { difficulty: BankDifficulty.EASY, count: input.easyCount || 0, label: 'Easy' },
      { difficulty: BankDifficulty.MEDIUM, count: input.mediumCount || 0, label: 'Medium' },
      { difficulty: BankDifficulty.HARD, count: input.hardCount || 0, label: 'Hard' },
    ];

    const excludeSet = input.excludeIds?.length ? input.excludeIds : undefined;
    const pickedIds: string[] = [];

    for (const tier of tiers) {
      if (tier.count <= 0) continue;

      const candidates = await this.prisma.bankQuestion.findMany({
        where: {
          ...this.buildVisibilityWhere(input.actor),
          subjectCode: normalizedSubject,
          difficulty: tier.difficulty,
          ...(excludeSet ? { id: { notIn: excludeSet } } : {}),
        },
        select: { id: true },
      });

      if (candidates.length < tier.count) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Requested ${tier.count} ${tier.label} question(s), but only ${candidates.length} available in ${normalizedSubject}`,
        });
      }

      // Fisher-Yates shuffle
      const pool = candidates.map((c) => c.id);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      pickedIds.push(...pool.slice(0, tier.count));
    }

    const rows = await this.prisma.bankQuestion.findMany({
      where: { id: { in: pickedIds } },
      include: {
        options: { orderBy: { position: 'asc' } },
      },
    });

    const rowMap = new Map(rows.map((r) => [r.id, this.mapQuestionDetail(r)]));
    return pickedIds
      .map((id) => rowMap.get(id))
      .filter((item): item is BankQuestionDetail => Boolean(item));
  }
}
