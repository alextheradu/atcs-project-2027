import { describe, expect, it } from "vitest";
import { GRADE_FIELDS, masterKeys, newSealedKey, openSealedKey, openValue, sealValue } from "./crypto";

const SECRET = Buffer.alloc(32, 7).toString("base64");
const keys = masterKeys(SECRET);

describe("master keys", () => {
  it("derives the same key pair from the same secret", () => {
    expect(Buffer.from(masterKeys(SECRET).publicKey)).toEqual(Buffer.from(keys.publicKey));
  });
  it("derives a different key pair from a different secret", () => {
    expect(Buffer.from(masterKeys(Buffer.alloc(32, 8).toString("base64")).publicKey)).not.toEqual(Buffer.from(keys.publicKey));
  });
  it("refuses a missing or short secret", () => {
    expect(() => masterKeys("")).toThrow();
    expect(() => masterKeys(Buffer.alloc(16, 1).toString("base64"))).toThrow();
  });
});

describe("student data keys", () => {
  it("opens with the secret key, for the same student", () => {
    const { sealed, dek } = newSealedKey(keys.publicKey, "u1");
    expect(Buffer.from(openSealedKey(sealed, keys.secretKey, "u1"))).toEqual(Buffer.from(dek));
  });
  it("gives every student a different key", () => {
    expect(Buffer.from(newSealedKey(keys.publicKey, "u1").dek)).not.toEqual(Buffer.from(newSealedKey(keys.publicKey, "u1").dek));
  });
  it("does not open for another student, another server key, or after tampering", () => {
    const { sealed } = newSealedKey(keys.publicKey, "u1");
    expect(() => openSealedKey(sealed, keys.secretKey, "u2")).toThrow();
    expect(() => openSealedKey(sealed, masterKeys(Buffer.alloc(32, 9).toString("base64")).secretKey, "u1")).toThrow();
    const bad = Uint8Array.from(sealed);
    bad[bad.length - 1] ^= 1;
    expect(() => openSealedKey(bad, keys.secretKey, "u1")).toThrow();
    expect(() => openSealedKey(sealed.subarray(0, 40), keys.secretKey, "u1")).toThrow();
  });
});

describe("values", () => {
  const { dek } = newSealedKey(keys.publicKey, "u1");
  const other = newSealedKey(keys.publicKey, "u2").dek;

  it("round trips every field", () => {
    for (const f of GRADE_FIELDS) expect(openValue(dek, "u1", f, sealValue(dek, "u1", f, "A_MINUS"))).toBe("A_MINUS");
    expect(openValue(dek, "u1", "Appeal.reportedAverage", sealValue(dek, "u1", "Appeal.reportedAverage", "93.5"))).toBe("93.5");
  });
  it("never repeats a ciphertext and never contains the grade", () => {
    const a = sealValue(dek, "u1", "PlanEntry.grade", "A_PLUS");
    expect(a).not.toBe(sealValue(dek, "u1", "PlanEntry.grade", "A_PLUS"));
    expect(a).toMatch(/^gv1\.[A-Za-z0-9_-]+$/);
    expect(a).not.toContain("A_PLUS");
  });
  it("hides the length of the value", () => {
    const len = (v: string) => sealValue(dek, "u1", "PlanEntry.grade", v).length;
    expect(len("A")).toBe(len("A_MINUS"));
    expect(len("F")).toBe(len("100.00"));
  });
  it("refuses a value too long to pad", () => {
    expect(() => sealValue(dek, "u1", "PlanEntry.grade", "x".repeat(40))).toThrow();
  });
  it("is bound to the student and the field", () => {
    const enc = sealValue(dek, "u1", "PlanEntry.grade", "B");
    expect(() => openValue(other, "u1", "PlanEntry.grade", enc)).toThrow();
    expect(() => openValue(dek, "u2", "PlanEntry.grade", enc)).toThrow();
    expect(() => openValue(dek, "u1", "Appeal.reportedGrade", enc)).toThrow();
  });
  it("refuses tampered or malformed text", () => {
    const enc = sealValue(dek, "u1", "PlanEntry.grade", "B");
    const flipped = enc.slice(0, -2) + (enc.endsWith("AA") ? "BB" : "AA");
    expect(() => openValue(dek, "u1", "PlanEntry.grade", flipped)).toThrow();
    expect(() => openValue(dek, "u1", "PlanEntry.grade", "B")).toThrow();
    expect(() => openValue(dek, "u1", "PlanEntry.grade", "gv1.AAAA")).toThrow();
  });
});
