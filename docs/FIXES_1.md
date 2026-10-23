# Fixes round 1: domain corrections found while testing

Save as `docs/FIXES.md`. The user gives the agent one task at a time ("Do task B2 from docs/FIXES.md"), then reviews and commits.

Note on wording: in the user's notes the word "badge" means **batch**. Use "batch" everywhere in code and screens.

---

## 0. Read this first (instructions for the agent)

Read in this order: `AGENTS.md`, `docs/DECISIONS.md`, `docs/PRD.md`, `docs/TASKS.md` (sections 0 and 2: ask-first protocol, report format and global rules apply here too), then this file, then the task you were asked to do.

### Extra rules for this round

1. **Verify before fixing.** The findings below were reported by the user from using the screens. Confirm each one in the real code and database first (task B0). If a finding is wrong, partly wrong, or the code already does something different, say so and ask.
2. **Protect the existing data.** The database contains test data that must survive. Before ANY migration in this round, tell the user to take a backup (`pg_dump` of the `xconnect` database), and rehearse the migration on a restored copy first (for example a temporary database named `xconnect_migration_test`). Report the rehearsal result before touching the real database.
3. **Expand, then contract.** Do structural changes in two migrations: first add new tables and columns and backfill them; after the user has verified the data, a second migration removes the old columns. Never drop a column in the same migration that backfills its replacement.
4. **Find every consumer.** Each change touches contracts, services, both gateways, the web apps, import files, samples, tests and smoke scripts. Use a repository-wide search for each renamed or removed concept and list every hit in your report. Nothing may still reference a removed concept when the task is done.
5. **One task at a time**, with the ask-first protocol. The questions in section 3 must be asked at the start of the first task they affect (B0 asks all of them).

---

## 1. What the user found

1. **Branch is missing.** When adding a batch, the form asks for its parent "academic department". In reality a batch belongs to a **branch** (CSE, Mechanical, Electrical and so on). Academic departments also exist in the college, but they are a different concept.
2. **Cluster already contains the year.** A cluster belongs to one academic year. "Cluster 1" can exist in all four years, so cluster lists must show the year (for example "Cluster 1 (Year 2)"). When creating a batch and a cluster is selected, the batch must not ask for the year again.
3. **Batch groups are hard-coded.** The form offers Group 1 and Group 2 with text saying Group 1 has lunch after 4 periods and Group 2 after 5. Admins must be able to **create, name, rename and deactivate** batch groups, and the lunch position must be data on the bell schedule, not text in the UI.
4. **No delete or deactivate controls** on departments, clusters, batches (and, by extension, other managed records).
5. **Subjects belong to a department**, not to a batch. The **colour field on subjects is useless** and must be removed.
6. **Teachers must belong to a department**, chosen from a dropdown of existing departments, when a teacher is added.

---

## 2. Target domain model (what must be true after this round)

| Concept | Meaning | Owner service | Key fields and rules |
|---|---|---|---|
| Department | An academic department of the college (for example Computer Science, Mathematics, Physics, Mechanical). It employs teachers and owns subjects. | user-service | code (unique), name, status |
| Branch | A programme students are enrolled in (CSE, ECE, ME, EE, ...). A batch belongs to a branch. | user-service | code (unique), name, status, optional `homeDepartmentId` |
| Cluster | A division of batches inside one academic year. | user-service | year (1 to 4, max configurable), name; unique on (year, name); shown as "Name (Year N)" |
| BatchGroup | A named set of batches that share a bell schedule (today "Group 1" and "Group 2"). Admin-managed. | user-service | name (unique, case-insensitive), status |
| Batch | One class, for example CSE15. | user-service | code (unique), branchId, clusterId, batchGroupId, status. **year is derived from the cluster**, never entered. |
| Subject | A subject taught in the college. | academic-service | code (unique), name, departmentId (plain id) plus department snapshot, status. **No colour field.** |
| Teacher | A staff member. | user-service | departmentId (real foreign key, inside user-service), required for new records |
| BellSchedule | The periods and lunch position of a batch group. | academic-service | keyed by `batchGroupId` (plain id) plus a name snapshot; lunch is a marker on a period (data, not text) |

