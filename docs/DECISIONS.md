# Decisions

Settled choices and deviations from the original spec. Add a dated entry when you make a new one. Do not re-litigate without the owner.

## 2026-12-09 (themes)

- **The app is no longer dark only.** The owner asked for themes. Dark stays the default and is unchanged. Settings, General, Appearance offers 13 themes plus "Match device" (which follows the device between Light and Dark). This replaces "Dark theme only" in AGENTS.md and spec 12.
- **The choice is kept in the browser, not on the account.** localStorage key `pcp:theme`. No schema change, no server action, nothing new in the export or the privacy policy's stored data. Each device has its own theme. A script at the top of the body sets `data-theme` on `<html>` before the first paint, so there is no flash. The CSP already allows inline scripts.
- **A theme swaps color tokens only.** Subject fills outside Dark are derived (`color-mix` of the page color and the subject ink), so a theme chooses 29 colors, not 39. Catppuccin, Nord, Gruvbox, Tokyo Night, Rose Pine, Dracula and Solarized use their published palettes, with a few colors darkened or lightened where the published one failed 4.5:1 on the page (for example Latte peach, Nord red). The contrast test in `src/lib/theme/theme.test.ts` is the gate for any new theme.
- **Other themes use their own accent**, so "blue only on clickable things" reads as "the accent only on clickable things" there.
- **Printing is still black on white** in every theme.

## 2026-12-09 (answers after onboarding, swapping classes, world language test)

- **Onboarding answers are changed from the Board, in the questions sheet.** No new page and no nav item. "My answers" sits beside "See suggestions" and opens the same sheet, which now also holds the intended major, 8th grade math and its grade, the English, history and science grades, and the language studied. One action saves it all: `saveAnswers` takes an optional `about` (`aboutSchema` in `src/lib/recommend/prefs.ts`). `about` is saved whole, so a field left out is cleared. Grades are sealed with the student's vault. An 8th grader's new grade gets a snapshot expiry when none is set, the same as `savePriorMath`.
- **English, history and science grades show only while 9th grade is ahead.** They only feed the 9th grade higher level option. Math and language stay for everyone.
- **A strong reported grade offers Honors as a swap, never as the pre-filled class.** The starter draft still fills 9th grade with the usual start. When that class is still planned and the reported grade is A- or better, the higher level the starter plan already computes (`stretch`) appears on the class sheet and in the suggestions panel with a Swap button (`Suggestion.replaces`). It is never marked, so "Fill this year" ignores it. The A- line is the existing suggestion heuristic, not an eligibility rule. The school decides placement.
- **Any planned class can be swapped.** "Swap for another class" on the class sheet opens the class list for that subject and year. The swap is add then remove with the existing actions, so a failure half way leaves both classes, never neither. A class with comments has no Swap button, since removing it detaches the comments. Hand-set credits and a special case on the old class are not carried over.
- **Onboarding shows the other grades in the open.** They were folded under "Add your other grades (optional)" and easy to miss.
- **World language is listed as a placement test, on the owner's word.** Same footing as English and history on 2026-12-08: the PDF only describes the recommendation to continue and the Honors self-nomination (p. 46), so the tab says a test exists and nothing about format, dates or scores. This replaces "World language stays no test" below.

## 2026-12-08 (English and history placement tests)

- **English and history are listed as placement tests, on the owner's word.** The Placement tests tab said "no test" for both. The owner, a student in the district, says incoming 9th graders sit a test in each. The PDF does not describe either one: it only says departments use their own assessments "in certain instances" (p. 11) and that Honors is by recommendation (p. 15, p. 23). So the tab says a test exists, keeps the recommendation line, and says nothing about format, dates or scores. World language stays "no test" (p. 46). Still information only: no result is stored and nothing is checked against one.

## 2026-12-03 (owner's list: 8th grade Geometry, computer science grades, special cases, placement tests)

