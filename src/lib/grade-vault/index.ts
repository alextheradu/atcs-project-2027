import { db } from "@/lib/db";
import { LetterGrade } from "@/generated/prisma/enums";
import { masterKeys, newSealedKey, openSealedKey, openValue, sealValue, type GradeField, type MasterKeys } from "./crypto";

export type { GradeField } from "./crypto";
export { canSeeAppealGrade, canSeeGrades } from "./access";

type Client = Pick<typeof db, "gradeKey">;

/** One student's grades. `seal` before writing a grade column, `open` or `grade` after reading one. */
export interface Vault {
  /** Sealed text for the column, or null for an empty value. */
  seal(field: GradeField, value: string | number | null | undefined): string | null;
  /** The value back, or null when the column is empty or cannot be opened. */
  open(field: GradeField, sealed: string | null | undefined): string | null;
  /** `open`, checked to be a letter grade. */
  grade(field: GradeField, sealed: string | null | undefined): LetterGrade | null;
}

let cached: { secret: string; keys: MasterKeys } | null = null;

function serverKeys(): MasterKeys {
  const secret = process.env.GRADE_VAULT_KEY ?? "";
  if (!cached || cached.secret !== secret) cached = { secret, keys: masterKeys(secret) };
  return cached.keys;
}

/** Throws when GRADE_VAULT_KEY is missing or too short. Called at start-up so a bad deployment fails early. */
export function assertVaultConfigured(): void {
  serverKeys();
}

const LETTERS = new Set<string>(Object.values(LetterGrade));

/**
 * Opens one student's vault. The caller decides who that student is and must have checked access first:
 * pass the signed-in user's own id, never an id taken from a request (see `canSeeGrades`).
 *
 * With `create`, a student with no key yet gets one, which a write needs. Without it nothing is written,
 * and a student with no key simply has no grades to read.
 */
export async function openVault(userId: string, opts: { create?: boolean; client?: Client } = {}): Promise<Vault> {
  const client = opts.client ?? db;
  const keys = serverKeys();
  let row = await client.gradeKey.findUnique({ where: { userId }, select: { sealed: true } });
  if (!row && opts.create) {
    // Two requests can race to make the first key. The loser's row is skipped and both read the winner's.
    await client.gradeKey.createMany({ data: [{ userId, sealed: Buffer.from(newSealedKey(keys.publicKey, userId).sealed) }], skipDuplicates: true });
    row = await client.gradeKey.findUnique({ where: { userId }, select: { sealed: true } });
  }
  const dek = row ? openSealedKey(row.sealed, keys.secretKey, userId) : null;

  const open = (field: GradeField, sealed: string | null | undefined): string | null => {
    if (!sealed || !dek) return null;
    try {
      return openValue(dek, userId, field, sealed);
    } catch {
      // Never log the value or the student. A grade that cannot be opened reads as empty and never blocks the page.
      console.error(`grade vault: a sealed ${field} could not be opened`);
      return null;
    }
  };

  return {
    seal(field, value) {
      if (value === null || value === undefined || value === "") return null;
      if (!dek) throw new Error("grade vault: opened without a key, pass { create: true } to write");
      return sealValue(dek, userId, field, String(value));
    },
    open,
    grade(field, sealed) {
      const v = open(field, sealed);
      return v !== null && LETTERS.has(v) ? (v as LetterGrade) : null;
    },
  };
}

/** A vault that holds nothing: every read is empty. For a viewer who may not see the grades. */
export const CLOSED_VAULT: Vault = {
  seal() {
    throw new Error("grade vault: this viewer cannot write grades");
  },
  open: () => null,
  grade: () => null,
};

type ProfileEnc = { eighthMathGradeEnc?: string | null; scienceGradeEnc?: string | null; englishGradeEnc?: string | null; historyGradeEnc?: string | null };

/** The four onboarding grades of a profile row, opened. Columns that were not selected read as null. */
export function profileGrades(vault: Vault, row: ProfileEnc | null | undefined) {
  return {
    eighthMathGrade: vault.grade("StudentProfile.eighthMathGrade", row?.eighthMathGradeEnc),
    scienceGrade: vault.grade("StudentProfile.scienceGrade", row?.scienceGradeEnc),
    englishGrade: vault.grade("StudentProfile.englishGrade", row?.englishGradeEnc),
    historyGrade: vault.grade("StudentProfile.historyGrade", row?.historyGradeEnc),
  };
}

/** The grade and average a student typed into a placement review, opened. */
export function appealGrades(vault: Vault, row: { reportedGradeEnc?: string | null; reportedAverageEnc?: string | null } | null | undefined) {
  const average = Number(vault.open("Appeal.reportedAverage", row?.reportedAverageEnc) ?? NaN);
  return { reportedGrade: vault.grade("Appeal.reportedGrade", row?.reportedGradeEnc), reportedAverage: Number.isFinite(average) ? average : null };
}
