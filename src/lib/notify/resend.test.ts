import { describe, expect, it } from "vitest";
import { resendErrorLabel, resendRequest } from "./resend";

describe("resendRequest", () => {
  const req = resendRequest(
    { apiKey: "re_123", from: "Planner <planner@example.com>" },
    { to: "student@pascack.org", subject: "Approved", text: "Your request was approved." },
    "d1",
  );

  it("posts JSON to the emails endpoint with the key as a bearer token", () => {
    expect(req.url).toBe("https://api.resend.com/emails");
    expect(req.init.method).toBe("POST");
    expect(req.init.headers).toMatchObject({ Authorization: "Bearer re_123", "Content-Type": "application/json" });
  });
  it("sends plain text to one recipient", () => {
    expect(JSON.parse(req.init.body)).toEqual({
      from: "Planner <planner@example.com>", to: ["student@pascack.org"], subject: "Approved", text: "Your request was approved.",
    });
  });
  it("keys the request by delivery, so a retry after a lost reply never sends twice", () => {
    expect(req.init.headers).toMatchObject({ "Idempotency-Key": "notification-delivery/d1" });
  });
});

describe("resendErrorLabel", () => {
  it("keeps only the status and error name, never the message, which can quote the address", () => {
    expect(resendErrorLabel(422, { name: "invalid_from_address", message: "bad <student@pascack.org>" })).toBe("resend 422 invalid_from_address");
  });
  it("drops a name that is not a plain identifier", () => {
    expect(resendErrorLabel(500, { name: "student@pascack.org" })).toBe("resend 500");
    expect(resendErrorLabel(502, "not json")).toBe("resend 502");
    expect(resendErrorLabel(502, null)).toBe("resend 502");
  });
});
