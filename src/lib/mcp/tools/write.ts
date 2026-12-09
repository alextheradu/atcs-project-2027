/**
 * Every change an agent can make. Each tool calls the same server action the website calls, so the role
 * check, the ownership check, validation, rate limits, notifications and the audit log are the ones that
 * already exist. Nothing here talks to the database.
 */
import { z } from "zod";
import { removeLinkedEmail, saveSecuritySettings } from "@/lib/account/actions";
import { updateGraduationConfig } from "@/lib/admin/graduation";
import { DEPARTMENTS, addDomainSchema, changeRoleSchema, createGrantSchema, signupModeSchema } from "@/lib/admin/schemas";
import { addAllowedDomain, removeAllowedDomain, setDomainEnabled, setSignupMode } from "@/lib/admin/settings";
import { changeUserRole, createGrant, deleteGrant } from "@/lib/admin/users";
import { decideAppeal, deleteDraft, saveDraft, startAppeal, startReview, submitAppeal, withdrawAppeal } from "@/lib/appeals/actions";
import { createTimelineEvent, deleteTimelineEvent, saveQuestion, updateTimelineEvent } from "@/lib/appeals/admin";
import { decideSchema, questionSchema, saveDraftSchema, timelineSchema } from "@/lib/appeals/schemas";
import { addAlias, createCourse, deleteCourse, importCatalogCsv, removeAlias, setCourseArchived, setCourseDepartment, updateCourse } from "@/lib/catalog/admin";
import { REQUIREMENT_KINDS, aliasSchema, courseInputSchema } from "@/lib/catalog/schemas";
import { adminCancelDeletion, adminDeleteUser, cancelDeletion, confirmDeletion, recordGuardianRequest, requestDeletion } from "@/lib/deletion/actions";
import { ruleSchema } from "@/lib/eligibility/schema";
import { saveGuidance } from "@/lib/guidance/actions";
import { guidanceSchema } from "@/lib/guidance";
import { markAllRead, markRead, removePushSubscription, savePreferences } from "@/lib/notify/actions";
import { KINDS } from "@/lib/notify/policy";
import { acceptPolicies, chooseGrade, finishOnboarding, saveCurrentBackground, saveIncomingBackground, saveMajor, setStep } from "@/lib/onboarding/actions";
import { currentBackgroundSchema, gradePickSchema, incomingBackgroundSchema, majorSchema } from "@/lib/onboarding/schemas";
import { addComment, approvePlan, reopenPlan, requestPlanChanges, submitPlan, withdrawPlan } from "@/lib/plan-review/actions";
import { addEntries, addEntry, clonePlan, createPlan, deletePlan, moveEntry, removeEntry, renamePlan, setPrimaryPlan, updateEntry } from "@/lib/plans/actions";
import { LETTER_GRADES, addEntriesSchema, addEntrySchema, moveEntrySchema, planName, updateEntrySchema } from "@/lib/plans/schemas";
import { savePriorMath } from "@/lib/profile/prior";
import { saveAnswers, savePlanPrefs, saveWorkload, setWanted } from "@/lib/recommend/actions";
import { aboutSchema, planPrefsSchema, workloadSchema } from "@/lib/recommend/prefs";
import { createEdge, deleteEdge, saveCourseRules, updateEdge } from "@/lib/rules/actions";
import { bulkAddCourses, confirmImport } from "@/lib/transcript/actions";
import { importSchema } from "@/lib/transcript/schemas";
import { approveImportRequest, dismissImportRequest } from "@/lib/transcript/requests";
import { ADMINS, APPEAL_DECIDERS, EVERYONE, PLAN_REVIEWERS, RULE_EDITORS, STUDENTS, id, slug, write, type Tool } from "./define";

const planId = z.object({ planId: id });
const appealId = z.object({ appealId: id });
const day = z.string().max(40).describe("A date, for example 2027-02-01.");
const eighthMath = z.enum(["ALGEBRA_I", "PRE_ALGEBRA", "GEOMETRY", "UNSURE"]);
const edge = z.object({
  fromId: id.describe("Course id of the earlier class."),
  toId: id.describe("Course id of the class it leads to."),
  track: z.enum(["MATH", "SCIENCE", "COMPUTER_SCIENCE", "WORLD_LANGUAGE", "ENGLISH", "SOCIAL_STUDIES"]),
  kind: z.enum(["STANDARD", "ADVANCE"]),
  appealable: z.boolean(),
  note: z.string().trim().max(300).nullable().optional(),
});
const timeline = z.object({ ...timelineSchema.shape, opensAt: day, closesAt: day.nullable().optional() });
const credits = z.number().min(0).max(200).multipleOf(0.5);

