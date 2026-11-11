import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Prospects that can never be emailed (no email, or follow-up not eligible by
// priority) used to log a new ContactEvent on every scheduler run. These tests
// pin the behavior: log once when the reason first appears, then stay quiet
// while the reason is unchanged.

const mocks = vi.hoisted(() => ({
  prospectUpdate: vi.fn(),
  eventCreate: vi.fn(),
  sendMail: vi.fn(),
  createTransport: vi.fn(),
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
  getProspectScoreCard: vi.fn(() => ({ priority: "bajo" })),
}));

import { sendDueFollowupEmails, sendInitialProspectEmails } from "@/lib/mailer";

const budget = () => ({ remainingRun: 10, remainingDay: 10 });

const base = {
  id: "p1", name: "Clínica Sintética", contactName: "", city: "Merida", languageCode: "es",
  email: "", phone: "+529990000000", type: "dental", website: "", rating: "", userRatingCount: null,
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

describe("initial send with an empty email", () => {
  it("logs invalid_email the first time", async () => {
    const summary = await sendInitialProspectEmails({}, budget(), asRecords(base));
    expect(mocks.eventCreate).toHaveBeenCalledTimes(1);
    expect(mocks.eventCreate.mock.calls[0][0].data.eventType).toBe("invalid_email");
    expect(summary.failed).toBe(1);
  });

  it("does not log again when the same reason is already recorded", async () => {
    const summary = await sendInitialProspectEmails(
      {}, budget(), asRecords({ ...base, lastError: "Invalid or empty email" })
    );
    expect(mocks.eventCreate).not.toHaveBeenCalled();
    expect(mocks.prospectUpdate).not.toHaveBeenCalled();
    expect(summary.failed).toBe(1);
  });
});

describe("follow-ups that cannot be sent", () => {
  const due = {
    ...base, status: "contacted", contacted: true, followupStage: 1,
    lastContactedAt: new Date(Date.now() - 30 * 86_400_000),
  };

  it("logs followup_invalid_email once, then stays quiet", async () => {
    await sendDueFollowupEmails({}, budget(), asRecords(due));
    expect(mocks.eventCreate).toHaveBeenCalledTimes(1);
    expect(mocks.eventCreate.mock.calls[0][0].data.eventType).toBe("followup_invalid_email");

    mocks.eventCreate.mockClear();
    await sendDueFollowupEmails(
      {}, budget(), asRecords({ ...due, lastError: "Invalid or empty email for follow-up" })
    );
    expect(mocks.eventCreate).not.toHaveBeenCalled();
  });

  it("logs followup_skipped once for a low-priority prospect, then stays quiet", async () => {
    const lowPriority = { ...due, email: "owner@example.com" };
    await sendDueFollowupEmails({}, budget(), asRecords(lowPriority));
    expect(mocks.eventCreate).toHaveBeenCalledTimes(1);
    const firstCall = mocks.eventCreate.mock.calls[0][0].data;
    expect(firstCall.eventType).toBe("followup_skipped");
    const recordedError = mocks.prospectUpdate.mock.calls[0][0].data.lastError;

    mocks.eventCreate.mockClear();
    mocks.prospectUpdate.mockClear();
    await sendDueFollowupEmails({}, budget(), asRecords({ ...lowPriority, lastError: recordedError }));
    expect(mocks.eventCreate).not.toHaveBeenCalled();
    expect(mocks.prospectUpdate).not.toHaveBeenCalled();
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });
});
