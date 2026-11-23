/** Pure Resend API helpers. No network, no framework. The worker in deliver.ts does the fetch. */

export interface ResendConfig {
  apiKey: string;
  from: string;
}

export interface ResendRequest {
  url: string;
  init: { method: "POST"; headers: Record<string, string>; body: string };
}

const ENDPOINT = "https://api.resend.com/emails";

/**
 * One delivery is one email. The idempotency key is the delivery id: if Resend accepted the email but
 * the reply was lost (timeout, crashed worker), the retry returns the first result instead of sending
 * again. Resend keeps keys for 24 hours, longer than the whole retry schedule in policy.ts.
 */
export function resendRequest(cfg: ResendConfig, msg: { to: string; subject: string; text: string }, deliveryId: string): ResendRequest {
  return {
    url: ENDPOINT,
    init: {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `notification-delivery/${deliveryId}`,
      },
      body: JSON.stringify({ from: cfg.from, to: [msg.to], subject: msg.subject, text: msg.text }),
    },
  };
}

/** Resend's error body is `{ statusCode, name, message }`. Only the status and name are kept: messages can quote the recipient. */
export function resendErrorLabel(status: number, body: unknown): string {
  const name = body && typeof body === "object" ? (body as { name?: unknown }).name : undefined;
  return typeof name === "string" && /^[a-z_]{1,60}$/.test(name) ? `resend ${status} ${name}` : `resend ${status}`;
}

/**
 * Decides whether a failed Resend call should stop now (true) or go back on the retry schedule (false).
 * `name` is Resend's error name, for example "validation_error", "invalid_api_key", "rate_limit_exceeded",
 * "daily_quota_exceeded", "invalid_from_address", "application_error". It can be undefined when the body
 * was not JSON (a proxy error page).
 */
export function isPermanentResendError(status: number, name: string | undefined): boolean {
  // TODO(owner): decide which failures are final. See the notes in the chat.
  void status;
  void name;
  return false;
}