const plans: Tool[] = [
  write({ name: "create_plan", title: "Create a plan", description: "Create a new four-year plan for yourself. Without a name it becomes Plan A, Plan B and so on. The first plan is the primary one, shown on the Board.", roles: EVERYONE, input: z.object({ name: planName.optional() }), run: (a) => createPlan(a.name) }),
  write({ name: "rename_plan", title: "Rename a plan", description: "Rename one of your own plans.", roles: EVERYONE, input: z.object({ planId: id, name: planName }), run: (a) => renamePlan(a.planId, a.name) }),
  write({ name: "clone_plan", title: "Copy a plan", description: "Copy one of your own plans with all of its classes. The copy is a draft.", roles: EVERYONE, input: planId, run: (a) => clonePlan(a.planId) }),
  write({ name: "delete_plan", title: "Delete a plan", description: "Delete one of your own plans and every class on it. This cannot be undone. A plan waiting for review must be withdrawn first.", roles: EVERYONE, destructive: true, input: planId, run: (a) => deletePlan(a.planId) }),
  write({ name: "set_primary_plan", title: "Choose the Board plan", description: "Make one of your own plans the primary plan, the one the Board and eligibility checks use.", roles: EVERYONE, input: planId, run: (a) => setPrimaryPlan(a.planId) }),
  write({ name: "add_plan_entry", title: "Add a class to a plan", description: "Add one class to one of your own plans in grade 9, 10, 11 or 12. Use list_courses to find the course id. Requirement problems come back as warnings from get_plan and never block the add.", roles: EVERYONE, input: addEntrySchema, run: (a) => addEntry(a) }),
  write({ name: "add_plan_entries", title: "Add several classes to one year", description: "Add up to 12 classes to one grade of your own plan. All of them are added or none are.", roles: EVERYONE, input: addEntriesSchema, run: (a) => addEntries(a) }),
  write({ name: "move_plan_entry", title: "Move a class to another year", description: "Move a class on your own plan to a different grade.", roles: EVERYONE, input: moveEntrySchema, run: (a) => moveEntry(a) }),
  write({ name: "remove_plan_entry", title: "Remove a class from a plan", description: "Take a class off your own plan.", roles: EVERYONE, destructive: true, input: z.object({ entryId: id }), run: (a) => removeEntry(a.entryId) }),
  write({ name: "update_plan_entry", title: "Update a class on a plan", description: "Set the status (planned, in progress, completed), the letter grade (completed classes only), the credits, or the special case of a class on your own plan.", roles: EVERYONE, input: updateEntrySchema, run: (a) => updateEntry(a) }),
  write({ name: "import_courses", title: "Import classes from a transcript", description: "Add classes a transcript lists to your own plan, with grades and credits. Titles you matched by hand go in suggestions and titles not in the catalog go in missing: both are sent to a counselor.", roles: STUDENTS, input: importSchema, run: (a) => confirmImport(a) }),
  write({ name: "bulk_add_courses", title: "Add many classes by hand", description: "Add many classes to your own plan at once, each with its grade level, status and grade. Same shape as import_courses, recorded as typed in by hand.", roles: STUDENTS, input: importSchema, run: (a) => bulkAddCourses(a) }),
];

const planReview: Tool[] = [
  write({ name: "submit_plan", title: "Send a plan for review", description: "Send one of your own plans to the counselors. It becomes read-only until it is decided or withdrawn. Counselors are notified.", roles: EVERYONE, input: planId, run: (a) => submitPlan(a.planId) }),
  write({ name: "withdraw_plan", title: "Withdraw a plan from review", description: "Take back a plan you sent for review, before it is decided.", roles: EVERYONE, input: planId, run: (a) => withdrawPlan(a.planId) }),
  write({ name: "reopen_plan", title: "Reopen an approved plan", description: "Reopen one of your own approved plans so it can be changed. The approval is cleared.", roles: EVERYONE, input: planId, run: (a) => reopenPlan(a.planId) }),
  write({ name: "approve_plan", title: "Approve a student's plan", description: "Approve a plan that is waiting for review. The student is notified. A note is optional.", roles: PLAN_REVIEWERS, input: z.object({ planId: id, note: z.string().trim().max(2000).optional() }), run: (a) => approvePlan(a.planId, a.note) }),
  write({ name: "request_plan_changes", title: "Ask for changes to a plan", description: "Send a plan back to the student with a note saying what to change. The student is notified.", roles: PLAN_REVIEWERS, input: z.object({ planId: id, note: z.string().trim().min(1).max(2000) }), run: (a) => requestPlanChanges(a.planId, a.note) }),
  write({ name: "add_plan_comment", title: "Comment on a plan", description: "Add a comment to a plan, or to one class on it with entryId. Students comment on their own plans, counselors and admins on any. The other side is notified.", roles: EVERYONE, input: z.object({ planId: id, entryId: id.nullable().optional(), body: z.string().trim().min(1).max(2000) }), run: (a) => addComment(a) }),
];

