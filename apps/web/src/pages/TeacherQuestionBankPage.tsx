import { TeacherNavbar } from '../components/layout/TeacherNavbar';
import { TeacherQuestionBankSection } from '../components/quiz/TeacherQuestionBankSection';

export function TeacherQuestionBankPage() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <TeacherNavbar currentTab="quizzes" />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <TeacherQuestionBankSection />
      </main>
    </div>
  );
}
