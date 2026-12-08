/**
 * Everything an agent can look at. Each reader shows what the matching page shows to the same person and
 * no more: it starts with requireRole(), and ownership or department scope is part of the query.
 */
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { searchUsers } from "@/lib/admin/users";
import { DEPARTMENTS } from "@/lib/admin/schemas";
import { bestFitOf } from "@/lib/appeals/fit";
import { canReview, canView, checkWindow, type WindowEvent } from "@/lib/appeals/rules";
import { requireRole, requireUser, getUserSecurityPrefs } from "@/lib/auth";
import { agentContext } from "@/lib/auth/agent-context";
import { getAgentAccess } from "@/lib/auth/agent";
import { getSignupMode } from "@/lib/auth/service";
import { SESSION_TIMEOUT_OPTIONS } from "@/lib/auth/tab-session";
import { exportCatalogCsv } from "@/lib/catalog/admin";
import { buildCourseWhere } from "@/lib/catalog/queries";
import { courseFilterSchema } from "@/lib/catalog/schemas";
import { loadCounselor } from "@/lib/counselor/load";
import { db } from "@/lib/db";
import { CLOSED_VAULT, appealGrades, canSeeAppealGrade, openVault, profileGrades, type Vault } from "@/lib/grade-vault";
import { parseRule, rulesFor } from "@/lib/eligibility";
import { eligibilityWarnings, evaluatePlan, type PlanCourse } from "@/lib/eligibility/plan";
import { buildExport } from "@/lib/export";
import { loadGuidance } from "@/lib/guidance/load";
import { KINDS, defaultPref, kindsFor } from "@/lib/notify/policy";
import { latestPolicies, needsOnboarding } from "@/lib/onboarding/gate";
import { loadComments } from "@/lib/plan-review/load";
import { computeWarnings, describeWarning } from "@/lib/plan-warnings";
import { boardPlanId, loadOwnedPlan, loadPlanForReview } from "@/lib/plans/load";
import { enforceLimit } from "@/lib/rate-limit";
import { loadWorkload } from "@/lib/recommend/load";
import { parsePlanPrefs } from "@/lib/recommend/prefs";
import { summarize } from "@/lib/requirements";
import { getGraduationConfig } from "@/lib/requirements/config";
import { upcoming } from "@/lib/timeline";
import { ADMINS, EVERYONE, PLAN_REVIEWERS, RULE_EDITORS, STAFF, STUDENTS, id, read, slug, type Tool } from "./define";

const NOT_FOUND = { ok: false as const, error: "Not found." };
const seesArchived = (role: string) => role === "COUNSELOR" || role === "ADMIN";

type Loaded = NonNullable<Awaited<ReturnType<typeof loadOwnedPlan>>>;

/**
 * A plan the way the Board shows it: classes, credit totals, requirement progress and warnings.
 * `vault` is the owner's own when the owner asks, and closed for staff, who never read a student's grades.
 */
async function planView(data: Loaded, ownerId: string, vault: Vault) {
  const [config, row, comments] = await Promise.all([
    getGraduationConfig(),
    db.studentProfile.findUnique({ where: { userId: ownerId }, select: { eighthMath: true, eighthMathGradeEnc: true, gradYear: true, currentGrade: true } }),
    loadComments(data.plan.id),
  ]);
  const profile = row ? { eighthMath: row.eighthMath, eighthMathGrade: profileGrades(vault, row).eighthMathGrade, gradYear: row.gradYear, currentGrade: row.currentGrade } : null;
  const placements: PlanCourse[] = data.entries.map((e) => ({
    key: e.id, slug: e.slug, name: e.name, gradeLevel: e.gradeLevel, status: e.status, grade: e.grade, rules: e.rules, prereqText: e.prereqText, approvedAppeal: e.approvedAppeal,
  }));
  const names = Object.fromEntries(placements.map((p) => [p.slug, p.name]));
  const results = evaluatePlan(placements, { prior: profile ?? {}, names });
  const summary = summarize(data.entries, config.rules, config.settings);
  const warnings = computeWarnings(
    data.entries.map((e) => ({ id: e.id, name: e.name, gradeLevel: e.gradeLevel, credits: e.credits, gradesOffered: e.gradesOffered, specialCase: e.specialCase })),
    config.settings,
    eligibilityWarnings(placements, results),
  );
  return {
    plan: { ...data.plan, currentGrade: profile?.currentGrade ?? null },
    entries: data.entries.map((e) => {
      const r = results.get(e.id);
      return {
        entryId: e.id, courseId: e.courseId, slug: e.slug, name: e.name, department: e.department, level: e.level, gradeLevel: e.gradeLevel, status: e.status, grade: e.grade,
        credits: e.credits, specialCase: e.specialCase, approvedByPlacementReview: e.approvedAppeal, eligibility: r ? { status: r.status, summary: r.summary } : null,
      };
    }),
    graduation: summary,
    warnings: warnings.map((w) => ({ ...w, text: describeWarning(w) })),
    comments,
    note: "Warnings never block a student. The school decides real placement.",
  };
}

