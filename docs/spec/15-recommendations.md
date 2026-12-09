# 15 Class suggestions and quick remove

Design agreed with the owner on 2026-11-24. Status: built on 2026-12-01. What was built differently is listed under "As built" at the end.

## Why

Students plan 10th to 12th grade by guessing. The app already knows their grades, the level they took each class at, what the Program of Studies allows next, what they still need to graduate and what they are interested in. It should turn that into suggestions for the years they have not reached, so a student can map out a pathway.

Students do not all want the hardest path they qualify for. The owner qualified for AP U.S. History II and chose Honors. Others request a placement review to move up when the rules say no. Suggestions have to respect both: show the options, mark one, let the student choose.

## Goals

- For each future year, suggest classes for the core subjects (English, math, science, social studies, world language) and electives.
- Base suggestions on grades, the level history of each subject (CP, Enhanced, Honors, AP), the student's past choices, how much free time they have, their interests and electives they want.
- Every suggestion says why, in one short line, with the longer reason behind a `Hint`.
- Adding a suggestion is one tap. A "Fill this year" button adds every suggested pick for a year at once.
- Students can remove a planned class from its tile in one tap.

## Non-goals

- No placement decisions. A suggestion is never a promise of placement, and the existing eligibility labels and placement review flow stay the source of truth.
- No learning from other students' data. Anonymous "what students in your spot took" counts may come later; not in this work.
- No suggestions for staff viewing a student's Board, and none on a submitted (read-only) plan. Owner only, editable plans only.
- No new nav item and no new page.
- No change to the 9th grade starter plan in onboarding.

## Anti-goals (failure even if it works)

- Pushing students up by default. "Highest level you qualify for" is not the suggestion unless the student's preferences point there.
- A noisy Board. The 2026-11-18 declutter applies: one line per suggestion on the Board, details in the sheet or a hint.
- Suggestions that cannot be traced. Level moves come only from `src/lib/pathways/maps.ts` and the eligibility engine. Workload numbers are labeled estimates.
- Hiding a class because of workload. Time changes which option is marked, never which options exist. Warnings never block.

## Constraints

- Pure, framework-free logic in `src/lib/recommend/` with vitest tests written first (AGENTS.md).
- Runs in the browser from data the Board already loads (`loadPickerCourses`, entries, profile, graduation config), so suggestions update immediately when the student adds, moves or removes a class. Server actions stay the only writers.
- Credit math in integer tenths (the existing helpers), never floats.
- Every new server action calls `requireRole()` plus ownership checks, validates with zod and has an authorization test.
- Editable inputs use `useDraftState` under `DraftProvider`.
- New `StudentProfile` data must be covered by the deletion and export registries (`src/lib/deletion/registry.ts`, `src/lib/export/index.ts`); the registry test fails otherwise.
- Design system: `docs/spec/12-design-system.md`, `DESIGN.md`. No em dashes in copy.

## Approaches considered

- **A. Suggestions in each open spot (chosen).** Suggestions appear where the Board has room, per subject and year. The student picks each one. Matches "some people do not want to move up".
- **B. Generate a whole suggested plan.** Extend the starter plan to four years. One tap to a full Board, but it makes the choices and the student removes things instead of choosing. Rejected.
- **C. A plus "Fill this year".** Same engine as A, one button per year to add every marked pick. Chosen together with A, since it is cheap once A exists.

## Decided with the owner