const preferences: Tool[] = [
  write({ name: "save_plan_preferences", title: "Save suggestion preferences", description: "Save your free time per grade, how hard to push per subject, and the electives you want. These drive the class suggestions on the Board.", roles: STUDENTS, input: planPrefsSchema, run: (a) => savePlanPrefs(a) }),
  write({ name: "save_board_answers", title: "Save interests and preferences together", description: "Save your interests (interest tag slugs from list_interests) and your suggestion preferences in one step. Add about to also change the answers from onboarding: intended major, 8th grade math, the grades you reported and the language you studied. about is saved whole, so a field left out is cleared.", roles: STUDENTS, input: z.object({ prefs: planPrefsSchema, interests: z.array(slug).max(40), about: aboutSchema.optional() }), run: (a) => saveAnswers(a) }),
  write({ name: "set_wanted_course", title: "Mark a class as wanted", description: "Add a class to, or remove it from, the list of electives you want to take.", roles: STUDENTS, input: z.object({ slug, wanted: z.boolean() }), run: (a) => setWanted(a) }),
  write({ name: "save_prior_math", title: "Save 8th grade math", description: "Record the math class you took in 8th grade and, if you want, the grade. Some math requirements depend on it.", roles: STUDENTS, input: z.object({ eighthMath, eighthMathGrade: z.enum(LETTER_GRADES).nullable().optional() }), run: (a) => savePriorMath(a) }),
];

const appeals: Tool[] = [
  write({ name: "start_placement_review", title: "Start a placement review request", description: "Open a draft request to be placed in a class you do not meet the requirements for. Returns the existing one if a request for that class is already open.", roles: STUDENTS, input: z.object({ courseSlug: slug }), run: (a) => startAppeal(a.courseSlug) }),
  write({ name: "save_placement_review_draft", title: "Save answers on a draft request", description: "Save your answers on a draft placement review request. Get the questions from get_placement_review. This replaces the answers saved before.", roles: STUDENTS, input: saveDraftSchema, run: (a) => saveDraft(a) }),
  write({ name: "submit_placement_review", title: "Send a placement review request", description: "Send a draft request to the department supervisor. Only works while requests are open and every required question is answered. It cannot be edited afterwards.", roles: STUDENTS, input: appealId, run: (a) => submitAppeal(a.appealId) }),
  write({ name: "withdraw_placement_review", title: "Withdraw a placement review request", description: "Withdraw a request you sent. It stays on record as withdrawn.", roles: STUDENTS, input: appealId, run: (a) => withdrawAppeal(a.appealId) }),
  write({ name: "delete_placement_review_draft", title: "Delete a draft request", description: "Delete a placement review request that was never sent.", roles: STUDENTS, destructive: true, input: appealId, run: (a) => deleteDraft(a.appealId) }),
  write({ name: "start_reviewing_placement_request", title: "Mark a request as under review", description: "Mark a submitted placement review request as being reviewed. Supervisors can do this in their own departments only. The student is notified.", roles: APPEAL_DECIDERS, input: appealId, run: (a) => startReview(a.appealId) }),
  write({ name: "decide_placement_request", title: "Approve or deny a placement request", description: "Decide a placement review request, with a note the student will read. Supervisors decide in their own departments only. The decision is final and the student is notified.", roles: APPEAL_DECIDERS, destructive: true, input: decideSchema, run: (a) => decideAppeal(a) }),
];