const catalog: Tool[] = [
  read({
    name: "list_courses", title: "Search the course catalog", roles: EVERYONE, input: courseFilterSchema,
    description: "Search the catalog by text, department, level, length, credits, grade or interest. Returns up to 400 courses with their ids and slugs. Counselors and admins can include archived courses.",
    run: async (a) => {
      const user = await requireUser();
      const rows = await db.course.findMany({
        where: buildCourseWhere({ ...a, includeArchived: seesArchived(user.role) && a.includeArchived === true }),
        orderBy: [{ department: "asc" }, { name: "asc" }], take: 400,
        select: { id: true, slug: true, name: true, department: true, level: true, duration: true, credits: true, gradesOffered: true, plannable: true, archived: true, requirements: { select: { kind: true, credits: true, provisional: true } } },
      });
      return { count: rows.length, courses: rows };
    },
  }),
  read({
    name: "get_course", title: "Read one course", roles: EVERYONE, input: z.object({ slug }),
    description: "Everything about one course: description, requirement text from the Program of Studies, the rule tree, graduation tags, what it leads to and from. For a student it also says how the class fits their primary plan.",
    run: async (a) => {
      const user = await requireUser();
      const course = await db.course.findUnique({
        where: { slug: a.slug },
        include: {
          requirements: { select: { kind: true, credits: true, provisional: true } },
          interests: { select: { slug: true, label: true } },
          aliases: { select: { id: true, alias: true } },
          edgesTo: { select: { id: true, track: true, kind: true, appealable: true, note: true, from: { select: { slug: true, name: true, archived: true } } } },
          edgesFrom: { select: { id: true, track: true, kind: true, appealable: true, note: true, to: { select: { slug: true, name: true, archived: true } } } },
        },
      });
      if (!course || (course.archived && !seesArchived(user.role))) return NOT_FOUND;
      const student = STUDENTS.includes(user.role);
      const gradYear = student ? ((await db.studentProfile.findUnique({ where: { userId: user.id }, select: { gradYear: true } }))?.gradYear ?? null) : null;
      const fit = student && course.plannable && user.role !== "INCOMING" ? await bestFitOf(user.id, course) : null;
      const { rules, priorRules, priorRulesThroughGradYear, aliases, edgesTo, edgesFrom, ...rest } = course;
      return {
        ...rest,
        rules: parseRule(rulesFor(course, gradYear)),
        // Staff see both versions. A student sees the one that applies to their graduating class.
        ...(student && user.role !== "ADMIN" ? {} : { currentRules: parseRule(rules), priorRules: parseRule(priorRules), priorRulesThroughGradYear, aliases }),
        comesFrom: edgesTo.filter((e) => !e.from.archived).map((e) => ({ edgeId: e.id, slug: e.from.slug, name: e.from.name, track: e.track, kind: e.kind, appealable: e.appealable, note: e.note })),
        leadsTo: edgesFrom.filter((e) => !e.to.archived).map((e) => ({ edgeId: e.id, slug: e.to.slug, name: e.to.name, track: e.track, kind: e.kind, appealable: e.appealable, note: e.note })),
        fit: fit && { status: fit.status, summary: fit.summary, unmet: fit.unmet.map((l) => l.message), notes: fit.notes },
      };
    },
  }),
  read({
    name: "list_interests", title: "List interest tags", roles: EVERYONE,
    description: "The interest tags students pick from and courses are tagged with.",
    run: async () => { await requireUser(); return db.interestTag.findMany({ orderBy: { label: "asc" }, select: { slug: true, label: true } }); },
  }),
  read({
    name: "list_pathway_links", title: "List pathway links", roles: EVERYONE, input: z.object({ track: z.enum(["MATH", "SCIENCE", "COMPUTER_SCIENCE", "WORLD_LANGUAGE", "ENGLISH", "SOCIAL_STUDIES"]).optional() }),
    description: "Which course leads to which on the pathway maps, optionally for one subject.",
    run: async (a) => {
      await requireUser();
      const rows = await db.courseEdge.findMany({
        where: { ...(a.track ? { track: a.track } : {}), from: { archived: false }, to: { archived: false } }, orderBy: [{ track: "asc" }, { id: "asc" }],
        select: { id: true, track: true, kind: true, appealable: true, note: true, from: { select: { id: true, slug: true, name: true } }, to: { select: { id: true, slug: true, name: true } } },
      });
      return rows;
    },
  }),
  read({
    name: "get_graduation_requirements", title: "Read graduation requirements", roles: EVERYONE,
    description: "Credits needed per requirement, the total, and the yearly minimums.",
    run: async () => { await requireUser(); return getGraduationConfig(); },
  }),
  read({
    name: "get_major_guidance", title: "Read college guidance", roles: EVERYONE,
    description: "Years of each subject suggested for college admission, overall and per intended major.",
    run: async () => { await requireUser(); return loadGuidance(); },
  }),
  read({
    name: "get_workload_estimate", title: "Read the workload estimate", roles: EVERYONE,
    description: "How heavy each course level counts and the yearly budgets behind class suggestions. An estimate, not a rule.",
    run: async () => { await requireUser(); return loadWorkload(); },
  }),
  read({
    name: "get_timeline", title: "Read upcoming dates", roles: EVERYONE,
    description: "Deadlines and windows that apply to you, such as when placement review requests open. Admins also get every event with its id.",
    run: async () => {
      const user = await requireUser();
      const events = await db.timelineEvent.findMany({ orderBy: { opensAt: "asc" } });
      const items = events.map((e) => ({ id: e.id, kind: e.kind, audience: e.audience as "CURRENT" | "INCOMING" | "ALL", label: e.label, opensAt: e.opensAt, closesAt: e.closesAt }));
      return { upcoming: upcoming(items, user.role, new Date(), 20), ...(user.role === "ADMIN" ? { all: events } : {}) };
    },
  }),
  read({
    name: "get_policies", title: "Read the privacy policy and terms", roles: EVERYONE,
    description: "The current privacy policy and terms of use.",
    run: async () => { await requireUser(); return (await latestPolicies()).map((d) => ({ kind: d.kind, version: d.version, title: d.title, effectiveAt: d.effectiveAt, bodyMd: d.bodyMd })); },
  }),
];

