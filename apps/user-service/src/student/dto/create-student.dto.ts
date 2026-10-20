import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { CreateStudentInput, SubGroup, UserStatus } from '@xconnect/contracts';
import { CleanPhone, LowercaseTrim, Trim } from '../../common/transformers';

export class CreateStudentDto implements Omit<CreateStudentInput, 'actor'> {
  @Trim()
  @IsString()
  @IsNotEmpty()
  admissionNumber!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @CleanPhone()
  @Matches(/^(\+91)?[0-9]{10}$/, {
    message: 'Phone must be a valid 10-digit number or +91 followed by 10 digits',
  })
  @IsNotEmpty()
  phone!: string;

  @LowercaseTrim()
  @IsEmail({}, { message: 'collegeEmail must be a valid email address' })
  @IsNotEmpty()
  collegeEmail!: string;

  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  @IsNotEmpty()
  batchId!: string;

  @IsOptional()
  @IsEnum(SubGroup, { message: 'subGroup must be G1 or G2' })
  subGroup?: SubGroup | null;

  @IsOptional()
  @IsEnum(UserStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: UserStatus;
}