const account: Tool[] = [
  write({ name: "mark_notification_read", title: "Mark a notification read", description: "Mark one of your own notifications as read.", roles: EVERYONE, input: z.object({ notificationId: id }), run: async (a) => { await markRead(a.notificationId); return { ok: true }; } }),
  write({ name: "mark_all_notifications_read", title: "Mark all notifications read", description: "Mark every one of your own notifications as read.", roles: EVERYONE, run: async () => { await markAllRead(); return { ok: true }; } }),
  write({ name: "save_notification_preferences", title: "Save notification preferences", description: "Choose email and push per kind of notification. In-app stays on, and account safety emails cannot be turned off.", roles: EVERYONE, input: z.object({ preferences: z.array(z.object({ kind: z.enum(KINDS), inApp: z.boolean(), email: z.boolean(), push: z.boolean() })).max(KINDS.length) }), run: (a) => savePreferences(a.preferences) }),
  write({ name: "remove_push_device", title: "Stop push on a device", description: "Remove one of your own push subscriptions by its endpoint URL.", roles: EVERYONE, input: z.object({ endpoint: z.string().url().max(600) }), run: (a) => removePushSubscription(a.endpoint) }),
  write({ name: "remove_linked_email", title: "Unlink an email", description: "Unlink a second email from your account. Its Google sign-in is removed and every browser session of yours is signed out.", roles: EVERYONE, destructive: true, input: z.object({ linkedEmailId: id }), run: async (a) => { await removeLinkedEmail(a.linkedEmailId); return { ok: true }; } }),
  write({ name: "save_security_settings", title: "Save sign-out settings", description: "Set whether your account signs out when you leave the tab, and the inactivity timeout in minutes. get_settings lists the allowed timeouts.", roles: EVERYONE, input: z.object({ signOutOnLeave: z.boolean(), sessionTimeoutMinutes: z.number().int() }), run: (a) => saveSecuritySettings(a) }),
  write({ name: "request_account_deletion", title: "Ask to delete your account", description: "Start deleting your own account and all of its data. A confirmation link is emailed to you, and nothing is deleted until it is confirmed.", roles: EVERYONE, destructive: true, run: () => requestDeletion() }),
  write({ name: "confirm_account_deletion", title: "Confirm deleting your account", description: "Confirm a deletion with the token from the emailed link. The account is deleted 14 days later, and you can cancel until then.", roles: EVERYONE, destructive: true, input: z.object({ token: z.string().min(20).max(600) }), run: (a) => confirmDeletion(a.token) }),
  write({ name: "cancel_account_deletion", title: "Cancel deleting your account", description: "Cancel your own open deletion request.", roles: EVERYONE, run: () => cancelDeletion() }),
];

const onboarding: Tool[] = [
  write({ name: "choose_grade", title: "Onboarding: choose your grade", description: "Pick your current grade, 8 to 12. The 13 or older question can only be answered in the browser, so this fails for an account that has not answered it.", roles: STUDENTS, input: gradePickSchema, run: (a) => chooseGrade(a) }),
  write({ name: "accept_policies", title: "Onboarding: accept the policies", description: "Accept the current privacy policy and terms for your own account. Read them with get_policies first.", roles: STUDENTS, run: () => acceptPolicies() }),
  write({ name: "set_onboarding_step", title: "Onboarding: move to a step", description: "Record which onboarding step you are on, 0 to 7.", roles: STUDENTS, input: z.object({ step: z.number().int().min(0).max(7) }), run: (a) => setStep(a.step) }),
  write({ name: "save_current_student_background", title: "Onboarding: background for grades 9 to 12", description: "Save 8th grade math and world language background for a current student.", roles: STUDENTS, input: currentBackgroundSchema, run: (a) => saveCurrentBackground(a) }),
  write({ name: "save_incoming_student_background", title: "Onboarding: background for 8th graders", description: "Save an incoming 8th grader's interests and self-reported grades. honest must be true: the answers only shape suggestions and never change real placement.", roles: STUDENTS, input: incomingBackgroundSchema, run: (a) => saveIncomingBackground(a) }),
  write({ name: "save_intended_major", title: "Save an intended major", description: "Save what you might study after high school. It is optional and only adds college guidance to the Board.", roles: STUDENTS, input: majorSchema, run: (a) => saveMajor(a) }),
  write({ name: "finish_onboarding", title: "Onboarding: finish", description: "Finish onboarding and create your first plan.", roles: STUDENTS, run: () => finishOnboarding() }),
];

