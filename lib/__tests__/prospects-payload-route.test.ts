import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { writeFileSync } from "node:fs";

const mocks = vi.hoisted(() => ({ create: vi.fn(), db: vi.fn(), forbidden: vi.fn() }));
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
  transitionProspects: mocks.forbidden,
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