Other rules:
- Batch is not linked to a department any more. The old `Batch.departmentId` goes away after migration.
- Colours in the timetable grid stay **derived** from the subject code in the front end. Nothing about colour is stored.
- The enum values `GROUP_1` and `GROUP_2` must disappear from the code.
- Promoting a batch to the next year means moving it to a cluster of the next year (the year follows the cluster).

---

## 3. Questions to ask the user (all asked in B0, with these defaults)

1. Branch and home department: should a branch optionally point to a home department? (default: yes, optional)
2. Existing departments: the current department rows (for example CSE, ECE, Data Science, AIML, IT) are really branches. Create a branch from each existing department automatically and then let the user edit the department list into real academic departments? (default: yes; show the list first and let the user exclude some)
3. Years: are there 4 years in every programme? (default: yes, years 1 to 4, maximum stored as a setting)
4. Existing batches whose stored year differs from their cluster's year: how to resolve? (default: report them and let the cluster win only after the user confirms)
5. Deactivation policy: deactivate and reactivate everywhere, never hard delete (default: yes, see section 4)
6. Teachers with no department yet: allow the old teachers to stay without a department until edited, but require it for new teachers, and show a "missing department" filter? (default: yes)
7. Subjects with no department yet: same treatment? (default: yes)
8. If a batch is moved to a different batch group while it has an ACTIVE timetable, what should happen? (default: allow, and the lecture generation job flags the timetable as needing review instead of generating lectures with the wrong bell schedule)
9. Should a subject be allowed to belong to more than one department? (default: no)
10. Is there a list of the real branches, departments and batch group names to load? If yes, ask for the file or the values.

---

## 4. Decisions already made (do not ask again)

- Deactivate, do not delete. Every managed record has an ACTIVE or INACTIVE status. Deactivated records are hidden from pickers and lists by default (a "Show inactive" toggle reveals them) and can be reactivated. This protects attendance history, quizzes and timetables that refer to these records, and matches the existing rule of no hard deletes.
- A deactivation is refused when active children depend on the record in the same service (for example a branch with active batches). The error lists the counts so the screen can explain. Existing records in other services keep working, but pickers and new records reject inactive references.
- Reactivating a record requires its active parents (for example a batch needs an active branch, cluster and batch group).
- Remove the subject colour field everywhere.

---

## 5. Tasks

### B0. Verify the findings, plan the migrations, ask the questions (no code changes)

**Do:**
1. For each of the six findings, show the evidence in the code and the screens (files, fields, messages). Say whether it is confirmed, wrong or different.
2. List every file and message affected by each target change in section 2, grouped by service, gateway, web app, import, sample, test and smoke script. Use repository-wide searches for: `departmentId` on batches, `batchGroup`, `GROUP_1`, `GROUP_2`, batch `year`, subject `color`, and every place that lists or filters by department.
3. Propose the migration sequence for the real data, including the expand and contract steps and the rehearsal on a restored copy.
4. Ask all the questions from section 3 in one numbered message, with the defaults.
5. Tell the user the exact backup command to run before B1.

**Do not:** change code, schemas or data.

**Done when:** the user has answered the questions and has a plan to approve. Propose the lines to add to `docs/DECISIONS.md` for each answer.

---

### B1. Branch concept (user-service, contracts, gateways)

**Depends on:** B0 answers.

**Do:**
1. Migration 1 (expand): create `Branch` (code unique uppercase, name, optional `homeDepartmentId` as a real foreign key to Department, status ACTIVE or INACTIVE). Add nullable `Batch.branchId` (foreign key). Backfill: create one branch from each existing department the user approved (same code and name) and set each batch's `branchId` from its old `departmentId`. Report counts before and after.
2. Admin handlers (admin only, audited, same patterns as departments): branch create, update, get, list (search, status filter, `includeInactive`), set-status. Validation of codes and names, CONFLICT on duplicates.
3. Batch create and update take `branchId` instead of `departmentId` (validated: branch exists and is ACTIVE). Batch responses carry `branch { id, code, name }`. Update filters and list queries: batches filter by `branchId`, `clusterId`, year and status.
4. Teacher catalog messages for batches (`user.catalog.batches.*` and `user.catalog.filters.get`) return branches (not departments) for the picking flow Year, Branch, Batch. Update their contracts and tests.
5. Contracts: add Branch messages and interfaces; remove `departmentId` from batch payloads and responses (replace by branch). Update every consumer found in B0: gateways (admin routes `/admin/branches`, the catalog routes), quiz-service and academic-service code that reads these responses, and tests and smoke scripts.
6. Migration 2 (contract), only after the user confirms the data is correct: make `Batch.branchId` required and drop `Batch.departmentId`.
7. Tests: branch rules, batch with branch, the backfill logic (test it on fixture data), catalog responses, gateway routes.