const mine: Tool[] = [
  read({
    name: "whoami", title: "Who this agent acts as", roles: EVERYONE,
    description: "The account this agent acts for, its role, and whether this token can change things or only read. Call it first.",
    run: async () => {
      const user = await requireUser();
      const agent = agentContext();
      return {
        id: user.id, name: user.name, email: user.email, role: user.role, departments: user.departments,
        tokenScope: agent?.scope ?? null, canWrite: agent?.scope === "WRITE", needsOnboarding: await needsOnboarding(user),
      };
    },
  }),
  read({
    name: "get_profile", title: "Read your student profile", roles: STUDENTS,
    description: "Your own grade, graduating class, background, interests, intended major and suggestion preferences.",
    run: async () => {
      const user = await requireRole(...STUDENTS);
      const [profile, onboarding] = await Promise.all([
        db.studentProfile.findUnique({
          where: { userId: user.id },
          select: {
            cohort: true, gradYear: true, currentGrade: true, intendedMajor: true, eighthMath: true, eighthMathGradeEnc: true, scienceGradeEnc: true, englishGradeEnc: true, historyGradeEnc: true,
            languageStudied: true, languageLevel: true, selfReported: true, snapshotExpiresAt: true, planPrefs: true, interests: { select: { slug: true, label: true } },
          },
        }),
        db.onboardingProgress.findUnique({ where: { userId: user.id }, select: { step: true, completedAt: true } }),
      ]);
      if (!profile) return { profile: null, onboarding };
      const { eighthMathGradeEnc, scienceGradeEnc, englishGradeEnc, historyGradeEnc, ...rest } = profile;
      const grades = profileGrades(await openVault(user.id), { eighthMathGradeEnc, scienceGradeEnc, englishGradeEnc, historyGradeEnc });
      return { profile: { ...rest, ...grades, planPrefs: parsePlanPrefs(profile.planPrefs) }, onboarding };
    },
  }),
  read({
    name: "list_plans", title: "List your plans", roles: EVERYONE,
    description: "Your own plans with their status and how many classes each has.",
    run: async () => {
      const user = await requireUser();
      return db.plan.findMany({
        where: { ownerId: user.id }, orderBy: [{ isPrimary: "desc" }, { updatedAt: "desc" }],
        select: { id: true, name: true, isPrimary: true, status: true, submittedAt: true, decidedAt: true, updatedAt: true, _count: { select: { entries: true } } },
      });
    },
  }),
  read({
    name: "get_plan", title: "Read one of your plans", roles: EVERYONE, input: z.object({ planId: id.optional() }),
    description: "One of your own plans: every class by grade, credit totals, progress on each graduation requirement, warnings and comments. Without planId it is the plan on your Board.",
    run: async (a) => {
      const user = await requireUser();
      const planId = a.planId ?? (await boardPlanId(user.id));
      const data = planId ? await loadOwnedPlan(planId, user.id) : null;
      return data ? planView(data, user.id, await openVault(user.id)) : NOT_FOUND;
    },
  }),
  read({
    name: "list_placement_reviews", title: "List your placement review requests", roles: STUDENTS,
    description: "Your own placement review requests and their status.",
    run: async () => {
      const user = await requireRole(...STUDENTS);
      return db.appeal.findMany({
        where: { studentId: user.id }, orderBy: { updatedAt: "desc" },
        select: { id: true, status: true, department: true, submittedAt: true, decidedAt: true, updatedAt: true, targetCourse: { select: { slug: true, name: true } } },
      });
    },
  }),
  read({
    name: "get_placement_review", title: "Read one of your placement review requests", roles: STUDENTS, input: z.object({ appealId: id }),
    description: "One of your own requests: what you were missing, your answers, the decision note, the questions to answer, and whether requests are open right now.",
    run: async (a) => {
      const user = await requireRole(...STUDENTS);
      const appeal = await db.appeal.findFirst({
        where: { id: a.appealId, studentId: user.id },
        select: {
          id: true, status: true, department: true, reportedGradeEnc: true, reportedAverageEnc: true, unmetRules: true, submittedAt: true, decidedAt: true, decisionNote: true,
          targetCourse: { select: { slug: true, name: true, prereqText: true } }, answers: { select: { questionId: true, prompt: true, answer: true } },
        },
      });
      if (!appeal) return NOT_FOUND;
      const [questions, events] = await Promise.all([
        db.appealQuestion.findMany({
          where: { active: true, OR: [{ department: null }, { department: appeal.department }] }, orderBy: [{ sortOrder: "asc" }, { prompt: "asc" }],
          select: { id: true, prompt: true, helpText: true, type: true, options: true, required: true },
        }),
        db.timelineEvent.findMany({ where: { kind: "APPEAL_WINDOW" } }),
      ]);
      const window = checkWindow(user.role === "INCOMING" ? "INCOMING" : "STUDENT", events.map((e) => ({ ...e, audience: e.audience as WindowEvent["audience"] })));
      const { reportedGradeEnc, reportedAverageEnc, ...rest } = appeal;
      return { appeal: { ...rest, ...appealGrades(await openVault(user.id), { reportedGradeEnc, reportedAverageEnc }) }, questions, requestsOpen: window.allowed, nextOpen: window.nextOpen ?? null };
    },
  }),
  read({
    name: "list_notifications", title: "List your notifications", roles: EVERYONE, input: z.object({ unreadOnly: z.boolean().optional(), limit: z.number().int().min(1).max(100).optional() }),
    description: "Your own notifications, newest first.",
    run: async (a) => {
      const user = await requireUser();
      return db.notification.findMany({
        where: { userId: user.id, ...(a.unreadOnly ? { readAt: null } : {}) }, orderBy: { createdAt: "desc" }, take: a.limit ?? 50,
        select: { id: true, kind: true, title: true, body: true, url: true, readAt: true, createdAt: true },
      });
    },
  }),
  read({
    name: "get_settings", title: "Read your settings", roles: EVERYONE,
    description: "Your own notification preferences, sign-out settings, linked emails, push devices and any open deletion request.",
    run: async () => {
      const user = await requireUser();
      const [security, linked, saved, devices, deletion] = await Promise.all([
        getUserSecurityPrefs(user.id),
        db.linkedEmail.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" }, select: { id: true, email: true, verifiedAt: true } }),
        db.notificationPreference.findMany({ where: { userId: user.id }, select: { kind: true, email: true, push: true } }),
        db.pushSubscription.findMany({ where: { userId: user.id }, select: { endpoint: true, userAgent: true, lastSeenAt: true } }),
        db.deletionRequest.findFirst({ where: { userId: user.id, status: { in: ["AWAITING_CONFIRMATION", "SCHEDULED"] } }, orderBy: { requestedAt: "desc" }, select: { status: true, source: true, scheduledFor: true } }),
      ]);
      const mineKinds = kindsFor(user.role);
      const prefs = KINDS.filter((k) => mineKinds.includes(k)).map((kind) => {
        const s = saved.find((p) => p.kind === kind);
        return { kind, ...(s ? { inApp: true, email: s.email, push: s.push } : defaultPref(kind)) };
      });
      return { security: { ...security, allowedTimeouts: SESSION_TIMEOUT_OPTIONS }, linkedEmails: linked, notificationPreferences: prefs, pushDevices: devices, openDeletionRequest: deletion };
    },
  }),
  read({
    name: "export_my_data", title: "Export all of your data", roles: EVERYONE,
    description: "Everything stored about your own account, as the Download my data button gives it. Five times an hour at most, and each export is logged.",
    run: async () => {
      const user = await requireUser();
      enforceLimit("export", user.id);
      const data = await buildExport(user.id);
      await writeAudit({ actor: user, action: "user.data_exported", entityType: "User", entityId: user.id });
      return data;
    },
  }),
];

