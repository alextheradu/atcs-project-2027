import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { ml_kem768_x25519 as kem } from "@noble/post-quantum/hybrid.js";

/**
 * Grade encryption, pure. No database and no framework.
 *
 * Each student has one random 256-bit data key. Every grade is sealed with it using AES-256-GCM. The data key
 * itself is sealed to the server's public key with X-Wing, a hybrid of ML-KEM-768 (post-quantum) and X25519
 * (classical), so it stays safe unless both are broken. The server's key pair comes from one secret that lives
 * in the environment, never in the database. See docs/grade-vault.md.
 */

/** Every column that holds a grade. The name is mixed into the ciphertext, so a value cannot be moved between columns. */
export const GRADE_FIELDS = [
  "PlanEntry.grade",
  "StudentProfile.eighthMathGrade",
  "StudentProfile.scienceGrade",
  "StudentProfile.englishGrade",
  "StudentProfile.historyGrade",
  "Appeal.reportedGrade",
  "Appeal.reportedAverage",
] as const;
export type GradeField = (typeof GRADE_FIELDS)[number];

const LABEL = "pascack/grade-vault/v1";
const PREFIX = "gv1.";
const KEY_VERSION = 1;
const NONCE = 12;
const TAG = 16;
const DEK = 32;
/** Every value is padded to this many bytes, so "A" and "A_MINUS" give ciphertexts of the same length. */
const PADDED = 24;

const hkdf = (key: Uint8Array, info: string) => new Uint8Array(hkdfSync("sha256", key, new Uint8Array(0), `${LABEL}/${info}`, 32));

function aesSeal(key: Uint8Array, aad: string, plain: Uint8Array): Uint8Array {
  const nonce = randomBytes(NONCE);
  const c = createCipheriv("aes-256-gcm", key, nonce);
  c.setAAD(Buffer.from(aad));
  return Buffer.concat([nonce, c.update(plain), c.final(), c.getAuthTag()]);
}

function aesOpen(key: Uint8Array, aad: string, box: Uint8Array): Uint8Array {
  if (box.length < NONCE + TAG) throw new Error("grade vault: malformed ciphertext");
  const d = createDecipheriv("aes-256-gcm", key, box.subarray(0, NONCE), { authTagLength: TAG });
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(box.subarray(box.length - TAG));
  return Buffer.concat([d.update(box.subarray(NONCE, box.length - TAG)), d.final()]);
}

export interface MasterKeys {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

/** The server's hybrid key pair, derived from the base64 secret in GRADE_VAULT_KEY (32 random bytes or more). */
export function masterKeys(secretBase64: string): MasterKeys {
  const secret = Buffer.from(secretBase64 ?? "", "base64");
  if (secret.length < 32) throw new Error("grade vault: GRADE_VAULT_KEY must be at least 32 random bytes, base64 encoded");
  const { publicKey, secretKey } = kem.keygen(hkdf(secret, "kem-seed"));
  return { publicKey, secretKey };
}

/** A new data key for one student, and the sealed form to store. Sealing needs only the public key. */
export function newSealedKey(publicKey: Uint8Array, userId: string): { sealed: Uint8Array; dek: Uint8Array } {
  const dek = new Uint8Array(randomBytes(DEK));
  const { cipherText, sharedSecret } = kem.encapsulate(publicKey);
  const wrapped = aesSeal(hkdf(sharedSecret, "wrap"), `${LABEL}|key|${userId}`, dek);
  return { sealed: Buffer.concat([Buffer.from([KEY_VERSION]), cipherText, wrapped]), dek };
}

/** Opens a student's data key. Throws for another student's row, another server key, or a changed row. */
export function openSealedKey(sealed: Uint8Array, secretKey: Uint8Array, userId: string): Uint8Array {
  const ct = kem.lengths.cipherText as number;
  if (sealed.length !== 1 + ct + NONCE + DEK + TAG || sealed[0] !== KEY_VERSION) throw new Error("grade vault: malformed key");
  const sharedSecret = kem.decapsulate(sealed.subarray(1, 1 + ct), secretKey);
  return new Uint8Array(aesOpen(hkdf(sharedSecret, "wrap"), `${LABEL}|key|${userId}`, sealed.subarray(1 + ct)));
}

const aad = (userId: string, field: GradeField) => `${LABEL}|value|${userId}|${field}`;

/** Seals one short value (a letter grade or an average) for one student and one column. */
export function sealValue(dek: Uint8Array, userId: string, field: GradeField, value: string): string {
  const bytes = Buffer.from(value, "utf8");
  if (bytes.length > PADDED - 1) throw new Error("grade vault: value too long");
  const padded = Buffer.alloc(PADDED);
  padded[0] = bytes.length;
  bytes.copy(padded, 1);
  return PREFIX + Buffer.from(aesSeal(dek, aad(userId, field), padded)).toString("base64url");
}

/** Opens a sealed value. Throws when it was sealed for another student or column, or was changed. */
export function openValue(dek: Uint8Array, userId: string, field: GradeField, sealed: string): string {
  if (!sealed.startsWith(PREFIX)) throw new Error("grade vault: not a sealed value");
  const padded = aesOpen(dek, aad(userId, field), Buffer.from(sealed.slice(PREFIX.length), "base64url"));
  if (padded.length !== PADDED || padded[0] > PADDED - 1) throw new Error("grade vault: malformed value");
  return Buffer.from(padded.subarray(1, 1 + padded[0])).toString("utf8");
}