const catalog: Tool[] = [
  write({ name: "create_course", title: "Add a course to the catalog", description: "Create a catalog course. Every field must come from the Program of Studies.", roles: PLAN_REVIEWERS, input: courseInputSchema, run: (a) => createCourse(a) }),
  write({ name: "update_course", title: "Edit a catalog course", description: "Replace every field of a catalog course. Read it with get_course first and send the whole course back.", roles: PLAN_REVIEWERS, input: z.object({ id, course: courseInputSchema }), run: (a) => updateCourse(a.id, a.course) }),
  write({ name: "set_course_archived", title: "Archive or restore a course", description: "Archive a course so it can no longer be planned, or restore it. Plans that already have it keep it.", roles: PLAN_REVIEWERS, input: z.object({ id, archived: z.boolean() }), run: (a) => setCourseArchived(a.id, a.archived) }),
  write({ name: "set_course_department", title: "Move a course to another department", description: "Change the department a course belongs to.", roles: PLAN_REVIEWERS, input: z.object({ id, department: z.enum(DEPARTMENTS) }), run: (a) => setCourseDepartment(a.id, a.department) }),
  write({ name: "delete_course", title: "Delete a course", description: "Delete a catalog course for good. Refused when plans or requests still use it: archive it instead.", roles: PLAN_REVIEWERS, destructive: true, input: z.object({ id }), run: (a) => deleteCourse(a.id) }),
  write({ name: "add_course_alias", title: "Add a transcript alias", description: "Add another title a transcript may print for a course, so imports match it.", roles: PLAN_REVIEWERS, input: aliasSchema, run: (a) => addAlias(a) }),
  write({ name: "remove_course_alias", title: "Remove a transcript alias", description: "Remove a transcript alias from a course.", roles: PLAN_REVIEWERS, input: z.object({ aliasId: id }), run: (a) => removeAlias(a.aliasId) }),
  write({ name: "import_catalog_csv", title: "Import the catalog from CSV", description: "Create and update courses from CSV text in the format export_catalog_csv returns. All or nothing: one bad row means nothing is written. 2 MB at most.", roles: PLAN_REVIEWERS, destructive: true, input: z.object({ csv: z.string().min(1).max(2_000_000) }), run: (a) => importCatalogCsv(a.csv) }),
  write({ name: "approve_import_request", title: "Approve a transcript title", description: "Approve a title a student's transcript printed, matching it to a course (courseId) so later imports recognize it.", roles: PLAN_REVIEWERS, input: z.object({ requestId: id, courseId: id.optional() }), run: (a) => approveImportRequest(a.requestId, a.courseId) }),
  write({ name: "dismiss_import_request", title: "Dismiss a transcript title", description: "Dismiss a transcript title a student sent in, without matching it.", roles: PLAN_REVIEWERS, input: z.object({ requestId: id }), run: (a) => dismissImportRequest(a.requestId) }),
];

const rules: Tool[] = [
  write({ name: "save_course_rules", title: "Set a course's requirements", description: "Save the requirement rule tree for a course, or null to clear it. Every rule must be traceable to the Program of Studies: use a manual leaf for anything a person decides. Supervisors edit their own departments only. keepEarlierThrough is the last graduating class that keeps the rule being replaced.", roles: RULE_EDITORS, input: z.object({ courseId: id, rules: ruleSchema.nullable(), keepEarlierThrough: z.number().int().min(2020).max(2100).nullable().optional() }), run: (a) => saveCourseRules(a) }),
  write({ name: "create_course_edge", title: "Add a pathway link", description: "Link one course to the next on a pathway map. Supervisors edit their own departments only.", roles: RULE_EDITORS, input: edge, run: (a) => createEdge(a) }),
  write({ name: "update_course_edge", title: "Edit a pathway link", description: "Replace a pathway link's fields.", roles: RULE_EDITORS, input: z.object({ edgeId: id, edge }), run: (a) => updateEdge(a.edgeId, a.edge) }),
  write({ name: "delete_course_edge", title: "Remove a pathway link", description: "Remove a link from a pathway map.", roles: RULE_EDITORS, destructive: true, input: z.object({ edgeId: id }), run: (a) => deleteEdge(a.edgeId) }),
  write({ name: "save_placement_question", title: "Add or edit a placement review question", description: "Create a question students answer in a placement review request (leave questionId out), or edit one. A null department means every department, which only admins may edit.", roles: RULE_EDITORS, input: z.object({ questionId: id.nullable().optional(), question: questionSchema }), run: (a) => saveQuestion(a.questionId ?? null, a.question) }),
];

