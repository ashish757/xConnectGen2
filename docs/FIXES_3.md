# Fixes round 3: supporting the real college timetable (batch CSE14) and loading it

Save as `docs/FIXES_3.md`. Tell the agent: "Do task E1 from docs/FIXES_3.md", review and commit, then E2 to E7 in order.

**Data entry rule for this file:** the CSE14 data is entered through the super admin web app in a browser, not by scripts (task E6). The earlier tasks (E1 to E5) may use tests, smoke scripts and curl to develop and verify features, but loading the real data must prove that the screens work.

This file builds on `docs/FIXES_2.md` (tasks D1 to D5: independent day timings with a per-timetable lunch position, group subject lists, the Timetable tab and a shared teacher picker). If D2 to D4 have not been done yet, tell the user and ask whether to run them first. Several tasks below **extend** what D2 to D4 create (the day timings, the slot model, the Timetable tab). Inspect the real state of the code before each task and adapt to it.

The ask-first protocol, report format and global rules from `docs/TASKS.md` (sections 0 and 2) and the migration safety rules from `docs/FIXES.md` (section 0: backup, rehearsal on a restored copy, expand then contract, repository-wide search for every consumer) apply here too.

---

## 1. What the real timetable needs, and where the current system falls short

The user supplied a real timetable (batch CSE14, B.Tech semester III, session 2026-27 odd semester, effective 27 July 2026, branch CSE, cluster 1 of the second year, batch group 1, lunch after the 4th period). It was compared with the system as specified in `docs/PRD.md`, `docs/TASKS.md` and `docs/FIXES_2.md`.

| # | What the real timetable shows | What the system can do today | Gap | Fixed in |
|---|---|---|---|---|
| 1 | A **10-minute break after period 2** (period 3 starts at 10:40) and a **50-minute lunch** (12:20 to 13:10). Day: 08:50 to 16:30. | Day timings have only a lunch length (assumed 60 minutes) and no other break. | Times from period 3 on would be wrong (10 minutes off, and the 60-minute lunch assumption is wrong). | E1 |
| 2 | **Two-period slots**: every lab spans periods 1 to 2 or 5 to 6, and "ES" spans periods 7 to 8. | A slot covers exactly one period. | A lab cannot be represented. | E2 |
| 3 | **Labs split into G1 and G2** with different subjects, teachers and rooms at the same time. Some labs are not split. | Supported (G1, G2 and whole-batch slots). | None, but see gap 4 and the rule that a period may be split by only one partition. | E3 (generalised) |
| 4 | A **three-way parallel split** (Data Visualisation Batch-1, Data Visualisation Batch-2, and Fundamentals of Cloud Computing at the same time, each with its own teacher and room), which is **independent of G1 and G2**. | Only G1 and G2 exist, and each student has one sub-group. | Cannot represent three parallel tracks. Cannot store which student belongs to which track, so attendance rosters and each student's own timetable would be wrong. | E3 |
| 5 | A **room for every slot** (KC-107, KC-202, Lab-4, Lab-5 and so on). | No room field. | Rooms would be lost. | E4 |
| 6 | Subjects appear as **short names** (TC, ES, VA, HSI, DV, FCC, DSTL), one course code (25VA301) covers **three offerings**, and one subject has **no code** (Verbal Ability). | A subject has a unique code and a name only. | Cannot import the timetable as written, and one code cannot serve three offerings. | E4 |
| 7 | Teachers appear as **initials** (SR, NS, VK and so on). | Teachers are identified by email in imports. | Cannot import the timetable as written. | E4 |
| 8 | Header data: semester III, session 2026-27 odd, effective from 27 July 2026, program leader, mentors. | Timetable has a name and effective dates. | Minor: needs a free-text notes field. | E4 |
| 9 | Subject lists per group must exist before slots can be saved (the strict rule in D3). | Supported. | Data must be loaded first. | E6 |
| 10 | The weekly grid is a picture with merged cells and combined text. | Import expects flat rows. | A normalised file is needed (provided in section 3.7). | E4, E6 |

What already works and needs no change: whole-batch lectures, G1 and G2 labs in the same period with different teachers, lunch after the 4th period chosen per timetable, teacher clash detection by clock time, the group subject rule, and the attendance and quiz rules.

---

## 2. Interpretation notes

- The user typed "CSC14". The timetable and the earlier correction say **CSE14**. Use CSE14.
- "Ignore the fact that some classes have two teachers": for Holistic Skills and Innovation-3 (HSI) the grid lists AA and CHM. Store **AA only** and keep CHM in the timetable notes.
- Semester III is the second year, so the batch belongs to a cluster of year 2 ("Cluster 1 (Year 2)").
- The timetable has been effective since 27 July 2026. When it is activated with a past effective-from date, lecture generation backfills only up to the configured limit (30 days), as already specified. Do not generate older lectures.

---

## 3. Source data transcribed from the timetable

All names and codes below were read from the picture. The agent must still compare them with the user's data and ask about anything marked TO CONFIRM.

