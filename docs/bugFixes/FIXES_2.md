# Fixes round 2: empty teacher dropdown, simpler timetable timing, group subject lists

Save as `docs/FIXES_2.md`. **This file replaces every earlier version of FIXES_2 and FIXES_3 (the bell schedule, terms and group subject plans). Do not run any task from those.** Tell the agent: "Do task D1 from docs/FIXES_2.md", review and commit, then D2, D3, D4 and D5.

The ask-first protocol, report format and global rules from `docs/TASKS.md` (sections 0 and 2) and the migration safety rules from `docs/FIXES.md` (section 0: backup, rehearse on a restored copy, expand then contract, repository-wide search for every consumer) all apply here.

---

## 1. What the user found and decided

- **Bug:** in the admin web, the teacher schedule (teacher week view) has a dropdown to pick a teacher, and it is **empty**: there is nothing to select. It must list the teachers.
- **No bell schedules.** The bell schedule records (named schedules with a period table, tied to batch groups) are too heavy. Remove them.
- **Lunch is set on each timetable.** The person setting up a batch's timetable chooses "lunch after period N" (4 or 5 in practice, any value from 1 up to the last period minus 1 is allowed). It is not enforced beyond that.
- **A small college-wide "day timings" setting** holds the numbers every timetable uses: first lecture start, lecture length, lunch length and lectures per day. Every period's clock time is **calculated** from these and from the timetable's lunch position.
- **Batch groups stay a small record** (a name; batches point to it by id). They only label which subjects a batch studies, plus the optional holiday scope.
- **Each group has a list of subjects.** When a timetable slot is filled in, the **subject comes from the list of the group the batch belongs to**, and then the **teacher** who takes the class is chosen.
- **No terms (semesters) for now.** Subject lists are edited when the semester changes. A "swap the lists of two groups" action makes the rotation (electronics and electrical) a one-click job.
- There is a single **Timetable** tab where the admin picks a batch, sees its timetable and edits it.

---

## 2. Target model

| Concept | What it is | Owner | Notes |
|---|---|---|---|
| DaySettings | One row: first lecture start (default 08:50), lecture length in minutes (default 50), lunch length in minutes, lectures per day (default 8) | academic-service | admin editable and audited |
| Timetable | The weekly timetable of one batch | academic-service | gains required `lunchAfterPeriod` (integer, default 4, from 1 to lecturesPerDay minus 1); no bell schedule link |
| GroupSubject | A subject in a batch group's list | academic-service | (batchGroupId as plain id, group name snapshot, subjectId); unique on (group, subject); no term |
| BatchGroup | Unchanged: a named record in user-service | user-service | no bell schedule, no lunch rule |

Time calculation (a pure, unit-tested function):
- Period p starts at `firstLectureStart + (p - 1) * lectureMinutes + (p > lunchAfterPeriod ? lunchMinutes : 0)` and lasts `lectureMinutes`.
- Teacher clash checks use these calculated clock times, not period numbers, because two batches may have lunch at different places. Example with defaults and lunch 60: batch A with lunch after 4 has period 5 at 13:10 to 14:00; batch B with lunch after 5 has period 5 at 12:10 to 13:00. A teacher in both is **not** a clash. Both batches' period 6 starts at 14:00, so a teacher in both **is** a clash.

Subject rule for slots:
- The subject picker shows only the subjects in the batch's group list.
- The server **rejects** a new or changed slot whose subject is not in the batch group's list (error code `SUBJECT_NOT_IN_GROUP`, with details). To teach a subject outside the list, the admin adds it to the group's list first (one click in the editor).
- A batch without a group: subjects are unrestricted, and the screen prompts the admin to assign a group.
- Slots created before the lists existed stay valid until they are edited. A report lists them.

---

## 3. Questions to ask the user (with defaults)

(D1 has its own questions. These are for D2 to D4.)