**Do not:** change clusters, groups, subjects or teachers yet. Do not touch web screens (B6).

**Done when:** migration 1 rehearsed on a restored copy and then applied; after the user's check, migration 2 applied; build and tests pass; a curl walkthrough creates a branch, creates a batch under it, lists batches by branch, and the teacher catalog shows the branches.

---

### B2. Cluster owns the year; batch year is derived

**Depends on:** B1.

**Do:**
1. Year range: cluster year is 1 to 4, the maximum from a configuration value (default 4). Update validation, contracts and tests (any earlier limit of 3 must go).
2. Cluster responses carry a display label "Name (Year N)". Cluster lists are ordered by year then name.
3. Batch create and update no longer accept `year`. The service sets `Batch.year` from the selected cluster and keeps the stored column in sync (it exists for filtering). Requests that send a year are rejected with VALIDATION_FAILED. Changing a batch's cluster updates its year (this is how a batch is promoted); audit the change with before and after. Moving a batch to a cluster in a different year must be allowed.
4. Data check: report existing batches whose year differs from their cluster's year, with codes. Do not change data until the user decides.
5. Cluster create and update: year and name, unique on (year, name). Add set-status with the dependants rule from section 4 (decided in B5, implement there).
6. Update contracts, gateways, catalog filters (a year filter is applied through the cluster), tests and smoke scripts.

**Do not:** touch web screens (B6).

**Done when:** build and tests pass; curl shows batch creation without a year, the year following the cluster, a promotion by moving to a next-year cluster, a rejected request that sends a year, and the mismatch report.

---

### B3. Batch groups as managed records (user-service and academic-service)

**Depends on:** B1, B2.

