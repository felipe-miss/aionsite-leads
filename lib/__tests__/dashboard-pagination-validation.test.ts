import { beforeEach, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
const mocks = vi.hoisted(() => ({ db: vi.fn(), list: vi.fn(), count: vi.fn() }));
vi.mock("@/lib/db", () => ({ getPrismaClient: mocks.db }));
vi.mock("@/lib/automation", () => ({ getNextProspectingCrawlAt: vi.fn() }));
import { getPaginatedProspects, getProspectsByStatuses } from "@/lib/dashboard";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.db.mockReturnValue({ prospect: { findMany: mocks.list, count: mocks.count } });
  mocks.list.mockResolvedValue([]); mocks.count.mockResolvedValue(0);
});
for (const load of [getPaginatedProspects, getProspectsByStatuses]) {
  it.each([[Infinity, 25], [NaN, 25], [0, 25], [-1, 25], [1.5, 25], [1, 0], [1, Infinity], [1, 2.5], [Number.MAX_SAFE_INTEGER, 25]])("rejects invalid page %s / size %s before persistence", async (page, pageSize) => {
    await expect(load({ statuses: ["followup"], page, pageSize })).rejects.toThrow("La paginación no es válida.");
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("preserves valid offsets, filters and stable ordering", async () => {
    await load({ statuses: ["followup"], page: 3, pageSize: 25 });
    expect(mocks.list).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      skip: 50, take: 25, where: { status: { in: ["followup"] } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }));
  });
  it("preserves missing and assigned next steps across dashboard serialization", async () => {
    const at = new Date("2026-12-01T12:00:00Z");
    const base = { name: "Fixture", email: "", phone: "", website: "", rating: "", type: "restaurant",
      createdAt: at, updatedAt: at, lastCheckedAt: at, status: "followup" };
    mocks.list.mockResolvedValue([
      { ...base, id: "missing-action", nextAction: "", owner: "", nextFollowupAt: null },
      { ...base, id: "assigned-action", nextAction: "Revisar propuesta", owner: "Ana", nextFollowupAt: at },
    ]);
    mocks.count.mockResolvedValue(2);
    const result = await load({ statuses: ["followup"], page: 1, pageSize: 25 });
    expect(result.totalCount).toBe(2);
    expect(result.items).toMatchObject([
      { id: "missing-action", nextAction: "", owner: "", nextFollowupAt: null, status: "followup" },
      { id: "assigned-action", nextAction: "Revisar propuesta", owner: "Ana", nextFollowupAt: at.toISOString(), status: "followup" },
    ]);
    expect(mocks.list.mock.calls[0][0].select).toMatchObject({ nextAction: true, owner: true, nextFollowupAt: true, status: true });
  });
}
it("preserves intentionally unpaginated reads", async () => {
  await getProspectsByStatuses({ statuses: ["followup"] });
  expect(mocks.list.mock.calls[0][0]).not.toHaveProperty("take");
  expect(mocks.count).not.toHaveBeenCalled();
});
it.each([{ page: 2 }, { pageSize: 25 }])("rejects partial pagination %j instead of reading every contact", async partial => {
  await expect(getProspectsByStatuses({ statuses: ["followup"], ...partial })).rejects.toThrow("La paginación no es válida.");
  expect(mocks.db).not.toHaveBeenCalled();
});
it.each(["scheduledOnly", "unscheduledOnly"] as const)("keeps %s identical in page and count filters", async filter => {
  await getProspectsByStatuses({ statuses: ["ready"], page: 2, pageSize: 25, [filter]: true, orderBy: "lastCheckedAt" });
  const query = mocks.list.mock.calls[0][0];
  expect(query).toMatchObject({ skip: 25, take: 25, orderBy: [{ lastCheckedAt: "desc" }, { id: "asc" }] });
  expect(query.where.status).toStrictEqual({ in: ["ready"] });
  if (filter === "scheduledOnly") expect(query.where.scheduledSendAt.gt).toBeInstanceOf(Date);
  else expect(query.where.scheduledSendAt).toBeNull();
  expect(mocks.count).toHaveBeenCalledExactlyOnceWith({ where: query.where });
});
it("preserves total when a valid page exceeds the available records", async () => {
  mocks.count.mockResolvedValue(12);
  expect(await getProspectsByStatuses({ statuses: ["followup"], page: 1000, pageSize: 25 })).toStrictEqual({ items: [], totalCount: 12 });
  expect(mocks.list.mock.calls[0][0]).toMatchObject({ skip: 24975, take: 25 });
});
it("measures invalid pagination without real queries", async () => {
  const start = performance.now();
  for (let i = 0; i < 100; i++) {
    try { await getPaginatedProspects({ statuses: ["followup"], page: Infinity, pageSize: 25 }); } catch {}
  }
  if (process.env.LEADS_PAGE_EVIDENCE) writeFileSync(process.env.LEADS_PAGE_EVIDENCE,
    JSON.stringify({ requests: 100, simulatedQueries: mocks.list.mock.calls.length + mocks.count.mock.calls.length,
      realQueries: 0, elapsedMs: performance.now() - start }, null, 2));
});
