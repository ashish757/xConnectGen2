import { Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

/**
 * Validates that:
 * 1. from <= to
 * 2. to - from <= 90 days
 */
export function IsValidDateRange(validationOptions?: ValidationOptions) {
  return function (object: Object, propertyName: string) {
    registerDecorator({
      name: 'isValidDateRange',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: any, args: ValidationArguments) {
          const obj = args.object as any;
          if (!obj.from || !obj.to) return true;
          const fromDate = new Date(obj.from);
          const toDate = new Date(obj.to);
          if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) return true; // Handled by @IsISO8601()
          if (fromDate.getTime() > toDate.getTime()) return false;
          const diffMs = toDate.getTime() - fromDate.getTime();
          const maxMs = 90 * 24 * 60 * 60 * 1000;
          return diffMs <= maxMs;
        },
        defaultMessage(args: ValidationArguments) {
          const obj = args.object as any;
          if (obj.from && obj.to) {
            const fromDate = new Date(obj.from);
            const toDate = new Date(obj.to);
            if (fromDate.getTime() > toDate.getTime()) {
              return 'from date cannot be after to date';
            }
            const diffMs = toDate.getTime() - fromDate.getTime();
            if (diffMs > 90 * 24 * 60 * 60 * 1000) {
              return 'Date range between from and to cannot exceed 90 days';
            }
          }
          return 'Invalid date range';
        },
      },
    });
  };
}

export class ListAuditQueryDto {
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  entityType?: string;

  @IsOptional()
  @IsUUID()
  entityId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  action?: string;

  @IsOptional()
  @IsISO8601()
  @IsValidDateRange()
  from?: string;

  @IsOptional()
  @IsISO8601()
  @IsValidDateRange()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;
}