const staff: Tool[] = [
  read({
    name: "get_students_overview", title: "Read the counselor dashboard", roles: PLAN_REVIEWERS, input: z.object({ gradYear: z.number().int().min(2000).max(2100).optional(), sort: z.enum(["students", "name"]).optional() }),
    description: "Plans waiting for review, students with graduation gaps, and how many students plan each course. Optionally for one graduating class.",
    run: async (a) => { await requireRole(...PLAN_REVIEWERS); return loadCounselor({ gradYear: a.gradYear, sort: a.sort ?? "students" }); },
  }),
  read({
    name: "get_student_plan", title: "Read a student's plan", roles: PLAN_REVIEWERS, input: z.object({ planId: id }),
    description: "A student's plan as a counselor sees it: the student, every class, graduation progress, warnings and comments. Grades are private to the student and are always empty here.",
    run: async (a) => {
      await requireRole(...PLAN_REVIEWERS);
      const data = await loadPlanForReview(a.planId);
      if (!data) return NOT_FOUND;
      const [owner, profile] = await Promise.all([
        db.user.findUnique({ where: { id: data.plan.ownerId }, select: { name: true, email: true } }),
        db.studentProfile.findUnique({ where: { userId: data.plan.ownerId }, select: { intendedMajor: true, gradYear: true, currentGrade: true, eighthMath: true } }),
      ]);
      return { student: { ...owner, ...profile }, ...(await planView(data, data.plan.ownerId, CLOSED_VAULT)) };
    },
  }),
  read({
    name: "list_placement_requests", title: "List placement review requests", roles: STAFF, input: z.object({ decided: z.boolean().optional() }),
    description: "Placement review requests from students: the ones waiting, or with decided true the ones already decided. Supervisors see their own departments only.",
    run: async (a) => {
      const user = await requireRole(...STAFF);
      const scope = user.role === "SUPERVISOR" ? { department: { in: user.departments } } : {};
      return db.appeal.findMany({
        where: { status: a.decided ? { in: ["APPROVED", "DENIED"] } : { in: ["SUBMITTED", "UNDER_REVIEW"] }, ...scope },
        orderBy: a.decided ? { decidedAt: "desc" } : { submittedAt: "asc" }, take: 200,
        select: { id: true, status: true, department: true, submittedAt: true, decidedAt: true, targetCourse: { select: { slug: true, name: true } }, student: { select: { name: true, email: true } } },
      });
    },
  }),
  read({
    name: "get_placement_request", title: "Read a placement review request", roles: STAFF, input: z.object({ appealId: id }),
    description: "One student's request with their answers and what they were missing. Supervisors can read their own departments only. canDecide says whether you may decide it.",
    run: async (a) => {
      const user = await requireRole(...STAFF);
      const appeal = await db.appeal.findUnique({
        where: { id: a.appealId },
        select: {
          id: true, studentId: true, status: true, department: true, reportedGradeEnc: true, reportedAverageEnc: true, selfReported: true, unmetRules: true, submittedAt: true, decidedAt: true, decisionNote: true,
          targetCourse: { select: { slug: true, name: true, prereqText: true } }, answers: { select: { prompt: true, answer: true } }, student: { select: { name: true, email: true } },
        },
      });
      // Another department's request, and a draft the student has not sent, look like they do not exist.
      if (!appeal || !canView(user, appeal) || appeal.status === "DRAFT") return NOT_FOUND;
      const canDecide = canReview(user, appeal.department);
      // Only the people who decide this request read the grade the student sent with it.
      const { reportedGradeEnc, reportedAverageEnc, ...rest } = appeal;
      const reported = appealGrades(canSeeAppealGrade(user.id, appeal, canDecide) ? await openVault(appeal.studentId) : CLOSED_VAULT, { reportedGradeEnc, reportedAverageEnc });
      return { ...rest, ...reported, studentId: undefined, canDecide };
    },
  }),
  read({
    name: "list_import_requests", title: "List transcript titles waiting for review", roles: PLAN_REVIEWERS,
    description: "Course titles from student transcripts that are waiting to be matched to a catalog course.",
    run: async () => {
      await requireRole(...PLAN_REVIEWERS);
      return db.importRequest.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 500, select: { id: true, title: true, normalizedTitle: true, courseId: true, createdAt: true } });
    },
  }),
  read({
    name: "export_catalog_csv", title: "Export the catalog as CSV", roles: PLAN_REVIEWERS,
    description: "The whole course catalog as CSV text, in the format import_catalog_csv accepts.",
    run: async () => ({ csv: await exportCatalogCsv() }),
  }),
  read({
    name: "list_placement_questions", title: "List placement review questions", roles: RULE_EDITORS,
    description: "The questions students answer in a placement review request, including inactive ones. Supervisors see their own departments and the shared ones.",
    run: async () => {
      const user = await requireRole(...RULE_EDITORS);
      const rows = await db.appealQuestion.findMany({ orderBy: [{ sortOrder: "asc" }, { prompt: "asc" }] });
      return rows.filter((r) => user.role === "ADMIN" || r.department === null || (user.departments as string[]).includes(r.department));
    },
  }),
];

