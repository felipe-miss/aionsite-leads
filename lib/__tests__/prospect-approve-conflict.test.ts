import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { writeFileSync } from "node:fs";
const mocks = vi.hoisted(() => ({ approve: vi.fn() }));
vi.mock("@/lib/prospects", () => ({ approveProspect: mocks.approve }));
vi.mock("@/lib/env", () => ({ DATABASE_ENV_KEYS: [], formatMissingEnvError: () => null }));
import { POST } from "@/app/api/prospects/[id]/approve/route";
const request = (auth = true) => new NextRequest("http://localhost/api/prospects/fixture/approve", {
  method: "POST", headers: auth ? { authorization: "Bearer fixture-only-key" } : {},
});
const context = () => ({ params: Promise.resolve({ id: "fixture" }) });
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("INTERNAL_API_KEY", "fixture-only-key"); });
afterEach(() => vi.unstubAllEnvs());

it("rejects unauthenticated requests before any contact operation", async () => {
  expect((await POST(request(false), context())).status).toBe(401);
  expect(mocks.approve).not.toHaveBeenCalled();
});
it("returns a safe conflict instead of internal details after a concurrent state change", async () => {
  mocks.approve.mockRejectedValue(Object.assign(new Error("private database details"), { code: "P2025" }));
  const response = await POST(request(), context());
  expect(response.status).toBe(409);
  const body = await response.json();
  expect(body.error.code).toBe("PROSPECT_CONFLICT");
  expect(body.error.message).toContain("Actualiza");
  expect(body.error.message).not.toContain("private database details");
});
it("preserves successful responses", async () => {
  mocks.approve.mockResolvedValue({ changed: 1, ids: ["fixture"] });
  const response = await POST(request(), context());
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ ok: true, result: { changed: 1 } });
  expect(mocks.approve).toHaveBeenCalledExactlyOnceWith("fixture");
});
it("preserves existing validation error responses", async () => {
  mocks.approve.mockRejectedValue(new Error("No hay registros válidos para esa acción."));
  const response = await POST(request(), context());
  expect(response.status).toBe(400);
  expect((await response.json()).error.code).toBe("PROSPECT_APPROVE_FAILED");
});
it("measures 100 simulated conflict requests with no database", async () => {
  mocks.approve.mockRejectedValue(Object.assign(new Error("fixture"), { code: "P2025" }));
  let conflicts = 0;
  const start = performance.now();
  for (let i = 0; i < 100; i++) if ((await POST(request(), context())).status === 409) conflicts++;
  if (process.env.LEADS_APPROVE_EVIDENCE) writeFileSync(process.env.LEADS_APPROVE_EVIDENCE,
    JSON.stringify({ environment: "isolated approval route; synthetic auth; mocked service", requests: 100,
      conflicts, simulatedOperations: mocks.approve.mock.calls.length, realDatabaseQueries: 0,
      elapsedMs: Number((performance.now() - start).toFixed(3)) }, null, 2));
});
