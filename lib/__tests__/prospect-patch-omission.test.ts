import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { writeFileSync } from "node:fs";
const mocks = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("@/lib/prospects", () => ({ updateProspect: mocks.update,
  getProspectDetail: vi.fn(), softDeleteProspect: vi.fn() }));
vi.mock("@/lib/env", () => ({ DATABASE_ENV_KEYS: [], formatMissingEnvError: () => null }));
import { PATCH } from "@/app/api/prospects/[id]/route";
const request = (body: unknown, auth = true) => new NextRequest("http://localhost/api/prospects/fixture", {
  method: "PATCH", body: JSON.stringify(body), headers: { "content-type": "application/json",
    ...(auth ? { authorization: "Bearer fixture-only-key" } : {}) },
});
const context = () => ({ params: Promise.resolve({ id: "fixture" }) });
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("INTERNAL_API_KEY", "fixture-only-key"); mocks.update.mockResolvedValue({ id: "fixture" }); });
afterEach(() => vi.unstubAllEnvs());
it("forwards only supplied valid fields instead of undefined fields that can clear saved data", async () => {
  expect((await PATCH(request({ nextAction: "Revisar propuesta" }), context())).status).toBe(200);
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith("fixture", { nextAction: "Revisar propuesta" });
  expect(mocks.update.mock.calls[0][1]).toStrictEqual({ nextAction: "Revisar propuesta" });
});
it("preserves explicit null to clear a followup", async () => {
  await PATCH(request({ nextFollowupAt: null }), context());
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith("fixture", { nextFollowupAt: null });
});
it("preserves explicit empty values", async () => {
  await PATCH(request({ nextAction: "", owner: "" }), context());
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith("fixture", { nextAction: "", owner: "" });
});
it("requires authentication before invoking updates", async () => {
  expect((await PATCH(request({ nextAction: "fixture" }, false), context())).status).toBe(401);
  expect(mocks.update).not.toHaveBeenCalled();
});
it.each([null, [], [1], true, 42, "fixture"])("rejects non-object PATCH body %j before updates", async (body) => {
  expect((await PATCH(request(body), context())).status).toBe(400);
  expect(mocks.update).not.toHaveBeenCalled();
});
it("rejects malformed JSON before updates", async () => {
  const malformed = new NextRequest("http://localhost/api/prospects/fixture", {
    method: "PATCH", body: "{", headers: { authorization: "Bearer fixture-only-key" },
  });
  expect((await PATCH(malformed, context())).status).toBe(400);
  expect(mocks.update).not.toHaveBeenCalled();
});
it("records malformed request cost without real database access", async () => {
  const start = performance.now();
  for (let i = 0; i < 100; i++) await PATCH(request([]), context());
  if (process.env.LEADS_INVALID_PATCH_EVIDENCE) writeFileSync(process.env.LEADS_INVALID_PATCH_EVIDENCE,
    JSON.stringify({ requests: 100, simulatedUpdates: mocks.update.mock.calls.length,
      realDatabaseQueries: 0, elapsedMs: performance.now() - start }, null, 2));
});
it.each([{}, { unknown: "fixture" }, { owner: 12 }, { nextAction: null }])("rejects objects without editable values %j", async (body) => {
  expect((await PATCH(request(body), context())).status).toBe(400);
  expect(mocks.update).not.toHaveBeenCalled();
});
it("allows a valid value alongside ignored fields", async () => {
  expect((await PATCH(request({ owner: "Ana", unknown: true }), context())).status).toBe(200);
  expect(mocks.update.mock.calls[0][1]).toStrictEqual({ owner: "Ana" });
});
it("records empty edit cost in the isolated route", async () => {
  const start = performance.now();
  for (let i = 0; i < 100; i++) await PATCH(request({}), context());
  if (process.env.LEADS_EMPTY_PATCH_EVIDENCE) writeFileSync(process.env.LEADS_EMPTY_PATCH_EVIDENCE,
    JSON.stringify({ requests: 100, simulatedUpdates: mocks.update.mock.calls.length,
      realDatabaseQueries: 0, elapsedMs: performance.now() - start }, null, 2));
});
it("measures the update boundary for 100 synthetic partial edits", async () => {
  const start = performance.now();
  for (let i = 0; i < 100; i++) await PATCH(request({ nextAction: "fixture" }), context());
  const forwardedFields = Object.keys(mocks.update.mock.calls[0][1]).length;
  if (process.env.LEADS_PATCH_EVIDENCE) writeFileSync(process.env.LEADS_PATCH_EVIDENCE,
    JSON.stringify({ environment: "isolated PATCH with mocked update service", requests: 100,
      forwardedFields, simulatedUpdates: mocks.update.mock.calls.length, realDatabaseQueries: 0,
      elapsedMs: Number((performance.now() - start).toFixed(3)) }, null, 2));
});
