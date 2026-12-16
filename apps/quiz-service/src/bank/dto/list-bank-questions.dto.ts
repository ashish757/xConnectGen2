import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { BankDifficulty } from '@xconnect/contracts';

export class ListBankQuestionsDto {
  @IsOptional()
  @IsString()
  subjectCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  unit?: number;

  @IsOptional()
  @IsArray()
  units?: number[];

  @IsOptional()
  @IsEnum(BankDifficulty)
  difficulty?: BankDifficulty;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsBoolean()
  onlyMine?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