1. **Lunch length:** with the college day 08:50 to 16:30, eight 50-minute lectures leave 60 minutes, so lunch would be 60 minutes with no other breaks. Is that right, or are there other breaks (a tea break, for example)? (default: lunch 60, no other breaks)
2. **Lunch dropdown values:** any period from 1 to the last minus 1, with 4 and 5 shown first? (default: yes)
3. **Existing timetables:** take each one's lunch position from the lunch marker of its old bell schedule, and report any that have none (they get 4)? (default: yes)
4. **Strict subject rule** as in section 2 (reject outside the group's list)? (default: yes; the alternative is warn only)
5. **Batch without a group:** subjects unrestricted with a prompt? (default: yes)
6. **Changing day timings or a timetable's lunch position:** applies from tomorrow (a date can be chosen) and never changes past lectures? (default: yes)
7. **Group subject lists:** will the admin type them in through the screen (default), or do they exist in an Excel file the agent should help import? If a file exists, ask the user for its structure (headers and a few fake or masked rows).
8. **Subjects shared by many groups** (basic sciences): they are simply added to each group's list. Is that acceptable? (default: yes)

---

## 4. Tasks

### D1. Fix the empty teacher dropdown (and every picker like it)

**Do:**
1. **Ask the user first** (and wait): (a) the exact page and menu path where the dropdown is empty; (b) whether the Teachers page lists teachers at the same time (how many, and are they active); (c) whether those teachers were created by hand or by import; (d) if possible, the failing network request from the browser's developer tools (status code and the shape of the response, with names and contact details removed). Do not ask for anything you can find out yourself by reproducing the bug.
2. **Reproduce and diagnose.** Find the component, the query, the route, the message and the handler behind the dropdown. Call the same admin gateway route with curl and inspect the real response. Check the database for how many teachers exist by status and provisioning state. Then report which of these causes applies (more than one may):
   - the dropdown is fed from a source that only contains teachers who already have lectures or slots (empty on a fresh timetable), instead of from the teacher list;
   - a default filter hides the teachers (only ACTIVE, `includeInactive` false, a provisioning filter, a required department filter that the screen sends empty, or a page size of 20 that cuts the list or a page size above the maximum that is rejected with 400);
   - the response shape changed (for example `items` versus another field name) so the screen reads an empty list without showing an error;
   - a 401 or 403 or another error is swallowed and shown as an empty list;
   - the teachers exist but are PENDING, INACTIVE or without a department and are filtered out.
3. **Fix the root cause**, not the symptom. The dropdown lists **all ACTIVE teachers**, regardless of whether they have lectures, with an "include inactive" option (inactive teachers can have past lectures). Provide one light read message and admin route that returns options only: id, name, department (id and code) and status, with no email or phone, searchable by name, up to 500 results. Use it for every teacher picker (week view, slot editor, override dialogs, report filters). The week view then loads the chosen teacher's lectures for the chosen week from the academic-service.
4. **One shared component.** Build a single searchable `TeacherSelect` (in the shared UI package or the admin-web shared folder) used everywhere a teacher is chosen. It supports an optional department filter, a debounced search, keyboard use, and four visible states: loading, **error (a visible message with a retry, never a silent empty list)**, empty (explains why and links to the Teachers page when there are no teachers) and populated. The week view also shows "No lectures this week" when the selected teacher has none.
5. **Audit the other pickers.** List every dropdown and picker in `apps/admin-web` and the teacher and student screens in `apps/web` that loads options from the server (branch, department, cluster, batch group, batch, subject, teacher). For each, state the data source, test it against a fresh database state and a populated one, and fix any that can show an empty list silently or can hide valid options through a default filter or pagination. Report the result as a table.
6. **Tests:** the options route returns all active teachers (and inactive on request), name search, the 500 limit, no personal data in the response; web tests for each `TeacherSelect` state and for the week view with a teacher that has lectures, a teacher without lectures, and an API error.

**Do not:** change anything unrelated to the pickers, or the contracts beyond the new options message. Do not touch the bell schedule or subject list work (D2 to D4).

**Done when:** build and tests pass; browser verification: the Teachers page shows N active teachers and the week view dropdown offers the same N; choosing a teacher shows their week; an API failure shows an error message with retry; the picker audit table is delivered.

---

### D2. Backend: remove bell schedules, add day timings and per-timetable lunch

**Depends on:** D1.

**Do:**
1. **Inspect first and report** how bell schedules, batch groups, timetable validation (teacher clash checks), lecture generation, calendar-day scope, timetable import, gateway routes, the admin screens, samples and smoke scripts use them today. Then **ask questions 1, 2, 3, 5 and 6 from section 3** and wait for the answers.
2. **Migration 1 (expand), academic-service:**
   - Create `DaySettings` as a single-row table with the agreed defaults. Backfill the first lecture start, lecture length and lecturesPerDay from the existing bell schedule data when they are consistent, and report what you derived and any inconsistency. Ask the user instead of guessing when they are not consistent.
   - Add nullable `Timetable.lunchAfterPeriod`. Backfill it from the lunch marker of each timetable's old bell schedule (default 4 and reported when none).
3. **The time function:** write the pure function from section 2 in one place and use it everywhere times are needed. Unit tests: lunch after 4 and after 5, first and last periods, the example from section 2, invalid settings.
4. **Handlers (admin only, audited):** `academic.day-settings.get` and `academic.day-settings.update` (validated: lecture length 20 to 120 minutes, lunch length 10 to 120, lectures per day 1 to 12, and the computed day must end before midnight). An update recomputes the start and end times of lectures dated on or after the chosen date (default tomorrow, never earlier). It is refused, with the full conflict list, when the new times would make a teacher overlap. Timetable create and update take `lunchAfterPeriod` (1 to lecturesPerDay minus 1; default 4). Changing it on an existing timetable follows the same apply-from rule and conflict check, and updates lectures from that date.
5. **Use the new times:** slot-level teacher clash validation, lecture generation (including the data the exclusion constraint needs), the quiz and attendance code that reads lecture times, and timetable import all compute times from `DaySettings` plus the timetable's `lunchAfterPeriod`. Add the optional import column `lunch_after_period` (consistent within a batch) and a job-level default (4). Update the import sample file.
6. **Remove everything bell-schedule:** the `BellSchedule` and `BellPeriod` models, the `academic.bell.*` messages and handlers, the "copy bell schedule" feature from the batch-group work, the batch-moved-to-another-group integrity check, the sample bell schedule JSON and the dev script that loads it, gateway routes, contracts, tests and smoke scripts. Replace the dev script with one that sets the day timings from command line arguments. A repository search for `bell` and for any link between a batch group and times must find nothing left.
7. **Migration 2 (contract),** only after the user confirms the data: make `Timetable.lunchAfterPeriod` required and drop the bell schedule tables and old columns.
8. **Gateway:** admin routes `/admin/day-settings` (GET, PUT) and the updated timetable and import routes. Remove `/admin/bell-schedules`. Tests for all of it.

**Do not:** touch web screens (D4), group subject lists (D3) or attendance rules.

**Done when:** migrations rehearsed on a restored copy and then applied; build and tests pass; a curl walkthrough: read and change the day timings, create two timetables for two batches of the **same** group with lunch after 4 and after 5, show the generated lecture times for periods 5 and 6 of each, show the teacher clash behaviour from the section 2 example, and change a lunch position with an apply-from date. A repository search finds no remaining bell schedule code.

---

### D3. Backend: group subject lists and the slot subject rule

**Depends on:** D2.

**Do:**
1. **Inspect first and report** how subjects and batch groups relate today (subject department from round 1, the group on batches, how the slot subject picker gets its data). **Ask questions 4, 5, 7 and 8 from section 3** and wait.
2. **Migration:** create `GroupSubject` (batchGroupId plain id, batchGroupName snapshot, subjectId foreign key to Subject), unique on (batchGroupId, subjectId).
3. **Handlers (admin only, audited):**
   - `academic.group-subjects.get` (a group's list), `academic.group-subjects.list-all` (all groups with their subjects), `academic.group-subjects.set` (replace a group's list atomically; subjects must exist and be ACTIVE; the group must exist, checked through the user-service lookup by ids, adding `user.catalog.batch-groups.by-ids` there if it is missing), `academic.group-subjects.add` (one subject to one group), and `academic.group-subjects.swap` (exchange the lists of two groups atomically, audited with before and after).
   - `academic.subject.list` accepts a `groupId` filter meaning "only the subjects in that group's list".
4. **The slot rule:** when a slot is added or changed, and when a timetable is activated (all slots), the subject must be in the list of the batch's group. The batch's group comes from the user-service batch lookup at validation time. Violations return the error code `SUBJECT_NOT_IN_GROUP` with the slot positions and subject codes in the details. A batch with no group is not restricted. Slots that already exist and are unchanged stay valid. Add a read message that reports the existing slots whose subject is not in their batch group's list, for an admin banner.
5. **Timetable import:** a row whose subject is not in the group's list is a staged-row error with a clear message. Add a message to **re-validate** a staged job (so the admin can add the subject to the group's list in another tab and re-check without re-uploading).
6. Deactivating a subject leaves it in the lists but it is no longer selectable for new slots.
7. **Contracts, gateway routes** (`/admin/group-subjects` GET all, GET one, PUT set, POST add, POST swap; the subject list filter; the import re-validate route), tests and smoke scripts. Tests: set, add, swap (atomic, audited), the slot rule for add, change, activation and import, no-group batches, legacy slots reported and not blocked, subject deactivation.

