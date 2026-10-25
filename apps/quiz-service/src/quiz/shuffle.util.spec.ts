import {
  shuffleArray,
  generateAttemptOrders,
  applyAttemptOrderToQuestions,
  applyAttemptOrderForTeacherInspection,
} from './shuffle.util';

describe('shuffle.util', () => {
  describe('shuffleArray', () => {
    it('returns empty array when given empty array', () => {
      expect(shuffleArray([])).toEqual([]);
    });

    it('returns single-element array as copy', () => {
      expect(shuffleArray(['a'])).toEqual(['a']);
    });

    it('produces a valid permutation with all elements preserved', () => {
      const input = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      const result = shuffleArray(input);

      expect(result).toHaveLength(input.length);
      expect(new Set(result)).toEqual(new Set(input));
    });

    it('uses injected deterministic random source correctly', () => {
      // Deterministic reverse shuffle: always select index 0
      const input = ['a', 'b', 'c'];
      // i = 2: j = 0 -> swap index 2 and 0 => ['c', 'b', 'a']
      // i = 1: j = 0 -> swap index 1 and 0 => ['b', 'c', 'a']
      const deterministicRng = () => 0;
      const result = shuffleArray(input, deterministicRng);
      expect(result).toEqual(['b', 'c', 'a']);
    });

    it('is roughly uniform over many runs (Fisher-Yates uniformity)', () => {
      const items = ['A', 'B', 'C'];
      const numRuns = 6000;
      // For 3 items, there are 3! = 6 possible permutations.
      // Expected frequency for each is ~1000.
      // Frequency of element 'A' appearing at position 0 should be ~2000 (1/3 of runs).
      const pos0Counts: Record<string, number> = { A: 0, B: 0, C: 0 };

      for (let i = 0; i < numRuns; i++) {
        const shuffled = shuffleArray(items);
        pos0Counts[shuffled[0]]++;
      }

      // 1/3 of 6000 is 2000. Allow a reasonable statistical tolerance (e.g. +/- 200)
      for (const item of items) {
        expect(pos0Counts[item]).toBeGreaterThan(1700);
        expect(pos0Counts[item]).toBeLessThan(2300);
      }
    });

    it('two shuffles almost always produce different orders for 10 items', () => {
      const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      const shuffle1 = shuffleArray(items);
      const shuffle2 = shuffleArray(items);

      // Probability of matching is 1/10! = 1/3,628,800
      expect(shuffle1).not.toEqual(shuffle2);
    });
  });

  describe('generateAttemptOrders', () => {
    const mockQuestions = [
      { id: 'q1', options: [{ id: 'o1' }, { id: 'o2' }, { id: 'o3' }] },
      { id: 'q2', options: [{ id: 'o4' }, { id: 'o5' }] },
    ];

    it('generates questionOrder and optionOrder covering all questions and options', () => {
      const orders = generateAttemptOrders(mockQuestions);

      expect(orders.questionOrder).toHaveLength(2);
      expect(new Set(orders.questionOrder)).toEqual(new Set(['q1', 'q2']));

      expect(orders.optionOrder['q1']).toHaveLength(3);
      expect(new Set(orders.optionOrder['q1'])).toEqual(new Set(['o1', 'o2', 'o3']));

      expect(orders.optionOrder['q2']).toHaveLength(2);
      expect(new Set(orders.optionOrder['q2'])).toEqual(new Set(['o4', 'o5']));
    });
  });

  describe('applyAttemptOrderToQuestions', () => {
    const mockQuestions = [
      {
        id: 'q1',
        text: 'Question 1',
        position: 1,
        options: [
          { id: 'o1', text: 'Option 1', position: 1 },
          { id: 'o2', text: 'Option 2', position: 2 },
          { id: 'o3', text: 'Option 3', position: 3 },
        ],
      },
      {
        id: 'q2',
        text: 'Question 2',
        position: 2,
        options: [
          { id: 'o4', text: 'Option 4', position: 1 },
          { id: 'o5', text: 'Option 5', position: 2 },
        ],
      },
    ];

    it('falls back to original order when questionOrder and optionOrder are null', () => {
      const result = applyAttemptOrderToQuestions(mockQuestions, null, null);

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe('q1');
      expect(result[0].position).toBe(1);
      expect(result[0].options[0].id).toBe('o1');
      expect(result[0].options[0].position).toBe(1);

      expect(result[1].id).toBe('q2');
      expect(result[1].position).toBe(2);
      expect(result[1].options[0].id).toBe('o4');
      expect(result[1].options[0].position).toBe(1);
    });

    it('applies stored question and option order correctly with student-facing 1-based positions', () => {
      const questionOrder = ['q2', 'q1'];
      const optionOrder = {
        q1: ['o3', 'o1', 'o2'],
        q2: ['o5', 'o4'],
      };

      const result = applyAttemptOrderToQuestions(
        mockQuestions,
        questionOrder,
        optionOrder,
      );

      // Question 2 should be first
      expect(result[0].id).toBe('q2');
      expect(result[0].position).toBe(1);
      expect(result[0].options.map((o) => o.id)).toEqual(['o5', 'o4']);
      expect(result[0].options.map((o) => o.position)).toEqual([1, 2]);

      // Question 1 should be second
      expect(result[1].id).toBe('q1');
      expect(result[1].position).toBe(2);
      expect(result[1].options.map((o) => o.id)).toEqual(['o3', 'o1', 'o2']);
      expect(result[1].options.map((o) => o.position)).toEqual([1, 2, 3]);

      // Ensure no isCorrect or originalPosition leaked
      for (const q of result) {
        expect((q as any).originalPosition).toBeUndefined();
        for (const o of q.options) {
          expect((o as any).isCorrect).toBeUndefined();
          expect((o as any).originalPosition).toBeUndefined();
        }
      }
    });
  });

  describe('applyAttemptOrderForTeacherInspection', () => {
    const mockQuestions = [
      {
        id: 'q1',
        text: 'Question 1',
        position: 1,
        options: [
          { id: 'o1', text: 'Option 1', position: 1, isCorrect: true },
          { id: 'o2', text: 'Option 2', position: 2, isCorrect: false },
        ],
      },
      {
        id: 'q2',
        text: 'Question 2',
        position: 2,
        options: [
          { id: 'o3', text: 'Option 3', position: 1, isCorrect: false },
          { id: 'o4', text: 'Option 4', position: 2, isCorrect: true },
        ],
      },
    ];

    it('renders student order with originalPosition, isCorrect and student selectedOptionId', () => {
      const questionOrder = ['q2', 'q1'];
      const optionOrder = {
        q1: ['o2', 'o1'],
        q2: ['o4', 'o3'],
      };
      const responses = [{ questionId: 'q2', selectedOptionId: 'o4' }];

      const result = applyAttemptOrderForTeacherInspection(
        mockQuestions,
        questionOrder,
        optionOrder,
        responses,
      );

      expect(result[0].id).toBe('q2');
      expect(result[0].position).toBe(1);
      expect(result[0].originalPosition).toBe(2);
      expect(result[0].selectedOptionId).toBe('o4');
      expect(result[0].correctOptionId).toBe('o4');
      expect(result[0].options[0].id).toBe('o4');
      expect(result[0].options[0].position).toBe(1);
      expect(result[0].options[0].originalPosition).toBe(2);
      expect(result[0].options[0].isCorrect).toBe(true);

      expect(result[1].id).toBe('q1');
      expect(result[1].position).toBe(2);
      expect(result[1].originalPosition).toBe(1);
      expect(result[1].selectedOptionId).toBeNull();
      expect(result[1].correctOptionId).toBe('o1');
    });
  });
});