### 3.1 Header

| Field | Value |
|---|---|
| College | ABES Engineering College, Ghaziabad |
| Document | Class time table |
| Department | Computer Science and Engineering |
| Course | B.Tech |
| Semester and section | III, CSE14 |
| Effective from | 27 July 2026 |
| Session | 2026-27, Odd Semester |
| Class room number | (blank on the sheet) |
| Program leader | Ms. Nepali Singhla (NS) |
| Mentors | Dr. Anshika Agarwal (AA), Mr. Chandrahas Mishra (CHM) |
| Time table in-charge | Dr. Anshika Agarwal, Ms. Abhilasha Varshney, Ms. Mansi Mahendru, Ms. Nainsi Jain |
| HOD | Prof. (Dr.) Pankaj Kumar Sharma |

Suggested timetable name: `Semester III, 2026-27 Odd`. Suggested notes text: `Program leader: NS. Mentors: AA, CHM. HSI also taught by CHM (second teacher ignored).`

### 3.2 Period times (lunch after period 4)

| Period | Start | End |
|---|---|---|
| 1 | 08:50 | 09:40 |
| 2 | 09:40 | 10:30 |
| (short break) | 10:30 | 10:40 |
| 3 | 10:40 | 11:30 |
| 4 | 11:30 | 12:20 |
| (lunch) | 12:20 | 13:10 |
| 5 | 13:10 | 14:00 |
| 6 | 14:00 | 14:50 |
| 7 | 14:50 | 15:40 |
| 8 | 15:40 | 16:30 |

Day settings that reproduce this: first lecture start 08:50, lecture length 50 minutes, lunch length 50 minutes, 8 lectures a day, one short break of 10 minutes after period 2. Check: 8 x 50 + 10 + 50 = 460 minutes = 08:50 to 16:30. With lunch after period 5 the same settings give period 5 at 12:20 to 13:10, lunch 13:10 to 14:00 and period 6 from 14:00.

### 3.3 Subjects

| Code (as used in the system) | Name | Short name | Grid text | Department (TO CONFIRM) |
|---|---|---|---|---|
| 25BOE312 | DSTL | DSTL | `25BOE 312` (the legend says `25 OE3`, TO CONFIRM) | |
| 25CS301 | OOPS | OOPS | `25CS301` | Computer Science and Engineering |
| 25CS302 | Operating Systems | OS | `25CS302` | Computer Science and Engineering |
| 25CS303 | Advance Data Structure | ADS | `25CS303` | Computer Science and Engineering |
| 25CS351 | OOPS with C++ Lab | OOPS Lab | `25CS351` | Computer Science and Engineering |
| 25CS352 | OS Lab | OS Lab | `25CS352` | Computer Science and Engineering |
| 25CS353 | Advanced Data Structures using C++ Lab | ADS Lab | `25CS353` (written `ADS AB` once) | Computer Science and Engineering |
| 25VA351 | FSD Workshop-1 | FSD | `25VA351` | |
| 25HU302 | Technical Communication | TC | `TC` | |
| 25VA309 | Employability Skills | ES | `ES` | |
| 25VA352 | Holistic Skills & Innovation-3 | HSI | `HSI` | |
| VERBAL-ABILITY (temporary, TO CONFIRM) | Verbal Ability | VA | `VA` | |
| 25VA301-DV | Data Visualisation | DV | `DV BATCH-1`, `DV BATCH-2` | |
| 25VA301-FCC | Fundamentals of Cloud Computing | FCC | `FCC` | |

Notes: course code 25VA301 is shared by Data Visualisation (two batches) and Fundamentals of Cloud Computing, so the system uses two subject codes with a suffix. Verbal Ability has no code on the sheet. Codes for TC, ES and HSI come from the legend.

### 3.4 Teachers

| Initials | Name | Teaches |
|---|---|---|
| AV | Ms. Abhilasha Varshney | DSTL |
| SR | Dr. Shweta Roy | OOPS, OOPS Lab |
| NS | Ms. Nepali Singhla (spelling as read from the image, TO CONFIRM) | Operating Systems, OS Lab |
| VK | Mr. Vivek Kumar | Advance Data Structure, ADS Lab |
| DK | Mr. Dhaneshwar Kumar | FSD Workshop-1 |
| SV | Dr. Seema Verma | Technical Communication, Employability Skills, Verbal Ability |
| SOS | Dr. Somya Srivastava | Data Visualisation (see mismatch below) |
| DMP | Dr. Disha Mohini Pathak | Data Visualisation (see mismatch below) |
| SW | Ms. Swati Sheron (spelling TO CONFIRM) | Fundamentals of Cloud Computing |
| AA | Dr. Anshika Agarwal | Holistic Skills & Innovation-3 (with CHM) |
| CHM | Mr. Chandrahas Mishra | second teacher of HSI, ignored for now |

### 3.5 Rooms

