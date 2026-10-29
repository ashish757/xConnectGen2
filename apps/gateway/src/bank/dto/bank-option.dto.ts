import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class BankOptionDto {
  @IsString()
  @IsNotEmpty({ message: 'Option text must not be empty' })
  @MaxLength(2000, { message: 'Option text must not exceed 2000 characters' })
  text!: string;

  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  @IsBoolean({ message: 'isCorrect must be a boolean' })
  isCorrect!: boolean;
}
