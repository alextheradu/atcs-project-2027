import { vi } from "vitest";

/**
 * Unit tests run without a database or a GRADE_VAULT_KEY, so they get a see-through vault: "A" is stored as
 * "sealed:A". The real sealing is tested in crypto.test.ts and vault.test.ts.
 */
vi.mock("@/lib/grade-vault", async (original) => {
  const actual = await original<typeof import("./index")>();
  const strip = (v: string | null | undefined) => (v?.startsWith("sealed:") ? v.slice(7) : null);
  const vault: import("./index").Vault = {
    seal: (_field, value) => (value === null || value === undefined || value === "" ? null : `sealed:${value}`),
    open: (_field, sealed) => strip(sealed),
    grade: (_field, sealed) => strip(sealed) as ReturnType<import("./index").Vault["grade"]>,
  };
  return { ...actual, openVault: vi.fn(async () => vault), assertVaultConfigured: () => {} };
});
