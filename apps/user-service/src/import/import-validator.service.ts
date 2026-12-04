import { Injectable } from '@nestjs/common';
import {
  BatchStatus,
  ImportJobType,
  ImportPlannedAction,
  ImportRowError,
  ImportRowStatus,
  StudentImportRowFields,
  SubGroup,
  TeacherImportRowFields,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { RawRowData } from './import.types';

export interface ValidatedRowResult {
  rowNumber: number;
  raw: Record<string, string>;
  normalized: StudentImportRowFields | TeacherImportRowFields | null;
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

      // Sub-group & sections
      const sectionsMap = new Map<string, string>();

      // 1. Process explicit section_* headers in raw
      for (const [rawKey, rawVal] of Object.entries(r.raw)) {
        if (rawKey.startsWith('section_')) {
          const partition = rawKey.slice('section_'.length).toUpperCase().trim();
          const codeVal = (rawVal || '').trim().toUpperCase();
          if (partition && codeVal) {
            const partitionRegex = /^[A-Z0-9-]{1,20}$/;
            const codeRegex = /^[A-Z0-9-]{1,20}$/;
            if (!partitionRegex.test(partition)) {
              errors.push({
                field: rawKey,
                code: 'BAD_FORMAT',
                message: `Partition name in '${rawKey}' must be 1-20 alphanumeric characters or hyphens`,
              });
            } else if (!codeRegex.test(codeVal)) {
              errors.push({
                field: rawKey,
                code: 'BAD_FORMAT',
                message: `Section code '${rawVal}' must be 1-20 alphanumeric characters or hyphens`,
              });
            } else {
              sectionsMap.set(partition, codeVal);
            }
          }
        }
      }

      // 2. Sub-group: optional, G1 or G2 case-insensitive (alias of section_LAB)
      const rawSubGroup = (r.raw['sub_group'] || '').trim();
      let subGroup: SubGroup | null = null;
      if (rawSubGroup) {
        const upperSub = rawSubGroup.toUpperCase();
        if (upperSub === 'G1' || upperSub === 'G2') {
          subGroup = upperSub as SubGroup;
          if (!sectionsMap.has('LAB')) {
            sectionsMap.set('LAB', upperSub);
          } else if (sectionsMap.get('LAB') !== upperSub) {
            errors.push({
              field: 'subGroup',
              code: 'CONFLICTING_SECTIONS',
              message: `sub_group '${rawSubGroup}' conflicts with section_LAB '${sectionsMap.get('LAB')}'`,
            });
          }
        } else {
          errors.push({
            field: 'subGroup',
            code: 'BAD_FORMAT',
            message: `Sub-group must be G1 or G2, received '${rawSubGroup}'`,
          });
        }
      } else if (sectionsMap.has('LAB')) {
        const labCode = sectionsMap.get('LAB');
        if (labCode === 'G1' || labCode === 'G2') {
          subGroup = labCode as SubGroup;
        }
      }

      const sections = Array.from(sectionsMap.entries()).map(([partition, code]) => ({
        partition,
        code,
      }));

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
        sections,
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

  async validateTeacherRows(rawRows: RawRowData[]): Promise<ValidatedRowResult[]> {
    // 1. Identify in-file duplicate emails and employee_ids
    const emailCounts = new Map<string, number>();
    const employeeIdCounts = new Map<string, number>();
    const shortCodeCounts = new Map<string, number>();

    rawRows.forEach((r) => {
      const email = (r.raw['email'] || '').trim().toLowerCase();
      if (email) {
        emailCounts.set(email, (emailCounts.get(email) || 0) + 1);
      }
      const empId = (r.raw['employee_id'] || '').trim();
      if (empId) {
        employeeIdCounts.set(empId, (employeeIdCounts.get(empId) || 0) + 1);
      }
      const sc = (r.raw['short_code'] || r.raw['shortCode'] || '').trim().toUpperCase();
      if (sc) {
        shortCodeCounts.set(sc, (shortCodeCounts.get(sc) || 0) + 1);
      }
    });

    // 2. Bulk query existing teachers from DB
    const fileEmails = Array.from(emailCounts.keys());
    const fileEmployeeIds = Array.from(employeeIdCounts.keys());
    const fileShortCodes = Array.from(shortCodeCounts.keys());
    const fileDeptCodes = new Set<string>();
    for (const r of rawRows) {
      const code = (r.raw['department_code'] || '').trim().toUpperCase();
      if (code) fileDeptCodes.add(code);
    }

    const [existingTeachersByEmail, existingTeachersByEmpId, existingTeachersByShortCode, existingDepartments] = await Promise.all([
      fileEmails.length > 0
        ? this.prisma.teacher.findMany({
            where: { email: { in: fileEmails } },
            select: { id: true, email: true, employeeId: true, departmentId: true },
          })
        : [],
      fileEmployeeIds.length > 0
        ? this.prisma.teacher.findMany({
            where: { employeeId: { in: fileEmployeeIds } },
            select: { id: true, email: true, employeeId: true },
          })
        : [],
      fileShortCodes.length > 0
        ? this.prisma.teacher.findMany({
            where: { shortCode: { in: fileShortCodes, mode: 'insensitive' } },
            select: { id: true, email: true, shortCode: true },
          })
        : [],
      fileDeptCodes.size > 0
        ? this.prisma.department.findMany({
            where: { code: { in: Array.from(fileDeptCodes) } },
            select: { id: true, code: true, name: true, status: true },
          })
        : [],
    ]);

    const departmentByCodeMap = new Map<
      string,
      { id: string; code: string; name: string; status: any }
    >();
    existingDepartments.forEach((d) => {
      departmentByCodeMap.set(d.code.toUpperCase(), d);
    });

    const teacherByEmailMap = new Map<
      string,
      { id: string; email: string; employeeId: string | null; departmentId: string | null }
    >();
    existingTeachersByEmail.forEach((t) => {
      teacherByEmailMap.set(t.email.toLowerCase(), t);
    });

    const teacherByEmpIdMap = new Map<
      string,
      { id: string; email: string; employeeId: string | null }
    >();
    existingTeachersByEmpId.forEach((t) => {
      if (t.employeeId) {
        teacherByEmpIdMap.set(t.employeeId, t);
      }
    });

    const teacherByShortCodeMap = new Map<
      string,
      { id: string; email: string; shortCode: string | null }
    >();
    existingTeachersByShortCode.forEach((t) => {
      if (t.shortCode) {
        teacherByShortCodeMap.set(t.shortCode.toUpperCase(), t);
      }
    });

    // 3. Validate each row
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

      // Email: trimmed, lowercase
      const rawEmail = (r.raw['email'] || '').trim().toLowerCase();
      if (!rawEmail) {
        errors.push({
          field: 'email',
          code: 'MISSING_FIELD',
          message: 'Email is required',
        });
      } else {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(rawEmail)) {
          errors.push({
            field: 'email',
            code: 'BAD_FORMAT',
            message: 'Email must be a valid email address',
          });
        } else if ((emailCounts.get(rawEmail) || 0) > 1) {
          errors.push({
            field: 'email',
            code: 'DUPLICATE_IN_FILE',
            message: `Duplicate email '${rawEmail}' in file`,
          });
        }
      }

      // Employee ID: optional, trimmed
      const rawEmpId = (r.raw['employee_id'] || '').trim();
      if (rawEmpId) {
        if ((employeeIdCounts.get(rawEmpId) || 0) > 1) {
          errors.push({
            field: 'employeeId',
            code: 'DUPLICATE_IN_FILE',
            message: `Duplicate employee ID '${rawEmpId}' in file`,
          });
        } else {
          const existingWithEmp = teacherByEmpIdMap.get(rawEmpId);
          if (existingWithEmp && existingWithEmp.email.toLowerCase() !== rawEmail) {
            errors.push({
              field: 'employeeId',
              code: 'EMPLOYEE_ID_EXISTS',
              message: `Employee ID '${rawEmpId}' is already used by another teacher`,
            });
          }
        }
      }

      // Phone: optional, strip spaces and dashes, check scientific notation
      const rawPhone = (r.raw['phone'] || '').trim();
      let cleanedPhone: string | null = null;
      if (rawPhone) {
        if (r.hasScientificPhone || /[eE][+-]?\d+/.test(rawPhone)) {
          errors.push({
            field: 'phone',
            code: 'BAD_FORMAT',
            message: 'Phone number in scientific notation is not allowed',
          });
        } else {
          const stripped = rawPhone.replace(/[\s\-]/g, '');
          const phoneRegex = /^(\+91)?[0-9]{10}$/;
          if (!phoneRegex.test(stripped)) {
            errors.push({
              field: 'phone',
              code: 'BAD_FORMAT',
              message: 'Phone must be a valid 10-digit number or +91 followed by 10 digits',
            });
          } else {
            cleanedPhone = stripped;
          }
        }
      }

      // Planned action: email in DB is UPDATE, otherwise INSERT
      let plannedAction: ImportPlannedAction | null = null;
      if (rawEmail) {
        plannedAction = teacherByEmailMap.has(rawEmail)
          ? ImportPlannedAction.UPDATE
          : ImportPlannedAction.INSERT;
      }

      // Department: optional on legacy update if already set, required on insert/update without department
      const rawDeptCode = (r.raw['department_code'] || '').trim().toUpperCase();
      let resolvedDeptId: string | null = null;
      if (rawDeptCode) {
        const dept = departmentByCodeMap.get(rawDeptCode);
        if (!dept) {
          errors.push({
            field: 'departmentCode',
            code: 'DEPARTMENT_NOT_FOUND',
            message: `Department with code '${rawDeptCode}' not found`,
          });
        } else if (dept.status === 'INACTIVE') {
          errors.push({
            field: 'departmentCode',
            code: 'DEPARTMENT_INACTIVE',
            message: `Department '${dept.name}' is inactive`,
          });
        } else {
          resolvedDeptId = dept.id;
        }
      } else {
        if (plannedAction === ImportPlannedAction.INSERT) {
          errors.push({
            field: 'departmentCode',
            code: 'MISSING_FIELD',
            message: 'Department code is required for new teacher',
          });
        } else if (plannedAction === ImportPlannedAction.UPDATE) {
          const existing = teacherByEmailMap.get(rawEmail);
          if (existing && !existing.departmentId) {
            errors.push({
              field: 'departmentCode',
              code: 'MISSING_FIELD',
              message: 'Department code is required for teacher without department',
            });
          }
        }
      }

      // Short code: optional, 1 to 6 letters, uppercase, unique in file and DB
      const rawShortCode = (r.raw['short_code'] || r.raw['shortCode'] || '').trim().toUpperCase();
      if (rawShortCode) {
        if (!/^[A-Za-z]{1,6}$/.test(rawShortCode)) {
          errors.push({
            field: 'shortCode',
            code: 'BAD_FORMAT',
            message: 'Short code must be 1 to 6 letters',
          });
        } else if ((shortCodeCounts.get(rawShortCode) || 0) > 1) {
          errors.push({
            field: 'shortCode',
            code: 'DUPLICATE_IN_FILE',
            message: `Duplicate short code '${rawShortCode}' in file`,
          });
        } else {
          const existingWithShortCode = teacherByShortCodeMap.get(rawShortCode);
          if (existingWithShortCode && existingWithShortCode.email.toLowerCase() !== rawEmail) {
            errors.push({
              field: 'shortCode',
              code: 'SHORT_CODE_EXISTS',
              message: `Short code '${rawShortCode}' is already used by another teacher`,
            });
          }
        }
      }

      const status = errors.length > 0 ? ImportRowStatus.ERROR : ImportRowStatus.VALID;

      const normalized: TeacherImportRowFields = {
        name: cleanedName,
        email: rawEmail,
        shortCode: rawShortCode || null,
        employeeId: rawEmpId || null,
        phone: cleanedPhone,
        departmentCode: rawDeptCode || undefined,
        departmentId: resolvedDeptId || undefined,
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
    updatedFields: Partial<StudentImportRowFields> | Partial<TeacherImportRowFields>,
  ): Promise<{
    normalized: StudentImportRowFields | TeacherImportRowFields;
    status: ImportRowStatus;
    plannedAction: ImportPlannedAction | null;
    errors: ImportRowError[];
  }> {
    // 1. Fetch current row
    const currentRow = await this.prisma.importRow.findUnique({
      where: { id: rowId },
      include: { job: true },
    });
    if (!currentRow || currentRow.jobId !== jobId) {
      throw new Error('Row not found in job');
    }

    if (currentRow.job.type === ImportJobType.TEACHERS) {
      return this.validateSingleTeacherRow(
        currentRow,
        updatedFields as Partial<TeacherImportRowFields>,
      );
    }

    return this.validateSingleStudentRow(
      currentRow,
      updatedFields as Partial<StudentImportRowFields>,
    );
  }

  private async validateSingleStudentRow(
    currentRow: any,
    updatedFields: Partial<StudentImportRowFields>,
  ): Promise<{
    normalized: StudentImportRowFields;
    status: ImportRowStatus;
    plannedAction: ImportPlannedAction | null;
    errors: ImportRowError[];
  }> {


    const currentNorm = (currentRow.normalized as any) || {};

    // Preserve & merge sections
    const existingSections: Array<{ partition: string; code: string }> = Array.isArray(
      currentNorm.sections,
    )
      ? currentNorm.sections
      : [];
    const sectionsMap = new Map<string, string>();
    for (const s of existingSections) {
      if (s?.partition && s?.code) {
        sectionsMap.set(String(s.partition).toUpperCase(), String(s.code).toUpperCase());
      }
    }
    if (Array.isArray(updatedFields.sections)) {
      sectionsMap.clear();
      for (const s of updatedFields.sections) {
        const part = (s?.partition || '').trim().toUpperCase();
        const code = (s?.code || '').trim().toUpperCase();
        if (part && code) {
          sectionsMap.set(part, code);
        }
      }
    }

    const nextSubGroup =
      updatedFields.subGroup !== undefined
        ? (updatedFields.subGroup as SubGroup | null)
        : currentNorm.subGroup || null;

    if (nextSubGroup) {
      sectionsMap.set('LAB', String(nextSubGroup).toUpperCase());
    } else if (updatedFields.subGroup === null) {
      sectionsMap.delete('LAB');
    }

    const mergedSections = Array.from(sectionsMap.entries()).map(([partition, code]) => ({
      partition,
      code,
    }));

    // Merge current normalized fields with updated fields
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
      subGroup: nextSubGroup,
      sections: mergedSections,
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
        jobId: currentRow.jobId,
        id: { not: currentRow.id },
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

  private async validateSingleTeacherRow(
    currentRow: any,
    updatedFields: Partial<TeacherImportRowFields>,
  ): Promise<{
    normalized: TeacherImportRowFields;
    status: ImportRowStatus;
    plannedAction: ImportPlannedAction | null;
    errors: ImportRowError[];
  }> {
    const currentNorm = (currentRow.normalized as any) || {};
    const merged: TeacherImportRowFields = {
      name: (updatedFields.name !== undefined ? updatedFields.name : currentNorm.name || '')
        .trim()
        .replace(/\s+/g, ' '),
      email: (updatedFields.email !== undefined ? updatedFields.email : currentNorm.email || '')
        .trim()
        .toLowerCase(),
      shortCode:
        updatedFields.shortCode !== undefined
          ? (updatedFields.shortCode ? updatedFields.shortCode.trim().toUpperCase() : null)
          : currentNorm.shortCode || null,
      employeeId:
        updatedFields.employeeId !== undefined
          ? (updatedFields.employeeId ? updatedFields.employeeId.trim() : null)
          : currentNorm.employeeId || null,
      phone:
        updatedFields.phone !== undefined
          ? (updatedFields.phone ? updatedFields.phone.replace(/[\s\-]/g, '').trim() : null)
          : currentNorm.phone || null,
      departmentCode:
        updatedFields.departmentCode !== undefined
          ? (updatedFields.departmentCode ? updatedFields.departmentCode.trim().toUpperCase() : undefined)
          : currentNorm.departmentCode || undefined,
      departmentId:
        updatedFields.departmentId !== undefined
          ? updatedFields.departmentId
          : currentNorm.departmentId || undefined,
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

    // Email check
    if (!merged.email) {
      errors.push({
        field: 'email',
        code: 'MISSING_FIELD',
        message: 'Email is required',
      });
    } else {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(merged.email)) {
        errors.push({
          field: 'email',
          code: 'BAD_FORMAT',
          message: 'Email must be a valid email address',
        });
      }
    }

    // Phone check
    if (merged.phone) {
      if (/[eE][+-]?\d+/.test(merged.phone)) {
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
    }

    // Check duplicate in other rows of this job (ignoring REMOVED rows)
    const otherRows = await this.prisma.importRow.findMany({
      where: {
        jobId: currentRow.jobId,
        id: { not: currentRow.id },
        status: { not: ImportRowStatus.REMOVED },
      },
      select: { normalized: true },
    });

    for (const other of otherRows) {
      const norm = other.normalized as any;
      if (!norm) continue;
      if (merged.email && norm.email && norm.email.toLowerCase() === merged.email) {
        errors.push({
          field: 'email',
          code: 'DUPLICATE_IN_FILE',
          message: `Duplicate email '${merged.email}' in job`,
        });
      }
      if (
        merged.employeeId &&
        norm.employeeId &&
        norm.employeeId === merged.employeeId
      ) {
        errors.push({
          field: 'employeeId',
          code: 'DUPLICATE_IN_FILE',
          message: `Duplicate employee ID '${merged.employeeId}' in job`,
        });
      }
      if (
        merged.shortCode &&
        norm.shortCode &&
        norm.shortCode.toUpperCase() === merged.shortCode.toUpperCase()
      ) {
        errors.push({
          field: 'shortCode',
          code: 'DUPLICATE_IN_FILE',
          message: `Duplicate short code '${merged.shortCode}' in job`,
        });
      }
    }

    if (merged.shortCode) {
      if (!/^[A-Za-z]{1,6}$/.test(merged.shortCode)) {
        errors.push({
          field: 'shortCode',
          code: 'BAD_FORMAT',
          message: 'Short code must be 1 to 6 letters',
        });
      } else {
        const existingShortCodeTeacher = await this.prisma.teacher.findFirst({
          where: { shortCode: { equals: merged.shortCode, mode: 'insensitive' } },
          select: { id: true, email: true },
        });
        if (existingShortCodeTeacher && existingShortCodeTeacher.email.toLowerCase() !== merged.email) {
          errors.push({
            field: 'shortCode',
            code: 'SHORT_CODE_EXISTS',
            message: `Short code '${merged.shortCode}' is already used by another teacher`,
          });
        }
      }
    }

    // Check DB employeeId collision: does it belong to a different teacher?
    if (merged.employeeId) {
      const existingEmpTeacher = await this.prisma.teacher.findUnique({
        where: { employeeId: merged.employeeId },
        select: { id: true, email: true },
      });
      if (existingEmpTeacher && existingEmpTeacher.email.toLowerCase() !== merged.email) {
        errors.push({
          field: 'employeeId',
          code: 'EMPLOYEE_ID_EXISTS',
          message: `Employee ID '${merged.employeeId}' is already used by another teacher`,
        });
      }
    }

    // Check DB email for plannedAction
    let plannedAction: ImportPlannedAction | null = null;
    let existingTeacherRecord: { id: string; departmentId: string | null } | null = null;
    if (merged.email) {
      existingTeacherRecord = await this.prisma.teacher.findUnique({
        where: { email: merged.email },
        select: { id: true, departmentId: true },
      });
      plannedAction = existingTeacherRecord
        ? ImportPlannedAction.UPDATE
        : ImportPlannedAction.INSERT;
    }

    // Department check
    if (merged.departmentCode) {
      const dept = await this.prisma.department.findUnique({
        where: { code: merged.departmentCode },
        select: { id: true, name: true, status: true },
      });
      if (!dept) {
        errors.push({
          field: 'departmentCode',
          code: 'DEPARTMENT_NOT_FOUND',
          message: `Department with code '${merged.departmentCode}' not found`,
        });
      } else if (dept.status === 'INACTIVE') {
        errors.push({
          field: 'departmentCode',
          code: 'DEPARTMENT_INACTIVE',
          message: `Department '${dept.name}' is inactive`,
        });
      } else {
        merged.departmentId = dept.id;
      }
    } else {
      if (plannedAction === ImportPlannedAction.INSERT) {
        errors.push({
          field: 'departmentCode',
          code: 'MISSING_FIELD',
          message: 'Department code is required for new teacher',
        });
      } else if (plannedAction === ImportPlannedAction.UPDATE) {
        if (existingTeacherRecord && !existingTeacherRecord.departmentId) {
          errors.push({
            field: 'departmentCode',
            code: 'MISSING_FIELD',
            message: 'Department code is required for teacher without department',
          });
        }
      }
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

