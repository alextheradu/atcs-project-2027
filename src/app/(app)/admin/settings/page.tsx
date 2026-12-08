// Depends on the signed-in user, so it blocks on the session by design.
export const instant = false;

import { PageHeader, Section } from "@/components/ui/page";
import { GraduationForm } from "@/components/admin/graduation-form";
import { getGraduationConfig } from "@/lib/requirements/config";
import { AddDomainForm, AgentAccessForm, DomainRow, SignupModeForm } from "@/components/admin/settings-forms";
import { getAgentAccess } from "@/lib/auth/agent";
import { requirePageRole } from "@/lib/auth/page";
import { getSignupMode } from "@/lib/auth/service";
import { db } from "@/lib/db";

export default async function AdminSettings() {
  await requirePageRole("ADMIN");
  const [mode, domains, grad, agentAccess] = await Promise.all([
    getSignupMode(),
    db.allowedDomain.findMany({ orderBy: { domain: "asc" } }),
    getGraduationConfig(),
    getAgentAccess(),
  ]);

  return (
    <div>
      <PageHeader title="Admin settings" hint="Who can sign up, and which email domains map to which cohort." />
      <div className="space-y-10">
        <Section title="Signup mode">
          <SignupModeForm current={mode} />
        </Section>
        <Section title="Allowed domains" hint="Add the four sending-district domains as INCOMING_8 once you have confirmed them.">
          <AddDomainForm />
          <ul className="list mt-6">
            {domains.map((d) => (
              <DomainRow key={d.id} id={d.id} domain={d.domain} cohort={d.cohort} enabled={d.enabled} />
            ))}
          </ul>
        </Section>
        <Section
          title="AI agents"
          description="Who can connect an AI agent to their own account."
          hint="An agent uses a token its owner makes in Settings, under Security. It can do what that person can do on this site and nothing more. Turning this off stops every token at once."
        >
          <AgentAccessForm current={agentAccess} />
        </Section>
        <Section title="Graduation requirements" description="Credits per requirement and yearly minimums." hint="Changes apply to every plan immediately.">
          <GraduationForm rules={grad.rules} settings={grad.settings} />
        </Section>
      </div>
    </div>
  );
}
