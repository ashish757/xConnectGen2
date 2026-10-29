import { randomInt } from 'crypto';
import type {
  StudentQuizQuestion,
  StudentQuestionOption,
  TeacherStudentAttemptQuestionView,
  TeacherStudentAttemptOptionView,
} from '@xconnect/contracts';

export type RandomIntFn = (min: number, max: number) => number;

export interface AttemptShuffleOrders {
  questionOrder: string[];
  optionOrder: Record<string, string[]>;
}

/**
 * Pure Fisher-Yates (Knuth) shuffle algorithm.
 * Uses crypto.randomInt by default for cryptographically secure, unbiased permutation.
 * Allows injecting a custom random source for deterministic testing.
 */
export function shuffleArray<T>(
  array: readonly T[],
  rng: RandomIntFn = (min, max) => randomInt(min, max),
): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    // Generate an unbiased integer j such that 0 <= j <= i
    const j = rng(0, i + 1);
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

/**
 * Generates questionOrder and optionOrder for an attempt.
 */
export function generateAttemptOrders(
  questions: Array<{ id: string; options: Array<{ id: string }> }>,
  rngOrFlags?: RandomIntFn | { shuffleQuestions?: boolean; shuffleOptions?: boolean },
  flags?: { shuffleQuestions?: boolean; shuffleOptions?: boolean },
): AttemptShuffleOrders {
  let rng: RandomIntFn | undefined;
  let effectiveFlags = flags;
  if (typeof rngOrFlags === 'function') {
    rng = rngOrFlags;
  } else if (rngOrFlags) {
    effectiveFlags = rngOrFlags;
  }

  const shouldShuffleQuestions = effectiveFlags?.shuffleQuestions !== false;
  const shouldShuffleOptions = effectiveFlags?.shuffleOptions !== false;

  const questionIds = questions.map((q) => q.id);
  const questionOrder = shouldShuffleQuestions
    ? shuffleArray(questionIds, rng)
    : [...questionIds];

  const optionOrder: Record<string, string[]> = {};
  for (const q of questions) {
    const optIds = q.options.map((o) => o.id);
    optionOrder[q.id] = shouldShuffleOptions
      ? shuffleArray(optIds, rng)
      : [...optIds];
  }

  return {
    questionOrder,
    optionOrder,
  };
}

/**
 * Applies stored attempt orders to produce the student-safe quiz questions payload.
 * Strip isCorrect and original positions.
 * If questionOrder / optionOrder are null, falls back to the original order.
 */
export function applyAttemptOrderToQuestions<
  Q extends {
    id: string;
    text: string;
    imageUrl?: string | null;
    position: number;
    options: Array<{ id: string; text: string; imageUrl?: string | null; position: number }>;
  },
>(
  questions: Q[],
  questionOrder?: string[] | null,
  optionOrder?: Record<string, string[]> | null,
): StudentQuizQuestion[] {
  let orderedQuestions: Q[];

  if (Array.isArray(questionOrder) && questionOrder.length > 0) {
    const questionMap = new Map<string, Q>(questions.map((q) => [q.id, q]));
    const matched: Q[] = [];
    for (const qId of questionOrder) {
      const q = questionMap.get(qId);
      if (q) {
        matched.push(q);
        questionMap.delete(qId);
      }
    }
    // Append any questions not present in questionOrder (safeguard)
    for (const q of questionMap.values()) {
      matched.push(q);
    }
    orderedQuestions = matched;
  } else {
    // Fall back to original order (by authoring position)
    orderedQuestions = [...questions].sort((a, b) => a.position - b.position);
  }

  return orderedQuestions.map((q, qIdx) => {
    let orderedOptions: Q['options'];
    const storedOptOrder = optionOrder?.[q.id];

    if (Array.isArray(storedOptOrder) && storedOptOrder.length > 0) {
      const optMap = new Map(q.options.map((o) => [o.id, o]));
      const matchedOpts: Q['options'] = [];
      for (const optId of storedOptOrder) {
        const opt = optMap.get(optId);
        if (opt) {
          matchedOpts.push(opt);
          optMap.delete(optId);
        }
      }
      for (const opt of optMap.values()) {
        matchedOpts.push(opt);
      }
      orderedOptions = matchedOpts;
    } else {
      orderedOptions = [...q.options].sort((a, b) => a.position - b.position);
    }

    const studentOptions: StudentQuestionOption[] = orderedOptions.map(
      (opt, optIdx) => ({
        id: opt.id,
        position: optIdx + 1, // Student-facing 1-indexed position
        text: opt.text,
        imageUrl: opt.imageUrl ?? null,
      }),
    );

    return {
      id: q.id,
      position: qIdx + 1, // Student-facing 1-indexed position
      text: q.text,
      imageUrl: q.imageUrl ?? null,
      options: studentOptions,
    };
  });
}

