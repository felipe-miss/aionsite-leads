import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// One contact per prospect: the mailer must re-check right before sending and
// skip prospects that WhatsApp reached after the records were loaded.

const mocks = vi.hoisted(() => ({
  prospectUpdate: vi.fn(),
  eventCreate: vi.fn(),
  sendMail: vi.fn(),
  createTransport: vi.fn(),
  guard: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  getPrismaClient: () => ({
    $transaction: (callback: (tx: unknown) => unknown) =>
      callback({
        prospect: { update: mocks.prospectUpdate },
        contactEvent: { create: mocks.eventCreate },
      }),
  }),
}));
vi.mock("nodemailer", () => ({ default: { createTransport: mocks.createTransport } }));
vi.mock("@/lib/contact-guard", () => ({ getCrossChannelBlock: mocks.guard }));
vi.mock("@/lib/send-scheduler", () => ({
  countEmailsSentToday: vi.fn(async () => 0),
  getNextAvailableScheduledSendAt: vi.fn(),
  isGoodTimeToSend: vi.fn(() => true),
  isScheduledSendDue: vi.fn(() => true),
  MAX_PER_DAY: 100,
  MAX_PER_RUN: 100,
  sortProspectsForDelivery: vi.fn((records: unknown[]) => records),
}));
vi.mock("@/lib/prospect-scoring", () => ({
  getProspectScoreCard: vi.fn(() => ({ priority: "alto" })),
}));

import { sendDueFollowupEmails, sendInitialProspectEmails } from "@/lib/mailer";

const budget = () => ({ remainingRun: 10, remainingDay: 10 });

const base = {
  id: "p1", name: "Clínica Sintética", contactName: "", city: "Merida", languageCode: "es",
  email: "owner@example.com", phone: "+529990000000", type: "dental", website: "", rating: "", userRatingCount: null,
  websiteFetchFailed: false, websiteLoadTimeMs: null, hasWhatsappCta: null, hasContactCta: null,
  isMobileFriendly: null, mapsUrl: "", opportunity: "", recommendedSite: "", pitchAngle: "",
  subject: "Hola", message: "Mensaje", status: "ready", contacted: false, scheduledSendAt: null,
  lastContactedAt: null, followupCount: 0, followupStage: 0, createdAt: new Date("2026-01-01"),
  businessStatus: "", primaryType: "", crawlSiteRunId: "", lastError: "",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const asRecords = (r: object) => [r] as any;

beforeEach(() => {
  vi.stubEnv("SMTP_HOST", "smtp.example.test");
  vi.stubEnv("SMTP_PORT", "587");
  vi.stubEnv("SMTP_USER", "sender@example.test");
  vi.stubEnv("SMTP_PASS", "test-smtp-password");
  mocks.prospectUpdate.mockResolvedValue({});
  mocks.eventCreate.mockResolvedValue({});
  mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("initial send", () => {
  it("skips a ready prospect that WhatsApp reached after the records were loaded", async () => {
    mocks.guard.mockResolvedValue("recent_whatsapp");
    const summary = await sendInitialProspectEmails({}, budget(), asRecords(base));

    expect(mocks.guard).toHaveBeenCalledWith("p1", "initial", expect.any(Date));
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(summary.sent).toBe(0);
    expect(summary.skippedPreviouslySent).toBe(1);
    const event = mocks.eventCreate.mock.calls[0][0].data;
    expect(event.eventType).toBe("send_skipped");
    expect(event.metadata.reason).toBe("recent_whatsapp");
  });
});

describe("follow-ups", () => {
  const due = {
    ...base, status: "contacted", contacted: true, followupStage: 1,
    lastContactedAt: new Date(Date.now() - 30 * 86_400_000),
  };

  it("skips a follow-up when WhatsApp reached the prospect recently, and logs it once", async () => {
    mocks.guard.mockResolvedValue("recent_whatsapp");
    await sendDueFollowupEmails({}, budget(), asRecords(due));

    expect(mocks.guard).toHaveBeenCalledWith("p1", "followup", expect.any(Date));
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.eventCreate).toHaveBeenCalledTimes(1);
    expect(mocks.eventCreate.mock.calls[0][0].data.eventType).toBe("followup_skipped");
    const recordedError = mocks.prospectUpdate.mock.calls[0][0].data.lastError;

    mocks.eventCreate.mockClear();
    await sendDueFollowupEmails({}, budget(), asRecords({ ...due, lastError: recordedError }));
    expect(mocks.eventCreate).not.toHaveBeenCalled();
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });
});