KC-107, KC-108, KC-202, KC-204, KC-205, KC-207, Lab-4, Lab-5. (Rooms are stored as plain text labels on slots. There is no room entity and no room clash detection.)

### 3.6 Weekly grid, cell by cell

Day 1 is Monday and day 5 is Friday. "Whole" means the whole batch. LAB:G1 and LAB:G2 are the two lab groups. VA301:DV1, VA301:DV2 and VA301:FCC are the three parallel tracks of the value-added course (grid text: DV BATCH-1, DV BATCH-2, FCC).

**Monday**

| Periods | Section | Subject | Teacher | Room |
|---|---|---|---|---|
| 1 to 2 | LAB:G1 | 25CS353 | VK | Lab-4 |
| 1 to 2 | LAB:G2 | 25CS351 | SR | Lab-5 |
| 3 | Whole | 25HU302 | SV | KC-107 |
| 4 | Whole | 25CS301 | SR | KC-107 |
| 5 | VA301:DV1 | 25VA301-DV | DMP | KC-202 |
| 5 | VA301:DV2 | 25VA301-DV | SOS | KC-204 |
| 5 | VA301:FCC | 25VA301-FCC | SW | KC-205 |
| 6 | Whole | 25BOE312 | AV | KC-202 |
| 7 | Whole | 25CS302 | NS | KC-202 |
| 8 | Whole | 25CS303 | VK | KC-202 |

**Tuesday**

| Periods | Section | Subject | Teacher | Room |
|---|---|---|---|---|
| 1 | Whole | 25VA351 | DK | KC-204 |
| 2 | Whole | 25VA351 | DK | KC-204 |
| 3 | Whole | 25CS302 | NS | KC-204 |
| 4 | Whole | 25HU302 | SV | KC-204 |
| 5 | Whole | 25BOE312 | AV | KC-204 |
| 6 | Whole | 25CS303 | VK | KC-204 |
| 7 | Whole | 25CS303 | VK | KC-204 |
| 8 | VA301:DV1 | 25VA301-DV | DMP | KC-204 |
| 8 | VA301:DV2 | 25VA301-DV | SOS | KC-108 |
| 8 | VA301:FCC | 25VA301-FCC | SW | KC-207 |

**Wednesday**

| Periods | Section | Subject | Teacher | Room |
|---|---|---|---|---|
| 1 | VA301:DV1 | 25VA301-DV | DMP | KC-202 |
| 1 | VA301:DV2 | 25VA301-DV | SOS | KC-204 |
| 1 | VA301:FCC | 25VA301-FCC | SW | KC-205 |
| 2 | Whole | 25CS303 | VK | KC-204 |
| 3 | Whole | 25BOE312 | AV | KC-204 |
| 4 | Whole | 25CS302 | NS | KC-204 |
| 5 to 6 | LAB:G1 | 25CS351 | SR | Lab-4 |
| 5 to 6 | LAB:G2 | 25CS352 | NS | Lab-5 |
| 7 to 8 | Whole | 25VA309 | SV | KC-107 |

**Thursday**

| Periods | Section | Subject | Teacher | Room |
|---|---|---|---|---|
| 1 | Whole | 25CS303 | VK | KC-202 |
| 2 | Whole | 25HU302 | SV | KC-202 |
| 3 | Whole | 25CS301 | SR | KC-202 |
| 4 | Whole | 25VA352 | AA (CHM ignored) | KC-202 |
| 5 to 6 | LAB:G1 | 25CS352 | NS | Lab-4 |
| 5 to 6 | LAB:G2 | 25CS353 | VK | Lab-5 |
| 7 | Whole | 25VA351 | DK | KC-108 |
| 8 | Whole | 25VA351 | DK | KC-108 |

**Friday**

| Periods | Section | Subject | Teacher | Room |
|---|---|---|---|---|
| 1 | Whole | 25BOE312 | AV | KC-204 |
| 2 | Whole | VERBAL-ABILITY | SV | KC-204 |
| 3 | Whole | 25CS301 | SR | KC-204 |
| 4 | Whole | 25BOE312 | AV | KC-204 |
| 5 | Whole | 25CS301 | SR | KC-204 |
| 6 | Whole | 25CS303 | VK | KC-204 |
| 7 | Whole | 25CS302 | NS | KC-204 |
| 8 | VA301:DV1 | 25VA301-DV | DMP | KC-204 |
| 8 | VA301:DV2 | 25VA301-DV | SOS | KC-205 |
| 8 | VA301:FCC | 25VA301-FCC | SW | KC-207 |

**Counts for checking:** 47 slot rows; 54 lectures per week once multi-period slots are expanded (Monday 12, Tuesday 10, Wednesday 12, Thursday 10, Friday 10); every day fills all 8 periods; each lab group does each lab once a week (OOPS Lab: G2 Monday, G1 Wednesday; OS Lab: G2 Wednesday, G1 Thursday; ADS Lab: G1 Monday, G2 Thursday). Per week for the whole batch: OOPS 4, OS 4, Advance Data Structure 6, DSTL 5, Technical Communication 3, FSD Workshop 4, Employability Skills 2 periods, HSI 1, Verbal Ability 1; the value-added course 4 per track.

