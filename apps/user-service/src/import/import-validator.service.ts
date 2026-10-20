import { Injectable } from '@nestjs/common';
import {
  BatchStatus,
  ImportPlannedAction,
  ImportRowError,
  ImportRowStatus,
  StudentImportRowFields,
  SubGroup,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { RawRowData } from './import.types';

export interface ValidatedRowResult {
  rowNumber: number;
  raw: Record<string, string>;
  normalized: StudentImportRowFields | null;
  status: ImportRowStatus;
  plannedAction: ImportPlannedAction | null;
  errors: ImportRowError[];
}

@Injectable()
export class ImportValidatorService {
  constructor(private readonly prisma: PrismaService) {}

  async validateStudentRows(rawRows: RawRowData[]): Promise<ValidatedRowResult[]> {
    // 1. Gather all batches from DB to match case-insensitively
    const activeBatches = await this.prisma.batch.findMany({
      where: { status: BatchStatus.ACTIVE },
      select: { id: true, code: true },
    });
    const batchMap = new Map<string, { id: string; code: string }>();
    activeBatches.forEach((b) => {
      batchMap.set(b.code.toLowerCase(), b);
    });

    // 2. Identify in-file duplicate admission numbers and emails
    const admissionCounts = new Map<string, number>();
    const emailCounts = new Map<string, number>();

    rawRows.forEach((r) => {
      const adm = (r.raw['admission_number'] || '').trim();
      if (adm) {
        admissionCounts.set(adm, (admissionCounts.get(adm) || 0) + 1);
      }
      const email = (r.raw['college_email'] || '').trim().toLowerCase();
      if (email) {
        emailCounts.set(email, (emailCounts.get(email) || 0) + 1);
      }
    });

    // 3. Query existing students from DB for admission numbers and emails in bulk
    const fileAdmissionNumbers = Array.from(admissionCounts.keys());
    const fileEmails = Array.from(emailCounts.keys());

    const [existingStudentsByAdm, existingStudentsByEmail] = await Promise.all([
      fileAdmissionNumbers.length > 0
        ? this.prisma.student.findMany({
            where: { admissionNumber: { in: fileAdmissionNumbers } },
            select: { id: true, admissionNumber: true, collegeEmail: true, batchId: true },
          })
        : [],
      fileEmails.length > 0
        ? this.prisma.student.findMany({
            where: { collegeEmail: { in: fileEmails } },
            select: { id: true, admissionNumber: true, collegeEmail: true },
          })
        : [],
    ]);

    const studentByAdmMap = new Map<string, { id: string; admissionNumber: string; collegeEmail: string }>();
    existingStudentsByAdm.forEach((s) => {
      studentByAdmMap.set(s.admissionNumber, s);
    });

    const studentByEmailMap = new Map<string, { id: string; admissionNumber: string; collegeEmail: string }>();
    existingStudentsByEmail.forEach((s) => {
      studentByEmailMap.set(s.collegeEmail.toLowerCase(), s);
    });

    // 4. Validate each row
    const results: ValidatedRowResult[] = [];

    for (const r of rawRows) {
      const errors: ImportRowError[] = [];

      // Name: trim and collapse whitespace
      const rawName = (r.raw['name'] || '').trim();
      const cleanedName = rawName.replace(/\s+/g, ' ');
      if (!cleanedName) {
        errors.push({
          field: 'name',
          code: 'MISSING_FIELD',
          message: 'Name is required',
        });
      }

      // Admission number: trimmed only
      const rawAdm = (r.raw['admission_number'] || '').trim();
      if (!rawAdm) {
        errors.push({
          field: 'admissionNumber',
          code: 'MISSING_FIELD',
          message: 'Admission number is required',
        });
      } else if ((admissionCounts.get(rawAdm) || 0) > 1) {
        errors.push({
          field: 'admissionNumber',
          code: 'DUPLICATE_IN_FILE',
          message: `Duplicate admission number '${rawAdm}' in file`,
        });
      }

      // College email: trimmed, lowercase
      const rawEmail = (r.raw['college_email'] || '').trim().toLowerCase();
      if (!rawEmail) {
        errors.push({
          field: 'collegeEmail',
          code: 'MISSING_FIELD',
          message: 'College email is required',
        });
      } else {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(rawEmail)) {
          errors.push({
            field: 'collegeEmail',
            code: 'BAD_FORMAT',
            message: 'College email must be a valid email address',
          });
        } else if ((emailCounts.get(rawEmail) || 0) > 1) {
          errors.push({
            field: 'collegeEmail',
            code: 'DUPLICATE_IN_FILE',
            message: `Duplicate email '${rawEmail}' in file`,
          });
        } else {
          // Check DB collision: email already used by a DIFFERENT student
          const existingEmailStudent = studentByEmailMap.get(rawEmail);
          if (existingEmailStudent && existingEmailStudent.admissionNumber !== rawAdm) {
            errors.push({
              field: 'collegeEmail',
              code: 'EMAIL_EXISTS',
              message: `Email '${rawEmail}' is already used by student '${existingEmailStudent.admissionNumber}'`,
            });
          }
        }
      }

      // Phone: strip spaces and dashes; check scientific notation
      const rawPhone = (r.raw['phone'] || '').trim();
      if (!rawPhone) {
        errors.push({
          field: 'phone',
          code: 'MISSING_FIELD',
          message: 'Phone is required',
        });
      } else if (r.hasScientificPhone || /[eE][+-]?\d+/.test(rawPhone)) {
        errors.push({
          field: 'phone',
          code: 'BAD_FORMAT',
          message: 'Phone number in scientific notation is not allowed',
        });
      } else {
        const cleanedPhone = rawPhone.replace(/[\s\-]/g, '');
        const phoneRegex = /^(\+91)?[0-9]{10}$/;
        if (!phoneRegex.test(cleanedPhone)) {
          errors.push({
            field: 'phone',
            code: 'BAD_FORMAT',
            message: 'Phone must be a valid 10-digit number or +91 followed by 10 digits',
          });
        }
      }

      // Batch code: matched case-insensitively to existing active batch
      const rawBatch = (r.raw['batch_code'] || '').trim();
      let matchedBatchCode = rawBatch;
      if (!rawBatch) {
        errors.push({
          field: 'batchCode',
          code: 'MISSING_FIELD',
          message: 'Batch code is required',
        });
      } else {
        const matched = batchMap.get(rawBatch.toLowerCase());
        if (!matched) {
          errors.push({
            field: 'batchCode',
            code: 'UNKNOWN_BATCH',
            message: `Batch '${rawBatch}' not found or is not active`,
          });
        } else {
          matchedBatchCode = matched.code;
        }
      }

      // Sub-group: optional, G1 or G2 case-insensitive
      const rawSubGroup = (r.raw['sub_group'] || '').trim();
      let subGroup: SubGroup | null = null;
      if (rawSubGroup) {
        const upperSub = rawSubGroup.toUpperCase();
        if (upperSub === 'G1' || upperSub === 'G2') {
          subGroup = upperSub as SubGroup;
        } else {
          errors.push({
            field: 'subGroup',
            code: 'BAD_FORMAT',
            message: `Sub-group must be G1 or G2, received '${rawSubGroup}'`,
          });
        }
      }

      // Planned action: INSERT vs UPDATE based on admission number in DB
      let plannedAction: ImportPlannedAction | null = null;
      if (rawAdm) {
        plannedAction = studentByAdmMap.has(rawAdm)
          ? ImportPlannedAction.UPDATE
          : ImportPlannedAction.INSERT;
      }

      const status = errors.length > 0 ? ImportRowStatus.ERROR : ImportRowStatus.VALID;

      const normalized: StudentImportRowFields = {
        admissionNumber: rawAdm,
        name: cleanedName,
        phone: rawPhone.replace(/[\s\-]/g, ''),
        collegeEmail: rawEmail,
        batchCode: matchedBatchCode,
        subGroup,
      };

      results.push({
        rowNumber: r.rowNumber,
        raw: r.raw,
        normalized,
        status,
        plannedAction: status === ImportRowStatus.VALID ? plannedAction : null,
        errors,
      });
    }

    return results;
  }

  async validateSingleRow(
    jobId: string,
    rowId: string,
    updatedFields: Partial<StudentImportRowFields>,
  ): Promise<{
    normalized: StudentImportRowFields;
    status: ImportRowStatus;
    plannedAction: ImportPlannedAction | null;
    errors: ImportRowError[];
  }> {
    // 1. Fetch current row
    const currentRow = await this.prisma.importRow.findUnique({
      where: { id: rowId },
    });
    if (!currentRow || currentRow.jobId !== jobId) {
      throw new Error('Row not found in job');
    }

    // Merge current normalized fields with updated fields
    const currentNorm = (currentRow.normalized as any) || {};
    const merged: StudentImportRowFields = {
      admissionNumber: (updatedFields.admissionNumber !== undefined
        ? updatedFields.admissionNumber
        : currentNorm.admissionNumber || ''
      ).trim(),
      name: (updatedFields.name !== undefined
        ? updatedFields.name
        : currentNorm.name || ''
      )
        .trim()
        .replace(/\s+/g, ' '),
      phone: (updatedFields.phone !== undefined
        ? updatedFields.phone
        : currentNorm.phone || ''
      )
        .replace(/[\s\-]/g, '')
        .trim(),
      collegeEmail: (updatedFields.collegeEmail !== undefined
        ? updatedFields.collegeEmail
        : currentNorm.collegeEmail || ''
      )
        .trim()
        .toLowerCase(),
      batchCode: (updatedFields.batchCode !== undefined
        ? updatedFields.batchCode
        : currentNorm.batchCode || ''
      ).trim(),
      subGroup:
        updatedFields.subGroup !== undefined
          ? (updatedFields.subGroup as SubGroup | null)
          : currentNorm.subGroup || null,
    };

    const errors: ImportRowError[] = [];

    // Name check
    if (!merged.name) {
      errors.push({
        field: 'name',
        code: 'MISSING_FIELD',
        message: 'Name is required',
      });
    }

    // Admission number check
    if (!merged.admissionNumber) {
      errors.push({
        field: 'admissionNumber',
        code: 'MISSING_FIELD',
        message: 'Admission number is required',
      });
    }

    // Email check
    if (!merged.collegeEmail) {
      errors.push({
        field: 'collegeEmail',
        code: 'MISSING_FIELD',
        message: 'College email is required',
      });
    } else {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(merged.collegeEmail)) {
        errors.push({
          field: 'collegeEmail',
          code: 'BAD_FORMAT',
          message: 'College email must be a valid email address',
        });
      }
    }

    // Phone check
    if (!merged.phone) {
      errors.push({
        field: 'phone',
        code: 'MISSING_FIELD',
        message: 'Phone is required',
      });
    } else if (/[eE][+-]?\d+/.test(merged.phone)) {
      errors.push({
        field: 'phone',
        code: 'BAD_FORMAT',
        message: 'Phone number in scientific notation is not allowed',
      });
    } else {
      const phoneRegex = /^(\+91)?[0-9]{10}$/;
      if (!phoneRegex.test(merged.phone)) {
        errors.push({
          field: 'phone',
          code: 'BAD_FORMAT',
          message: 'Phone must be a valid 10-digit number or +91 followed by 10 digits',
        });
      }
    }

    // Batch code check against DB
    let matchedBatchCode = merged.batchCode;
    if (!merged.batchCode) {
      errors.push({
        field: 'batchCode',
        code: 'MISSING_FIELD',
        message: 'Batch code is required',
      });
    } else {
      const activeBatches = await this.prisma.batch.findMany({
        where: { status: BatchStatus.ACTIVE },
        select: { id: true, code: true },
      });
      const matched = activeBatches.find(
        (b) => b.code.toLowerCase() === merged.batchCode.toLowerCase(),
      );
      if (!matched) {
        errors.push({
          field: 'batchCode',
          code: 'UNKNOWN_BATCH',
          message: `Batch '${merged.batchCode}' not found or is not active`,
        });
      } else {
        matchedBatchCode = matched.code;
      }
    }
    merged.batchCode = matchedBatchCode;

    // SubGroup check
    if (merged.subGroup) {
      const upper = String(merged.subGroup).toUpperCase();
      if (upper === 'G1' || upper === 'G2') {
        merged.subGroup = upper as SubGroup;
      } else {
        errors.push({
          field: 'subGroup',
          code: 'BAD_FORMAT',
          message: 'Sub-group must be G1 or G2',
        });
      }
    }

    // Check duplicate in other rows of this job (ignoring REMOVED rows)
    const otherRows = await this.prisma.importRow.findMany({
      where: {
        jobId,
        id: { not: rowId },
        status: { not: ImportRowStatus.REMOVED },
      },
      select: { normalized: true },
    });

    for (const other of otherRows) {
      const norm = other.normalized as any;
      if (!norm) continue;
      if (
        merged.admissionNumber &&
        norm.admissionNumber &&
        norm.admissionNumber === merged.admissionNumber
      ) {
        errors.push({
          field: 'admissionNumber',
          code: 'DUPLICATE_IN_FILE',
          message: `Duplicate admission number '${merged.admissionNumber}' in job`,
        });
      }
      if (
        merged.collegeEmail &&
        norm.collegeEmail &&
        norm.collegeEmail.toLowerCase() === merged.collegeEmail
      ) {
        errors.push({
          field: 'collegeEmail',
          code: 'DUPLICATE_IN_FILE',
          message: `Duplicate email '${merged.collegeEmail}' in job`,
        });
      }
    }

    // Check DB email collision
    if (merged.collegeEmail) {
      const existingEmailStudent = await this.prisma.student.findUnique({
        where: { collegeEmail: merged.collegeEmail },
        select: { id: true, admissionNumber: true },
      });
      if (
        existingEmailStudent &&
        existingEmailStudent.admissionNumber !== merged.admissionNumber
      ) {
        errors.push({
          field: 'collegeEmail',
          code: 'EMAIL_EXISTS',
          message: `Email '${merged.collegeEmail}' is already used by student '${existingEmailStudent.admissionNumber}'`,
        });
      }
    }

    // Check DB admission number for plannedAction
    let plannedAction: ImportPlannedAction | null = null;
    if (merged.admissionNumber) {
      const existingStudent = await this.prisma.student.findUnique({
        where: { admissionNumber: merged.admissionNumber },
        select: { id: true },
      });
      plannedAction = existingStudent
        ? ImportPlannedAction.UPDATE
        : ImportPlannedAction.INSERT;
    }

    const status = errors.length > 0 ? ImportRowStatus.ERROR : ImportRowStatus.VALID;

    return {
      normalized: merged,
      status,
      plannedAction: status === ImportRowStatus.VALID ? plannedAction : null,
      errors,
    };
  }
}
