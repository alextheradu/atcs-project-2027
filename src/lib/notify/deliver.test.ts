import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => ({ email: vi.fn(), push: vi.fn(), setVapid: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn(() => ({ sendMail: send.email })) } }));
vi.mock("web-push", () => ({ default: { setVapidDetails: send.setVapid, sendNotification: send.push } }));
const fakeDb = vi.hoisted(() => {
  const db = {
    notificationDelivery: { findUnique: vi.fn(), update: vi.fn() },
    pushSubscription: { deleteMany: vi.fn() },
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation(async (cb: (tx: typeof db) => unknown) => cb(db));
  return db;
});
vi.mock("@/lib/db", () => ({ db: fakeDb }));

import { processDelivery } from "./deliver";

const row = (channel: "EMAIL" | "PUSH", more = {}, subs: { endpoint: string; p256dh: string; auth: string }[] = []) => ({
  id: "d1", channel, status: "PENDING", attempts: 0,
  notification: { title: "Approved", body: "Your request was approved.", url: "/appeals/1", user: { email: "student@pascack.org", pushSubscriptions: subs } },
  ...more,
});
const now = new Date("2027-01-01T00:00:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.RESEND_API_KEY;
  vi.unstubAllGlobals();
  process.env.SMTP_HOST = "smtp.example.com";
  process.env.SMTP_USER = "planner";
  process.env.SMTP_PASSWORD = "pw";
  process.env.EMAIL_FROM = "Planner <noreply@example.com>";
  process.env.VAPID_PUBLIC_KEY = "pub-key";
  process.env.VAPID_PRIVATE_KEY = "priv-key";
  fakeDb.$transaction.mockImplementation(async (cb: (tx: typeof fakeDb) => unknown) => cb(fakeDb));
});

describe("email deliveries", () => {
  it("sends and marks the delivery sent", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL"));
    send.email.mockResolvedValue({ accepted: ["student@pascack.org"], rejected: [] });
    expect(await processDelivery("d1", now)).toMatchObject({ status: "SENT" });
    expect(send.email).toHaveBeenCalledWith(expect.objectContaining({ to: "student@pascack.org", subject: "Approved" }));
    expect(fakeDb.notificationDelivery.update.mock.calls[0][0].data).toMatchObject({ status: "SENT", attempts: 1, sentAt: now });
  });
  it("retries a transient failure and records the attempt", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL"));
    send.email.mockRejectedValue(new Error("network down"));
    const o = await processDelivery("d1", now);
    expect(o).toMatchObject({ status: "PENDING", lastError: "smtp send failed" });
    const data = fakeDb.notificationDelivery.update.mock.calls[0][0].data;
    expect(data.attempts).toBe(1);
    expect(data.nextAttemptAt.getTime()).toBeGreaterThan(now.getTime());
  });
  it("stops after the fifth failed attempt", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL", { attempts: 4 }));
    send.email.mockRejectedValue(new Error("still down"));
    expect(await processDelivery("d1", now)).toMatchObject({ status: "FAILED" });
  });
  it("fails at once, without retrying, when email is not configured", async () => {
    delete process.env.SMTP_HOST;
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL"));
    expect(await processDelivery("d1", now)).toMatchObject({ status: "FAILED", lastError: "email is not configured" });
    expect(send.email).not.toHaveBeenCalled();
  });
  it("gives up at once when the server rejects the recipient", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL"));
    send.email.mockRejectedValue(Object.assign(new Error("550 5.1.1 <student@pascack.org> no such user"), { code: "EENVELOPE", responseCode: 550 }));
    const o = await processDelivery("d1", now);
    expect(o).toMatchObject({ status: "FAILED", lastError: "smtp EENVELOPE 550" });
    expect(o?.lastError).not.toContain("@");
  });
  it("retries a login failure, so fixing the password still delivers", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL"));
    send.email.mockRejectedValue(Object.assign(new Error("Invalid login"), { code: "EAUTH", responseCode: 535 }));
    expect(await processDelivery("d1", now)).toMatchObject({ status: "PENDING" });
  });
  it("fails a delivery the server accepted but whose recipient it rejected", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL"));
    send.email.mockResolvedValue({ accepted: [], rejected: ["student@pascack.org"] });
    expect(await processDelivery("d1", now)).toMatchObject({ status: "FAILED", lastError: "recipient rejected" });
  });
  it("never logs the full address", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL"));
    send.email.mockRejectedValue(new Error("boom"));
    await processDelivery("d1", now);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("student@pascack.org");
    warn.mockRestore();
  });
  it("does not resend a delivery that is already done", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL", { status: "SENT" }));
    expect(await processDelivery("d1", now)).toBeNull();
    expect(send.email).not.toHaveBeenCalled();
  });
});