const admin: Tool[] = [
  read({
    name: "search_users", title: "Search accounts", roles: ADMINS, input: z.object({ query: z.string().trim().max(100).optional() }),
    description: "Find accounts by name or email. Returns up to 50, newest first.",
    run: async (a) => searchUsers(a.query ?? ""),
  }),
  read({
    name: "list_role_grants", title: "List role grants", roles: ADMINS,
    description: "Roles granted by email address, and whether each was applied yet.",
    run: async () => { await requireRole(...ADMINS); return db.roleGrant.findMany({ orderBy: { createdAt: "desc" }, take: 100, select: { id: true, email: true, role: true, departments: true, createdAt: true, appliedAt: true } }); },
  }),
  read({
    name: "get_signup_settings", title: "Read signup settings", roles: ADMINS,
    description: "The signup mode, the allowed email domains, and who may connect an agent.",
    run: async () => {
      await requireRole(...ADMINS);
      const [mode, domains, agentAccess] = await Promise.all([getSignupMode(), db.allowedDomain.findMany({ orderBy: { domain: "asc" } }), getAgentAccess()]);
      return { signupMode: mode, allowedDomains: domains, agentAccess, departments: DEPARTMENTS };
    },
  }),
  read({
    name: "list_deletion_requests", title: "List account deletion requests", roles: ADMINS,
    description: "Open account deletion requests with who asked, and the last 30 that finished.",
    run: async () => {
      await requireRole(...ADMINS);
      const [pending, finished] = await Promise.all([
        db.deletionRequest.findMany({
          where: { status: { in: ["AWAITING_CONFIRMATION", "SCHEDULED"] } }, orderBy: { requestedAt: "asc" }, take: 200,
          select: { id: true, source: true, status: true, requestedAt: true, scheduledFor: true, user: { select: { id: true, name: true, email: true } } },
        }),
        db.deletionRequest.findMany({ where: { status: { in: ["COMPLETED", "CANCELLED"] } }, orderBy: { requestedAt: "desc" }, take: 30, select: { id: true, source: true, status: true, requestedAt: true, completedAt: true, cancelledAt: true } }),
      ]);
      return { pending, finished };
    },
  }),
];

export const READ_TOOLS: Tool[] = [...catalog, ...mine, ...staff, ...admin];
