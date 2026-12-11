import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ getPrismaClient: () => ({}) }));

import { CROSS_CHANNEL_COOLDOWN_DAYS, getCrossChannelBlock } from "@/lib/contact-guard";

const now = new Date("2026-12-11T18:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

function db(prospect: { contacted: boolean; status: string; lastContactedAt: Date | null } | null, whatsappEvent = false) {
  const findFirst = vi.fn(async () => (whatsappEvent ? { id: "evt" } : null));
  return {
    findFirst,
    db: {
      prospect: { findUnique: vi.fn(async () => prospect) },
      contactEvent: { findFirst },
    },
  };
}

describe("getCrossChannelBlock", () => {
  it("allows an uncontacted ready prospect with no recent WhatsApp", async () => {
    const { db: fake } = db({ contacted: false, status: "ready", lastContactedAt: null });
    await expect(getCrossChannelBlock("p1", "initial", now, fake)).resolves.toBeNull();
  });

  it("blocks the first email when WhatsApp already marked the prospect contacted", async () => {
    const { db: fake } = db({ contacted: true, status: "contacted", lastContactedAt: daysAgo(0) });
    await expect(getCrossChannelBlock("p1", "initial", now, fake)).resolves.toBe("already_contacted");
  });

  it("blocks the first email when a recent contact date exists even if still ready", async () => {
    const { db: fake } = db({ contacted: false, status: "ready", lastContactedAt: daysAgo(2) });
    await expect(getCrossChannelBlock("p1", "initial", now, fake)).resolves.toBe("already_contacted");
  });

  it("blocks the first email when only a whatsapp_sent event was recorded", async () => {
    const { db: fake } = db({ contacted: false, status: "ready", lastContactedAt: null }, true);
    await expect(getCrossChannelBlock("p1", "initial", now, fake)).resolves.toBe("recent_whatsapp");
  });

  it("reports a missing prospect", async () => {
    const { db: fake } = db(null);
    await expect(getCrossChannelBlock("p1", "initial", now, fake)).resolves.toBe("prospect_missing");
  });

  it("blocks a follow-up only when WhatsApp reached the prospect inside the cooldown", async () => {
    const blocked = db(null, true);
    await expect(getCrossChannelBlock("p1", "followup", now, blocked.db)).resolves.toBe("recent_whatsapp");
    const since = (blocked.findFirst.mock.calls[0] as unknown as [{ where: { createdAt: { gte: Date } } }])[0].where.createdAt.gte;
    expect(since).toEqual(daysAgo(CROSS_CHANNEL_COOLDOWN_DAYS));

    const clear = db(null, false);
    await expect(getCrossChannelBlock("p1", "followup", now, clear.db)).resolves.toBeNull();
  });
});