- **Catalog data changes ship as migrations, not seed edits.** Courses are create-only in the seed and rules are seeded once, so a change to `courses.json` or `rules.json` never reaches a database that already has the row. Each data migration updates only rows that still hold the seeded value, so staff edits survive. The seed files are updated too, for new installs.
- **Computer science grade levels come from the owner, not the PDF.** Honors Computer Science is open to grades 9 to 12 (9th by placement), AP Computer Science A to 10 to 12, Advanced Topics to 11 and 12. The PDF prints each one a year later (p. 35 to 36). This is the one place the catalog is wider than the PDF, and the pathway map says so. The 9th grade placement names no test or cutoff, so it is a `manual` leaf.
- **Geometry is a third 8th grade math answer** (`EighthMath.GEOMETRY`), for students who took Algebra I in 7th grade. The PDF only charts the Algebra I and Pre-Algebra starts, so the engine never guesses: an unmet requirement on high school Algebra I or Geometry becomes a note for the math supervisor, never a lock, and "8th grade Algebra I with a grade" goes to a person because that grade is not on file. The Geometry pathway map is the Algebra I chart moved up one year and says that it is not the school's chart. The starter plan picks Algebra II with Trigonometry.
- **A class can be marked as a special case** (`PlanEntry.specialCase`: `SUMMER`, `OUTSIDE`, `OTHER`), set by the student in the class sheet and never verified. A summer or outside class takes no period and does not count toward the year's 30 credit minimum. Any special case quiets "not offered in this grade". A summer class counts as after the school year it follows: classes from that year can be its prerequisites, and it counts before the next grade. Prerequisites are still checked honestly. Chosen over staff-granted exceptions because warnings never block a student, and a placement review already covers "the school said yes".
- **Requirement changes keep one course row.** `Course.priorRules` holds the rule before the last change and `priorRulesThroughGradYear` the last graduating class still on it (`src/lib/eligibility/versions.ts`). Staff set it in the rule builder. A second edit moves the cutoff but never replaces the original earlier rule with an in-between one. A student with no graduation year gets the current rule. Only prerequisite rules are versioned, not grades offered or credits.
- **Grades needed to stay or move up are read from data that already cites the PDF.** The class page shows the grade each next class asks for (`gradeNeeded`, from that class's own rule) and the department's stay and move-up rules for the class's level (`about` and `levels` on the pathway map rules). The one added sentence, an A plus a placement exam to move from Enhanced math to Honors or AP, restates the Honors Algebra II, AP Pre-Calculus and AP Calculus AB prerequisites (p. 30 to 32).
- **Placement tests for incoming 9th graders are information, not inputs.** The PDF names the tests (math p. 37, science p. 39) but no dates or passing scores, so the app stores no result and checks nothing against one. The Board has a Placement tests tab for incoming students and admins, and staff post dates with the new `PLACEMENT_TEST` timeline kind, which the daily reminder already covers.
- **The 8th grade background form asks for less up front.** Math class, math grade, language and interests stay visible. Science, English and history grades are optional and folded, since they only tune suggestions.
- **An MCP server for AI agents, built 2026-12-07** (`POST /api/mcp`, `docs/mcp.md`). It replaces the earlier decision to decline an admin MCP server, which the owner asked for again, this time for every action on the site. The earlier objection was that an agent with admin reach would sit outside `RoleGrant`. It does not: a token belongs to one account and the agent acts as that person, with their role read from the database on every call, through the same server actions as the website (`runAsAgent` in `src/lib/auth/agent-context.ts`). There is no agent role. Tokens are hashed, expire, are read only or read and write, and are removed in Settings. An admin setting (`agentAccess`: off, admins, staff, everyone) gates the whole channel and defaults to admins only. Audit rows carry `via`. Token management, the access setting, sign-in, the age question and browser push stay with a person and are not tools. A test fails when a new server action is neither a tool nor on that list. No SDK dependency: the protocol is four methods of JSON-RPC, handled in `src/lib/mcp/protocol.ts`. No OAuth, so only clients that can send a bearer header connect. The route reads no cookie and sends no CORS headers, so it needs no origin check. Open for the owner: the privacy policy does not yet say that a person can hand their own data to an AI agent they choose. Add that before setting access to everyone.

## 2026-11-23 (page state, sign-out, dependency security)

- **Nothing above `{children}` is keyed by the route.** Next keeps up to 3 recent routes mounted but hidden (Activity) so Back restores search text and open folds. A key per pathname remounted every page. The entrance fade still replays because a CSS animation restarts when a hidden route is shown.
- **Sign-out loads a fresh document.** Because hidden pages stay in the tab and computers at school are shared, `endSession()` signs out without redirecting and the client calls `location.replace("/")`. A failed request tells the user they are still signed in and offers a retry. When a session ends any other way (expiry, admin deletion), the sign-in page reloads itself once if the tab started on a signed-in page (`FreshDocument`).
- **Next 16.4.6** (from 16.4.3) for seven advisories, among them cache poisoning of fallback shells under Cache Components and an SVG bypass in `/_next/image`. `eslint-config-next` matches.
- **`effect` is overridden to 3.22.4** in `package.json` and in the Dockerfile's migrator stage. Prisma 7.10.1 pins 3.20.0 (GHSA-7589-6fvf-x4pw, ReDoS). Prisma's config loader does not use the affected API and only reads our own file, but the override clears the audit. Drop it when Prisma ships a newer pin.
- **Browser tests import `test` and `expect` from `e2e/fixtures.ts`.** Next fires `load` before `hydrateRoot`, so a click right after `goto` could be lost. `HydrationMark` sets `html[data-hydrated]` and the fixture's `goto`, `reload` and `waitForURL` wait for it. Synthetic slugs and emails include the worker index.
- **Local `AUTH_URL` is `http://localhost:3100`.** It said 3000 (Dokploy on this machine), so signing out in development landed on Dokploy's login page.

## 2026-11-18 (special cases and course length)

- The Board's Special cases tab documents scheduling options with details outside the 2026-2027 Program of Studies. Existing catalog entries are linked where available. The tab is available before a student starts a plan.
- Counselor contact uses the owner-confirmed P assignment to Marin Donnelly at Pascack Hills. Both school directories are available in the tab for other students. The contact link does not control staff access or plan review.
- Teacher Assistant Program uses its existing catalog record and stores the student's length as 2.5 or 5 credits on the plan entry. The choices come from page 56 of the Program of Studies.

## 2026-11-10 (Pathways redo)

- **The owner found the pathway graph too complex for an average student.** What it should teach is how the school's levels work: the usual next class, and moving up or down a level between years. Supersedes the Phase 4 React Flow graph.
- **Pathways draws the school's own "Typical Paths" charts** (math and computer science p. 36, science p. 45): years left to right, levels stacked with the highest on top, a solid arrow for the usual next class and dashed arrows for moving up or down. English, social studies and world language have no chart, so their maps follow the course order and the written level rules (p. 15 to 18, p. 23, p. 46 to 48). Moving down there is drawn because each department says what it takes to stay in Honors. Each map lists its level rules with printed page numbers.
- **The maps are hand written in `src/lib/pathways/maps.ts`, not derived from `CourseEdge` rows.** The edges cannot say which 8th grade start a step belongs to (Geometry Enhanced leads to Algebra I Enhanced only for Pre-Algebra students), and they hold no moves down. Edges still feed "Usually comes after" and "Leads to" on class pages and the staff edge editor, so an edge edit does not change the map. Tests check every map class exists in the seed catalog; archived classes drop out at render.
- **No eligibility states on the map.** A student sees "Done", "Taking now" or "In your plan" on classes from their Board, nothing else. Whether they qualify lives on each class page, one click away.
- **React Flow and dagre removed.** The map is positioned on a fixed grid by a pure layout function and drawn as one SVG behind link tiles, server rendered except a small hover and focus highlight. Phones get a narrower layout without lane labels that scrolls sideways.

## 2026-11-09 (frontend redesign: the Board)

- **The owner found the ledger look and the 8 to 18 item nav confusing and not to their taste.** Chosen in a mockup round: neutral charcoal like BetterCanvas dark mode, dev-tool layouts (Vercel, Supabase, Railway, Render, memeity), the contd buttons, and the plan as a subject-by-grade Board. Supersedes the 2026-11-02 identity pass.
- **Figtree replaces IBM Plex Sans and Plex Mono**, self-hosted from `@fontsource/figtree` (`src/app/fonts.ts`). No mono font anywhere; `.num` is tabular figures. Tailwind `text-sm`/`text-xs` are pinned to 14px/12px.
- **Surfaces are neutral**: `#161616`, Fill `#202020`, Fill 2 `#2a2a2a`. No warm lean. Blue `#2f6fe4` stands in for Pascack Hills blue, with a white label; `#7aa5ff` for blue text.
- **No hairline separators, gradients or glows.** Space and soft fills separate things. Exceptions: tree guide lines and the printed Board. `StarBorder` no longer draws a glint (it only wraps its child).
- **Primary button is the contd sticker**: `0 4px 0` lip, hover lifts 2px and tilts -1deg, press sinks. This lifts the old "no rotation" rule. Secondary buttons have no lip.
- **Subject colors** (one fill and one ink per Board row) mark classes only.
- **One plan per student in the UI.** The Board shows the primary plan, otherwise the most recently changed one (`boardPlanId`). Rename, clone, delete and the plans list are gone from the UI. The database keeps multi-plan support. Staff queues, counts and course demand count primary plans only.
- **Navigation:** students Board and Classes; counselors and supervisors Classes, Students and Admin (tabs by role); admins all four. Settings, Help and Import transcript live in a menu under the user's name. Old URLs (`/dashboard`, `/plans`, `/plans/[id]`, `/pathways`, `/notifications`, `/counselor`, `/review`) redirect; `/dashboard` stays the role-aware entry point.
- **Empty spots** come only from the graduation summary (`src/lib/board`): missing credits in one-class spots, placed from the current grade on, extras in 12th. No new graduation rules.
- **Notifications** show as dismissable notes on the Board (students) and under Needs a look (staff). The bell and the notifications page are gone.
- **The class page answers "Can you take this?" first** (`canTakeAnswer`), with Add to my board and Ask for a placement review as actions.

## 2026-11-02 (identity pass)

- **The base read as a generic dark dashboard** (Geist, `#0a0a0a`, Vercel-style hairlines, grid backdrop, two-tone hero). The owner chose a new identity over layout-only fixes.
- **IBM Plex Sans and IBM Plex Mono replace Geist.** Loaded with `next/font/local` from the `@fontsource/ibm-plex-sans` and `@fontsource/ibm-plex-mono` packages (`src/app/fonts.ts`), so builds still work offline. The `geist` package is gone. Supersedes the 2026-10-28 Geist entry.
- **Surfaces are warm off-black** (`--bg #12110f`, raised `#1b1a17`, elevated `#24221e`), no longer equal R, G, B. Still no navy or blue tint; blue stays on interactive elements only.
- **Section titles are ledger headers**: the `.eyebrow` class, 11px Plex Mono capitals with 0.08em tracking. Page titles are 32px.
- **Sidebar active item is semibold bright text**, no dot and no fill. A mono count shows work waiting (own open placement reviews, reviews to decide, plans sent for review), scoped like the page it links to. Rows keep the 6px selection dot.
- **Sign-in has no grid, glow, pill nav or blur reveal.** It is a plain wordmark, a one-color headline, the sign-in form, and a made-up example plan beside it. `.grid-backdrop` and `.hero-in` are removed. Supersedes the blur reveal in design pass 2.
- **The dashboard answers "am I on track"**: requirements left in words, the primary plan by grade, open placement reviews, dates, and a "Waiting on you" block for staff. The link list is gone.
- **Courses are grouped by department** under sticky headers with aligned grades and credits columns. The catalog has no course codes, so none are shown.
- **The requirement rail sorts open requirements by credits left** and folds finished ones into "N complete". "What is missing" is gone (it repeated the rail). Per-grade credit totals turn yellow only once a grade has a course.

## 2026-10-29 (admin student access)

- **Admins can use every student page with their own data.** Import and placement review navigation, page guards and server actions share an explicit student workspace role list (`STUDENT`, `INCOMING`, `ADMIN`). Admin pathways use their own primary plan. Ownership checks still apply, and staff review views retain their existing permissions.
- **Admin onboarding is optional and preserves `ADMIN`.** Visiting `/onboarding` can create or update the admin's own student profile and plan. Grade choices never demote an admin or promote a student to staff. Admins still skip mandatory onboarding and use current-student eligibility and appeal windows.

## 2026-10-29 (same-year co-requisites)

- **Co-requisites have explicit timing:** `sameYear` requires a companion in the same grade year, including completed courses from that year. `sameOrEarlier` also accepts earlier coursework. Existing rules without a timing field keep the earlier-course behavior; new co-requisites default to `sameYear` in the rule builder. The planner has no semester schedule, so paired half-year courses share a school year, not necessarily a semester.
- **AP Microeconomics and AP Macroeconomics are a same-year pair**, as confirmed by the owner, based on the pairing on Program of Studies page 26. Each course references the other. Missing, removed or split companions raise planner warnings without preventing saves. The migration upgrades only rules that still exactly match the original seeds, preserving staff edits and cleared rules.

## 2026-10-29 (deployment recovery)

- **Unsaved editor drafts stay in `sessionStorage`**, scoped to the authenticated user and resource, with a versioned key independent of the release. This survives reloads and redeployments within a tab without keeping student input indefinitely across closed tabs. Store no raw transcript file or raw PDF text. Recovery restores input for review; it never bypasses server authorization or submits automatically.
- **Save acknowledgement is revision specific.** Clearing a draft must preserve typing made while the request was pending. Planner recovery keeps one pending course action, with explicit retry and reconciliation against saved entries so a lost response does not duplicate an added course.
- **Docker builds get a unique `NEXT_DEPLOYMENT_ID`**, generated during the build unless an operator supplies it. Next.js can then detect older client versions and navigate to the current release while drafts survive the reload. Existing database volumes and auth secrets must persist between releases.

## 2026-10-28

- **Prisma 7.10.1, not 8.** npm `latest` is 8.0 RC. We pin stable 7.10.1. Datasource URL lives in `prisma.config.ts`, generator is `prisma-client` with output `src/generated/prisma`, and the client uses `@prisma/adapter-pg`. Revisit when 8 is stable.
- **Dev port 3100.** Port 3000 is occupied by Dokploy on the dev machine. `npm run dev` and Playwright use 3100.
- **Local Postgres on 5433** via `docker-compose.yml`, bound to `127.0.0.1` only (user and db: `pascack` / `pascack_planner`; the password comes from `POSTGRES_PASSWORD` in `.env`).
- **Next 16 with `cacheComponents` and `partialPrefetching` on** (scaffold default). Dynamic data needs `<Suspense>`. If this fights us, turn it off and record it here.
- **Geist via the `geist` package**, not `next/font/google`, so builds work offline.
- **shadcn hand-wired** (`components.json`, `cn`, `Button`). Use the shadcn CLI to add further primitives.
- **Docs layout for agents.** `AGENTS.md` is the single source of truth (Codex reads it natively), `CLAUDE.md` imports it. Spec is split into `docs/spec/*`, the schema file is the data model source of truth. Plans per phase in `docs/plans/`.
- **Auth.js stays**, behind a thin `src/lib/auth/` layer, per the spec. Verify its current status when starting Phase 1.
- **Never `pkill`.** Stop own processes by port.
- **Counselors see all students for now.** No caseload model exists. The "filter by counselor" in the dashboard is deferred until the owner defines caseloads. Appeals "for their students" means all students. Changing this later needs a new assignment model and a revisit of Phase 7 and 8 authorization tests.
- **Dev sign-in stub allowed from Phase 1.** A credentials-style sign-in that exists only when `NODE_ENV !== "production"` and `DEV_AUTH=true`, so phases 3 to 8 can be verified without Google credentials. It must be compiled out or throw in production builds, and a test must assert that. Real Google flow is still the checkpoint for Phase 1.
- **Open-item defaults ship as flagged guesses**: honors science credits 5 (entry credits override), American Studies 5 plus 5, arts and life-careers tags provisional, example dates for timelines. Flag them in the UI where they affect totals.
- **Phase 1 may start before the owner approves `/styleguide`.** Token or component tweaks after review are cheap. Do not build large UI on top of unreviewed tokens beyond the app shell.

## 2026-10-28 (Phase 1)

- **`ADMIN_EMAILS` is trusted and exempt from the `@pascack.org` rule.** It is set by the operator, who may not have a school address. It bootstraps an admin when the user is new, or when no admin exists at all. It never re-promotes after an admin changes that role. Staff roles through grants and the admin UI still require `@pascack.org`.
- **A student grant is the invite.** In `INVITE_ONLY` mode a `RoleGrant` with role `STUDENT` or `INCOMING` (any email domain) lets that person sign up. Staff grants are limited to `@pascack.org`.
- **Grants apply once.** A grant with `appliedAt` set no longer changes roles, so later admin changes are not overwritten at sign-in.
- **Link-second-email flow.** `startLinkEmail` sets a signed 10 minute cookie, then sends the user to Google's account chooser. Auth.js links any new Google account to a signed-in user on its own, so `decideSignIn` denies that unless the cookie is valid, the email is verified, and the email belongs to nobody else. `events.linkAccount` stores the `LinkedEmail`. `allowDangerousEmailAccountLinking` is on for Google only, and our adapter's `getUserByEmail` also searches `LinkedEmail`.
- **Session reads call `connection()` first** in `getCurrentUser` (Auth.js uses `crypto.getRandomValues` before reading request data, which `cacheComponents` rejects during prerender).
- **Authed pages export `instant = false`.** Layout level is not enough, each page needs it. Remove it from a page only if that page can stream behind its own Suspense.
- **Unauthorized pages stream a 404 body with HTTP 200** because the role check runs behind Suspense. No admin data is sent (verified). API and server actions throw proper errors.
- **Baseline CSP uses `'unsafe-inline'` for scripts** (no nonces, so static shells still work). Phase 11 tested SRI and nonces and kept it, see the Phase 11 section.
- **Dev login** is `GET /api/dev-login?email=&role=&dept=`, only when `NODE_ENV` is development or test and `DEV_AUTH=true`. It creates a database session directly.

## 2026-10-28 (Docker)

- **Dockerfile is in and tested** (build, boot against an empty database, migrations applied, `/api/health` ok, runs as non-root uid 1001, dev-login returns 404). Stages: deps, builder, migrator, runner. Base `node:22-bookworm-slim` (Debian, not Alpine, so Prisma's engines just work).
- **Migrations run in `docker-entrypoint.sh`** using a separate Prisma CLI install in `/opt/migrate` (pinned 7.10.1, same as the app) so the CLI stays out of the standalone bundle. If you bump Prisma, bump it in the `migrator` stage too.
- **The container seeds reference data on boot.** The seed is bundled with esbuild into `seed.mjs` (self-contained, no tsx) and run by the entrypoint after migrations. It is create-only, so restarts and admin edits are safe. `RUN_SEED=false` skips it. The first admin still comes from `ADMIN_EMAILS`.
- **Container listens on 3000 internally.** Dokploy routes the domain to it. Set `AUTH_URL` to the public https URL and `AUTH_TRUST_HOST=true`.

## 2026-10-28 (Phase 2, catalog)

- **226 course rows, not about 150.** Level variants (CP, Enhanced, Honors) and per-language levels are separate rows because transcripts list them separately. Four languages times levels I to V, honors II to IV and AP account for 41 of them.
- **Extraction is a script plus a hand-reviewed build.** `scripts/extract-catalog.ts` reads `docs/source/pages/NN.txt` (from `pdftotext -layout`) into `prisma/seed/courses.draft.json`. `scripts/build-catalog.ts` is the review: every mapping, tag and judgment call is in that file. Re-run both to regenerate the seed JSON. Never edit `courses.json` by hand.
- **Requirement tags live inside each course** in `courses.json` (a `requirements` array) instead of a separate `course-requirements.json`.
- **Seeds are create-only.** Re-seeding never overwrites a counselor's edits. To reset a course, delete it in the admin and re-seed, or use CSV import.
- **Catalog names use "AP", "Honors", "U.S."** and slugs drop apostrophes. `normalizeTitle` (in `src/lib/catalog/normalize.ts`) maps transcript spellings such as "Advanced Placement" and "United States" onto the same normalized form. Phase 6 matching must use it.
- **English electives do not count as English.** The PDF has an ELECTIVES heading starting at 21st Century Journalism, and AP Capstone: Research says it does not count for English credit. Tagged accordingly.
- **Dual enrollment is independent of level.** Courses keep their base level, with a `dualEnrollment` checkbox and an optional `dualEnrollmentNote`. A course can be both Honors or AP and dual enrollment. Existing partner notes enable the checkbox during migration. CSV exports include the flag; older CSVs derive it from their notes.
- **Applied Physics & Engineering is one row** (the PDF lists it twice with different prerequisites, Algebra I in Science and Chemistry in Technology). Both statements are kept in `prereqText`. Credits are 10, with 5 counted toward physics.
- **Authorization:** counselors and admins edit the catalog. Hard delete is blocked if any plan entry or appeal references the course.
- **Do not run `next build` while `next dev` is running.** It leaves dev in a state where pages reload forever. Stop dev, delete `.next/dev`, and restart if that happens.

## 2026-10-28 (UI pass)

- **No cards.** The first design used bordered, rounded boxes everywhere and read as generic. Everything is now flat: hairline rules, rows, definition lists, dot-style status badges. Buttons and tokens are unchanged. Rules are in `docs/spec/12-design-system.md`. The `.card` class and `--radius-card` no longer exist, do not reintroduce them.
- **App shell:** 232px sidebar, 48px top bar with breadcrumbs, content max width 1100px (was 1200), wordmark mark in the sidebar.

## 2026-10-28 (design pass 2: impeccable, Emil, command, contd)

- **`PRODUCT.md` and `DESIGN.md` now exist at the repo root** (impeccable's format). Read them before any UI work. `DESIGN.md` is the compact visual source of truth; `docs/spec/12-design-system.md` has the longer rules.
- **Expressive everywhere, but short.** Sign-in has a staged blur-to-sharp reveal (0.8s, once). In the app, headers, sections and the first rows rise in 6px steps under 300ms total, ease-out. Nothing animates on keyboard actions. Reduced motion keeps a quick fade.
- **Selected state is a 6px blue dot, not a 2px stripe** (impeccable bans side stripes). Applies to rows and the active nav item. A test fails the build if a colored side stripe returns.
- **Sticky bars are opaque** (command's Solid Bar Rule). The sign-in pill nav is solid too.
- **No browser form chrome** (contd): drawn checkboxes and radios (blue when on), one chevron on selects, no number spinners, autofill keeps the surface, thin scrollbars. Fields focus with a blue border and 3px 20% ring.
- **Phones:** opaque bottom tab bar (Workspace items plus More), 44px inputs at 16px text on touch.
- **Not taken from contd:** tilt, rotation and sticker styling (the spec bans tilt), and the red accent.
- **`globals.test.ts`** guards the stylesheet. A slicing edit once deleted the whole components layer (buttons, lists, badges); the test now fails if shared classes disappear or braces unbalance.

## 2026-10-28 (Phase 3, planner)

- **Credits and requirement math use integer tenths** (`src/lib/credits`). A tag worth less than the whole course counts its own credits (American Studies 5 + 5, Applied Physics 5 of 10). A full tag counts the credits the student actually has, so a 6 credit honors science counts 6 toward its requirement.
- **Completed vs planned:** `COMPLETED` entries are earned. `PLANNED` and `IN_PROGRESS` are scheduled. Requirements met by any mix are met; the rail shows the two shades.
- **Warnings are advice only.** Under 30 credits (25 senior year), more than 8 periods (a 10 credit course counts as 2, half-years as 0.5), and a course placed in a grade it is not offered in. Prereq and coreq warnings plug into `computeWarnings(..., extra)` in Phase 4.
- **Plans:** up to 10 per student, 60 courses per plan, first plan is primary, names default to Plan A, Plan B. Submitted and approved plans are read-only; `CHANGES_REQUESTED` is editable again. A submitted plan cannot be deleted.
- **Ownership lives in the query** (`where: { id, ownerId }`). Someone else's plan, for any role including counselor and admin, is a 404. Counselors get their read-only view in Phase 8.
- **Thresholds are admin editable** in `/admin/settings` (11 requirement credits plus total, per year, senior year and max periods, stored in `RequirementRule` and `AppSetting graduation`).
- **Drag and drop:** `@dnd-kit/core` with mouse, touch (180ms hold) and keyboard sensors. Collision uses the pointer when there is one and falls back to rectangle overlap for keyboard drags. Every row also has a "Move to grade" select as a non-drag alternative. The `DndContext` has a fixed `id` to avoid a hydration mismatch.
- **Optimistic updates:** the client applies the change, calls the server action, and falls back to the server's copy if it refuses. Server data replaces local state whenever it arrives (state is reset during render, not in an effect).
- **The planner page is wider** (max 1440px) than other pages. Four columns need 2xl width; below that it is a 2 by 2 grid.

## 2026-10-29 (Phase 4, eligibility and pathways)

- **The engine is `src/lib/eligibility/`**, pure and shared by client and server. Rule trees are `all`, `any` and six leaves: `completed`, `minGrade`, `gradeLevel`, `coreq`, `priorCoursework`, `manual`. A leaf listing several courses means any one of them.
- **Four results:** `ELIGIBLE`, `ELIGIBLE_WITH_WARNING`, `NOT_ELIGIBLE_APPEALABLE`, `NOT_ELIGIBLE_LOCKED`. A met requirement is eligible. A prerequisite that is only planned in an earlier year, a missing grade, a `Pass`, a missing 8th grade profile, a `manual` leaf, or an unmet `advisory` leaf gives a warning. `all` takes the worst child, `any` the best. A `manual` leaf never passes or fails but never hides a real failure.
- **Appealable or locked:** a grade that is too low is appealable. A prerequisite that was skipped (or planned after the course) is locked. A leaf can override with `appealable`. This is how "skipping a step is locked, moving up a level is appealable" falls out of the rules, no extra data needed.
- **Final grade stands in for the "initial test/quiz average".** `minGrade` has a `basis`. When it is `initialAverage` the message says the final grade is an estimate. The appeal form (Phase 7) collects the real average.
- **Approved appeal:** a plan entry with `overrideAppealId` set counts as "Approved via appeal" and clears an unmet result. Phase 7 sets that column only for approved appeals.
- **Rules come from the PDF text only.** `scripts/build-rules.ts` is the reviewed source and writes `prisma/seed/rules.json` and `edges.json`. Each entry cites PDF pages and a test fails if the page does not match the course's `sourcePage`. 94 courses are encoded. Vague placements, auditions and recommendations are `manual` leaves. A course with prerequisite text nobody encoded shows a warning and the text, it never passes silently.
- **How generic PDF names were read:** "9th Grade English", "a biology course", "Biology, Chemistry, and Physics" use the whole subject family. Exact course names ("Geometry", "Algebra I", "Pre-Calculus") mean that exact course. 8th grade Algebra I counts as Algebra I for the courses that follow it (page 37 path diagram). Each of these is listed in `docs/spec/14-open-items.md`.
- **"Suggested Co-requisite" is `advisory`:** it warns, never fails.
- **Seeding rules and edges is one time** (`AppSetting seed.rules.v1`). After that admins own them, so a re-seed cannot bring back something an admin removed. Bump the key to apply a revised set, and it only fills courses without a rule.
- **Edges come from the typical path diagrams** (math and computer science p37, science p46) plus prerequisite text. Solid arrows are `STANDARD`, dotted arrows that move up are `ADVANCE`. Dotted arrows that move down (for example Honors Geometry to Algebra II Enhanced) are not drawn. Middle school Algebra I and Pre-Algebra are the two math starting nodes and light up from the student's profile. World language and English ladders follow course numbering only, and the edge note says the PDF lists no formal prerequisite.
- **Pathways page** uses React Flow with dagre (top to bottom). Node state comes from the student's primary plan. Staff see the graph without states. "Request placement review" is a disabled stub until Phase 7.
- **Rule and edge admin** (`/admin/rules`, `/admin/edges`): ADMIN everywhere, SUPERVISOR only in their own departments, nobody else. The scope check lives in the server action, a mutation test confirms the tests fail without it. A supervisor gets a 404, not a 403, for another department's course. An edge needs both courses in scope. New edges cannot make a loop. Every change is audited with before and after.
- **Plan warnings:** failing placements become `UNMET_PREREQ` or `MISSING_COREQ` (only when every unmet leaf is a co-requisite). Warning-level results show as a "Check details" badge on the row, not in the warning list.

## 2026-10-29 (Phase 5, onboarding)

- **Age gate:** the sign-in card asks "How old are you?" first. The answer is a short lived (6 hours) HMAC signed cookie holding only `over13` or `under13` and an expiry. Under 13 shows "Come back when you are 13", creates no user and stores nothing. `signInWithGoogle` also checks the cookie server side. `User.ageConfirmed13At` is set when the student picks a grade. Existing users with no cookie tick a box instead.
- **Onboarding is for students only.** Every onboarding action calls `requireUser()` and refuses staff roles. A grade pick moves a user only between `STUDENT` and `INCOMING`, never to staff (tested for every grade and with a forged `role` field).
- **Gate:** the `(app)` layout redirects students with no `onboardedAt`, or with an unaccepted newest policy version, to `/onboarding`. Staff skip it. Progress is saved per step in `OnboardingProgress`, so a reload resumes. A new policy version resumes at the policy step.
- **Policies** are seeded as clearly marked drafts with placeholders (`[OPERATOR NAME]`, `[CONTACT EMAIL]`) and shown at `/privacy` and `/terms`. They need real text and school sign-off before real students use the app.
- **Snapshot expiry:** `snapshotExpiresAt` is the close of the first appeal window that has not ended (from `TimelineEvent`). With none scheduled it falls back to August 31 (`src/lib/onboarding/placement.ts`). The daily deletion job comes in Phase 9.
- **Starter plan** (`src/lib/starter-plan/`): six required 9th grade picks (English, social studies, biology, geometry, health and PE, a world language), then interest ranked electives with no prerequisites until the year is 35 to 40 credits. Higher level courses appear only as "worth considering, a supervisor decides" stretch options when a grade is A- or better (math also needs 8th grade Algebra I), and are not added to the plan. With no language entered the first beginner language is picked and marked as a guess. Current students get a blank Plan A. 8th graders get "Plan A (starter draft)" with an "Based on self-reported info" note.
- **Learn cards** live in `src/lib/learn/content.ts` and feed onboarding, `/help`, and tooltips (the credits heading so far).
- **Stubs:** transcript import (Phase 6) falls back to a blank plan. Notification choices and the PWA install prompt are text only until Phase 9. The tour is a short note on the first plan page.
- **Dev login** skips onboarding by default. Add `&onboarding=1` to walk it.

## 2026-10-29 (Phase 6, transcript import)

- **Real layout differs from the spec text.** The district transcript is a 2 by 2 grid of year blocks headed `Grade: 09   Year: 2024-25` (label and value are separate text items), not the bare `09 2024-25` form. The parser accepts both. An unused block prints `Grade:   Year:` with nothing after it and is skipped. Rows in progress print a title only. Block totals read `Academic G.P.A.: x   Total Credits: y` and the cumulative total is its own line. Real honors science rows print 6.000 credits, so imports keep the printed credits.
- **Parsing happens in the browser** (`pdfjs-dist`, worker bundled with the app, `worker-src 'self' blob:`). The PDF is read in memory. Only confirmed course rows (course id, year, grade, credits) go to the server, about 2 KB. A test checks the parser output has no field that could hold a name, ID, birth date, address or parent. The student information area is never read: the parser only looks inside year blocks and one "Class of" line.
- **Sanity checks are warnings only:** each block's rows against its printed total, and the sum of blocks against the cumulative total.
- **Matching order:** alias, exact normalized name, Fuse.js fuzzy. Bands: 0.80 and up "likely", 0.55 to 0.80 "check", below that nothing is selected. A fuzzy hit with a different level word (honors, AP, enhanced) or course number is capped at 0.50 so Honors Biology never quietly becomes Biology. A trailing "(H)" reads as honors.
- **Aliases:** a hand mapping or a fuzzy confirmation saves a `CourseAlias`, never overwriting one a counselor made. A second student's import then matches it. Counselor alias management already exists in `/admin/catalog` (Phase 2).
- **Saving:** `confirmImport` and `bulkAddCourses` check the plan by owner, refuse submitted plans, cap payloads at 60 rows, skip courses already on the plan, allow archived courses but not middle school placeholders, and are rate limited (10 an hour). The audit log gets counts only.
- **Import stays a student page** (`/import`). A transcript fixture is generated by `scripts/make-fixture-transcript.ts` into `fixtures/`: fake student, same layout, an "AP Computer Science A / A" row, an in-progress block, an unused block, and a mismatch variant.
- **Student imports never write shared aliases.** A matched course is recorded on the student's plan right away. A title the student matched by hand, or one that is not in the catalog at all, becomes an `ImportRequest` (pending). Counselors and admins review these at `/admin/catalog/requests`: approving creates the shared alias (and records who approved it), dismissing discards it. A missing course is not added to the plan until staff add it or map it. Requests are skipped for titles that already equal a catalog name or already have an alias, one per student per title, and the same title from several students shows once with a count. The import action also refuses non-student roles and ignores suggestions for courses outside the same import. Manual entry (`Add by hand`) stays available for any grade.

## 2026-10-29 (Phase 7, appeals)

- **Student side:** "Request placement review" is a button on the course page and the pathway graph (client component, because creating a draft is a server action and cannot run while a page renders). It opens or reopens one draft per student and course. Current students may ask when they are `NOT_ELIGIBLE_APPEALABLE` or `ELIGIBLE_WITH_WARNING`. A course they already qualify for, a locked one, or one already approved is refused with a plain message. Incoming 8th graders have no records here, so they may ask about any course.
- **Windows:** current students any time. Incoming students only inside an open `APPEAL_WINDOW` (audience incoming or all). Outside it they can still save a draft, and the form shows the next open date. A window with no end date stays open. No dates are in code. The 2025-26 dates from the Program of Studies are seeded as labeled examples, and admins add the next cycle at `/admin/timeline`.
- **Self-reported values:** the form collects a grade and a 0 to 100 average, both stored with `selfReported` and shown to reviewers with a "Self-reported" badge. Question prompts are copied into each answer so later edits do not change what a reviewer reads.
- **Review:** `/review` shows SUPERVISORs only appeals in their own departments and ADMINs all. The detail page and the decision action both check the department, so another department's appeal is a 404 on the page and a refusal in the action (mutation tested). A decision needs a note. Counselors are not reviewers. They get a read-only view in Phase 8, once "their students" has a definition (no counselor to student link exists yet).
- **Approval** sets `PlanEntry.overrideAppealId` on that student's entries for the course, so the planner and the course page show "Approved via appeal". Adding the course later links the approval automatically. Denied or withdrawn requests change no plan.
- **Notifications:** submitting notifies the supervisors of that department (admins if there are none). A decision notifies the student. They are saved as in-app `Notification` rows with no grades or answers in the text. Showing and delivering them is Phase 9.
- **Default questions** (six, from the spec) are seeded only when none exist. Supervisors edit questions for their own departments, admins any, including the all-department ones. Submissions are rate limited (10 an hour).

## 2026-10-29 (Phase 8, plan review and dashboards)

- **Plan review flow:** `DRAFT` to `SUBMITTED`, then a counselor or admin approves or requests changes. A student can take a submitted plan back to a draft, resubmit after changes were requested, or reopen an approved plan (which clears the approval). Submitted and approved plans are read-only for the student, and the existing plan actions already enforce that. Only counselors and admins review plans. Supervisors review appeals, not plans.
- **Counselors and admins read, never edit.** `/counselor/plans/[id]` shows any student's plan through the same planner with editing off. Every edit action still checks ownership, so a counselor cannot change a student's plan even by calling the action directly.
- **Comments** are on the plan or on one course, up to 1000 characters, shown as plain text (a pasted `<b>` stays literal). Only the plan's owner and plan reviewers can comment, and anyone else gets "not found". Asking for changes needs a note, which is saved as a comment. Notifications say a comment exists and never contain its text.
- **Counselor dashboard** (`/counselor`): plans waiting for review, plans that leave graduation open (uses the Phase 3 requirement and warning modules on each primary plan, with a class year filter), and course demand. The filter by counselor is skipped until caseloads exist, as agreed.
- **Course demand** counts a student once per course when it is in their primary plan or in a submitted or approved plan. Other drafts are what-ifs and are left out. The count is by grade level and can be sorted by students or name. Checked against an independent SQL count in the browser.
- **Dashboard** shows the next dates by audience with countdowns (an open window counts down to its close). Nothing is hardcoded, the dates come from the admin timeline.
- **College guidance** (`/admin/major-guidance`, admin editable, audited): the table on page 12 of the Program of Studies is stored as years of English, math, social studies, science and world language. Social studies uses 3 (the PDF says 3 to 4) and world language 2 (2 to 4). Majors are groups with keywords. Typing a matching intended major (whole words) raises math or science to 4. It shows on the plan rail as "For college" and counts a year when the plan has a course from that department in it. It is labeled a recommendation, not a graduation rule.

## 2026-10-29 (Phase 9, notifications and PWA)

- **One entry point:** `notify(tx, items)` in `src/lib/notify/` records the in-app `Notification` and queues an email or push `NotificationDelivery` for each channel the user wants. Every code path uses it inside the transaction that made the change (appeals, plan review, role changes, timeline reminders). The old `src/lib/notifications/` is gone. Bodies never carry grades, answers or comment text.
- **Defaults:** in app always on. Email on for decisions and account changes (appeal decided, plan approved, changes requested, role changed, deletion messages). Push always opt in. Account safety email (deletion confirm and scheduled) cannot be switched off. Settings shows each person only the kinds that apply to their role.
- **Delivery worker:** `POST /api/cron/deliver` every minute. It claims due rows with `FOR UPDATE SKIP LOCKED` and a 5 minute lease, so overlapping workers never share a row (checked with 8 concurrent workers over 60 rows by `scripts/check-delivery-claims.ts`) and a crashed worker's rows come back. Retries back off 1, 5, 15, 60 and 360 minutes, then the delivery stops as `FAILED`. A permanent failure (email not configured, rejected address) stops at once. Push to a device answering 404 or 410 deletes that subscription. A user with no device is `SKIPPED`. Logs redact email addresses.
- **Cron security:** both cron routes need `Authorization: Bearer $CRON_SECRET`, compared in constant time. An unset or short secret rejects every request. They are POST only. (`dynamic = "force-dynamic"` is not allowed with `cacheComponents` and is not needed.)
- **Daily job** (`POST /api/cron/daily`): clears the self-reported grades and honesty record on incoming snapshots past `snapshotExpiresAt`. The 8th grade course and language stay, since they place the math path and are not estimated grades. It also sends one timeline reminder per date at 7 days and at 1 day, deduplicated by date and threshold, and has an empty hook for Phase 10 deletions.
- **Service worker** (`public/sw.js`) serves only `/_next/static/` and `/icons/` from its cache. Pages, `/api`, server actions and anything tied to a student are never intercepted or stored (tested by running the worker in a stub). It also shows push notifications (short, with a link that must start with `/`) and opens the link on click.
- **Push setup:** the subscribe flow stores one `PushSubscription` per device (https endpoints only, up to 10 per user). iOS needs Add to Home Screen on iOS 16.4 or later, and Settings says so. `NEXT_PUBLIC_VAPID_PUBLIC_KEY` is read at build time, so the Docker build needs it as a build argument.
- **In app:** a bell with an unread count in the top bar links to `/notifications`, which lists and marks read. Preferences and device controls are in Settings. The editable preference table uses `useDraftState`.
- **Push endpoints are allowlisted (security review, SSRF).** The server calls whatever URL a subscription holds, so saving one now requires an https URL on a known push service (Chrome and Edge via `fcm.googleapis.com`, Firefox, Safari, Windows notifications), checked on the parsed hostname with no credentials or port. `deliver.ts` checks again before sending, and a stored endpoint that fails is never called and is deleted. If a browser vendor adds a new push host, add it to `src/lib/notify/endpoint.ts`.


## 2026-10-29 (Phase 10, privacy, export, print)

- **Deletion is a state machine** (`src/lib/deletion/index.ts`, pure and tested): `AWAITING_CONFIRMATION` to `SCHEDULED` (14 days) to `COMPLETED`, cancelable until it runs. The confirmation email carries a signed link (`/settings/delete?token=...`, 24 hours, HMAC of request id and user id with its own domain prefix). The link only works for the account that asked, while signed in, so a forwarded link does nothing. Opening the link shows a page with a button. Nothing changes on GET.
- **Email hash:** `DeletionRequest` keeps `HMAC-SHA256(AUTH_SECRET, lowercased email)`, not a plain hash, so it cannot be looked up from a list of addresses. Rotating `AUTH_SECRET` makes old hashes unmatchable, which is acceptable because they exist only as proof a request was handled.
- **Guardian requests** (`source: "guardian"`): an admin records one at `/admin/deletions` after checking who is asking. It skips the email step and starts `SCHEDULED`, the student is told, and the 14 days still apply. The student cannot cancel it, only an admin can, because the guardian is the one who asked.
- **Last admin is protected.** A request is refused, and a due request for the only admin is cancelled by the daily job instead of running.
- **What `eraseUser` does** (`src/lib/deletion/erase.ts`, one transaction): the foreign keys cascade the user's own rows. By hand it clears the two bare id columns with no foreign key (`ImportRequest.decidedById`, `AppSetting.updatedById`), deletes `RoleGrant` rows and `VerificationToken` rows keyed by any of the person's emails (a leftover grant would hand the role back on the next sign-in), rewrites audit labels that equal the person's email, and nulls the before and after snapshots of any audit row that contains their id or an email. Audit rows stay, with the person shown as "deleted user". Names are matched only on audit rows whose actor link is already gone, so a namesake's rows are left alone.
- **Staff deletion keeps review history.** `PlanComment.authorId` became nullable with `onDelete: SetNull` (migration `plan_comment_author_nullable`), so a counselor's comments stay on the student's plan, shown as "Deleted user". Plan reviewer, appeal decider, alias creator and grant creator already used `SetNull`.
- **A registry keeps this honest.** `src/lib/deletion/registry.ts` lists every column that points at a user and what happens to it. `registry.test.ts` reads `prisma/schema.prisma` and fails when a new user column is missing, has no explicit `onDelete`, or is not covered by the export. `scripts/check-deletion.ts` builds a fake account against the real database, exports it, deletes it, and scans every table for the id, emails and name (25 checks, including a staff deletion).
- **Export** (`GET /api/export`, `src/lib/export/index.ts`): own data only, the user id comes from the session and never from a parameter, 5 per hour, audited, `no-store`, sent as an attachment. One builder per section, typed so a missing section fails to compile. Google tokens, push keys and session tokens are never exported. Other people appear only as a role. Push devices show the service host, not the endpoint. Lists cap at 1000 rows with a `truncated` flag.
- **Print** (`/plans/[id]/print`): own plans only. It is a white and black sheet laid over the app on screen and printed in normal flow with the sidebar and header hidden (`print:hidden` on the shell). It fits a typical plan on one Letter page (checked). The spec says `/plan/[id]/print`. The real path is `/plans/[id]/print` to match the existing routes.
- **Policies v2** replace the drafts (v1 stays, so past acceptances remain). Existing students are re-prompted at the policy step. `PolicyBody` now renders `- ` bullet lists. Placeholders left for the owner: `[OPERATOR NAME]`, `[CONTACT EMAIL]`, `[HOSTING PROVIDER]`, `[BACKUP RETENTION]`.
- **Help** already replays the onboarding explainers from the shared `LEARN_CARDS` module (Phase 5), so no new work there.

## 2026-11-04 (Phase 11, ship)

- **Script CSP keeps `'unsafe-inline'`, no nonces, no SRI.** Tested: with `experimental.sri` and `script-src 'self'`, a production build blocks the inline scripts the App Router streams (`self.__next_f.push`, `$RC`), and pages never hydrate. SRI only hashes script files. Nonces would cover inline scripts, but they need a fresh value per request, so every page renders dynamically, and the Next 16 docs state Partial Prerendering does not work with them. This app relies on Cache Components and PPR. Compensating controls: `script-src` allows only same-origin files, `script-src-attr 'none'` blocks injected `onclick=` style handlers (React never emits them), `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, no `dangerouslySetInnerHTML` anywhere in `src`, and React escapes all rendered text. Revisit if Next adds hash support for streamed inline scripts.
- **`style-src` keeps `'unsafe-inline'`.** Drag and drop, the pathway map's tile positions and Tailwind runtime values set `style` attributes.
- **`Cross-Origin-Opener-Policy: same-origin`.** Google sign-in is a full-page redirect from a server action, not a popup.
- **Route handler origin checks: none needed today.** The only state-changing handlers are the two cron routes, which require `CRON_SECRET` and are called by the scheduler, not a browser. Auth.js checks its own CSRF token. Everything else uses server actions, which Next protects. Add an origin check to any future cookie-authenticated POST handler.
- **Removed unused packages**: `react-hook-form`, `@hookform/resolvers`, `@dnd-kit/sortable`, `@dnd-kit/utilities`. Forms are server actions with zod and `useDraftState`, not react-hook-form (spec 01 predates that).
- **`npm audit`**: zero findings in production dependencies. The remaining moderate finding is `minimatch` inside the eslint toolchain (dev only, patterns are ours). The suggested fix downgrades eslint to v4, so it stays until eslint ships a patched range.
- **Admin delete is immediate.** `adminDeleteUser` skips the email step and the 14 days, because an admin acts on a checked request or removes a test or abusive account. Guards: admin only, the typed email must match on the server, never the admin's own account, never the last admin. The record is a completed `DeletionRequest` with `source: "admin"` and only an email hash.
- **SMTP instead of Resend** (owner's choice). Any provider works, nothing ties the app to one vendor. `requireTLS` is on for every port except 465 (implicit TLS); `SMTP_REQUIRE_TLS=false` exists only for a local catcher such as Mailpit. Permanent failures are 5xx replies other than `EAUTH`; everything else retries on the existing backoff, up to five attempts.
- **`nodemailer` 10 with an npm override.** Auth.js lists nodemailer `^7 || ^8` as an optional peer for its email sign-in provider, which this app does not use. Version 8 has open high-severity advisories with no fix, 10.3.1 has none, so `overrides` pins every copy to the root version. Remove the override once Auth.js widens its range.

## 2026-11-23 (email through Resend or SMTP)

- **Resend API or SMTP** (owner's choice, replaces "SMTP instead of Resend"). `emailProvider()` in `src/lib/notify/email.ts` picks the Resend API when `RESEND_API_KEY` is set, otherwise SMTP when `SMTP_HOST` is set, otherwise email is off. Both need `EMAIL_FROM`. Resend is called with `fetch`, no SDK, so there is no new dependency.
- **Idempotency key per delivery.** Each Resend call sends `Idempotency-Key: notification-delivery/<id>`. A worker that times out after Resend accepted the email retries safely. Resend keeps keys for 24 hours, longer than the full retry schedule (about 7.5 hours).
- **Errors keep only the status and Resend's error name** (`resend 422 validation_error`). The message can quote the recipient address, so it is never stored or logged.

## 2026-11-24 (security scan fixes)

- **Unlink removes the Google sign-in, not only the address.** `LinkedEmail.providerAccountId` records which Google account a linked address is. `removeLinkedEmail` deletes that `Account` row in the same transaction and closes the user's other sessions. Sessions do not record which Google account opened them, so the session doing the unlinking is kept and all others end.
- **A Google account signs in only while its email still belongs to its owner.** `decideSignIn` refuses (`account_unlinked`) when an `Account` row exists but the email does not resolve to that user by primary or linked email. This also covers addresses linked before `providerAccountId` existed. Cost: if Google changes the address of a student's main account, that student is refused until an admin updates `User.email`. Accepted, because the alternative lets a leftover account binding keep opening sessions.
- **Push subscriptions belong to a session.** `PushSubscription.sessionId` references `Session` with cascade delete, so sign-out, expiry cleanup and revocation all remove the subscription. Delivery also skips a subscription whose session has expired. Sign-out unsubscribes the browser first, best effort. Rows without a session (older ones) keep working.
- **Drafts are cleared when nobody is signed in.** Sign-out and the signed-out landing page remove every `pascack:draft:v1:` key from the tab, and a signed-in tab removes other accounts' drafts. Cost: a draft does not survive a session that expires while typing. Reload and deployment recovery are unchanged.
- **CSV import indexes the header once and caps it** at the catalog's columns plus 8.
- **The default signup domain is seeded once** (`seed.domains.v1` in `AppSetting`), like the rules. An admin who removes `pascack.org` keeps it removed across restarts.
- **Local Postgres listens on 127.0.0.1 only**, and its password comes from `POSTGRES_PASSWORD` in `.env`.

## 2026-12-01 (spec audit fixes)

An audit of specs 01 to 14 and every phase plan against the code. These are the calls made while closing the gaps.

- **Counselors read placement reviews, never decide them.** `canView` allows COUNSELOR for any student, because counselors see every student (2026-10-28). `canReview` is unchanged, so the decision form and the action stay with the department's supervisor and admins. Students shows counselors "Open placement reviews" marked read only. A caseload model would narrow this.
- **An approval covers everything short of "met".** `evaluate` used to show "Approved by review" only over a miss. Students may also ask about a grade that needs confirming or a requirement only a person can check (recommendation, placement exam), so an approved request now reads as approved in those cases too. A course whose requirements are fully met never claims a review.
- **Timeline dates are edited in place.** Delete and add again dropped `Appeal.windowId` and sent the 7 day and 1 day reminders a second time, since both follow the event id.
- **Total credits count as a graduation gap.** `offTrackReasons` lists "Total credits" when the open subjects do not already add up to the shortfall, so one gap is not listed twice. Course demand now follows the Class of filter, and the gaps tab says when the scan stopped at 500 boards.
- **The age gate also holds in the Auth.js `signIn` callback.** A browser with an "under 13" answer is refused there, not only by the button's action. `answerAge` no longer replaces an "under 13" answer.
- **The last admin cannot be demoted by a grant applied at sign-in.** `applyToExistingUser` checks the admin count (a grant for an admin's linked email reached it unchecked) and writes `user.role_grant_blocked_last_admin`.
- **`/api/export` refuses `Sec-Fetch-Site: cross-site`.** Another site could otherwise spend a person's five exports an hour and fill the audit log. A typed address (`none`) and the app's own link pass. This is the route's origin check; cron routes rely on `CRON_SECRET`.
- **CSV import audits each course.** One `course.created` or `course.updated` row with before and after per course the file creates or changes, plus the totals row. A row that changes nothing writes none.
- **"Class of YYYY" fills an empty graduation year only.** The year picked in onboarding wins. Hand entry never sets it.
- **Classes has a credits filter** (2.5, 5, more than 5). Values are strings, compared as decimals. Teacher Assistant matches 2.5 and 5.
- **A new policy version asks an onboarded student to accept and nothing else.** The wizard used to continue into the later steps, where an 8th grader's saved grades could be overwritten with blanks.
- **An 8th grader's math grade typed on a class page gets an expiry** when the snapshot has none, from the same `snapshotExpiry` rule as onboarding. Current students' 8th grade math is prior coursework and does not expire.
- **The starter draft is labeled on the Board** as a note ("Starter draft. Based on self-reported info..."), while classes with `source: STARTER` are still planned. The per-class fit wording is not stored; spec 15 suggestions cover per-class reasons.
- **Learn card hints are used as tooltips** on the class page (levels and credits, requirements) and the Placement reviews page. The graduation card mentions the state assessment, which the planner does not track.
- **The install prompt is captured in the root layout** (`pwa-install.ts`), because the browser offers it once per page load and Settings is rarely the first page.
- **Admins can set every notification kind**, since they plan as students too. Notes show on every Board view, including an empty board and Special cases.

Left as they are, on purpose or for the owner:

- **`SYSTEM` notifications have no sender.** The kind and its preference exist. Nothing in the specs says what sends one, so no admin broadcast was invented.
- **Appeal windows open and close on UTC days**, so a window closes at about 7 or 8 pm Eastern on its last day. Changing it means picking a school time zone.
- **Keyboard moves on the Board go through the class sheet** ("Move to grade"), not a dnd-kit keyboard sensor.
- **Onboarding step 6 points to Settings** for notifications and install instead of repeating the controls.
- **`isPermanentResendError` still returns false** (`TODO(owner)` in `src/lib/notify/resend.ts`). Until the owner decides, a rejected Resend call retries the full schedule.
- **Sign-in rate limit key** is the first `X-Forwarded-For` value. Whether that can be forged depends on Traefik's settings, which need checking on the real deployment.
- **Link email has no separate confirm step**: returning from Google as the second account is the confirmation.

## 2026-12-01: Class suggestions and empty finished years

- **Spots for finished years.** A missing class that does not fit in the years ahead sits in a finished year with no class in that row, nearest year first, worded as "Add the class you took". Before, it stacked in 12th grade. A year is judged row by row, so a half-entered history does not stack either.
- **Suggestions run in the browser** from data the Board already loads (`recommend()` in one `useMemo`). The server only stores answers.
- **One loud entry point.** The owner asked for suggestions to be obvious, so the Board has a banner with the primary button. The 2026-11-18 declutter rule still holds for everything else: one line per suggestion, reasons behind a hint.
- **Answers are one JSON column**, `StudentProfile.planPrefs`, parsed with zod on read and write. Bad data falls back to defaults.
- **The workload numbers are an estimate, not from the Program of Studies.** They only choose which option is marked and when "This year looks heavy" shows. They never hide a class or block anything. Admins edit them next to College guidance.
- **"Fill this year" keeps no pending draft.** Nothing typed is at stake, and a lost response shows the saved Board on reload.
- Full list of differences from the design: end of `docs/spec/15-recommendations.md`.

## 2026-12-08: Grades are sealed, and only the student reads them

Owner's request: post-quantum encryption on the data, and only students see their grades and transcripts. Details in `docs/grade-vault.md`.

- **Envelope encryption.** One random AES-256-GCM key per student seals each grade. That key is sealed to the server's public key with X-Wing (ML-KEM-768 with X25519) from `@noble/post-quantum`. The post-quantum part is on the key wrapping because that is the part a quantum computer would break; AES-256 already holds.
- **Hybrid, not ML-KEM alone.** ML-KEM is new. With X25519 beside it, a flaw in either one alone does not open the keys.
- **One secret, `GRADE_VAULT_KEY`, in the environment.** Required. The container refuses to start without it or with a different one. It is not derived from `AUTH_SECRET`, so rotating sign-in secrets never touches grades.
- **Not end to end.** The server opens grades for their owner. A key only the student holds would need a password (sign-in is Google only) and would move eligibility, export and the agent API into the browser. A stolen database or backup alone reveals nothing.
- **Staff never read Board, transcript or onboarding grades.** This replaces the earlier behavior where a counselor saw them on the read-only board. For staff a failed class counts as completed and eligibility is judged without grades.
- **The grade sent with a placement review is the one exception.** The student types it for the reviewer. Only the people who decide the request see it (department supervisor or admin), not counselors, and never a draft. One constant turns it off: `REVIEWERS_SEE_APPEAL_GRADE`.
- **Values are padded and bound.** Padding hides the difference between `A` and `A_MINUS`. The student id and column name are authenticated, so sealed text cannot be moved between students or columns.
- **Old plain columns stay for one release** as `...Plain`, emptied by the start-up step. Dropping them in the same migration would have destroyed existing grades before they were sealed.
- **No transcript file is sealed because none is stored.** The PDF stays in the browser (2026-10 decision, unchanged).

