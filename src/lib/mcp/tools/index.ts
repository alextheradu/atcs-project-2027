import type { Tool } from "./define";
import { READ_TOOLS } from "./read";
import { WRITE_TOOLS } from "./write";

export type { Tool } from "./define";
export const TOOLS: Tool[] = [...READ_TOOLS, ...WRITE_TOOLS];