- Inputs: grades, level history, honors and AP taken, past choices, free time, interests, wanted electives. Suggest electives too.
- Free time is a simple scale per year: **Lots**, **Some**, **Not much**.
- Core subjects show three options when they exist: **Stay** (the map's `next` move), **Step up** (`up`), **Step down** (`down`). One is marked as suggested. If the student does not qualify for the step up, it still shows, labeled as a placement review option.
- Per subject preference ("Keep my level", "Push me", "Lighter") is inferred from past choices, shown with its reason, and changeable in one tap.
- Quick remove: a small remove button on tiles of **planned** classes only. Done and taking-now classes keep removal inside the class sheet (needed to fix transcript import mistakes). `removeEntry` on the server is unchanged.

## How it works

### Preferences (new data)

One new nullable JSON column on `StudentProfile`, `planPrefs`, validated with zod on read and write (bad data falls back to defaults, like `parseGuidance`):

```ts
{
  time:   { "9"?: "LOTS" | "SOME" | "LITTLE", "10"?: ..., "11"?: ..., "12"?: ... },   // missing = SOME
  push:   { math?: "KEEP" | "PUSH" | "LIGHTER", science?: ..., english?: ..., social?: ..., language?: ... }, // missing = inferred
  wanted: string[]   // course slugs, max 12
}
```

Interests already live on `StudentProfile.interests` but can only be set in onboarding. This work adds a way to edit them from the Board (see UI).

A user with no `StudentProfile` (an admin using the student workspace) gets suggestions with default preferences and cannot save preferences; the controls are hidden.

### Workload estimate (new admin setting)

An `AppSetting` row, key `workload`, parsed with defaults like `collegeGuidance`:

- A weight per level, in tenths: CP, Enhanced, Honors, AP.
- Optional per course overrides by slug (for example a counselor marks AP Chemistry heavier).
- A budget per free time step (Lots, Some, Not much): the most weight of Honors and AP style load the suggestions aim for in a year.

Default numbers are the builder's call and are labeled "estimate" wherever shown. Admins edit them on the same admin tab as college guidance, with the same form pattern (`src/components/admin/guidance-form.tsx`).

### Inferring the per subject preference

For each core subject, walk the student's classes in that subject in grade order (completed and in progress only). For each step from one class to the next on that subject's map:

- They took the `up` target: PUSH.
- They took the `next` target while they met the rule for the `up` target at the time (eligibility evaluated with only the classes before that year): KEEP.
- They took the `down` target: LIGHTER.
- Otherwise: no signal.

The most recent signal wins. No signal: KEEP. An explicit `push` entry always overrides the inference. The reason text says which: "You stayed at Honors last year" or "You chose this".

### Core subject suggestions

For each future grade `g` (after the current grade) and each core subject:

1. Skip if the Board already has a class in that subject's row for `g`.
2. Find the student's most recent class on that subject's map before `g`, including **planned** classes, so 12th builds on what is planned for 11th. **The engine runs one pass, year by year**: when a year has no class in a subject, its marked pick stands in for the next year's anchor, and that next year's suggestion says "if you take X in 11th". Eligibility for chained picks treats the stand-in as planned (builder's call).
   - **Classes off the maps** (AP Language, AP Literature, AP Capstone Seminar, Honors American Studies, Honors English electives, 12th grade AP sciences, Applied Physics and Engineering, Advanced Topics in Calculus): a small table inside `src/lib/recommend/` says which year and level each one stands for, and which subjects it covers (American Studies covers English and social studies for 11th). Each line cites its PDF page. `maps.ts` and the Pathways page do not change (builder's call).
   - **No anchor and no history**: incoming 8th graders get 9th grade suggestions from the existing starter plan (`buildStarterPlan`): its pick is Stay, its stretch pick is Step up, no Step down. That keeps the Board consistent with onboarding.
   - **Ambiguous map**: math uses the 8th grade answer; if it is UNSURE or empty, a class on the Board that is on only one math map decides; otherwise no math suggestion, and the spot points to the existing 8th grade math question. A class on both math maps follows the map chosen this way. World language uses the language on the Board, then the profile; with neither, no language suggestion beyond the requirement spot (builder's call).
3. Candidates: the `next`, `up` and `down` moves from that cell, kept only if offered in grade `g`, plannable, not archived and not already on the Board. **Within a cell, level decides the option** (builder's call, from the owner's own example of Honors U.S. History I to AP U.S. History II being a move up): in the `next` cell, classes at the student's current level are Stay and higher level classes are Step up (Honors to AP in `h2`, `hp`). Same level classes in one cell (`ap-calculus-bc` and `ap-calculus-ab`, the math electives) are listed side by side under one option; the marked one is the lighter workload weight unless the preference is PUSH. Taking a higher level class from the `next` cell counts as a PUSH signal for inference.
4. Evaluate each candidate with the eligibility engine using the whole Board as context. Locked candidates are dropped. Appealable ones stay, labeled "placement review". A prerequisite that is only planned shows as "depends on your grade in X".
5. Mark one, in this order:
   - Preference PUSH and the step up is not locked: Step up.
   - Preference LIGHTER: Step down if it exists, else Stay.
   - Stay is not eligible under the grade rules but Step down is: Step down, reason names the rule (for example "Staying in Honors needs a B average").
   - Otherwise Stay.
   - Then time: if adding the marked pick would put the year over its time budget and a lighter option exists, mark the lighter one instead and say so ("Lighter because you have not much free time in 11th").
6. Subjects that run out (social studies after 11th, a finished language sequence) produce no core suggestion. Requirement spots that still need a class there fall through to electives below.

The decision order above is the builder's starting point and is open to owner correction at the checkpoint.

### Electives

For each future grade, in this order, until the year reaches its fill target:

1. **Wanted electives**, each placed in the earliest future year it is offered in, not locked, and not already on the Board.
2. **Requirement spots** the Board already shows for that year (arts, life and careers, financial literacy, PE and health, and any core spot not covered above): the best matching class for the spot.
3. **Interest matches**: classes sharing the most interest tags with the student, ties by name.

Excluded: classes on a core subject map (they come from the core logic), locked classes, classes not offered that grade. The Board shows at most 3 elective suggestions per year; the sheet can show more.

Fill target: the year reaches 35 credits (the starter plan's floor) without going over `maxPeriodsPerYear` or 40 credits. Builder's call, owner may change.

### Output shape

`recommend(input) => Suggestion[]`, where each suggestion has: grade, Board row, option kind (`stay | up | down | elective`), course slug, whether it is the marked pick, eligibility label, a short reason, a longer reason for the hint, and its workload weight. Deterministic: the same input always gives the same output in the same order.

## UI

Everything is on the Board (`src/components/board/board.tsx`), owner and editable plans only.

- **Spot tiles** that have a marked suggestion read "Suggested: Honors U.S. History II" instead of only "+ Pick a social studies class". Tapping opens a suggestion sheet.
- **Core years with no requirement spot** (for example a fourth year of math) show a quieter suggestion tile with the same tap behavior. Visual treatment within the design system is the builder's call; it must read as optional.
- **Suggestion sheet**: the Stay, Step up and Step down options with their eligibility labels and one line reasons, the marked one first. One tap adds a class. Below: the subject preference control ("Keep my level / Push me / Lighter") with the inferred reason, and "Pick something else" which opens the existing class picker for that spot.
- **Year column header**: the free time step for that year ("Some free time"), tap to change. A "Fill this year" button adds every marked pick for that year at once. When a year's planned load is over its time budget, the header says "This year looks heavy" with a hint explaining the estimate. Never blocks.
- **Interests and wanted electives**: one entry point on the Board (for example in the Board's tabs area or the legend) opens a sheet to change interest tags and the wanted list. The class page (`/courses/[slug]`) gets an "I want to take this" toggle for plannable electives.
- **Quick remove**: planned class tiles get a small remove button (visible on hover and focus, always on touch, like the catalog's "Move to Other"). It removes right away and shows an Undo notice that re-adds the class in the same year with the same credits and note. If the entry has counselor comments, the button asks to confirm instead of offering Undo, because removing detaches them (`PlanComment.entry` is `SetNull`) and a re-add cannot reattach them (builder's call). Done and taking-now tiles have no quick remove.
- Phone layout must work at 360px.

## Server actions

- `savePlanPrefs(input)`: student roles that own a `StudentProfile`, zod-validated, length limits on `wanted`, unknown slugs dropped. Updates only the caller's profile.
- `saveInterests(slugs)`: same rules, existing interest tags only.
- `addEntries({ planId, entries: [{ courseId, gradeLevel }] })` for "Fill this year": same ownership, editable and `MAX_ENTRIES_PER_PLAN` checks as `addEntry`, all or nothing in one transaction, at most one year's worth of classes per call (`addEntry` is not rate limited today, so neither is this). Approved appeal overrides attach as in `addEntry`.
- Admin `saveWorkload(config)`: ADMIN (and whoever edits guidance today), audited like guidance.

Each has an authorization test: wrong role, someone else's plan or profile, submitted plan.

## Left to the builder

- Default workload weights and budgets.
- Exact copy for reasons, within the tone of the existing Board.
- Visual treatment of suggestion tiles and the quick remove button, within the design system and `/styleguide`.
- Whether the engine runs in one `useMemo` on the Board or is split per year, as long as it stays pure and fast for 226 courses.
- Browser tests: at least adding a suggestion, "Fill this year", changing a subject preference, and quick remove with Undo.

## As built (2026-12-01)

The owner asked on 2026-12-01 for an optional questionnaire and a much more obvious way to reach suggestions. Those two change the UI section above.

- **A loud entry point.** The Board has one banner under the tabs: how many classes are suggested and a primary "See suggestions" button. "Add a class" is no longer the primary button when suggestions are on. This replaces "one entry point in the tabs area or the legend".
- **Questions sheet.** The first time, "See suggestions" opens four optional questions on one screen: interests, free time per year ahead, level per subject ("From my classes", Keep, Push, Lighter) and classes you want. "Skip for now" goes straight to suggestions. "Change my answers" reopens it, and so does "My answers" on the Board. Since 2026-12-09 it also holds the onboarding answers (intended major, 8th grade math, reported grades, language), sent as `about`. It is saved by one action, `saveAnswers`, so there is no separate `saveInterests`.
- **One panel, two views.** The suggestion sheet and the full list are the same component (`src/components/board/suggest-panel.tsx`): opened from a box it shows that subject and year with the level control; opened from the banner it shows every year ahead.
- **Tiles.** A suggestion in a required spot reads "Suggested", one in a box with no spot reads "Idea" and is dimmer. At most 3 elective ideas per year show on the Board.
- **Math in 9th grade** follows the 8th grade class on the chart (p. 36), not the starter plan, because the starter plan's College prep Geometry is not on the Algebra I chart and the chain to 10th grade would stop. English, science, social studies and language still use the starter plan.
- **Classes off the maps**: only AP Capstone Seminar, AP Language, AP Literature, American Studies and Honors American Studies are in the table (`EXTRAS`). 12th grade AP sciences, Applied Physics and Engineering and Advanced Topics in Calculus are not; they can still come up as interest matches or wanted classes.
- **A class that covers two subjects** (American Studies) is listed as an option and never marked automatically.
- **Core spots with no map to follow** (math with no 8th grade answer, a language not chosen yet) keep the plain "Pick a class" spot, and the panel says what is missing. They do not fall through to electives.
- **Wanted classes that fit no year** are listed in the panel with the reason, instead of dropping out.
- **Quick remove with comments** opens the class sheet, whose Remove already asks first. A planned class with hand-changed credits has no quick remove, since Undo could not bring the credits back.
- **Default workload**: College prep 0, Enhanced 0.5, Honors 1, AP 1.5, AP Calculus BC 2. Budgets: Lots 6, Some 4, Not much 2. Stored in tenths.
- **`setWanted`** is the action behind "I want to take this".
- **No current year suggestions.** Only years after the current grade, as designed. A student with no grade in their profile is treated as not started, so every year is ahead.
