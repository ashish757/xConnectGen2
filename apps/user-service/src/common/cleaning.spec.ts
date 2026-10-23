import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateStudentDto } from '../student/dto/create-student.dto';
import { CreateTeacherDto } from '../teacher/dto/create-teacher.dto';

describe('Input Cleaning & Validation', () => {
  it('should trim strings and lowercase email, but preserve admission number case', async () => {
    const raw = {
      admissionNumber: '  21CS001_AbC  ',
      name: '  Alice Bob  ',
      phone: ' 98765-43210 ',
      collegeEmail: '  ALICE@College.EDU  ',
      batchId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    };

    const dto = plainToInstance(CreateStudentDto, raw);

    expect(dto.admissionNumber).toBe('21CS001_AbC'); // Trimmed only, case preserved!
    expect(dto.name).toBe('Alice Bob');
    expect(dto.phone).toBe('9876543210'); // Spaces and dashes stripped!
    expect(dto.collegeEmail).toBe('alice@college.edu'); // Lowercased and trimmed!

    const errors = await validate(dto);
    expect(errors.length).toBe(0);
  });

  it('should accept +91 phone numbers after stripping spaces and dashes', async () => {
    const raw = {
      admissionNumber: '21CS002',
      name: 'Bob',
      phone: '+91 98765-43210',
      collegeEmail: 'bob@college.edu',
      batchId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    };

    const dto = plainToInstance(CreateStudentDto, raw);
    expect(dto.phone).toBe('+919876543210');

    const errors = await validate(dto);
    expect(errors.length).toBe(0);
  });

  it('should reject invalid phone numbers (e.g. 8 digits or letters)', async () => {
    const raw = {
      admissionNumber: '21CS003',
      name: 'Charlie',
      phone: '98765432', // only 8 digits
      collegeEmail: 'charlie@college.edu',
      batchId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    };

    const dto = plainToInstance(CreateStudentDto, raw);
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.property === 'phone')).toBe(true);
  });

  it('should clean and validate teacher input', async () => {
    const raw = {
      name: '  Dr. Alan Turing  ',
      email: '  ALAN@TURING.EDU ',
      phone: ' +91-99887-76655 ',
      employeeId: '  EMP-100  ',
      departmentId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    };

    const dto = plainToInstance(CreateTeacherDto, raw);
    expect(dto.name).toBe('Dr. Alan Turing');
    expect(dto.email).toBe('alan@turing.edu');
    expect(dto.phone).toBe('+919988776655');
    expect(dto.employeeId).toBe('EMP-100');

    const errors = await validate(dto);
    expect(errors.length).toBe(0);
  });
});
