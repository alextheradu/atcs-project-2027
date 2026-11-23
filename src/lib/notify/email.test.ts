import { describe, expect, it } from "vitest";
import { emailProvider } from "./email";

const smtp = { SMTP_HOST: "smtp.example.com", SMTP_USER: "planner", SMTP_PASSWORD: "pw", EMAIL_FROM: "Planner <planner@example.com>" };

describe("emailProvider", () => {
  it("is off when nothing is set", () => {
    expect(emailProvider({})).toBeNull();
  });
  it("uses the Resend API when a key is set", () => {
    expect(emailProvider({ RESEND_API_KEY: " re_123 ", EMAIL_FROM: "Planner <planner@example.com>" })).toEqual({
      kind: "resend", apiKey: "re_123", from: "Planner <planner@example.com>",
    });
  });
  it("prefers Resend over SMTP when both are set, so one key switches providers", () => {
    expect(emailProvider({ ...smtp, RESEND_API_KEY: "re_123" })?.kind).toBe("resend");
  });
  it("falls back to SMTP without a Resend key", () => {
    expect(emailProvider(smtp)).toMatchObject({ kind: "smtp", host: "smtp.example.com", port: 587 });
    expect(emailProvider({ ...smtp, RESEND_API_KEY: "  " })?.kind).toBe("smtp");
  });
  it("stays off without a sender, whichever provider is set", () => {
    expect(emailProvider({ RESEND_API_KEY: "re_123" })).toBeNull();
    expect(emailProvider({ ...smtp, EMAIL_FROM: "" })).toBeNull();
  });
});
