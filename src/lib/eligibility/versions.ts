/**
 * Requirements change from one Program of Studies to the next. A student who planned under the earlier
 * requirements keeps them, and the class is never copied to hold two versions: one course, two rule sets,
 * and the last graduating class the earlier set still applies to. Pure.
 */

export interface VersionedRules {
  /** The current rule tree, as stored. */
  rules: unknown;
  /** The rule tree before the last change. Null can also mean "there was no rule before". */
  priorRules?: unknown;
  /** Students graduating in this year or earlier keep `priorRules`. Null or missing: everyone is on `rules`. */
  priorRulesThroughGradYear?: number | null;
}

/** True when this student is still on the earlier requirements. Unknown graduation year means the current ones. */
export function onEarlierRules(course: VersionedRules, gradYear: number | null | undefined): boolean {
  const through = course.priorRulesThroughGradYear;
  return through != null && gradYear != null && gradYear <= through;
}

/** The stored rule tree that applies to a student graduating in `gradYear`. Parse it with `parseRule`. */
export function rulesFor(course: VersionedRules, gradYear: number | null | undefined): unknown {
  return onEarlierRules(course, gradYear) ? (course.priorRules ?? null) : course.rules;
}
