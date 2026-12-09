// Depends on the signed-in user, so it blocks on the session by design.
export const instant = false;

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Dl, PageHeader, Row, Rows, Section } from "@/components/ui/page";
import { removeLinkedEmail, startLinkEmail } from "@/lib/account/actions";
import { getUserSecurityPrefs } from "@/lib/auth";
import { requirePageUser } from "@/lib/auth/page";
import { NotificationSettings } from "@/components/settings/notification-settings";
import { SecuritySettings } from "@/components/settings/security-settings";
import { ThemePicker } from "@/components/settings/theme-picker";
import { AgentTokens } from "@/components/settings/agent-tokens";
import { getAgentAccess } from "@/lib/auth/agent";
import { agentAccessAllows, isExpired } from "@/lib/auth/agent-token";
import { DataControls, type OpenDeletion } from "@/components/settings/data-controls";
import { db } from "@/lib/db";
import { KINDS, defaultPref, kindsFor, type Pref } from "@/lib/notify/policy";
import { cn } from "@/lib/utils";

const LINK_MESSAGES: Record<string, string> = {
  ok: "Email linked.",
  denied: "Start linking from this page first.",
  taken: "That email already belongs to another account.",
  unverified: "Google says that email is not verified.",
};

type Tab = "general" | "security";

const TABS: { key: Tab; label: string; href: string }[] = [
  { key: "general", label: "General", href: "/settings" },
  { key: "security", label: "Security", href: "/settings?tab=security" },
];

function SettingsTabs({ active }: { active: Tab }) {
  return (
    <nav aria-label="Settings sections" className="mb-8 flex flex-wrap gap-1">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={cn("flex h-9 items-center rounded-full px-4 text-[14px] transition-colors", t.key === active ? "bg-fill-2 font-semibold text-fg" : "text-muted hover:text-fg")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export default async function Settings({ searchParams }: { searchParams: Promise<{ link?: string; tab?: string }> }) {
  const user = await requirePageUser();
  const { link, tab: rawTab } = await searchParams;
  const tab: Tab = rawTab === "security" ? "security" : "general";

  const security = await getUserSecurityPrefs(user.id);
  const [linked, saved, devices, openRequest] =
    tab === "general"
      ? await Promise.all([
          db.linkedEmail.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
          db.notificationPreference.findMany({ where: { userId: user.id } }),
          db.pushSubscription.count({ where: { userId: user.id } }),
          db.deletionRequest.findFirst({ where: { userId: user.id, status: { in: ["AWAITING_CONFIRMATION", "SCHEDULED"] } }, orderBy: { requestedAt: "desc" }, select: { status: true, source: true, scheduledFor: true } }),
        ])
      : [[], [], 0, null];
  const open: OpenDeletion | null = openRequest && {
    status: openRequest.status as OpenDeletion["status"],
    source: openRequest.source === "guardian" ? "guardian" : "self",
    scheduledOn: openRequest.scheduledFor?.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) ?? null,
  };
  // Agent tokens show only to people an admin has allowed to connect an agent.
  const agents = tab === "security" && agentAccessAllows(await getAgentAccess(), user.role);
  const tokens = agents
    ? await db.agentToken.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, prefix: true, scope: true, lastUsedAt: true, expiresAt: true } })
    : [];
  const shortDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const prefs = Object.fromEntries(KINDS.map((k) => [k, defaultPref(k)])) as Record<string, Pref>;
  for (const p of saved) prefs[p.kind] = { inApp: true, email: p.email, push: p.push };

  return (
    <div>
      <PageHeader title="Settings" />
      <SettingsTabs active={tab} />

      {tab === "security" ? (
        <div className="space-y-14">
          <SecuritySettings initial={security} />
          {agents && (
            <AgentTokens
              tokens={tokens.map((t) => ({
                id: t.id, name: t.name, prefix: t.prefix, scope: t.scope, expired: isExpired(t.expiresAt),
                expires: shortDate(t.expiresAt), lastUsed: t.lastUsedAt ? shortDate(t.lastUsedAt) : null,
              }))}
            />
          )}
        </div>
      ) : (
        <div className="space-y-14">
          <Section split title="Account">
            <Dl items={[{ label: "Email", value: <span className="num">{user.email}</span> }, { label: "Role", value: <span className="num">{user.role.toLowerCase()}</span> }]} />
          </Section>

          <ThemePicker />

          <NotificationSettings kinds={kindsFor(user.role)} initial={prefs} devices={devices} />

          <Section
            split
            title="Linked emails"
            description="Sign in with either account."
            hint="Link a second Google account, for example a personal one from 8th grade. Signing in with either opens the same plans."
          >
            {link && LINK_MESSAGES[link] && (
              <p role="status" className={link === "ok" ? "mb-4 text-[13px] text-green" : "mb-4 text-[13px] text-red"}>
                {LINK_MESSAGES[link]}
              </p>
            )}
            <Rows>
              {linked.map((l) => (
                <Row key={l.id} title={l.email}>
                  <form action={removeLinkedEmail.bind(null, l.id)}>
                    <Button size="sm" variant="danger" type="submit">Unlink</Button>
                  </form>
                </Row>
              ))}
              <Row title={linked.length ? "Add another" : "No linked emails"} hint="You will sign in with Google to prove you own it.">
                <form action={startLinkEmail}>
                  <Button size="sm" type="submit">Link an email</Button>
                </form>
              </Row>
            </Rows>
          </Section>

          <Section split title="Your data" description="Download a copy or delete everything." hint={<>The <Link href="/privacy" className="underline underline-offset-4">privacy policy</Link> says what is stored and why.</>}>
            <DataControls open={open} />
          </Section>
        </div>
      )}
    </div>
  );
}
