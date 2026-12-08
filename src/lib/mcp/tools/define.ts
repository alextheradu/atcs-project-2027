import { z } from "zod";
import type { SessionUser } from "@/lib/auth/guards";
import type { Role } from "@/lib/auth/policy";

export const EVERYONE: readonly Role[] = ["STUDENT", "INCOMING", "COUNSELOR", "SUPERVISOR", "ADMIN"];
/** The student workspace, which admins can use on their own data too. */
export const STUDENTS: readonly Role[] = ["STUDENT", "INCOMING", "ADMIN"];
export const STAFF: readonly Role[] = ["COUNSELOR", "SUPERVISOR", "ADMIN"];
export const PLAN_REVIEWERS: readonly Role[] = ["COUNSELOR", "ADMIN"];
export const APPEAL_DECIDERS: readonly Role[] = ["SUPERVISOR", "ADMIN"];
export const RULE_EDITORS: readonly Role[] = ["SUPERVISOR", "ADMIN"];
export const ADMINS: readonly Role[] = ["ADMIN"];

export interface Tool {
  name: string;
  title: string;
  description: string;
  /**
   * Who is shown the tool. This only keeps the list short and relevant: the real check is the
   * requireRole() and ownership test inside the server action or reader the tool calls.
   */
  roles: readonly Role[];
  /** Changes something. A read token cannot call it. */
  write: boolean;
  /** Cannot be undone. Passed to the client as a hint so it can ask the person first. */
  destructive: boolean;
  input: z.ZodType;
  run(args: unknown, user: SessionUser): Promise<unknown>;
}

interface Def<S extends z.ZodType> {
  name: string;
  title: string;
  description: string;
  roles: readonly Role[];
  destructive?: boolean;
  input?: S;
  run(args: z.infer<S>, user: SessionUser): Promise<unknown>;
}

const none = z.object({});
const make = <S extends z.ZodType>(d: Def<S>, write: boolean): Tool => ({
  name: d.name, title: d.title, description: d.description, roles: d.roles, write, destructive: d.destructive ?? false,
  input: d.input ?? none, run: d.run as Tool["run"],
});

/** A tool that only looks. */
export const read = <S extends z.ZodType = typeof none>(d: Def<S>): Tool => make(d, false);
/** A tool that changes something. Each one calls an existing server action. */
export const write = <S extends z.ZodType = typeof none>(d: Def<S>): Tool => make(d, true);

export const id = z.string().regex(/^[a-z0-9]{1,64}$/i, "Not a valid id.");
export const slug = z.string().regex(/^[a-z0-9-]{1,120}$/, "Not a valid course slug.");
