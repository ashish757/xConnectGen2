# Quiz changes: question bank, quizzes built from the bank, math support, draft or schedule

Save as `docs/QUESTION_BANK.md`. Tell the agent: "Do task F1 from docs/QUESTION_BANK.md", review and commit, then F2 to F6 in order.

The ask-first protocol, report format and global rules from `docs/TASKS.md` (sections 0 and 2) apply here too. Database changes follow the migration safety rules from `docs/FIXES.md` (section 0: backup, rehearse on a restored copy, expand then contract, search the whole repository for every consumer of anything renamed or removed).

---

## 1. What the user wants

1. **A question bank.** Teachers keep a bank of questions. Adding a question to the bank means choosing the **subject**, then the **unit** (Unit 1 to Unit 5), then writing the question, its options and the correct answer.
2. **Quizzes are built from the bank.** In the quiz editor a teacher clicks **Add questions**; a dialog opens with questions from the bank, filterable by subject and by **unit** (a drop-down of Unit 1 to Unit 5, several can be selected). The teacher ticks the questions to add.
3. **The old place where questions are typed while creating a quiz goes away.** Questions are created in the bank only.
4. **Math and symbols** can be written when adding a question to the bank (equations, Greek letters, subscripts, and so on). The user said this is wanted **only in the question bank editor**, not in the quiz creation screen (which no longer has question typing). Everywhere a question is **shown** (the bank, the selection dialog, quiz preview, the student attempt screen, results) the math must display properly, otherwise bank questions would show as raw text.
5. **Draft or schedule.** When creating a quiz the teacher can either **save it as a draft** (it stays created and is never published or started) or **schedule it** for a start time and a duration. The user does not remember whether this already exists: **check first, then implement what is missing.**

---

## 2. Design (decisions already made)

- **A quiz keeps its own copy.** Adding a bank question to a quiz **copies** its text and options into the quiz's own questions (the existing `Question` and `Option` records of the quiz), and records which bank question it came from. Editing or archiving a bank question later never changes quizzes that already use it. This protects attempts, grading and answer-key corrections.
- **Bank questions are never deleted**, only archived (hidden from selection, still referenced by old quizzes).
- **The correct answer is never sent to students.** The bank is teacher-only.
- **Math is stored as Markdown with LaTeX** (inline `$...$`, block `$$...$$`), which is already the stored format. Rendering uses KaTeX with its chemistry extension. Raw HTML stays forbidden.
- **Units** are numbers 1 to 5 by default (a setting, default maximum 5).
- **Time rules:** all times are shown in India Standard Time (IST) and stored in UTC, with the server clock as the authority.
- **A quiz built before this change keeps its questions.** They stay editable only by removing or reordering, not by retyping.

---

## 3. Questions to ask the user (with defaults)

Ask all of these in task F1 (or the first task they affect), in one numbered message.

1. **Who can see a bank question?** Default: each question is **private** to the teacher who wrote it, with an option to mark it **shared** so all teachers can use it in their quizzes (only the owner can edit it). The selection dialog has tabs "My questions" and "Shared". Alternative: private only for now.
2. **Units:** a fixed list of Unit 1 to Unit 5 for every subject, with the maximum changeable by a setting? (default: yes, no unit titles)
3. **Which subjects can a teacher choose?** Default: all active subjects, searchable, with the subjects that teacher teaches (from the timetable) listed first.
4. **"Create new question" shortcut inside the Add questions dialog** (opens the bank form in a popup, then returns with the new question ticked)? (default: yes)
5. **Extra question fields** such as explanation, difficulty or tags? (default: none now)
6. **Images in questions** are **not** part of this work (file storage is not decided). Confirm. (default: confirmed, none)
7. **Returning a scheduled quiz to draft** before it starts? (default: yes)
8. **Minimum time between scheduling and start** (default 2 minutes) and maximum duration (default 300 minutes, as now)? 
9. **"Start now" button?** (default: no; scheduling a minute or two ahead is enough)
10. **Formula entry tools** in the bank editor: a symbol palette, a visual formula editor, and typing LaTeX directly, all with a live preview? (default: yes, all three)
11. **The quiz's subject:** the quiz has no subject of its own. The Add questions dialog defaults its subject filter from the linked lecture's subject if the quiz is linked to a lecture, otherwise the teacher picks. Confirm that no new subject field is needed on the quiz. (default: confirmed)
12. Anything in the existing quiz screens or data that conflicts with the above that you find while inspecting.

---

## 4. Tasks

### F1. Check and finish draft versus schedule

