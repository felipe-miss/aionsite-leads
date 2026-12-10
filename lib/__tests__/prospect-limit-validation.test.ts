import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { writeFileSync } from "node:fs";
const mocks = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/lib/db", () => ({ getPrismaClient: () => ({ prospect: { findMany: mocks.list } }) }));
vi.mock("@/lib/env", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/env")>(), DATABASE_ENV_KEYS: [], formatMissingEnvError: () => null }));
import { GET } from "@/app/api/prospects/route";
import { parseLimit } from "@/lib/prospects";
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("INTERNAL_API_KEY", "fixture-only-key"); mocks.list.mockResolvedValue([]); });
afterEach(() => vi.unstubAllEnvs());
const request = (limit: string) => new NextRequest(`http://localhost/api/prospects?limit=${encodeURIComponent(limit)}`, {
  headers: { authorization: "Bearer fixture-only-key" },
});
it.each(["2.5", "10junk", "1e2", "0x10", "Infinity", "-1", "0", "9007199254740993"])("rejects invalid integer limit %s before database access", async value => {
  expect(parseLimit(value)).toBeNull();
  expect((await GET(request(value))).status).toBe(400);
  expect(mocks.list).not.toHaveBeenCalled();
});
it.each([[null, 20], ["", 20], ["1", 1], [" 25 ", 25], ["101", 100], ["0010", 10]] as const)("preserves valid/default limit %j", (value, expected) => {
  expect(parseLimit(value)).toBe(expected);
});
it("measures invalid limit requests with simulated persistence", async () => {
  const start = performance.now();
  let rejected = 0;
  for (let i = 0; i < 100; i++) if ((await GET(request("10junk"))).status === 400) rejected++;
  if (process.env.LEADS_LIMIT_EVIDENCE) writeFileSync(process.env.LEADS_LIMIT_EVIDENCE,
    JSON.stringify({ requests: 100, rejected, simulatedQueries: mocks.list.mock.calls.length,
      realQueries: 0, elapsedMs: performance.now() - start }, null, 2));
});
it.each([undefined, "Bearer wrong-fixture-key"])("rejects missing/incorrect auth before querying or revealing filter validation", async authorization => {
  const response = await GET(new NextRequest("http://localhost/api/prospects?limit=10junk&status=invalid", {
    headers: authorization ? { authorization } : {},
  }));
  expect(response.status).toBe(401);
  expect((await response.json()).error.code).toBe("UNAUTHORIZED");
  expect(mocks.list).not.toHaveBeenCalled();
});
it("rejects invalid status without querying", async () => {
  const req = request("25");
  req.nextUrl.searchParams.set("status", "invalid-fixture-status");
  const response = await GET(req);
  expect(response.status).toBe(400);
  expect((await response.json()).error.code).toBe("INVALID_STATUS");
  expect(mocks.list).not.toHaveBeenCalled();
});
it.each(["generated", "followup", "replied", "closed"])("forwards exact valid status %s and capped limit", async status => {
  const req = request("101");
  req.nextUrl.searchParams.set("status", status);
  expect((await GET(req)).status).toBe(200);
  expect(mocks.list).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ where: { status }, take: 100 }));
});
it("keeps default list bounded when no filters are supplied", async () => {
  const req = request("20");
  req.nextUrl.searchParams.delete("limit");
  expect((await GET(req)).status).toBe(200);
  expect(mocks.list).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ where: undefined, take: 20 }));
});
it("does not expose persistence errors in list responses", async () => {
  mocks.list.mockRejectedValue(new Error("private-fixture database query details"));
  const response = await GET(request("20"));
  expect(response.status).toBe(500);
  expect(await response.json()).toStrictEqual({ ok: false, error: {
    code: "PROSPECT_LIST_FAILED", message: "No se pudieron listar los prospectos.", details: null,
  } });
});
it("measures synthetic list failures and error disclosure", async () => {
  mocks.list.mockRejectedValue(new Error("private-fixture database query details"));
  const start = performance.now();
  let disclosed = 0;
  for (let i = 0; i < 100; i++) {
    const response = await GET(request("20"));
    if ((await response.text()).includes("private-fixture")) disclosed++;
  }
  if (process.env.LEADS_LIST_ERROR_EVIDENCE) writeFileSync(process.env.LEADS_LIST_ERROR_EVIDENCE,
    JSON.stringify({ requests: 100, disclosed, simulatedQueries: mocks.list.mock.calls.length,
      realQueries: 0, elapsedMs: performance.now() - start }, null, 2));
});
it("keeps the same limited contacts across tied creation dates", async () => {
  const at = new Date("2026-12-01T12:00:00Z");
  mocks.list.mockImplementation(async ({ orderBy, take }) => {
    const records = ["a", "b", "c"].map(id => ({ id, name: "Fixture", email: "", phone: "", website: "", rating: "",
      type: "restaurant", status: "followup", createdAt: at, updatedAt: at, lastCheckedAt: at }));
    // Equal-date rows may arrive in either physical order without a unique tie-breaker.
    if (mocks.list.mock.calls.length % 2 === 0) records.reverse();
    if (Array.isArray(orderBy) && orderBy.some((key: { id?: string }) => key.id === "asc")) records.sort((a, b) => a.id.localeCompare(b.id));
    return records.slice(0, take);
  });
  const first = await (await GET(request("2"))).json();
  const second = await (await GET(request("2"))).json();
  expect(first.items).toHaveLength(2);
  expect(second.items).toStrictEqual(first.items);
});