const admin: Tool[] = [
  write({ name: "create_timeline_event", title: "Add a date to the timeline", description: "Add a deadline or window, such as the placement review window. The school year looks like 2027-28.", roles: ADMINS, input: timeline, run: (a) => createTimelineEvent(a) }),
  write({ name: "update_timeline_event", title: "Change a timeline date", description: "Change a timeline event in place. Do this instead of deleting and adding again, which would send its reminders twice.", roles: ADMINS, input: z.object({ eventId: id, event: timeline }), run: (a) => updateTimelineEvent(a.eventId, a.event) }),
  write({ name: "delete_timeline_event", title: "Delete a timeline date", description: "Delete a timeline event.", roles: ADMINS, destructive: true, input: z.object({ eventId: id }), run: (a) => deleteTimelineEvent(a.eventId) }),
  write({ name: "change_user_role", title: "Change someone's role", description: "Change an existing account's role. Staff roles need a pascack.org address, departments apply to supervisors only, and the last admin cannot be demoted.", roles: ADMINS, destructive: true, input: changeRoleSchema, run: (a) => changeUserRole(a) }),
  write({ name: "create_role_grant", title: "Grant a role by email", description: "Grant a role to an email address. It applies when that person next signs in. Staff roles need a pascack.org address.", roles: ADMINS, input: createGrantSchema, run: (a) => createGrant(a) }),
  write({ name: "delete_role_grant", title: "Remove a role grant", description: "Remove a role grant.", roles: ADMINS, input: z.object({ grantId: id }), run: (a) => deleteGrant(a.grantId) }),
  write({ name: "set_signup_mode", title: "Set who can sign up", description: "Choose the signup mode: allowed domains only, open to any verified Google account, or invite only.", roles: ADMINS, input: z.object({ mode: signupModeSchema }), run: (a) => setSignupMode(a.mode) }),
  write({ name: "add_allowed_domain", title: "Allow an email domain", description: "Allow sign-ups from an email domain, as current students or incoming 8th graders. Never guess a domain: use one a person confirmed.", roles: ADMINS, input: addDomainSchema, run: (a) => addAllowedDomain(a) }),
  write({ name: "set_domain_enabled", title: "Turn an allowed domain on or off", description: "Enable or disable an allowed email domain.", roles: ADMINS, input: z.object({ domainId: id, enabled: z.boolean() }), run: (a) => setDomainEnabled(a.domainId, a.enabled) }),
  write({ name: "remove_allowed_domain", title: "Remove an allowed domain", description: "Remove an allowed email domain.", roles: ADMINS, input: z.object({ domainId: id }), run: (a) => removeAllowedDomain(a.domainId) }),
  write({ name: "update_graduation_requirements", title: "Change graduation requirements", description: "Set the credits needed per requirement and the yearly minimums. Send every requirement kind. Applies to every plan at once.", roles: ADMINS, input: z.object({ rules: z.array(z.object({ kind: z.enum(REQUIREMENT_KINDS), requiredCredits: credits })).length(REQUIREMENT_KINDS.length), settings: z.object({ totalRequired: credits, minPerYear: credits, minFinalYear: credits, maxPeriodsPerYear: z.number().int().min(1).max(12) }) }), run: (a) => updateGraduationConfig(a) }),
  write({ name: "save_major_guidance", title: "Edit college guidance by major", description: "Replace the years of each subject suggested for college admission, overall and per major.", roles: ADMINS, input: guidanceSchema, run: (a) => saveGuidance(a) }),
  write({ name: "save_workload_estimate", title: "Edit the workload estimate", description: "Set how heavy each course level is, per-class overrides, and the yearly budgets behind the suggestions.", roles: ADMINS, input: workloadSchema, run: (a) => saveWorkload(a) }),
  write({ name: "record_guardian_deletion_request", title: "Record a guardian's deletion request", description: "Record that a parent or guardian asked to delete a student's account, by the account's email. Only after a person has checked who is asking. The account is deleted 14 days later and the student is told.", roles: ADMINS, destructive: true, input: z.object({ email: z.string().trim().max(254) }), run: (a) => recordGuardianRequest(a.email) }),
  write({ name: "cancel_deletion_request", title: "Cancel someone's deletion request", description: "Cancel any open account deletion request.", roles: ADMINS, input: z.object({ requestId: id }), run: (a) => adminCancelDeletion(a.requestId) }),
  write({ name: "delete_user_now", title: "Delete an account now", description: "Erase an account and all of its data at once, with no grace period. confirmEmail must be the account's exact email. This cannot be undone. You cannot delete your own account this way.", roles: ADMINS, destructive: true, input: z.object({ userId: id, confirmEmail: z.string().trim().max(254) }), run: (a) => adminDeleteUser(a) }),
];

export const WRITE_TOOLS: Tool[] = [...plans, ...planReview, ...preferences, ...appeals, ...account, ...onboarding, ...catalog, ...rules, ...admin];
