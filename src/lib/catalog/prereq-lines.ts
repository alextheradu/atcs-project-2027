/**
 * The Program of Studies prints a class's requirements as one run-on line ("Placement by ... Prerequisite: ...
 * Co-requisite or prerequisite: ..."). This splits it at those headings so each requirement reads on its own line.
 * Display only: the words are unchanged and no rule is read from them. Pure.
 */
export interface PrereqLine { label?: string; text: string }

// Capitalized headings only, so "a placement exam" inside a sentence is left alone.
const HEADING = /(?:Suggested |Recommended )?Co-?requisites?(?: or [Pp]rerequisites?)?|(?:Suggested |Recommended )?Prerequisites?(?: or [Cc]o-?requisites?)?|Placement by/g;

export function prereqLines(source: string): PrereqLine[] {
  const text = source.trim();
  if (!text) return [];
  const starts = [...text.matchAll(HEADING)].map((m) => m.index).filter((i) => i > 0);
  const parts = [0, ...starts].map((start, i, all) => text.slice(start, all[i + 1]).trim()).filter(Boolean);
  return parts.map((part) => {
    const m = part.match(/^((?:Suggested |Recommended )?(?:Co-?requisites?|Prerequisites?)[^:]{0,24}):\s*([\s\S]+)$/);
    return m ? { label: m[1], text: m[2].trim() } : { text: part };
  });
}
