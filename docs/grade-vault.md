# Grade vault

Grades are sealed before they reach the database, and only the student they belong to can read them.

## What is sealed

| Column | Holds |
|---|---|
| `PlanEntry.gradeEnc` | The letter grade of a completed class, typed on the Board or taken from a transcript import |
| `StudentProfile.eighthMathGradeEnc`, `scienceGradeEnc`, `englishGradeEnc`, `historyGradeEnc` | The grades a student reports in onboarding |
| `Appeal.reportedGradeEnc`, `reportedAverageEnc` | The grade and average a student sends with a placement review |

A transcript PDF never leaves the browser, so there is no file to seal. Only the rows the student confirms are saved, and their grades land in `PlanEntry.gradeEnc`.

## How

- Each student has one random 256-bit data key. Every grade is sealed with it using AES-256-GCM, with a fresh nonce each time.
- The data key is stored in `GradeKey`, sealed to the server's public key with **X-Wing**, a hybrid of **ML-KEM-768** (FIPS 203, post-quantum) and **X25519** (classical). It stays safe unless both are broken. The library is `@noble/post-quantum`.
- The server's key pair is derived from one secret, `GRADE_VAULT_KEY`, which lives only in the environment. The database and its backups never hold it.
- Every value is padded to 24 bytes first, so an `A` and an `A_MINUS` give ciphertexts of the same length.
- The student's id and the column name are mixed into each ciphertext. A sealed grade copied to another student's row, or to another column, does not open.
- Deleting an account deletes its `GradeKey` row. Any sealed grade left in an old backup can no longer be opened.

Why the post-quantum part sits on the key and not on the grade: AES-256 already resists a quantum computer. Public-key wrapping is what one would break, so that is where ML-KEM goes.

## Who can read a grade

The rule lives in `src/lib/grade-vault/access.ts`.

- The student: always, and only their own.
- Counselors, supervisors and admins: never, for Board, transcript and onboarding grades. `loadPlanForReview`, the counselor dashboard and the `get_student_plan` agent tool do not open the vault and return `grade: null`.
- One exception: the grade a student sends with a placement review is read by the people who decide that request (the supervisor of its department, or an admin), once it is sent. Counselors do not see it. Set `REVIEWERS_SEE_APPEAL_GRADE` to `false` to hide it from all staff.

Side effects for staff, on purpose: a failed class counts as completed in a counselor's credit totals, and eligibility on a student's board is judged without grades. The student's own Board shows the real answers.

## Using it

```ts
import { openVault, profileGrades } from "@/lib/grade-vault";

const vault = await openVault(user.id, { create: true });          // a write
await db.planEntry.update({ where: { id }, data: { gradeEnc: vault.seal("PlanEntry.grade", "A_MINUS") } });

const mine = await openVault(user.id);                               // a read
const grade = mine.grade("PlanEntry.grade", entry.gradeEnc);
```

Pass the signed-in user's own id. Never open a vault with an id that came from a request. A viewer who may not see grades gets `CLOSED_VAULT`, which reads everything as empty. Never send sealed text to the browser.

Unit tests get a see-through vault from `src/lib/grade-vault/test-setup.ts` (`"A"` is stored as `"sealed:A"`).

## Operating it

- Set `GRADE_VAULT_KEY` once: `openssl rand -base64 32`. Keep a copy somewhere other than the server and the database backups.
- **Losing or changing it makes every grade unreadable for good.** There is no recovery.
- The container checks the secret before it starts (`node seed.mjs`, which also runs with `RUN_SEED=false` as `--vault-only`). A missing or wrong secret stops the new release, and the old one keeps running.
- The same step seals any grade still stored in an old plain column and empties that column. It logs counts only.
- The old plain columns (`grade`, `eighthMathGrade`, `scienceGrade`, `englishGrade`, `historyGrade`, `reportedGrade`, `reportedAverage`) stay in the schema as `...Plain` until every environment has run the step once. Then drop them in a migration.

## What this does not do

The server opens grades to show them to their owner, so someone who holds both the database and `GRADE_VAULT_KEY` can read them. Keeping the key from the server entirely would need a secret only the student knows. Sign-in is Google only, so there is none, and eligibility, exports and the agent API run on the server. A stolen database or backup alone reveals nothing.