### 3.7 Normalised import file (one row per slot per section)

Save as `docs/samples/cse14-timetable.csv`. Columns: `batch_code, day, period, periods, partition, section, subject_code, teacher, room, kind`. A blank partition and section means the whole batch. `teacher` holds the initials.

```csv
batch_code,day,period,periods,partition,section,subject_code,teacher,room,kind
CSE14,1,1,2,LAB,G1,25CS353,VK,Lab-4,LAB
CSE14,1,1,2,LAB,G2,25CS351,SR,Lab-5,LAB
CSE14,1,3,1,,,25HU302,SV,KC-107,LECTURE
CSE14,1,4,1,,,25CS301,SR,KC-107,LECTURE
CSE14,1,5,1,VA301,DV1,25VA301-DV,DMP,KC-202,LECTURE
CSE14,1,5,1,VA301,DV2,25VA301-DV,SOS,KC-204,LECTURE
CSE14,1,5,1,VA301,FCC,25VA301-FCC,SW,KC-205,LECTURE
CSE14,1,6,1,,,25BOE312,AV,KC-202,LECTURE
CSE14,1,7,1,,,25CS302,NS,KC-202,LECTURE
CSE14,1,8,1,,,25CS303,VK,KC-202,LECTURE
CSE14,2,1,1,,,25VA351,DK,KC-204,LECTURE
CSE14,2,2,1,,,25VA351,DK,KC-204,LECTURE
CSE14,2,3,1,,,25CS302,NS,KC-204,LECTURE
CSE14,2,4,1,,,25HU302,SV,KC-204,LECTURE
CSE14,2,5,1,,,25BOE312,AV,KC-204,LECTURE
CSE14,2,6,1,,,25CS303,VK,KC-204,LECTURE
CSE14,2,7,1,,,25CS303,VK,KC-204,LECTURE
CSE14,2,8,1,VA301,DV1,25VA301-DV,DMP,KC-204,LECTURE
CSE14,2,8,1,VA301,DV2,25VA301-DV,SOS,KC-108,LECTURE
CSE14,2,8,1,VA301,FCC,25VA301-FCC,SW,KC-207,LECTURE
CSE14,3,1,1,VA301,DV1,25VA301-DV,DMP,KC-202,LECTURE
CSE14,3,1,1,VA301,DV2,25VA301-DV,SOS,KC-204,LECTURE
CSE14,3,1,1,VA301,FCC,25VA301-FCC,SW,KC-205,LECTURE
CSE14,3,2,1,,,25CS303,VK,KC-204,LECTURE
CSE14,3,3,1,,,25BOE312,AV,KC-204,LECTURE
CSE14,3,4,1,,,25CS302,NS,KC-204,LECTURE
CSE14,3,5,2,LAB,G1,25CS351,SR,Lab-4,LAB
CSE14,3,5,2,LAB,G2,25CS352,NS,Lab-5,LAB
CSE14,3,7,2,,,25VA309,SV,KC-107,LECTURE
CSE14,4,1,1,,,25CS303,VK,KC-202,LECTURE
CSE14,4,2,1,,,25HU302,SV,KC-202,LECTURE
CSE14,4,3,1,,,25CS301,SR,KC-202,LECTURE
CSE14,4,4,1,,,25VA352,AA,KC-202,LECTURE
CSE14,4,5,2,LAB,G1,25CS352,NS,Lab-4,LAB
CSE14,4,5,2,LAB,G2,25CS353,VK,Lab-5,LAB
CSE14,4,7,1,,,25VA351,DK,KC-108,LECTURE
CSE14,4,8,1,,,25VA351,DK,KC-108,LECTURE
CSE14,5,1,1,,,25BOE312,AV,KC-204,LECTURE
CSE14,5,2,1,,,VERBAL-ABILITY,SV,KC-204,LECTURE
CSE14,5,3,1,,,25CS301,SR,KC-204,LECTURE
CSE14,5,4,1,,,25BOE312,AV,KC-204,LECTURE
CSE14,5,5,1,,,25CS301,SR,KC-204,LECTURE
CSE14,5,6,1,,,25CS303,VK,KC-204,LECTURE
CSE14,5,7,1,,,25CS302,NS,KC-204,LECTURE
CSE14,5,8,1,VA301,DV1,25VA301-DV,DMP,KC-204,LECTURE
CSE14,5,8,1,VA301,DV2,25VA301-DV,SOS,KC-205,LECTURE
CSE14,5,8,1,VA301,FCC,25VA301-FCC,SW,KC-207,LECTURE
```

### 3.8 Discrepancies and assumptions in the source (confirm with the user)

