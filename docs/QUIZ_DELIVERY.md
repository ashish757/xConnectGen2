# Quiz delivery: per-student shuffling and a quiz content cache

Save as `docs/QUIZ_DELIVERY.md`. Tell the agent: "Do task G1 from docs/QUIZ_DELIVERY.md", review and commit, then G2, G3 and G4.

The ask-first protocol, report format and global rules from `docs/TASKS.md` (sections 0 and 2) apply here too. Database changes follow the migration safety rules from `docs/FIXES.md` (section 0).

---

## 1. What the user decided

- **All questions load at once** when a student starts the quiz (not one by one). Free navigation between questions stays.
- **Every student gets their own random order** of the questions, and their own random order of the options inside each question. The pool of questions is the same for everyone.
- **Always on.** There are no quiz settings for shuffling and no "keep option order" flag. Teachers write their own markings inside option text, so every option and every question can be moved.
- **Caching:** keep the quiz content in the Quiz Service's memory for now, behind an interface so Redis can replace it later.

---

## 2. Design

**Shuffle once, store it, reuse it.**
- When the attempt is created (the student's first open of a live quiz), generate the order and **store it on the attempt**: `questionOrder` (the list of the quiz's question ids in the student's order) and `optionOrder` (for each question id, the list of its option ids in the student's order).
- Use a correct, unbiased shuffle (Fisher-Yates) with a cryptographically secure random source (for example Node's `crypto.randomInt`). **Never** use `Math.random` and never `array.sort(() => Math.random() - 0.5)`: that is biased.
- The attempt is created exactly once per student and quiz (the existing unique constraint). Two simultaneous start requests must end with one attempt and one order. A reload or a second device returns the **stored** order and never reshuffles.
- Answers are already saved by question id and option id, so grading, answer-key corrections, results and the attendance reconciliation are **unaffected** by the order.

**What the student receives.** One response with all questions in the student's order and each question's options in the student's order. Numbers shown to the student (and in the question palette) are their own positions. The response never contains correct answers (`isCorrect`), the original positions, or anything revealing another student's order.

**The content cache (how it works).** An HTTP API is stateless in the sense that the server does not remember a client between requests. The server **process**, however, keeps running and has memory. A cache is a map held by a long-lived service object (a NestJS singleton provider). The first request loads the quiz from the database and stores the result in the map; later requests read it from the map. What is cleared after a response is only the local variables of that request.
- Cache the **neutral, student-safe content** of a quiz: the questions and options with no `isCorrect` and no per-student order. Per-student ordering is applied to a copy of it, in memory, on every response (reordering 15 items is trivial).
- Key: quiz id plus the quiz version. A quiz cannot change after it starts, so the entry is safe until the quiz ends. Time to live: until the quiz end plus 10 minutes. Bound the cache (for example the 200 most recently used quizzes) so memory cannot grow without limit. Remove the entry when the quiz is cancelled or changed.
- **Single flight:** while the entry is being loaded, store the pending promise in the map, so 700 simultaneous starts cause **one** database read, not 700.
- Each running instance of the service has its own copy. That is fine (one read per instance). A shared cache (Redis) is added later behind the same interface when more than one instance runs.
- Per-student data is **not** cached: the attempt row (order and answers) is the source of truth and is read from the database.

**Network.** The payload is small (about 10 KB as text for 15 questions, a few KB compressed), so one request is fine. Make sure responses are compressed (gzip or brotli) and that attempt payloads carry `Cache-Control: no-store`. Images, when they arrive later, are loaded lazily and preloaded a few at a time by the browser.

---

## 3. Questions to ask the user (with defaults)

1. Confirm: always shuffle questions and options, no settings, no keep-order flag. (default: confirmed)
2. Teachers' result views keep the **original question order** for analysis, and each student's own result view shows their questions in **the order they saw**. (default: yes)
3. Cache time to live and size: until the quiz end plus 10 minutes, at most 200 quizzes. (default: yes)
4. A **non-blocking tip** in the question bank editor when an option's text contains phrases like "all of the above", "none of the above" or "both of the above" ("Options are shuffled for every student, so avoid options that refer to other options by position"). (default: yes, tip only, never blocks saving)
5. Should a teacher be able to open "what this student saw" (their stored order) when handling a complaint? (default: yes, read-only)

---

## 4. Tasks

### G1. Stored per-attempt shuffle (backend)

**Do:**
1. **Inspect and report** how the attempt is created and how the student payload is built today. **Ask the questions in section 3** and wait.
2. **Migration** (expand and contract rules): add nullable `questionOrder` and `optionOrder` (JSON) to `Attempt`. Old attempts keep null and are treated as "original order" everywhere.
3. At attempt creation, generate and store both orders with the secure shuffle described above, in the same transaction as the attempt. A concurrent second start returns the first attempt unchanged. Put the shuffle in one small pure function with its own tests.
4. Build the student attempt payload from the stored order. For attempts with null orders, use the original order. The payload must contain no `isCorrect` and no original positions.
5. Make sure answer saving, finalisation, grading, answer-key correction, results (student and teacher) and the attendance reconciliation work unchanged. The teacher's views keep the original order; the student's own result view uses the stored order. Add a teacher read message and route for "what this student saw" if question 5 was answered yes (read-only, owner of the quiz only).
6. Contracts, gateway routes (payload shape only changes in order), tests and smoke scripts.

**Tests:** the shuffle is a valid permutation and roughly uniform (for example, over many runs every position gets about the same share, with a tolerance), orders are stable across reloads, two simultaneous starts give one attempt and one order, two different students almost always get different orders (test with a fixed random source injected for determinism), the payload has no `isCorrect`, grading and results are identical regardless of order, old attempts without stored orders still work.

**Do not:** build the cache (G2) or change screens (G3).

**Done when:** migration applies; build and tests pass; a curl walkthrough with two student accounts shows different question and option orders for the same quiz, the same order after a reload, correct grading by option id, and no correct answers in either payload.

---

### G2. Quiz content cache, compression and a load check

**Depends on:** G1.

**Do:**
1. Define a `QuizContentCache` interface (get or load by key, with single flight; remove by key) and an **in-memory implementation** as described in section 2 (key quiz id plus version, time to live until the quiz end plus 10 minutes, bounded least-recently-used size, removal on cancel or change). Register it as a provider so a Redis implementation can replace it later without changing callers. Do **not** add Redis now.
2. Use it when building the student payload (cache the neutral content; apply the student's stored order to a copy). Never store per-student or correct-answer data in the cache. Never mutate the cached object (copy before reordering).
3. Make sure the gateway compresses responses (gzip or brotli) and that attempt responses carry `Cache-Control: no-store`. Report the payload size for a 15-question and a 100-question quiz, before and after compression.
4. Log (without personal data) cache hits, misses and loads per quiz, so the benefit is visible.
5. Tests: one database load for 700 simultaneous requests (single flight; count the loader calls), expiry, eviction at the size bound, removal on cancel, the cache never leaking `isCorrect`, no mutation of cached data between students, behaviour after a restart (empty cache, reloads transparently).
6. Extend the load test from the hardening task (or write one if it does not exist yet; look up a current tool such as k6): 700 simulated students start a quiz within a few seconds, load it, save answers and submit. Report the number of database queries for the content (expected: one per quiz per instance), the p95 latency of the start request, error rates and database connection use. Use fake data only.

**Do not:** introduce Redis, a new infrastructure dependency, or per-student caching.

**Done when:** build and tests pass; the load test report is delivered and shows the single content read per quiz.

---

### G3. Screens

**Depends on:** G1, G2.

**Do (in `apps/web`, with tests):**
1. The student attempt screen uses the order it receives for questions and for options, numbers questions by the student's own position, and keeps free navigation, the question palette, review marks and the autosave behaviour exactly as they are. Answers are sent by question id and option id, never by position or letter.
2. Option labels (A, B, C, D) shown to the student follow the displayed order, not the original.
3. The student's results view shows questions in the order they saw them. The teacher's results and statistics views keep the original order. If question 5 was answered yes, add a read-only "what this student saw" view for the teacher.
4. If question 4 was answered yes, add the non-blocking tip in the question bank editor.
5. Tests: the screens render the received order, labels follow the displayed order, answer saving sends ids, navigation and the palette work with shuffled data, the teacher views keep the original order, the tip appears and never blocks saving.

**Do not:** change backend code. Report any gap.

**Done when:** build and tests pass; browser verification **through the screens only**: open the same live quiz as two different students in two separate browsers (or a normal and a private window), confirm the two see different question and option orders, answer in both, submit, and confirm the scores are computed correctly and the teacher's results show the original order. Report what you could not verify.

---

### G4. Documentation sync

**Depends on:** G1 to G3.

**Do:** list every place in `docs/PRD.md` (sections 6, 9.6, 9.7, 10 and 11 especially), `docs/DECISIONS.md`, `docs/TASKS.md` and `AGENTS.md` that describes the quiz payload or the attempt without a stored order, or that implies Redis is needed now. Propose the exact replacement text, and the new DECISIONS.md entries: the stored shuffle and its properties, the neutral content cache and its rules, the single-flight loading, and "Redis later behind the same interface". Do not edit the documents yourself.

**Done when:** the proposed text is delivered.