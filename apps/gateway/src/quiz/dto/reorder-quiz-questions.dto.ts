import { ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';

export class ReorderQuizQuestionsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  questionIds!: string[];
}
