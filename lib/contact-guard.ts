import { getPrismaClient } from "@/lib/db";

// One contact per prospect: WhatsApp (Codex tasks / scripts/whatsapp-outreach.ts)
// and email outreach must not both reach the same prospect within this window.
export const CROSS_CHANNEL_COOLDOWN_DAYS = 7;

const WHATSAPP_EVENT = "whatsapp_sent";

type GuardDb = {
  prospect: {
    findUnique(args: {
      where: { id: string };
      select: { contacted: true; status: true; lastContactedAt: true };
    }): Promise<{ contacted: boolean; status: string; lastContactedAt: Date | null } | null>;
  };
  contactEvent: {
    findFirst(args: {
      where: { prospectId: string; eventType: string; createdAt: { gte: Date } };
      select: { id: true };
    }): Promise<{ id: string } | null>;
  };
};

export type CrossChannelBlock = "prospect_missing" | "already_contacted" | "recent_whatsapp";

/**
 * Re-reads the prospect right before an email goes out, so a WhatsApp message
 * sent after the mailer loaded its records still blocks the email.
 * - initial: blocks when the prospect is no longer an uncontacted "ready" prospect.
 * - followup: blocks only when WhatsApp reached the prospect inside the cooldown.
 */
export async function getCrossChannelBlock(
  prospectId: string,
  kind: "initial" | "followup",
  now: Date = new Date(),
  db: GuardDb = getPrismaClient() as unknown as GuardDb
): Promise<CrossChannelBlock | null> {
  const since = new Date(now.getTime() - CROSS_CHANNEL_COOLDOWN_DAYS * 24 * 60 * 60 * 1000);

  if (kind === "initial") {
    const fresh = await db.prospect.findUnique({
      where: { id: prospectId },
      select: { contacted: true, status: true, lastContactedAt: true },
    });
    if (!fresh) return "prospect_missing";
    if (fresh.contacted || fresh.status !== "ready") return "already_contacted";
    if (fresh.lastContactedAt && fresh.lastContactedAt >= since) return "already_contacted";
  }

  const recentWhatsApp = await db.contactEvent.findFirst({
    where: { prospectId, eventType: WHATSAPP_EVENT, createdAt: { gte: since } },
    select: { id: true },
  });
  return recentWhatsApp ? "recent_whatsapp" : null;
}
