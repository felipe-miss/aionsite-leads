import { beforeEach, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
const mocks = vi.hoisted(() => ({ db: vi.fn() }));
vi.mock("@/lib/db", () => ({ getPrismaClient: mocks.db }));
import { updateProspect } from "@/lib/prospects";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.db.mockImplementation(() => { throw new Error("isolated database boundary"); });
});
it.each(["no-es-fecha", "2026-99-99", "Invalid Date"])("rejects invalid next followup %s before database access", async value => {
  await expect(updateProspect("fixture", { nextFollowupAt: value })).rejects.toThrow("La fecha de seguimiento no es válida.");
  expect(mocks.db).not.toHaveBeenCalled();
});
it.each([undefined, null, "", "2026-11-25T15:00:00Z"])("allows existing optional/date contract %j through validation", async value => {
  await expect(updateProspect("fixture", { nextFollowupAt: value })).rejects.toThrow("isolated database boundary");
  expect(mocks.db).toHaveBeenCalledTimes(1);
});
it("measures 100 invalid followup dates with no real database", async () => {
  const start = performance.now();
  let validationErrors = 0;
  for (let index = 0; index < 100; index++) {
    try { await updateProspect("fixture", { nextFollowupAt: "no-es-fecha" }); }
    catch (error) { if (error instanceof Error && error.message === "La fecha de seguimiento no es válida.") validationErrors++; }
  }
  if (process.env.LEADS_FOLLOWUP_EVIDENCE) writeFileSync(process.env.LEADS_FOLLOWUP_EVIDENCE,
    JSON.stringify({ environment: "isolated service with forbidden database boundary", attempts: 100,
      validationErrors, simulatedClientAccesses: mocks.db.mock.calls.length, realDatabaseQueries: 0,
      elapsedMs: Number((performance.now() - start).toFixed(3)) }, null, 2));
});
const milestoneFields = ["meetingAt", "proposalAt", "closedAt"] as const;
const milestoneLabels = { meetingAt: "reunión", proposalAt: "propuesta", closedAt: "cierre" };
for (const field of milestoneFields) {
  it.each(["no-es-fecha", "2026-99-99", "Invalid Date"])(`rejects invalid ${field} %s before database access`, async value => {
    await expect(updateProspect("fixture", { [field]: value })).rejects.toThrow(`La fecha de ${milestoneLabels[field]} no es válida.`);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it.each([undefined, null, "", "2026-12-01T15:00:00Z"])(`preserves optional ${field} contract %j`, async value => {
    await expect(updateProspect("fixture", { [field]: value })).rejects.toThrow("isolated database boundary");
    expect(mocks.db).toHaveBeenCalledTimes(1);
  });
}
it("measures invalid milestone validation without a real database", async () => {
  const start = performance.now();
  let validationErrors = 0;
  for (let i = 0; i < 100; i++) {
    try { await updateProspect("fixture", { meetingAt: "no-es-fecha" }); }
    catch (error) { if (error instanceof Error && error.message === "La fecha de reunión no es válida.") validationErrors++; }
  }
  if (process.env.LEADS_MILESTONE_EVIDENCE) writeFileSync(process.env.LEADS_MILESTONE_EVIDENCE,
    JSON.stringify({ attempts: 100, validationErrors, simulatedClientAccesses: mocks.db.mock.calls.length,
      realDatabaseQueries: 0, elapsedMs: performance.now() - start }, null, 2));
});
