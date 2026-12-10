import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";

const mocks = vi.hoisted(() => ({ read: vi.fn(), update: vi.fn(), event: vi.fn() }));
vi.mock("@/lib/db", () => ({ getPrismaClient: () => ({
  $transaction: async (work: (tx: unknown) => unknown) => work({
    prospect: { findMany: mocks.read, update: mocks.update },
    contactEvent: { create: mocks.event },
  }),
}) }));
import { transitionProspects } from "@/lib/prospects";

const config: Parameters<typeof transitionProspects>[1] = {
  fromStatuses: ["approved"], nextStatus: "rejected", eventType: "rejected", note: "fixture",
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.read.mockResolvedValue([{ id: "fixture", status: "approved", lastError: "" }]);
  mocks.event.mockResolvedValue({});
  mocks.update.mockResolvedValue({});
});

describe("contact transitions with isolated concurrent-state fixtures", () => {
  it("does not overwrite a status changed after selection", async () => {
    mocks.update.mockImplementation(async ({ where }) => {
      // The synthetic stored status is now replied; a conditional update must fail.
      if (where.status === "approved") throw Object.assign(new Error("fixture conflict"), { code: "P2025" });
      return {};
    });
    await expect(transitionProspects(["fixture"], config)).rejects.toMatchObject({ code: "P2025" });
    expect(mocks.event).not.toHaveBeenCalled();
  });

  it("records the previous status for an unchanged eligible contact", async () => {
    expect(await transitionProspects(["fixture"], config)).toEqual({ changed: 1, ids: ["fixture"] });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "fixture", status: "approved" } }));
    expect(mocks.event).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      prospectId: "fixture", metadata: expect.objectContaining({ fromStatus: "approved", toStatus: "rejected" }),
    }) }));
  });

  it("rejects contacts already outside the permitted starting states", async () => {
    mocks.read.mockResolvedValue([{ id: "fixture", status: "replied", lastError: "" }]);
    await expect(transitionProspects(["fixture"], config)).rejects.toThrow("No hay registros válidos");
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.event).not.toHaveBeenCalled();
  });

  it("measures 100 simulated concurrent changes without a real database", async () => {
    mocks.update.mockImplementation(async ({ where }) => {
      if (where.status === "approved") throw Object.assign(new Error("fixture conflict"), { code: "P2025" });
      return {};
    });
    let conflicts = 0;
    const start = performance.now();
    for (let index = 0; index < 100; index++) {
      try { await transitionProspects(["fixture"], config); } catch { conflicts++; }
    }
    const evidence = { environment: "mock-only concurrent status fixture", attempts: 100, conflicts,
      simulatedOperations: mocks.read.mock.calls.length + mocks.update.mock.calls.length + mocks.event.mock.calls.length,
      simulatedHistoryWrites: mocks.event.mock.calls.length, realDatabaseQueries: 0,
      elapsedMs: Number((performance.now() - start).toFixed(3)) };
    if (process.env.LEADS_TRANSITION_EVIDENCE) writeFileSync(process.env.LEADS_TRANSITION_EVIDENCE, JSON.stringify(evidence, null, 2));
  });
});