describe("email deliveries through the Resend API", () => {
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    process.env.RESEND_API_KEY = "re_test";
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("sends through Resend instead of SMTP when a key is set, keyed by the delivery", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL"));
    fetchMock.mockResolvedValue(reply(200, { id: "email_1" }));
    expect(await processDelivery("d1", now)).toMatchObject({ status: "SENT" });
    expect(send.email).not.toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers).toMatchObject({ Authorization: "Bearer re_test", "Idempotency-Key": "notification-delivery/d1" });
    expect(JSON.parse(init.body)).toMatchObject({ to: ["student@pascack.org"], subject: "Approved" });
  });
  it("retries a network failure", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL"));
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect(await processDelivery("d1", now)).toMatchObject({ status: "PENDING", lastError: "resend send failed" });
  });
  it("records the status and error name, never the message", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL"));
    fetchMock.mockResolvedValue(reply(422, { statusCode: 422, name: "validation_error", message: "Invalid `to`: student@pascack.org" }));
    const o = await processDelivery("d1", now);
    expect(o?.lastError).toBe("resend 422 validation_error");
    expect(JSON.stringify(fakeDb.notificationDelivery.update.mock.calls)).not.toContain("student@pascack.org");
  });
  it("needs a sender even with a key", async () => {
    delete process.env.EMAIL_FROM;
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("EMAIL"));
    expect(await processDelivery("d1", now)).toMatchObject({ status: "FAILED", lastError: "email is not configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("push deliveries", () => {
  const subs = [{ endpoint: "https://fcm.googleapis.com/fcm/send/a", p256dh: "k".repeat(20), auth: "s".repeat(20) }, { endpoint: "https://fcm.googleapis.com/fcm/send/b", p256dh: "k".repeat(20), auth: "s".repeat(20) }];

  it("removes a subscription that answers 410 and still counts a good one as sent", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("PUSH", {}, subs));
    send.push.mockImplementation(async (s: { endpoint: string }) => {
      if (s.endpoint.endsWith("/b")) throw Object.assign(new Error("gone"), { statusCode: 410 });
    });
    expect(await processDelivery("d1", now)).toMatchObject({ status: "SENT", deleteEndpoints: ["https://fcm.googleapis.com/fcm/send/b"] });
    expect(fakeDb.pushSubscription.deleteMany).toHaveBeenCalledWith({ where: { endpoint: { in: ["https://fcm.googleapis.com/fcm/send/b"] } } });
  });
  it("only loads subscriptions whose session is still alive", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("PUSH", {}, subs));
    await processDelivery("d1", now);
    const query = fakeDb.notificationDelivery.findUnique.mock.calls[0][0];
    expect(query.include.notification.include.user.select.pushSubscriptions.where).toEqual({ OR: [{ sessionId: null }, { session: { expires: { gt: now } } }] });
  });
  it("removes a subscription on 404 and skips when none is left", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("PUSH", {}, [subs[0]]));
    send.push.mockRejectedValue(Object.assign(new Error("not found"), { statusCode: 404 }));
    expect(await processDelivery("d1", now)).toMatchObject({ status: "SKIPPED" });
    expect(fakeDb.pushSubscription.deleteMany).toHaveBeenCalled();
  });
  it("retries other failures and keeps the subscription", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("PUSH", {}, [subs[0]]));
    send.push.mockRejectedValue(Object.assign(new Error("server error"), { statusCode: 503 }));
    expect(await processDelivery("d1", now)).toMatchObject({ status: "PENDING" });
    expect(fakeDb.pushSubscription.deleteMany).not.toHaveBeenCalled();
  });
  it("never calls an endpoint outside the push services, and removes it", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("PUSH", {}, [{ endpoint: "http://169.254.169.254/latest", p256dh: "k".repeat(20), auth: "s".repeat(20) }, { endpoint: "https://internal.corp/x", p256dh: "k".repeat(20), auth: "s".repeat(20) }]));
    expect(await processDelivery("d1", now)).toMatchObject({ status: "SKIPPED", deleteEndpoints: ["http://169.254.169.254/latest", "https://internal.corp/x"] });
    expect(send.push).not.toHaveBeenCalled();
  });
  it("skips a user with no device, sends a short payload with a local link", async () => {
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("PUSH", {}, []));
    expect(await processDelivery("d1", now)).toMatchObject({ status: "SKIPPED" });
    fakeDb.notificationDelivery.findUnique.mockResolvedValue(row("PUSH", {}, [subs[0]]));
    send.push.mockResolvedValue(undefined);
    await processDelivery("d1", now);
    expect(JSON.parse(send.push.mock.calls[0][1])).toEqual({ title: "Approved", body: "Your request was approved.", url: "/appeals/1" });
  });
});