**Do:**
1. **Inspect and report first**, as a short table: does a quiz require a start time and duration when it is created (are `startsAt` and `durationMinutes` required in the database, the handlers and the form)? Is there an explicit Save as draft action and a separate Schedule action? What exactly does "publish" do today? Can a scheduled quiz be returned to draft? What does the student see for drafts and scheduled quizzes? Then **ask the questions in section 3** and wait.
2. **Target behaviour:**
   - **Save as draft:** allowed at any time with only a title and a batch (and optional section or lecture link). The start time and duration are optional for a draft. A draft is invisible to students and never starts.
   - **Schedule:** requires a start time at least the minimum lead (default 2 minutes) in the future, a duration (1 to 300 minutes) and **at least one question**; when the quiz is linked to a lecture, the start must also fall on the lecture's date (IST) as already specified. Scheduling sets the stored status PUBLISHED. Scheduled, Live and Closed remain derived from the server clock (start, and start plus duration).
   - Scheduling can be done from the create form or later from the saved draft.
   - A scheduled quiz can be **edited, rescheduled, or returned to draft** until its start (with the existing short edit freeze before the start). After it starts, only cancel is possible (existing rules).
   - Clear error codes: SCHEDULE_REQUIRED, START_TOO_SOON, NO_QUESTIONS.
3. **Database:** make `startsAt`, `durationMinutes` and `endsAt` nullable if they are not, and add a database CHECK that a quiz whose stored status is not DRAFT has all three. Keep the existing data (migration with expand and contract rules, rehearsed on a restored copy).
4. **Messages and routes:** add or adjust `quiz.schedule` (sets or changes the schedule and publishes), `quiz.unschedule` (back to draft), and drafts saved without a schedule. Update contracts, the public gateway routes, tests with the injectable Clock (lead time, boundaries, midnight in IST, the lecture date rule, the edit freeze, the unschedule rule).
5. **Teacher screen:** a **When** section in the quiz form with two choices: **Draft** (no time needed) and **Schedule** (a date and time picker labelled IST, and a duration field), with buttons "Save draft" and "Schedule quiz" that match the choice; a status chip (Draft, Scheduled, Live, Closed, Cancelled) in the quiz list; for a scheduled quiz, buttons "Reschedule" and "Return to draft". Inline validation messages use the error codes above.
6. Student side: scheduled quizzes appear as upcoming, drafts never appear.

**Do not:** build the question bank (F2) or touch how questions are added (F3).

**Done when:** build and tests pass; browser verification as a teacher: save a draft with no time, schedule it (with and without questions), see each error, reschedule, return to draft, and confirm as a student that the draft is invisible and the scheduled quiz is upcoming. Report what was already implemented and what you added.

---

### F2. Question bank backend

**Depends on:** F1 answers.

**Do:**
1. **Models and migration** in quiz-service (UUID ids, createdAt and updatedAt):
   - `BankQuestion`: `ownerTeacherId` (plain id), `subjectId` (plain id) with `subjectCode` and `subjectName` snapshots, `unit` (integer from 1 to the configured maximum), `text` (Markdown with LaTeX), `visibility` (PRIVATE or SHARED, default PRIVATE), `status` (ACTIVE or ARCHIVED), `version` (integer, starts at 1, increases on every edit).
   - `BankOption`: `questionId` (cascade), `position` (1 to 4), `text`, `isCorrect`. Unique on (questionId, position), a CHECK that position is between 1 and 4, and a partial unique index so at most one option per question is correct.
   - Indexes for (ownerTeacherId, status), (subjectId, unit, status, visibility) and the common list queries. Text search with a case-insensitive match first; report the query plan for the main list query and propose a text-search index if needed.
