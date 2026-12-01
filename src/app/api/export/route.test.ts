import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", async () => {
  const g = await import("@/lib/auth/guards");
  return {
    ForbiddenError: g.ForbiddenError,
    UnauthenticatedError: g.UnauthenticatedError,
    requireUser: async () => {
      if (!state.user) throw new g.UnauthenticatedError();
      return state.user;
    },
  };
});
vi.mock("@/lib/audit", () => ({ writeAudit: vi.fn() }));
const exp = vi.hoisted(() => ({ buildExport: vi.fn() }));
vi.mock("@/lib/export", () => exp);

import { writeAudit } from "@/lib/audit";
import { GET } from "./route";

let n = 0;
const req = (headers: Record<string, string> = {}) => new Request("http://localhost/api/export", { headers });

beforeEach(() => {
  vi.clearAllMocks();
  // A new id each test, so the shared in-memory limiter starts empty.
  state.user = { id: `export-user-${++n}`, role: "STUDENT", departments: [], email: "s@pascack.org", name: null };
  exp.buildExport.mockResolvedValue({ user: { name: "Test Student" } });
});

describe("GET /api/export", () => {
  it("answers 401 with no session and builds nothing", async () => {
    state.user = null;
    expect((await GET(req())).status).toBe(401);
    expect(exp.buildExport).not.toHaveBeenCalled();
  });
  it("exports only the signed-in person, whatever the address says", async () => {
    const id = (state.user as { id: string }).id;
    const res = await GET(new Request("http://localhost/api/export?userId=someone-else"));
    expect(res.status).toBe(200);
    expect(exp.buildExport).toHaveBeenCalledTimes(1);
    expect(exp.buildExport).toHaveBeenCalledWith(id);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(writeAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "user.data_exported", entityId: id }));
  });
  it("stops after five in an hour with 429 and a Retry-After", async () => {
    for (let i = 0; i < 5; i++) expect((await GET(req())).status).toBe(200);
    const res = await GET(req());
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(exp.buildExport).toHaveBeenCalledTimes(5);
  });
  it("refuses a request started by another site, before it counts against the limit", async () => {
    for (let i = 0; i < 8; i++) expect((await GET(req({ "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect(exp.buildExport).not.toHaveBeenCalled();
    expect((await GET(req({ "sec-fetch-site": "same-origin" }))).status).toBe(200);
    expect((await GET(req({ "sec-fetch-site": "none" }))).status).toBe(200);
  });
});
