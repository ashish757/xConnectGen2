import { ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';

export class AddQuestionsFromBankDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  bankQuestionIds!: string[];
}