/**
 * Builds teacher inspection view: "what this student saw".
 * Shows student's shuffled positions (1..N, 1..M) alongside original authoring positions,
 * student's selected option, and correct option id.
 */
export function applyAttemptOrderForTeacherInspection<
  Q extends {
    id: string;
    text: string;
    imageUrl?: string | null;
    position: number;
    options: Array<{
      id: string;
      text: string;
      imageUrl?: string | null;
      position: number;
      isCorrect: boolean;
    }>;
  },
>(
  questions: Q[],
  questionOrder?: string[] | null,
  optionOrder?: Record<string, string[]> | null,
  responses?: Array<{ questionId: string; selectedOptionId?: string | null }>,
): TeacherStudentAttemptQuestionView[] {
  let orderedQuestions: Q[];

  if (Array.isArray(questionOrder) && questionOrder.length > 0) {
    const questionMap = new Map<string, Q>(questions.map((q) => [q.id, q]));
    const matched: Q[] = [];
    for (const qId of questionOrder) {
      const q = questionMap.get(qId);
      if (q) {
        matched.push(q);
        questionMap.delete(qId);
      }
    }
    for (const q of questionMap.values()) {
      matched.push(q);
    }
    orderedQuestions = matched;
  } else {
    orderedQuestions = [...questions].sort((a, b) => a.position - b.position);
  }

  const responseMap = new Map<string, string | null>(
    (responses || []).map((r) => [r.questionId, r.selectedOptionId ?? null]),
  );

  return orderedQuestions.map((q, qIdx) => {
    let orderedOptions: Q['options'];
    const storedOptOrder = optionOrder?.[q.id];

    if (Array.isArray(storedOptOrder) && storedOptOrder.length > 0) {
      const optMap = new Map(q.options.map((o) => [o.id, o]));
      const matchedOpts: Q['options'] = [];
      for (const optId of storedOptOrder) {
        const opt = optMap.get(optId);
        if (opt) {
          matchedOpts.push(opt);
          optMap.delete(optId);
        }
      }
      for (const opt of optMap.values()) {
        matchedOpts.push(opt);
      }
      orderedOptions = matchedOpts;
    } else {
      orderedOptions = [...q.options].sort((a, b) => a.position - b.position);
    }

    const correctOpt = q.options.find((o) => o.isCorrect);

    const teacherOptions: TeacherStudentAttemptOptionView[] = orderedOptions.map(
      (opt, optIdx) => ({
        id: opt.id,
        position: optIdx + 1, // Student-facing 1-indexed position
        originalPosition: opt.position,
        text: opt.text,
        imageUrl: opt.imageUrl ?? null,
        isCorrect: opt.isCorrect,
      }),
    );

    return {
      id: q.id,
      position: qIdx + 1, // Student-facing position
      originalPosition: q.position,
      text: q.text,
      imageUrl: q.imageUrl ?? null,
      selectedOptionId: responseMap.get(q.id) ?? null,
      correctOptionId: correctOpt?.id || '',
      options: teacherOptions,
    };
  });
}
