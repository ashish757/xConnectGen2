import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class BankOptionDto {
  @IsString()
  @IsNotEmpty({ message: 'Option text must not be empty' })
  @MaxLength(2000, { message: 'Option text must not exceed 2000 characters' })
  text!: string;

  @IsBoolean({ message: 'isCorrect must be a boolean' })
  isCorrect!: boolean;
}