**Do:**
1. user-service migration 1 (expand): create `BatchGroup` (name unique case-insensitive, status). Create rows "Group 1" and "Group 2" from the existing enum values (use the names the user chose in B0). Add nullable `Batch.batchGroupId` and backfill from the old enum column.
2. Admin handlers (audited): batch group create, update (rename), get, list (`includeInactive`), set-status. Batch create and update take `batchGroupId` (must exist and be ACTIVE). Responses carry `batchGroup { id, name }`.
3. academic-service: change `BellSchedule` to be keyed by `batchGroupId` (plain id) with a name snapshot, instead of the enum. Where `Timetable`, `Lecture` and calendar-day scope store the batch group, store the group id plus name snapshot. Write a one-off, idempotent migration script (`scripts/migrate-batch-groups`) that fetches the group ids from user-service over TCP and updates the academic rows (the services' schemas are separate, so no cross-schema SQL). Rehearse it on the restored copy.
4. Lunch position is data: a bell schedule period carries a `lunchAfter` marker (already modelled). Add a "copy bell schedule from another group" admin message so a new group can start from an existing schedule. Remove every hard-coded statement about which group has lunch after which period (in code, labels, samples and docs proposals).
5. Lecture generation uses the bell schedule of the batch's group. If a batch's group differs from the group stored on its ACTIVE timetable (the batch was moved), the generation job skips that timetable, records an integrity issue, and exposes a read message listing such timetables for the admin screen (default behaviour from the user's answer in B0).
6. Contracts: remove the `BatchGroup` enum and every `GROUP_1` or `GROUP_2` literal. Update gateways, tests, smoke scripts and samples.
7. Migration 2 (contract) only after the user confirms: drop the old enum columns.
8. Tests: group rules (unique names, rename, deactivation blocked while active batches use it), bell schedule copy, generation with a moved batch, the one-off script on fixtures.

**Do not:** touch web screens (B6).

**Done when:** both migrations and the script are rehearsed, then applied; build and tests pass; a curl walkthrough creates a third group with a copied bell schedule, assigns a batch to it, and shows generated lectures using that schedule; a repository search finds no `GROUP_1`, `GROUP_2` or batch-group enum left.

---

### B4. Departments own subjects and teachers; remove the subject colour

**Depends on:** B1.

**Do:**
1. Department meaning: departments are academic departments (keep the table, the handlers and the codes). Update labels and descriptions in contracts and messages accordingly. Add the optional link used by branches.
2. academic-service: `Subject` gets `departmentId` (plain id) and a department code and name snapshot. Migration expand: add nullable columns and backfill from the old data if a department was already stored (check what the agent found in B0); subjects without one stay null and are listed in a "missing department" report. New subjects require a department (validated through new user-service lookups `user.catalog.departments.list` and `user.catalog.departments.by-ids`, readable by the roles that need them). Remove the subject `color` field from the model, contracts, DTOs and tests (drop the column in the contract migration after the user confirms).
3. user-service: `Teacher.departmentId` (real foreign key to Department, nullable in the database for old rows, required in create and update from now on). Admin responses include `department { id, code, name }`; teacher lists filter by department and by "missing department". Update the teacher DTOs, audit masking (departments are not sensitive), contracts and tests.
4. Make sure a subject's department and a teacher's department are not enforced against each other: teachers from basic-science departments teach many branches. No rule links them.
5. Update the academic read messages that return subject and teacher names (timetable, lectures, attendance snapshots) only where the department should be shown. Do not add new fields to snapshots that are not needed.
6. Gateway routes: admin subject routes accept and return `departmentId`; the admin teacher routes likewise; add the department lookup routes needed by the pickers.
7. Tests and smoke scripts updated; search shows no remaining subject colour.

**Do not:** touch web screens (B6) or imports (B8).

**Done when:** build and tests pass; a curl walkthrough creates a subject with a department, tries one without (rejected), creates a teacher with a department, lists teachers by department and by missing department.

---

### B5. Deactivate and reactivate everywhere (backend)

**Depends on:** B1 to B4.

**Do:**
1. For each of Department, Branch, Cluster, BatchGroup, Batch, Subject, Teacher and Student make sure there is a `set-status` handler (admin only, audited) and that list messages accept `includeInactive` (default false).
2. Rules from section 4. Within-service dependants that BLOCK deactivation with a clear error listing counts: Department (active teachers), Branch (active batches), Cluster (active batches), BatchGroup (active batches), Batch (active students). Reactivation requires the record's active parents. For Subject (in the academic-service) deactivation is allowed, and new slots reject it; existing timetables keep working and the admin screen shows a warning.
3. Pickers and "create" validations reject INACTIVE references (a new batch cannot use an inactive branch, cluster or group; a new teacher cannot use an inactive department; a new slot cannot use an inactive subject, teacher or batch).
4. Deactivating a student or teacher also deactivates their credential and revokes sessions (this exists; verify it and test it).
5. Error format: use the existing error codes, plus a details field with the blocking counts so the admin web can display them (add a DEPENDENTS_EXIST code if needed and tell the user).
6. Admin gateway routes: PATCH `/admin/<entity>/:id/status` for each entity, validated, actor from the token only. Tests for every rule.

**Do not:** add any hard delete. Do not touch web screens (B6).

**Done when:** build and tests pass; a curl walkthrough shows each blocked deactivation with its counts, a successful deactivation after clearing the dependants, reactivation, and the hidden-by-default behaviour of lists.

---

### B6. Admin web: screens and forms

**Depends on:** B1 to B5.

**Do (in `apps/admin-web`, with tests):**
1. Navigation and wording: "Academic departments", "Branches", "Clusters", "Batch groups", "Batches", "Subjects", "Teachers", "Students". Use "batch" everywhere.
2. Branches page: list, create, edit, deactivate and reactivate (optional home department dropdown).
3. Clusters: list shows "Name (Year N)" and can be filtered by year; the create and edit form asks for year (1 to 4) and name.
4. Batches: the form asks for **branch**, **cluster** (options shown with their year) and **batch group** (a dropdown of the groups from the API). There is **no year field**: show the derived year as read-only text after a cluster is picked. The list shows branch, cluster with year, group and status, and can filter by year, branch, cluster and group.
5. Batch groups page: list, create, rename, deactivate and reactivate, and a "copy bell schedule from..." option when creating. The bell schedule editor treats the lunch position as a setting on a period. Remove every hard-coded sentence about which group has lunch when.
6. Subjects: the form has a department dropdown (required) and **no colour field**. The list shows the department and can filter by it and by "missing department".
7. Teachers: the form has a required department dropdown fed by the active departments; the list shows the department, filters by it and by "missing department".
8. Status controls on every list page: a Deactivate or Reactivate action with a confirmation dialog that shows the blocking counts returned by the API, and a "Show inactive" toggle. Inactive rows are visually distinct.
9. Tests for the forms, validation, the derived year display, the status dialogs and the pickers.

**Do not:** change backend code. Report any backend gap instead of working around it.

**Done when:** build and tests pass; browser verification of creating a branch, a cluster, a batch group, a batch (checking the year follows the cluster), a subject and a teacher with their departments, and deactivating and reactivating each. Report what you could not verify.

---

### B7. Other consumers of the changed concepts

**Depends on:** B1 to B6.

**Do:**
1. Teacher web (`apps/web`): the batch picker in quiz creation and in the reports uses Year, then Branch, then Batch (and cluster where useful), with the data from the updated catalog. Remove department wording for batches.
2. Reports and filters in both web apps and in the report messages: where something was grouped or filtered by a batch's department, use the branch.
3. Admin timetable editor (`apps/admin-web`): the teacher picker defaults to the subject's department with a "show all teachers" toggle; the subject picker shows the department; the day overview filters by branch, year, cluster and batch group.
4. Quiz-service and academic-service: confirm they only keep batch code and year snapshots, and that nothing reads a batch's old department. Fix any leftovers.
5. Student views: verify nothing breaks (batch and group lookups).
6. Update tests, and run the full set of workspace tests.

**Do not:** add features.

**Done when:** a repository-wide search finds no leftover use of the old concepts (batch department, batch group enum, subject colour, batch year as an input); build and every workspace's tests pass; browser verification of the teacher quiz creation flow with the new picker.

---

### B8. Imports follow the new model

**Depends on:** B4, B5.

**Do:**
1. Teacher import (user-service): add the column `department_code` (case-insensitive header rules as before). It is required when a teacher is new, validated against ACTIVE departments (unknown or inactive is a row error), and for an existing teacher it sets or updates the department when present. Update the cleaning, validation, staged row display fields, contracts, the sample file `docs/samples/teachers-sample.csv` (fake data) and tests.
2. Timetable import (academic-service): new subjects need a department: add the column `subject_department_code`, required when the subject code is new and ignored (with a warning if it differs) when the subject already exists. Resolve it through the department lookup. Update validation, contracts, the sample file and tests.
3. Student import: verify it is unaffected (it only uses batch codes) and that the batch lookup still resolves only ACTIVE batches. Update tests if needed.
4. Add an admin-only batch-structure check message that lists problems in the structure (batches with an inactive branch, cluster or group; teachers or subjects without a department; clusters whose year disagrees with their batches). Expose it in the admin gateway for the admin web to show later.

**Do not:** change screens beyond what the import wizard already shows.

**Done when:** build and tests pass; a smoke run imports the updated sample files end to end and cleans up; the structure check returns its report.

---

### B9. Documentation sync and final verification

**Depends on:** B1 to B8.

**Do:**
1. Run the whole test suite, the migrations on a fresh database (empty database to latest) and on the restored copy, and report the results.
2. List every place in `docs/PRD.md`, `docs/DECISIONS.md`, `docs/TASKS.md` and `AGENTS.md` that still describes the old model (batch department, GROUP_1 and GROUP_2, subject colour, three years, departments as batch parents). Propose the exact replacement text for each. Do not edit the documents yourself.
3. Report remaining risks and anything deferred (for example the optional "delete permanently if unused" feature, which is out of scope for this round).

**Done when:** the report is delivered and the user has the proposed text.

---

### B10. Real-world data import adapters (to be written)

The user has test data that looks like real college data (timetables, Excel sheets in different shapes). This task will be written after the user shares the structure of those sheets (column headers and a few masked sample rows per sheet, no real personal data). Until then, do nothing for B10.
