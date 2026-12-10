import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { writeFileSync } from "node:fs";
const mocks = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/db", () => ({ getPrismaClient: () => ({ prospect: { findUnique: mocks.read } }) }));
vi.mock("@/lib/env", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/env")>(), DATABASE_ENV_KEYS: [], formatMissingEnvError: () => null }));
import { getProspectDetail } from "@/lib/prospects";
import { GET } from "@/app/api/prospects/[id]/route";
const at = new Date("2026-12-01T12:00:00Z");
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("INTERNAL_API_KEY", "history-fixture-key");
  mocks.read.mockImplementation(async ({ select }) => {
    const events = Array.from({ length: 12 }, (_, i) => ({ id: `event-${String(i).padStart(2, "0")}`, createdAt: at, eventType: "updated_manual", metadata: {} }));
    // Simulate two legal storage orders for identical timestamps.
    if (mocks.read.mock.calls.length % 2 === 0) events.reverse();
    if (Array.isArray(select.contactEvents.orderBy) && select.contactEvents.orderBy.some((key: { id?: string }) => key.id === "asc")) events.sort((a, b) => a.id.localeCompare(b.id));
    return { id: "fixture", name: "Prueba", email: "", phone: "", website: "", rating: "", type: "restaurant", status: "generated",
      createdAt: at, lastCheckedAt: at, updatedAt: at, run: null, contactEvents: events.slice(0, select.contactEvents.take) };
  });
});
afterEach(() => vi.unstubAllEnvs());
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const request = (authorization?: string) => new NextRequest("http://localhost/api/prospects/fixture", {
  headers: authorization ? { authorization } : {},
});
it.each([undefined, "Bearer wrong-fixture-key"])("protects detail history before persistence with auth %j", async authorization => {
  expect((await GET(request(authorization), context("fixture"))).status).toBe(401);
  expect(mocks.read).not.toHaveBeenCalled();
});
it("returns 404 for missing contact using only the requested id", async () => {
  mocks.read.mockResolvedValue(null);
  const response = await GET(request("Bearer history-fixture-key"), context("missing-fixture"));
  expect(response.status).toBe(404);
  expect(mocks.read.mock.calls[0][0].where).toStrictEqual({ id: "missing-fixture" });
});
it("returns a safe 500 for persistence failures instead of a misleading 404", async () => {
  mocks.read.mockRejectedValue(new Error("private-fixture persistence details"));
  const response = await GET(request("Bearer history-fixture-key"), context("fixture"));
  expect(response.status).toBe(500);
  expect(await response.json()).toStrictEqual({ ok: false, error: {
    code: "PROSPECT_GET_FAILED", message: "No se pudo obtener el prospecto.", details: null,
  } });
});
it("measures synthetic detail failures", async () => {
  mocks.read.mockRejectedValue(new Error("private-fixture persistence details"));
  let disclosed = 0, serverErrors = 0;
  const start = performance.now();
  for (let i = 0; i < 100; i++) {
    const response = await GET(request("Bearer history-fixture-key"), context("fixture"));
    if (response.status === 500) serverErrors++;
    if ((await response.text()).includes("private-fixture")) disclosed++;
  }
  if (process.env.LEADS_DETAIL_ERROR_EVIDENCE) writeFileSync(process.env.LEADS_DETAIL_ERROR_EVIDENCE,
    JSON.stringify({ requests: 100, disclosed, serverErrors, simulatedQueries: mocks.read.mock.calls.length,
      realQueries: 0, elapsedMs: performance.now() - start }, null, 2));
});
it("preserves different event timestamps through authenticated detail serialization", async () => {
  const base = mocks.read.getMockImplementation()!;
  mocks.read.mockImplementation(async args => {
    const record = await base(args);
    record.contactEvents = record.contactEvents.slice(0, 2).map((event: { createdAt: Date }, i: number) => ({ ...event,
      createdAt: new Date(at.getTime() - i * 1000) }));
    return record;
  });
  const response = await GET(request("Bearer history-fixture-key"), context("fixture"));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.item.contactEvents.map((event: { createdAt: string }) => event.createdAt)).toStrictEqual([
    at.toISOString(), new Date(at.getTime() - 1000).toISOString(),
  ]);
  expect(mocks.read.mock.calls[0][0].select.contactEvents).toMatchObject({
    take: 10, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
});
it("keeps the same ten events when timestamps tie and storage order changes", async () => {
  const first = await getProspectDetail("fixture");
  const second = await getProspectDetail("fixture");
  expect(first.contactEvents).toHaveLength(10);
  expect(second.contactEvents).toStrictEqual(first.contactEvents);
  expect(first.contactEvents[0].createdAt).toBe(at.toISOString());
  expect(mocks.read.mock.calls[0][0].where).toStrictEqual({ id: "fixture" });
});
it("measures repeated history reads using only synthetic data", async () => {
  const start = performance.now();
  for (let i = 0; i < 100; i++) await getProspectDetail("fixture");
  if (process.env.LEADS_HISTORY_EVIDENCE) writeFileSync(process.env.LEADS_HISTORY_EVIDENCE,
    JSON.stringify({ reads: 100, simulatedQueries: mocks.read.mock.calls.length, realQueries: 0,
      elapsedMs: performance.now() - start }, null, 2));
});