1. **Data Visualisation teachers:** the grid says Batch-1 is taught by DMP and Batch-2 by SOS, but the legend says Batch 1 is SOS and Batch 2 is DMP. The file above follows the grid. TO CONFIRM.
2. **DSTL code:** the grid says `25BOE 312`; the legend says `25 OE3`. The file uses 25BOE312. TO CONFIRM.
3. **Verbal Ability** has no code. The file uses the temporary code VERBAL-ABILITY.
4. **Subject codes for TC, ES and HSI** come from the legend (25HU302, 25VA309, 25VA352); the grid only shows the short names.
5. **Departments of the subjects** are not on the sheet (only the CS codes clearly belong to Computer Science and Engineering).
6. **Section names:** DV1 and DV2 stand for "DV BATCH-1" and "DV BATCH-2" (not related to G1 or G2), and FCC is the third track. Students are assumed to belong to exactly one track.
7. **Break after period 2** is assumed to apply to every batch, not only CSE14.
8. **Spelling** of some teacher names was read from the image and must be checked.
9. The sheet has no end date for the timetable.

---

## 4. Questions to ask the user (with defaults)

Ask all of these in the first task they affect (E1 asks the first five, E3 asks the rest as they come up; E6 asks about the data).

1. Does the 10-minute break after period 2 apply to **every** batch? (default: yes, one college-wide short break; a block of periods may not span any break)
2. For a two-period lab, how is attendance taken: **once for the whole block, counted as two periods** (default), or separately per period?
3. The three parallel tracks (DV1, DV2, FCC): does each student belong to **exactly one** track, **independently of** their G1 or G2 lab group? (default: yes)
4. Do student lists exist for the G1 or G2 groups and the three tracks of CSE14? If yes, in what form (for example an Excel sheet with admission number and group)? If not, the timetable is loaded without memberships and a report lists what is missing.
5. The mismatches in 3.8, items 1 to 3 (teachers of DV1 and DV2, DSTL code, Verbal Ability code), and the departments for the subjects.
6. Do these teachers already exist in the system? Which ones are missing, and what are their emails and departments? (Never invent emails.)
7. Do the branch CSE, Cluster 1 of year 2, Group 1 and batch CSE14 already exist? Are its students loaded?
8. Is the Group 1 subject list to be built from this timetable's subjects, added to whatever the list already contains? (default: yes, add without removing)
9. Should an end date be set on this timetable? (default: none, open-ended)

---

## 5. Tasks

### E1. Day timings with short breaks

**Do:**
1. **Inspect and report** the current day timings (the D2 work), the time function, and everything that uses them. **Ask question 1.**
2. Generalise the day timings: keep first lecture start, lecture length, lunch length and lectures per day, and add a list of **short breaks**, each with the period it follows and its length in minutes (a label is optional). Default for this college: first lecture 08:50, lecture 50 minutes, **lunch 50 minutes** (correcting the earlier 60-minute assumption), 8 lectures a day, one short break of 10 minutes after period 2. Validation: break periods are unique and between 1 and lectures per day minus 1; a timetable's lunch position may not equal a short break period; the computed day must end before midnight.
3. New time function (pure, tested): period p starts at `firstStart + (p - 1) * lectureMinutes + sum of the short breaks that follow earlier periods + (p > lunchAfterPeriod ? lunchMinutes : 0)`. Unit tests must reproduce **exactly** the times in 3.2 for lunch after 4 and the lunch-after-5 variant described there, plus teacher clash cases (two batches with different lunch positions: period 5 of the lunch-after-4 batch (13:10 to 14:00) does not clash with period 5 of the lunch-after-5 batch (12:20 to 13:10); period 6 of both starts at 14:00 and does).
4. Migration (expand, then contract): update the existing day settings row to the new shape, set the values above after the user confirms, and report every lecture whose stored times change. Lectures from the chosen apply-from date (default tomorrow) are recomputed with the existing apply-from machinery and conflict check, never earlier ones.
5. Update contracts, the gateway routes (`/admin/day-settings`), the admin form (a list editor for short breaks), tests and smoke scripts.

**Do not:** build multi-period slots (E2) or sections (E3).

**Done when:** build and tests pass; a curl walkthrough shows the day settings, the calculated times for lunch after 4 and after 5, and the recompute with an apply-from date.

---

### E2. Multi-period slots (blocks)

**Depends on:** E1.

