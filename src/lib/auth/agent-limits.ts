/** Agent token limits and choices. No imports, so the settings screen can use them in the browser. */

export const AGENT_SCOPES = ["READ", "WRITE"] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];

/** Who may use agent tokens at all. An admin picks this in Admin settings. */
export const AGENT_ACCESS_MODES = ["OFF", "ADMINS", "STAFF", "EVERYONE"] as const;
export type AgentAccessMode = (typeof AGENT_ACCESS_MODES)[number];
export const AGENT_ACCESS_KEY = "agentAccess";
/** Until an admin chooses otherwise, only admins can connect an agent. */
export const DEFAULT_AGENT_ACCESS: AgentAccessMode = "ADMINS";

export const TOKEN_LIFETIME_DAYS = [7, 30, 90, 365] as const;
export const DEFAULT_TOKEN_LIFETIME_DAYS = 90;
export const MAX_TOKENS_PER_USER = 5;
export const MAX_TOKEN_NAME = 60;
