# xConnectGen2 Data Retention & Privacy Specification
### Compliance Reference: India's Digital Personal Data Protection (DPDP) Act, 2023

This document inventories all personal data collected and processed within xConnectGen2, outlines retention windows, and provides guidance for institutional Data Protection Officers (DPO) and legal review.

---

## 1. Inventory of Personal Data Stored

| Data Category | Specific Fields | Storage Location | Processing Purpose | Legal Basis / Justification |
| :--- | :--- | :--- | :--- | :--- |
| **Student Identity** | Full Name, Admission Number, Roll Number, Gender | `users.students` | Academic administration, roster enrollment, student portal | Legitimate educational purpose / Institutional enrollment |
| **Student Contact** | Institutional Email, Phone Number | `users.students` | Account recovery, mandatory security notifications, initial password seed | Institutional contract / Security |
| **Teacher Identity** | Full Name, Employee Code, Institutional Email | `users.teachers` | Lecture assignment, attendance accountability, portal access | Employment agreement / Academic administration |
| **Authentication Secrets** | Password Hash (Argon2id), Active Refresh Token Hashes | `auth.credentials`, `auth.refresh_tokens` | Secure authentication, session management | Security safeguards & access control |
| **Attendance Records** | Student ID, Attendance Status (Present/Absent/Leave/Exempt), Edit Audit Logs | `academic.attendance_records`, `academic.attendance_edits` | Degree eligibility, university minimum attendance enforcement | Statutory academic compliance / College policies |
| **Academic Performance** | Quiz Question Answers, Selected Options, Calculated Marks | `quiz.attempts`, `quiz.attempt_answers` | Continuous internal assessment, student progress tracking | Academic evaluation |
| **System Security Logs** | IP Address, User Agent, Event Type (Login Failure/Success, Reuse Detection) | `auth.security_events`, `users.audit_logs` | Threat detection, audit trail, fraud prevention | Security obligation under DPDP Act Sec. 8(5) |

---

## 2. Retention Schedules & Purge Policies

| Data Entity | Retention Period | Post-Retention Action | Mechanism |
| :--- | :--- | :--- | :--- |
| **Active Student Records** | Duration of enrolled program + 3 academic years | Deactivated on graduation; archived to cold storage | Batch status change (`isActive = false`) |
| **Staged Import Rows** | **7 Days** following upload | Complete hard purge of raw CSV/JSON records | Automated scheduled cron purge in `academic-service` |
| **Security Audit Logs** | **90 Days** (rolling) | Aggregated into daily counts, raw IP/logs purged | Automated partition purge via `security_events` table purge |
| **One-Time Passwords (OTP)** | **10 Minutes** maximum | Destroyed immediately upon verification or expiry | Soft-deleted / expired token cleanup |
| **Temporary Teacher Passwords** | Until first retrieval or **48 Hours** | Hard-wiped once retrieved by administrator | Nullified in `users.teachers` |
| **Attendance History** | 5 Years (to satisfy statutory university affiliation audits) | Encrypted archive or aggregate statistical summary | Institutional database archival |

---

## 3. Compliance with India DPDP Act, 2023

### 1. Purpose Limitation (Section 4 & 7)
- Personal data collected for attendance tracking and academic quizzes is **never** repurposed for commercial advertising, profiling, or third-party marketing.

### 2. Reasonable Security Safeguards (Section 8(5))
- Passwords stored exclusively as salted Argon2id hashes with strict memory and CPU cost factors.
- Session tokens hashed with SHA-256 before persistence; raw refresh tokens never stored.
- Database access segmented across schemas (`auth`, `users`, `academic`, `quiz`) with no cross-schema database foreign keys.
- TLS 1.3 encryption in transit for all public and internal communications; AES-256 encryption at rest.

### 3. Right to Correction and Erasure (Section 12)
- Students and teachers may review their personal profiles via their respective dashboards.
- Correction requests are processed by designated administrators via the Admin Gateway.
- Account deactivation (`isActive = false`) revokes all active session families immediately.

---

## 4. DPO & Legal Review Checklist

- [ ] Verify institutional consent notice presented to students during onboarding / initial login.
- [ ] Confirm designated institutional Data Protection Officer (DPO) contact details listed on login pages.
- [ ] Review university affiliation mandates regarding multi-year attendance record retention prior to enabling automated deletion.
