import { Module } from '@nestjs/common';
import { QuizController } from './quiz.controller';
import { StudentQuizController } from './student-quiz.controller';
import { QuizService } from './quiz.service';

@Module({
  controllers: [QuizController, StudentQuizController],
  providers: [QuizService],
  exports: [QuizService],
})
export class QuizModule {}
