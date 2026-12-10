import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { writeFileSync } from "node:fs";

const mocks = vi.hoisted(() => ({ create: vi.fn(), db: vi.fn(), forbidden: vi.fn(), transition: vi.fn() }));
vi.mock("@/lib/db", () => ({ getPrismaClient: mocks.db }));
vi.mock("@/lib/env", () => ({ DATABASE_ENV_KEYS: [], formatMissingEnvError: () => null }));
vi.mock("@/lib/prospects", () => ({
  createProspect: mocks.create,
  autoPrepareProspectsForOutreach: mocks.forbidden,
  approveProspect: mocks.forbidden,
  generateProspectDraft: mocks.forbidden,
  listProspects: mocks.forbidden,
  parseLimit: mocks.forbidden,
  parseProspectStatus: mocks.forbidden,
  transitionProspects: mocks.transition,
}));
import { POST } from "@/app/api/prospects/route";

function request(body: string, authenticated = true) {
  return new NextRequest("http://localhost/api/prospects", { method: "POST", body,
    headers: { "content-type": "application/json",
      ...(authenticated ? { authorization: "Bearer isolated-test-key" } : {}) } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("INTERNAL_API_KEY", "isolated-test-key");
  mocks.create.mockResolvedValue({ id: "synthetic-contact", name: "Prueba", email: "" });
  mocks.db.mockImplementation(() => { throw new Error("Real database access forbidden in this test"); });
});
afterEach(() => vi.unstubAllEnvs());

describe("contact payload boundary in isolated test environment", () => {
  it("returns a safe conflict response when a selected contact changes concurrently", async () => {
    mocks.db.mockReturnValue({});
    mocks.transition.mockRejectedValue(Object.assign(new Error("private database details"), { code: "P2025" }));
    const response = await POST(request('{"action":"rejectRecords","ids":["fixture"]}'));
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body).toMatchObject({ ok: false, error: { code: "PROSPECT_CONFLICT" } });
    expect(body.error.message).not.toContain("private database details");
    expect(body.error.message).toContain("Actualiza");
  });

  it("measures 100 simulated conflict responses without a database", async () => {
    mocks.db.mockReturnValue({});
    mocks.transition.mockRejectedValue(Object.assign(new Error("fixture conflict"), { code: "P2025" }));
    const start = performance.now();
    let conflicts = 0;
    for (let index = 0; index < 100; index++) {
      if ((await POST(request('{"action":"rejectRecords","ids":["fixture"]}'))).status === 409) conflicts++;
    }
    if (process.env.LEADS_CONFLICT_EVIDENCE) writeFileSync(process.env.LEADS_CONFLICT_EVIDENCE,
      JSON.stringify({ environment: "isolated route with mocked transition", requests: 100, conflicts,
        simulatedOperations: mocks.transition.mock.calls.length, realDatabaseQueries: 0,
        elapsedMs: Number((performance.now() - start).toFixed(3)) }, null, 2));
  });

  it.each([undefined, [], "p1", [null], [1], [""], [" "]])(
    "rejects invalid bulk selection %j before accessing data", async ids => {
      const response = await POST(request(JSON.stringify({ action: "rejectRecords", ids })));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "INVALID_IDS" } });
      expect(mocks.db).not.toHaveBeenCalled();
      expect(mocks.transition).not.toHaveBeenCalled();
      expect(mocks.forbidden).not.toHaveBeenCalled();
    }
  );

  it("deduplicates valid contact IDs while preserving their order", async () => {
    mocks.db.mockReturnValue({});
    mocks.transition.mockResolvedValue({ changed: 2 });
    const response = await POST(request(JSON.stringify({ action: "rejectRecords", ids: ["p2", "p1", "p2"] })));
    expect(response.status).toBe(200);
    expect(mocks.transition).toHaveBeenCalledExactlyOnceWith(["p2", "p1"], expect.any(Object));
    expect(mocks.forbidden).not.toHaveBeenCalled();
  });

  it("measures rejection of 100 malformed bulk selections with simulated data access", async () => {
    mocks.db.mockReturnValue({});
    mocks.transition.mockResolvedValue({ changed: 0 });
    const start = performance.now();
    let rejected = 0;
    for (let index = 0; index < 100; index++) {
      const response = await POST(request(JSON.stringify({ action: "rejectRecords", ids: [null] })));
      if (response.status === 400) rejected++;
    }
    const evidence = { environment: "mock-only; synthetic IDs", requests: 100, rejected,
      simulatedClientAccesses: mocks.db.mock.calls.length,
      simulatedTransitions: mocks.transition.mock.calls.length, realDatabaseQueries: 0,
      elapsedMs: Number((performance.now() - start).toFixed(3)) };
    if (process.env.LEADS_IDS_EVIDENCE) writeFileSync(process.env.LEADS_IDS_EVIDENCE, JSON.stringify(evidence, null, 2));
    expect(mocks.forbidden).not.toHaveBeenCalled();
  });

  it.each(["null", "[]", '"texto"', "true", "123", "{"])(
    "rejects malformed or non-object JSON %s before any contact operation", async body => {
      const response = await POST(request(body));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, error: { code: "INVALID_PAYLOAD" } });
      expect(mocks.create).not.toHaveBeenCalled();
      expect(mocks.db).not.toHaveBeenCalled();
      expect(mocks.forbidden).not.toHaveBeenCalled();
    }
  );

  it("authenticates before reading the body or performing any contact operation", async () => {
    const input = request("null", false);
    const parse = vi.spyOn(input, "json");
    expect((await POST(input)).status).toBe(401);
    expect(parse).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("preserves valid object requests without generating drafts or sending messages", async () => {
    expect((await POST(request('{"name":"Prueba"}'))).status).toBe(201);
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: "Prueba" }));
    expect(mocks.forbidden).not.toHaveBeenCalled();
  });

  it("measures 100 invalid requests without a real database", async () => {
    const start = performance.now();
    let rejected = 0;
    let thrown = 0;
    for (let index = 0; index < 100; index++) {
      try { if ((await POST(request("null"))).status === 400) rejected++; }
      catch { thrown++; }
    }
    const evidence = { environment: "mock-only; actual auth with synthetic key", requests: 100,
      rejected, thrown, databaseCalls: mocks.db.mock.calls.length,
      contactOperations: mocks.create.mock.calls.length,
      elapsedMs: Number((performance.now() - start).toFixed(3)) };
    if (process.env.LEADS_PAYLOAD_EVIDENCE) writeFileSync(process.env.LEADS_PAYLOAD_EVIDENCE, JSON.stringify(evidence, null, 2));
    expect(evidence.databaseCalls).toBe(0);
    expect(mocks.forbidden).not.toHaveBeenCalled();
  });
});