2. **Subject lookup from the academic-service:** add a teacher-readable message (for example `academic.catalog.subjects.list`: actor TEACHER; returns active subjects with id, code, name and department, and a flag `taughtByMe` computed from the teacher's active timetable slots; searchable; no personal data). Validate the chosen subject (active) on create and update and store the snapshots.
3. **Handlers** (actor TEACHER; the teacher id always comes from the actor; same patterns as the rest of quiz-service):
   - create, update (owner only, with an `expectedVersion` check, every field editable), get (the owner, or any teacher for SHARED), list, archive, restore, duplicate (creates a PRIVATE copy owned by the caller).
   - list filters: `subjectId`, `units` (several), `scope` (MINE, SHARED, ALL which is mine plus shared), `search`, `status` (default ACTIVE), and an optional `quizId` so each item can say whether it is already in that quiz. Pagination: default 20, maximum 50. Each item carries the usage count (in how many quizzes it has been copied) and last-used date.
4. **Validation (also returned as field-level errors):** text length (question up to 5000 characters, option up to 1000), 2 to 4 options, exactly one correct, unit in range, subject active, **no raw HTML** (the existing Markdown rule), and **formula validity**: render each formula on the server with KaTeX (inside try and catch, with `trust` disabled and size and expansion limits set) and reject a question whose formula cannot be parsed, naming the field. Look up the current KaTeX options in its documentation.
5. **Routes** on the public gateway, TEACHER role only, actor from the token only: `/teacher/question-bank` (POST, GET list), `/teacher/question-bank/:id` (GET, PATCH), `/teacher/question-bank/:id/archive`, `/restore`, `/duplicate`, and `/teacher/catalog/subjects`. Validation DTOs, rate limits as for other write routes, no personal data in responses.
6. Contracts, tests and smoke scripts: ownership (another teacher's private question is NOT_FOUND), shared visibility, version conflicts, every validation rule including invalid formulas, filters and pagination, the usage count, archive and restore, the subject lookup.

**Do not:** change how quizzes get their questions (F3) or build screens (F5).

**Done when:** migration applies; build and tests pass; a curl walkthrough as two teachers: create a question with a formula, list it filtered by subject and unit, share it, see it from the other teacher, try to edit it as the other teacher (refused), archive and restore it, and show the invalid-formula error.

---

### F3. Quizzes get their questions from the bank

**Depends on:** F2.

**Do:**
1. **Migration:** add to the quiz's `Question` the nullable `sourceBankQuestionId` and `sourceBankVersion`. Existing questions keep null.
2. **New messages and handlers** (actor TEACHER, the quiz owner only, same editing rules as before: a draft, or a scheduled quiz before its edit freeze; `expectedVersion` checked; the quiz version increases):
   - `quiz.questions.add-from-bank` (quizId, expectedVersion, an ordered list of bank question ids): each must be ACTIVE and visible to the teacher (their own, or SHARED); questions already in the quiz (same source) are rejected with a clear error listing them; the total may not exceed 100; each is **copied** with its options and correct flag, appended in the given order, in one transaction.
   - `quiz.questions.remove` (quizId, expectedVersion, question ids) and `quiz.questions.reorder` (quizId, expectedVersion, the full ordered list of ids).
3. **Remove the old way:** delete the message `quiz.questions.replace` (the one that accepts raw question text), its gateway route (`PUT /quizzes/:id/questions`) and the larger body-size exception for it, the related contracts, tests and smoke scripts. Search the whole repository for every use. Quizzes that already contain questions keep them; their questions can be removed or reordered but their text cannot be retyped.
4. Check that **attempts, grading, answer-key correction, results, the attendance reconciliation and the student quiz payload still work** for both older questions and copied ones (they should, because they use the quiz's own questions). The student payload must still never include correct answers.
5. Read responses for the quiz owner include, per question, whether it came from the bank and from which question. Gateway routes: `POST /quizzes/:id/questions/from-bank`, `DELETE /quizzes/:id/questions`, `PUT /quizzes/:id/questions/order`.
6. Tests: copy integrity (later bank edits and archiving do not change the quiz), duplicates rejected, order preserved, the 100 limit, visibility rules (another teacher's private question cannot be added), editing-state rules, version conflicts, legacy quizzes, and that grading and results still work with copied questions.

**Do not:** build screens (F5) or change the bank (F2).

**Done when:** migration applies; build and all quiz tests pass; a curl walkthrough: add three bank questions to a draft quiz, reorder them, remove one, change the bank question and show the quiz copy is unchanged, schedule the quiz and run a test attempt to confirm grading works.

---

### F4. Math and symbols: rendering everywhere, authoring tools in the bank editor

**Do (in the shared UI package or the folder the repo already uses for shared components, so `apps/web` and `apps/admin-web` can use it):**
1. **Inspect and report** how question and option text is displayed today in each screen (student attempt, results, teacher previews, results tables). **Ask question 10 and any others you need.**
2. **Rendering component** (one shared component, for example `MathText`) used **everywhere** question or option text is shown: the student attempt screen, student results, the teacher's quiz preview and results, the bank list and editor preview, and the selection dialog. It renders Markdown safely (raw HTML never allowed, safe links only) and math with **KaTeX** (inline `$...$`, block `$$...$$`) plus the chemistry extension (`\ce{...}`). Settings: `trust` disabled, size and macro-expansion limits, accessible output (MathML for screen readers). A formula that fails to parse shows a small inline error and never crashes the screen. Wide equations scroll inside their own box so the page never scrolls sideways on a 360 px screen. KaTeX styles and fonts are bundled with the app (no CDN) so the content security policy still holds. Look up the current KaTeX documentation for options and report the versions you install.
3. **Authoring tools, in the bank editor only** (question text and each option field):
   - an **Insert formula** button opening a **visual formula editor** that produces LaTeX (evaluate a maintained open-source web component such as MathLive; check the licence and maintenance and ask the user before adding anything with a restrictive licence; load it lazily so the main bundle stays small);
   - a **symbol palette** that inserts LaTeX at the cursor, grouped: Greek letters, operators and relations, arrows, calculus (integral, sum, limit, derivative), sets and logic, units and degree, vectors and hats, powers, subscripts and fractions, and common chemistry;
   - plain typing of LaTeX in `$...$` is still allowed;
   - a **live preview** under each field, with parse errors highlighted; the Save button stays disabled while any formula is invalid;
   - clicking an existing formula in the text lets the teacher re-open it in the visual editor if that is feasible, otherwise edit it as text.
4. Do **not** add any authoring tools to the quiz editor or the quiz creation screen.
5. Tests: the component renders inline, block and chemistry formulas, an invalid formula, and unsafe input (HTML, scripts, `\href`-style commands) safely; palette insertion at cursor, selection and empty-field positions; the live preview and the disabled Save on error; narrow-screen overflow behaviour as far as it can be tested.

**Do not:** change backend code beyond what F2 already validates.

**Done when:** build and tests pass; browser verification: a question with a fraction, an integral, a Greek letter, a subscript and a chemical formula renders correctly in the editor preview, the bank list, the dialog and the student attempt screen at laptop and 360 px widths. Report what you could not verify.

---

### F5. Teacher screens: the question bank, the Add questions dialog and the quiz editor

**Depends on:** F1 to F4.

**Do (in `apps/web`, with tests):**
1. **Question bank page** (a new menu entry): list with filters (subject, units as a multi-select Unit 1 to Unit 5, tabs My questions and Shared, active or archived, search), each row showing the rendered question, its options with the correct one marked, subject and unit, visibility and usage count; actions: edit, duplicate, archive, restore, share or unshare. A **New question** form: subject (searchable, with the teacher's own subjects first), **unit drop-down**, question text with the formula tools from F4, 2 to 4 options each with the same tools, a "correct answer" choice, the visibility choice, inline validation messages from the server, and a rendered preview.
2. **Quiz editor:** **remove everything that creates or edits question text** in the quiz screens. The quiz shows its questions as a numbered list with the rendered question, its options and the correct one marked, a "from bank" badge, **Remove** and **Reorder** (up and down, and drag if simple); questions that came from before this change show a "legacy" badge and can be removed or reordered only.
3. **Add questions button and dialog:** filters (subject, defaulting from the quiz's linked lecture when there is one; **unit multi-select**; search; tabs My and Shared), a scrollable list with a checkbox per question showing the rendered question and options and the correct answer, questions already in this quiz shown disabled with a note, a "Select all on this page" action, a counter ("5 selected, 12 in quiz, 100 maximum"), pagination, an empty state that links to the bank, and an **Add selected** button. If question 4 was answered yes, a **Create new question** shortcut opens the bank form in a popup and returns with the new question ticked. The dialog is full-screen on narrow screens.
4. **Scheduling controls** from F1 (Draft or Schedule, IST labels) inside the same quiz form.
5. **Student attempt and results screens** use the F4 rendering component. Verify that a bank question with formulas appears correctly to a student.
6. Tests: the filters, selection state, disabled already-added questions, the 100 limit message, reorder and remove, the form validation and the server error display, the draft or schedule controls, and that no question text input remains in the quiz editor.

**Do not:** change backend code. Report any backend gap.

**Done when:** build and tests pass; browser verification **through the screens only, no scripts for data entry**: as a teacher create four bank questions (two with formulas, in different units), build a quiz by opening Add questions and filtering by unit, reorder and remove, save as draft, schedule it, then as a student attempt it and see the formulas, and check the results page. Report what you could not verify.

---

### F6. Documentation sync

**Depends on:** F1 to F5.

**Do:** list every place in `docs/PRD.md` (sections 6, 9.5 and 11 especially, and Part C where questions are mentioned), `docs/DECISIONS.md`, `docs/TASKS.md` and `AGENTS.md` that still says questions are typed inside a quiz, that a quiz needs a schedule to be saved, or that math is stored but has no editor. Propose the exact replacement text, and new DECISIONS.md entries: the bank and its visibility, units, quiz copies, archiving instead of deleting, the removal of `quiz.questions.replace`, the draft versus schedule rules, and the shared math component with its safety settings. Do not edit the documents yourself.

**Done when:** the proposed text is delivered.
