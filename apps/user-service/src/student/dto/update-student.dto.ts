import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { SubGroup, UpdateStudentInput, UserStatus } from '@xconnect/contracts';
import { CleanPhone, LowercaseTrim, Trim } from '../../common/transformers';

export class UpdateStudentDto implements Omit<UpdateStudentInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  admissionNumber?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @CleanPhone()
  @Matches(/^(\+91)?[0-9]{10}$/, {
    message: 'Phone must be a valid 10-digit number or +91 followed by 10 digits',
  })
  phone?: string;

  @IsOptional()
  @LowercaseTrim()
  @IsEmail({}, { message: 'collegeEmail must be a valid email address' })
  collegeEmail?: string;

  @IsOptional()
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId?: string;

  @IsOptional()
  @IsEnum(SubGroup, { message: 'subGroup must be G1 or G2' })
  subGroup?: SubGroup | null;

  @IsOptional()
  @IsEnum(UserStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: UserStatus;
}