**Do:**
1. **Inspect and report** how slots, lectures, conflict checks, generation, overrides, attendance, the quiz link, imports and the screens treat a lecture as one period. **Ask question 2.**
2. Slots get `durationPeriods` (integer, default 1, from 1 to 4). Validation: the slot must fit before the end of the day, **must not span lunch or any short break**, and the covered periods must not collide with other slots (per section, using the conflict rules below).
3. **Generation:** a slot with `durationPeriods` N creates N lectures (one per covered period, each with its own time) that share a `blockId`, with `blockIndex` and `blockSize`. They are generated, updated, cancelled, restored and overridden **together** (holidays, shortened days, swaps, moves, teacher or subject changes, room changes: always the whole block). Overrides that would break a block (moving half of it) are refused.
4. **Conflicts** are checked for every covered period, with the existing teacher clock-time overlap and database exclusion constraint working on each lecture.
5. **Attendance:** a block is marked **once**. Saving writes a session for every lecture of the block with the same statuses in one transaction; edit and lock rules apply to the block as a unit (they share a date); the percentage counts each period (a two-period lab counts as two lectures) unless the user answered otherwise to question 2. The teacher's "today" and "pending" lists show a block as one entry ("periods 1 to 2, 08:50 to 10:30"). Reports count periods.
6. **Quiz link:** a quiz may be linked to a block; the link and the attendance gate use the first lecture of the block.
7. **Views:** teacher and student timetables, the day overview and the weekly grid show a block as one merged entry (the web changes are in E5).
8. Contracts, gateways, import (the `periods` column), tests (generation, each override on a block, the attendance transaction, conflicts per period, boundaries around lunch and the short break) and smoke scripts.

**Do not:** build sections (E3) or UI (E5).

**Done when:** build and tests pass; a curl walkthrough creates a two-period lab slot, shows two lectures with one `blockId` and correct times (08:50 to 09:40 and 09:40 to 10:30), cancels the block with a holiday, refuses to split it with a move, and marks attendance once for the whole block.

---

### E3. Sections: parallel groups beyond G1 and G2

**Depends on:** E2.

**Do:**
1. **Inspect and report** how the sub-group (G1, G2) is stored and used in the user-service (students, rosters, imports), the academic-service (slots, lectures, conflicts), attendance, quizzes and the student timetable. **Ask questions 3 and 4.**
2. **Model (user-service):** a student can belong to one **section in each partition**, where a partition is a way of splitting a batch (examples: `LAB` with sections G1 and G2; `VA301` with sections DV1, DV2 and FCC). Table `StudentSection` (studentId foreign key, partition, code), unique on (studentId, partition); partition and code are short uppercase text (letters, digits, hyphen, up to 20 characters). Migrate the existing `Student.subGroup` values into partition `LAB` (G1 and G2) and keep the old column deprecated until the contract migration.
3. **Messages (admin only, audited):** set the sections of many students of a batch for one partition at once (list of studentId and code, with an option to clear), list the sections of a batch and partition (with counts and the students that have none). Student responses include their sections. `user.catalog.student.me` returns the student's own sections. A catalog message returns a batch's partitions with their codes and student counts (used by the timetable editor).
4. **Roster:** `user.catalog.roster.get` accepts `partition` and `code` (both or neither). The legacy `subGroup` input is treated as partition `LAB`.
5. **Student import:** accept optional columns named `section_<PARTITION>` (for example `section_LAB`, `section_VA301`); the existing `sub_group` column is an alias of `section_LAB`. Validation: format, one value per partition, and a warning when a batch's partition has uneven sizes is not required.
6. **academic-service:** replace the `G1`, `G2` or `ALL` key on slots and lectures by nullable `sectionPartition` and `sectionCode` (both null means the whole batch). Unique keys and conflict rules: (a) a whole-batch slot conflicts with any section slot in the same period; (b) all section slots in the same period must belong to the **same partition** (a period can be split by only one partition), because membership overlap between partitions cannot be known; (c) two slots with the same section conflict; (d) different sections of the same partition in the same period are allowed, each with its own teacher and room. Teacher conflicts by clock time are unchanged. The slot editor may warn when a section has zero students.
7. **Attendance and views:** rosters come from the section; teacher lists show the section label; a student's own timetable and attendance show whole-batch lectures plus only the lectures of the sections the student belongs to.
8. Import (timetable): the `partition` and `section` columns (both blank for whole batch).
9. Migration (expand, then contract) with the one-off backfill for lectures and slots; contracts, gateways (`/admin/sections...`), tests (the three conflict rules, rosters per section, the student timetable filter, the import columns, the migration backfill on fixtures) and smoke scripts. Remove every use of the fixed G1/G2 values from code once migrated.

**Do not:** build screens (E5).

**Done when:** build and tests pass; a curl walkthrough sets LAB and VA301 sections for fake students of a test batch, creates slots for DV1, DV2 and FCC in one period, is refused when adding a LAB section slot in that same period, gets the right rosters, and shows that a student sees only their own track.

---

### E4. Rooms, short names, teacher initials, notes and the import format

**Depends on:** E2, E3.

