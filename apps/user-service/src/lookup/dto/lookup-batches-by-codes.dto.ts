import { ArrayMaxSize, ArrayMinSize, IsArray, IsString } from 'class-validator';

export class LookupBatchesByCodesDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'codes must not be empty' })
  @ArrayMaxSize(500, { message: 'codes must not exceed 500 items' })
  @IsString({ each: true, message: 'each code must be a string' })
  codes!: string[];
}
