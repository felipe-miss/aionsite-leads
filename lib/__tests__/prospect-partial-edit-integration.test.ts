import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { writeFileSync } from "node:fs";
const mocks = vi.hoisted(() => ({ read: vi.fn(), pool: vi.fn(), update: vi.fn(), event: vi.fn() }));
vi.mock("@/lib/db", () => ({ getPrismaClient: () => ({
  prospect: { findUnique: mocks.read, findMany: mocks.pool },
  $transaction: async (work: (tx: unknown) => unknown) => work({
    prospect: { update: mocks.update }, contactEvent: { create: mocks.event },
  }),
}) }));
import { PATCH } from "@/app/api/prospects/[id]/route";
let stored: Record<string, unknown>;
const followup = new Date("2026-12-01T15:00:00Z");
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("INTERNAL_API_KEY", "isolated-fixture-key");
  vi.stubEnv("DATABASE_URL", "postgresql://fixture:fixture@fixture.invalid/test");
  stored = { id: "fixture", name: "Negocio de prueba", contactName: "Ana", city: "Mérida",
    type: "restaurant", email: "", phone: "", website: "", rating: "4.5", status: "generated",
    owner: "Responsable guardado", nextAction: "Acción anterior", nextFollowupAt: followup,
    createdAt: new Date("2026-11-01T12:00:00Z"), lastCheckedAt: new Date("2026-11-01T12:00:00Z"),
    updatedAt: new Date("2026-11-01T12:00:00Z"), scheduledSendAt: null, lastContactedAt: null };
  mocks.read.mockImplementation(async () => ({ ...stored }));
  mocks.pool.mockResolvedValue([]);
  mocks.update.mockImplementation(async ({ data }) => (stored = { ...stored, ...data }));
  mocks.event.mockResolvedValue({});
});
afterEach(() => vi.unstubAllEnvs());
async function edit(body: object) {
  return PATCH(new NextRequest("http://localhost/api/prospects/fixture", { method: "PATCH",
    headers: { authorization: "Bearer isolated-fixture-key", "content-type": "application/json" },
    body: JSON.stringify(body) }), { params: Promise.resolve({ id: "fixture" }) });
}
it("preserves saved owner, followup and contact fields through the real route and service", async () => {
  expect((await edit({ nextAction: "Revisar propuesta" })).status).toBe(200);
  expect(stored).toMatchObject({ owner: "Responsable guardado", nextFollowupAt: followup,
    name: "Negocio de prueba", contactName: "Ana", nextAction: "Revisar propuesta" });
  const data = mocks.update.mock.calls[0][0].data;
  expect(data).not.toHaveProperty("owner");
  expect(data).not.toHaveProperty("nextFollowupAt");
  expect(mocks.event).toHaveBeenCalledTimes(1);
});
it("allows explicitly clearing followup while preserving the owner", async () => {
  expect((await edit({ nextFollowupAt: null })).status).toBe(200);
  expect(stored).toMatchObject({ nextFollowupAt: null, owner: "Responsable guardado" });
});
for (const [field, value] of [["email", "shared@example.invalid"], ["phone", "529991234567"]] as const) {
  it(`checks the cleared ${field} instead of the previous duplicate value`, async () => {
    stored[field] = value;
    mocks.pool.mockResolvedValue([{ name: "Panaderia sol", email: "", phone: "", [field]: value }]);
    expect((await edit({ [field]: "" })).status).toBe(200);
    expect(stored[field]).toBe("");
    expect(mocks.event).toHaveBeenCalledTimes(1);
  });
  it(`retains duplicate detection when ${field} is omitted`, async () => {
    stored[field] = value;
    mocks.pool.mockResolvedValue([{ name: "Panaderia sol", email: "", phone: "", [field]: value }]);
    expect((await edit({ nextAction: "Fixture" })).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.event).not.toHaveBeenCalled();
  });
}
it("retains name duplicates when clearing contact details", async () => {
  mocks.pool.mockResolvedValue([{ name: String(stored.name), email: "", phone: "" }]);
  expect((await edit({ email: "", phone: "" })).status).toBe(400);
  expect(mocks.update).not.toHaveBeenCalled();
});
for (const [field, oldValue, replacement, normalized] of [
  ["email", "old@example.invalid", "  NEW@EXAMPLE.INVALID  ", "new@example.invalid"],
  ["phone", "529991111111", "+52 (999) 222-2222", "529992222222"],
] as const) {
  it(`rejects a normalized duplicate replacement ${field} without changes or history`, async () => {
    stored[field] = oldValue;
    const original = structuredClone(stored);
    mocks.pool.mockResolvedValue([{ name: "Panaderia sol", email: "", phone: "", [field]: normalized }]);
    expect((await edit({ [field]: replacement })).status).toBe(400);
    expect(stored).toStrictEqual(original);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.event).not.toHaveBeenCalled();
  });
  it(`accepts a unique replacement ${field} even when the previous value is duplicated`, async () => {
    stored[field] = oldValue;
    mocks.pool.mockResolvedValue([{ name: "Panaderia sol", email: "", phone: "", [field]: oldValue }]);
    expect((await edit({ [field]: replacement })).status).toBe(200);
    expect(stored[field]).toBe(normalized);
    expect(mocks.update.mock.calls[0][0].data[field === "email" ? "normalizedEmail" : "normalizedPhone"]).toBe(normalized);
    expect(mocks.event).toHaveBeenCalledTimes(1);
    expect(stored.owner).toBe("Responsable guardado");
    expect(stored.nextFollowupAt).toEqual(followup);
  });
}
it("measures synthetic clearing of an old duplicate email", async () => {
  mocks.pool.mockResolvedValue([{ name: "Panaderia sol", email: "shared@example.invalid", phone: "" }]);
  const start = performance.now();
  let accepted = 0;
  for (let i = 0; i < 100; i++) {
    stored.email = "shared@example.invalid";
    if ((await edit({ email: "" })).status === 200) accepted++;
  }
  if (process.env.LEADS_CLEAR_EVIDENCE) writeFileSync(process.env.LEADS_CLEAR_EVIDENCE,
    JSON.stringify({ requests: 100, accepted, simulatedReads: mocks.read.mock.calls.length + mocks.pool.mock.calls.length,
      simulatedWrites: mocks.update.mock.calls.length + mocks.event.mock.calls.length,
      realDatabaseQueries: 0, elapsedMs: performance.now() - start }, null, 2));
});
for (const [field, label] of [["meetingAt", "reunión"], ["proposalAt", "propuesta"], ["closedAt", "cierre"]] as const) {
  it.each(["no-es-fecha", "2026-99-99"])(`rejects invalid ${field} through the real route without persistence: %s`, async value => {
    const original = structuredClone(stored);
    const response = await edit({ [field]: value, nextAction: "No guardar" });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body).toStrictEqual({ ok: false, error: {
      code: "PROSPECT_UPDATE_FAILED", message: `La fecha de ${label} no es válida.`, details: null,
    } });
    expect(stored).toStrictEqual(original);
    for (const operation of [mocks.read, mocks.pool, mocks.update, mocks.event]) expect(operation).not.toHaveBeenCalled();
  });
  it(`persists valid ${field} and allows explicit clearing`, async () => {
    const date = "2026-12-01T15:00:00Z";
    expect((await edit({ [field]: date })).status).toBe(200);
    expect(stored[field]).toEqual(new Date(date));
    expect((await edit({ [field]: null })).status).toBe(200);
    expect(stored[field]).toBeNull();
    expect(mocks.event).toHaveBeenCalledTimes(2);
    expect(stored.owner).toBe("Responsable guardado");
  });
}
it("measures 100 integrated synthetic partial edits without a real database", async () => {
  const start = performance.now();
  for (let i = 0; i < 100; i++) expect((await edit({ nextAction: `Fixture ${i}` })).status).toBe(200);
  expect(stored.owner).toBe("Responsable guardado");
  expect(stored.nextFollowupAt).toEqual(followup);
  if (process.env.LEADS_EDIT_EVIDENCE) writeFileSync(process.env.LEADS_EDIT_EVIDENCE,
    JSON.stringify({ environment: "real PATCH and service; in-memory database mocks", edits: 100,
      simulatedOperations: mocks.read.mock.calls.length + mocks.pool.mock.calls.length + mocks.update.mock.calls.length + mocks.event.mock.calls.length,
      realDatabaseQueries: 0, elapsedMs: Number((performance.now() - start).toFixed(3)) }, null, 2));
});