**Do:**
1. **Rooms:** `roomLabel` (text up to 20 characters, optional) on slots and lectures (a snapshot on lectures), changeable by overrides and shown in every teacher, student and admin timetable. No room entity and no room clash detection.
2. **Subject short names:** optional `shortName` (up to 12 characters) on subjects, shown in compact views and used by the import as a fallback match (code first, then short name; an ambiguous short name is a row error). Admin form and list updated.
3. **Teacher initials:** optional `shortCode` on teachers (letters, 1 to 6 characters, unique ignoring case) in user-service, with the admin form, the teacher import column `short_code`, a bulk lookup `user.catalog.teachers.by-short-codes`, and a display of initials in compact views.
4. **Timetable header:** keep `name` and effective dates, and add an optional free-text `notes` (up to 500 characters).
5. **Timetable import format:** extend the staged import with the columns in section 3.7: `batch_code, day, period, periods, partition, section, subject_code, teacher, room, kind`. The `teacher` value is an email (contains `@`) or initials; unknown or ambiguous teachers are row errors. Job-level fields: timetable name, notes, effective-from, optional effective-to, `lunch_after_period` (default 4) and whether to activate on commit. Validation covers every rule from E1 to E3 and the group subject rule. Update the sample file and tests.
6. Contracts, gateways, tests, smoke scripts.

**Do not:** change screens beyond the forms listed (E5 covers the grid).

**Done when:** build and tests pass; importing `docs/samples/cse14-timetable.csv` into a **test database** (a developer check; the real load is done in the browser in E6) stages 47 valid rows (after the test data exists), shows the expected errors for an unknown teacher and an ambiguous short name, and commits to 54 lectures per week.

---

### E5. Admin web, teacher web and student web changes

**Depends on:** E1 to E4 and the FIXES_2 screens (D1 to D4).

**Do (with tests):**
1. **Admin web, day timings form:** edit the short breaks list.
2. **Weekly grid:** a multi-period slot is one merged cell; a split period shows stacked cells for each section (section code, subject short name, teacher initials, room) in a stable order; the short break and lunch are drawn from the day settings; colours stay derived from the subject code; a tooltip shows full names. The slot editor adds: number of periods, section (whole batch, an existing partition and code, or a new one), subject (group list only), teacher (shared `TeacherSelect`), room. Conflict messages appear on the affected cells and name the rule.
3. **Sections page per batch:** choose or create a partition, assign each student a section from a dropdown (bulk assign and "fill from list"), show counts per section and the students without a section, and show a student's sections on their detail.
4. **Day overview and calendars:** blocks and sections displayed correctly; rows with different lunch positions show their own times.
5. **Import wizard:** the new columns and job-level fields, with the errors and warnings from E4.
6. **Teacher web:** the today and pending lists and the marking screen show the block label (periods, times), the section and the room, and the roster is the section's roster; a block is marked once with a clear note that it counts for N periods. The teacher's week view shows blocks and sections.
7. **Student web:** the timetable shows whole-batch lectures and only the student's own sections, with rooms, merged blocks and cancelled lectures; attendance shows each period.
8. Tests for the grid layout functions (merged blocks, stacked sections, break lines), the slot editor rules, the sections page, and the teacher and student views.

**Do not:** change backend code. Report any gap.

**Done when:** build and tests pass; browser verification of building a timetable like CSE14's Monday (a G1/G2 lab block, three parallel tracks, a whole-batch lecture) and viewing it as admin, teacher and a student in a section. Report what you could not verify.

---

### E6. Load the CSE14 timetable through the browser (no scripts)

**Depends on:** E1 to E5 (all of them: this task uses the screens).

**The rule for this task: every piece of data is entered through the super admin web app (`apps/admin-web`) in a real browser, exactly as the super admin would do it.** The purpose is to prove that the frontend is fully integrated with the backend.

- **Forbidden for entering or changing data:** scripts of any kind, curl or other HTTP clients, direct calls to the gateways, Prisma Studio, SQL, seed or smoke scripts, editing files in the database, calling services over TCP.
- **Allowed:** reading code and logs, and **read-only** checks on the database (SELECT) to verify what the browser saved, and creating files the user will upload through the file picker (the CSV in section 3.7 and the deliberately broken test copy below).
- **If a step cannot be done in the browser** (a missing screen or field, a broken form, an empty dropdown, an unexplained error, a button that does nothing): **stop that step. Do not work around it** with a script or an API call. Record it as a **UI gap** (screen, what you tried, what happened, what should happen), continue with whatever else is possible, and include the gap list in the report. Fixing gaps is a separate task for the user to approve. You may only fix a gap yourself if the user says so.

**Who drives the browser:** if your environment gives you a browser tool, drive the admin web app yourself and take a screenshot after every numbered step. Save the screenshots in a git-ignored folder (for example `evidence/e6/`), because they show real names. If you have no browser tool, write a numbered, click-by-click guide for the user, ask the user to perform it and report what they see (with screenshots), and do only the read-only verification yourself. Say clearly at the start which of the two modes you are in.

