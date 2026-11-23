/** Picks how email goes out. Pure: reads an env object, no network. */
import type { ResendConfig } from "./resend";
import { smtpConfig, type SmtpConfig } from "./smtp";

type Env = Record<string, string | undefined>;

export type EmailProvider = ({ kind: "resend" } & ResendConfig) | ({ kind: "smtp" } & SmtpConfig);

/**
 * `RESEND_API_KEY` set: the Resend API. Otherwise SMTP when `SMTP_HOST` is set. Null means email is off.
 * Both need `EMAIL_FROM`, on a domain the provider has verified.
 */
export function emailProvider(env: Env): EmailProvider | null {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (apiKey) {
    const from = env.EMAIL_FROM?.trim();
    return from ? { kind: "resend", apiKey, from } : null;
  }
  const smtp = smtpConfig(env);
  return smtp ? { kind: "smtp", ...smtp } : null;
}