**Do not:** touch web screens (D4) or add terms or semesters.

**Done when:** build and tests pass; a curl walkthrough: set the subject lists of two groups, swap them, add a subject to one, try to create a slot with a subject outside the batch group's list (rejected), add that subject to the list and retry (accepted), see an import row error and fix it through the re-validate message, and read the legacy slot report.

---

### D4. Admin web: the Timetable tab and group subject lists

**Depends on:** D1, D2, D3.

**Do (in `apps/admin-web`, with tests):**
1. **One "Timetable" tab:** pick a batch (filters for year, branch, cluster and batch group, and a search by batch code) and see its weekly grid. The page header shows the batch, its group, effective dates and status, a **"Lunch after period" dropdown** (4 and 5 first, then the other values) and the activation actions. Changing the lunch position asks for the apply-from date and shows any conflict list returned by the API. A **"Day timings" button** opens a small form (first lecture start, lecture length, lunch length, lectures per day) with the same apply-from date and conflict display.
2. **The grid** shows calculated times for every period and draws the lunch line after the chosen period. The slot editor first asks for the **subject, from this batch's group list only**; when the list is empty it explains why and links to the group subjects page, and when the needed subject is missing it offers "Add to this group's subjects". Then it asks for the **teacher** using the shared `TeacherSelect` from D1 (default filtered to the subject's department, with a "show all teachers" toggle). Server conflict errors appear on the affected cells. A batch without a group shows a prompt to assign one.
3. **Group subjects page:** for each group a card with its subjects (searchable multi-select of ACTIVE subjects) and save; a "Swap the lists of two groups" dialog with a preview of what each group will have afterwards, then confirm.
4. **Batch groups page:** remove anything about bell schedules and lunch. A group shows its name, status, how many batches and how many subjects it has.
5. **Remove the bell schedules page** and its navigation entry.
6. **Day overview:** each batch row calculates its own times from its own lunch position and shows its lunch marker, so rows with different lunch positions line up by period number with their own times visible.
7. **Import wizard:** a default "lunch after period" for the file, a clear list of the optional column, subject-not-in-group errors with a "Re-validate" button after the admin fixes a group's list.
8. **Banner:** a notice listing existing slots whose subject is not in their group's list (from the D3 report), with links to fix them.
9. Tests: grid times and lunch line for both lunch positions, the subject picker restriction and the "Add to this group's subjects" flow, the swap preview, the day overview with mixed lunch positions, the day timings form.

**Do not:** change backend code. Report any backend gap.

**Done when:** build and tests pass; browser verification of the whole flow from the D2 and D3 walkthroughs on screens. Report what you could not verify.

---

### D5. Documentation sync

**Depends on:** D1 to D4.

**Do:** list every place in `docs/PRD.md` (sections 4, 14, 15, 16, 17, 18, 23 and 26 especially), `docs/DECISIONS.md`, `docs/TASKS.md` (A3, A4, A5, A7, A17), `docs/FIXES.md` (B3) and `AGENTS.md` that still mentions bell schedules, a lunch position tied to a batch group, GROUP_1 or GROUP_2 timing rules, or any earlier FIXES_2 or FIXES_3 plan, and propose the exact replacement text. Also propose the new DECISIONS.md entries for day timings, the per-timetable lunch setting, the calculated period times, the group subject lists, the slot subject rule and the shared picker components. Do not edit the documents yourself.

**Done when:** the proposed text is delivered.