**Do:**
1. **Ask questions 4 to 9** from section 4 and wait. Then check read-only what already exists (branch CSE, "Cluster 1 (Year 2)", "Group 1", batch CSE14, its students, the teachers by initials or name, the subjects, the Group 1 subject list, the day settings) and report it in a table before anything is entered. Say which steps below can be skipped because the data already exists.
2. **Enter the reference data, in this order, using the screens only.** Confirm each item on screen (and by reloading the page) before moving on:
   1. Log in to the admin web app as the super admin; reload the page and check that you stay logged in; log out and in again.
   2. **Day timings** form: first lecture 08:50, lecture 50 minutes, lunch 50 minutes, 8 lectures a day, one short break of 10 minutes after period 2.
   3. **Branch** CSE ("Computer Science and Engineering"), if missing.
   4. **Departments** needed for the subjects and teachers, if missing (use the departments the user names).
   5. **Cluster** "Cluster 1" in year 2 (check that it displays as "Cluster 1 (Year 2)").
   6. **Batch group** "Group 1".
   7. **Batch** CSE14 with branch CSE, that cluster and that group (check that the year appears derived and read-only).
   8. **Teachers** from section 3.4 that do not exist yet: through the Teachers screen (or the teacher import wizard if the user supplies a file, which also tests that wizard), with the **email, department and initials the user provides** (never invent emails). Use the department dropdown. Keep each one-time temporary password only on screen for the user; never write it to a file, a log or the chat.
   9. **Subjects** from section 3.3 (14 of them) through the Subjects screen with code, name, short name and the department the user confirms.
   10. **Group subject list:** open the Group subjects page and **add** all 14 subjects to Group 1 without removing existing ones.
   11. **Students and sections:** if the user supplied student lists, load them with the student import wizard and assign the LAB and VA301 sections on the Sections page (or with the `section_` columns in the import). If not, skip and note it.
3. **Enter the timetable, in two ways, to test both paths:**
   1. **Import path:** open the timetable import wizard. First upload a **deliberately broken copy** of the CSV (create it in a temporary folder, with three problems: an unknown teacher initial, a subject that is not in Group 1's list, and two rows that put the same teacher in two places at the same time). Check that the staged table shows each problem clearly, fix one row with the inline editor, use "Re-validate", and then **cancel** that job (do not commit it). Then upload the correct `docs/samples/cse14-timetable.csv` (the real file from section 3.7) with the timetable name and notes from 3.1, effective from 27 July 2026, no end date unless answered, lunch after period 4 and activation on commit. Review all 47 rows on screen, commit, and watch the progress until it finishes.
   2. **Editor path:** create a clearly named test batch (for example `CSE14-TEST`, same branch, cluster and group) and build **Monday** of the CSE14 timetable in it by hand in the Timetable tab, using the grid editor (a two-period G1/G2 lab block, the three parallel tracks in period 5, and ordinary whole-batch lectures). Compare it with Monday of CSE14. Then test, on this test batch only: change a room, change a teacher with an override, mark one future date as a holiday (scope: this batch only) and remove the marker again, and swap two lectures. When finished, archive the test timetable and deactivate the test batch so it no longer appears in pickers.
4. **Check on screen (the Timetable tab, the day overview and the teacher week view):**
   - For each day, the grid matches section 3.6 cell by cell (subject, teacher, room, merged lab blocks, the three stacked tracks). Take a screenshot per day.
   - The times: period 3 starts at 10:40, lunch is 12:20 to 13:10, period 5 is 13:10 to 14:00, period 8 ends at 16:30, and the Wednesday lab block runs 13:10 to 14:50.
   - The teacher week view dropdown lists the teachers, and choosing SR, NS and VK shows their correct periods.
   - A teacher load summary (periods per week per teacher) is readable from the screens, or is reported as a gap.
5. **Read-only database verification** of what the browser saved: 47 slot rows and 54 lectures per week generated for the allowed range, no teacher clash, every slot's subject in Group 1's list. List the exact SELECT queries you ran.
6. **Optional, if teacher and student accounts exist and the user agrees:** log in to the public web app as one teacher and one student (a student with known sections) and check that their timetable and lecture lists show the right blocks, sections and rooms. Do not mark real attendance on real lectures.

**Do not:** use any forbidden method above, invent emails, phone numbers or student data, put real personal data in the repository, or edit the documentation.

**Done when:** the user confirms the CSE14 timetable on screen matches the picture, and the report contains: the mode used (browser tool or guide), the list of screens and actions per step, the screenshots folder, every SELECT you ran, a statement listing every command executed (which must contain no data-changing command), the **UI gap list** (or "none"), and any remaining differences from the picture.

---

### E7. Documentation sync

**Depends on:** E1 to E6.

**Do:** list every place in `docs/PRD.md` (Part C especially: sections 14 to 19, 23 and 26), `docs/DECISIONS.md`, `docs/TASKS.md`, `docs/FIXES_2.md` and `AGENTS.md` that still describes a lecture as one period, sub-groups as only G1 and G2, a single 60-minute lunch with no short break, subjects without short names, teachers without initials or slots without rooms. Propose the exact replacement text, and the new DECISIONS.md entries (short breaks, blocks and how attendance counts them, partitions and sections with the one-partition-per-period rule, rooms as labels, import format). Do not edit the documents yourself.

**Done when:** the proposed text is delivered.