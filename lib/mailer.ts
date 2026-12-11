import { randomUUID } from "node:crypto";
import type { Prisma, Prospect, ProspectStatus } from "@/generated/prisma";
import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { getPrismaClient } from "@/lib/db";
import {
  getFromEmail,
  getFromName,
  getSmtpHost,
  getSmtpPass,
  getSmtpPort,
  getSmtpSecure,
  getSmtpUser,
} from "@/lib/env";
import { findDuplicate } from "@/lib/dedupe";
import { buildEmail, renderPremiumOutreachEmail, type CrawlEmailReport, type ProspectEmailModel } from "@/lib/email-template";
import {
  type ManualProspectInput,
  validateManualProspect,
} from "@/lib/manual-prospects";
import { buildProspectOutreachDraft, type OutreachMessageType } from "@/lib/outreach";
import { isSeoCrawlerProspect, SEO_CRAWLER_BRANDING } from "@/lib/seo-crawler-outreach";
import { getProspectScoreCard } from "@/lib/prospect-scoring";
import { normalizeEmail } from "@/lib/normalizers";
import { getTimeZoneParts } from "@/lib/mexico-city-time";
import { getProspectTimeZone } from "@/lib/prospect-timezone";
import { getCrawlEmailReport } from "@/lib/prospect-crawls";
import { getCrossChannelBlock } from "@/lib/contact-guard";
import { addEmailTracking, isEmailTrackingConfigured } from "@/lib/email-tracking";
import {
  countEmailsSentToday,
  getNextAvailableScheduledSendAt,
  isGoodTimeToSend,
  isScheduledSendDue,
  MAX_PER_DAY,
  MAX_PER_RUN,
  sortProspectsForDelivery,
} from "@/lib/send-scheduler";

const TERMINAL_STATUSES: ProspectStatus[] = ["replied", "closed", "rejected", "uncontactable"];
const CONTACTED_STATUSES: ProspectStatus[] = ["contacted", "second_attempt", "followup", "replied", "closed"];

type FollowupPlan = {
  stage: number;
  type: Extract<OutreachMessageType, "followup_1" | "followup_2" | "followup_3">;
  minDays: number;
  eventType: string;
  label: string;
};

type SendSummary = {
  total: number;
  pending: number;
  dueFollowups: number;
  scheduled: number;
  scheduledCreated: number;
  scheduledItems: Array<{
    id: string;
    city: string;
    scheduledSendAt: string;
  }>;
  sent: number;
  followupsSent: number;
  failed: number;
  blocked: number;
  skippedPreviouslySent: number;
};

type SendBudget = {
  remainingRun: number;
  remainingDay: number;
};

type MailerProspect = Pick<
  Prospect,
  | "id"
  | "name"
  | "contactName"
  | "city"
  | "languageCode"
  | "email"
  | "phone"
  | "type"
  | "website"
  | "rating"
  | "userRatingCount"
  | "websiteFetchFailed"
  | "websiteLoadTimeMs"
  | "hasWhatsappCta"
  | "hasContactCta"
  | "isMobileFriendly"
  | "mapsUrl"
  | "opportunity"
  | "recommendedSite"
  | "pitchAngle"
  | "subject"
  | "message"
  | "status"
  | "contacted"
  | "scheduledSendAt"
  | "lastContactedAt"
  | "followupCount"
  | "followupStage"
  | "createdAt"
  | "businessStatus"
  | "primaryType"
  | "crawlSiteRunId"
  | "lastError"
  | "source"
  | "segmentIdeal"
  | "recommendedOffer"
  | "painPoint"
  | "evidence"
>;

const MAILER_PROSPECT_SELECT = {
  id: true,
  name: true,
  contactName: true,
  city: true,
  languageCode: true,
  email: true,
  phone: true,
  type: true,
  website: true,
  rating: true,
  userRatingCount: true,
  websiteFetchFailed: true,
  websiteLoadTimeMs: true,
  hasWhatsappCta: true,
  hasContactCta: true,
  isMobileFriendly: true,
  mapsUrl: true,
  opportunity: true,
  recommendedSite: true,
  pitchAngle: true,
  subject: true,
  message: true,
  status: true,
  contacted: true,
  scheduledSendAt: true,
  lastContactedAt: true,
  followupCount: true,
  followupStage: true,
  createdAt: true,
  businessStatus: true,
  primaryType: true,
  crawlSiteRunId: true,
  lastError: true,
  source: true,
  segmentIdeal: true,
  recommendedOffer: true,
  painPoint: true,
  evidence: true,
} satisfies Prisma.ProspectSelect;

// A skip whose reason cannot change between scheduler runs (no email, priority
// not eligible) is logged once. Re-logging it every run flooded ContactEvent.
function isRepeatedSkip(record: MailerProspect, lastError: string) {
  return record.lastError === lastError;
}

const FOLLOWUP_SEQUENCE: FollowupPlan[] = [
  {
    stage: 1,
    type: "followup_1",
    minDays: 3,
    eventType: "followup_1_sent",
    label: "recordatorio suave",
  },
  {
    stage: 2,
    type: "followup_2",
    minDays: 5,
    eventType: "followup_2_sent",
    label: "nuevo ángulo",
  },
  {
    stage: 3,
    type: "followup_3",
    minDays: 15,
    eventType: "followup_3_sent",
    label: "cierre elegante",
  },
];

function isValidEmail(email: string) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validateEnv() {
  const required = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS"];
  const missing = required.filter((key) => !process.env[key]);

  if (missing.length) {
    throw new Error(`Faltan variables SMTP requeridas: ${missing.join(", ")}.`);
  }
}

function createTransporter() {
  validateEnv();

  return nodemailer.createTransport({
    host: getSmtpHost(),
    port: Number(getSmtpPort()),
    secure: getSmtpSecure(),
    auth: {
      user: getSmtpUser(),
      pass: getSmtpPass(),
    },
    tls: {
      rejectUnauthorized: false,
    },
  });
}

function daysSince(value: Date | null) {
  if (!value) {
    return Number.POSITIVE_INFINITY;
  }

  const diffMs = Date.now() - value.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function createEmptySendSummary(total = 0): SendSummary {
  return {
    total,
    pending: 0,
    dueFollowups: 0,
    scheduled: 0,
    scheduledCreated: 0,
    scheduledItems: [],
    sent: 0,
    followupsSent: 0,
    failed: 0,
    blocked: 0,
    skippedPreviouslySent: 0,
  };
}

function mergeSendSummaries(left: SendSummary, right: SendSummary): SendSummary {
  return {
    total: Math.max(left.total, right.total),
    pending: left.pending + right.pending,
    dueFollowups: left.dueFollowups + right.dueFollowups,
    scheduled: left.scheduled + right.scheduled,
    scheduledCreated: left.scheduledCreated + right.scheduledCreated,
    scheduledItems: [...left.scheduledItems, ...right.scheduledItems],
    sent: left.sent + right.sent,
    followupsSent: left.followupsSent + right.followupsSent,
    failed: left.failed + right.failed,
    blocked: left.blocked + right.blocked,
    skippedPreviouslySent: left.skippedPreviouslySent + right.skippedPreviouslySent,
  };
}

async function createSendBudget(runLimit = MAX_PER_RUN, sentToday?: number) {
  const totalSentToday = sentToday ?? (await countEmailsSentToday());
  const normalizedRunLimit = Math.max(0, Math.min(MAX_PER_RUN, Math.floor(runLimit)));

  return {
    remainingRun: normalizedRunLimit,
    remainingDay: Math.max(MAX_PER_DAY - totalSentToday, 0),
  } satisfies SendBudget;
}

function canSendMore(budget: SendBudget) {
  return budget.remainingRun > 0 && budget.remainingDay > 0;
}

function consumeSendBudget(budget: SendBudget) {
  budget.remainingRun -= 1;
  budget.remainingDay -= 1;
}

async function sendEmailWithTransporter(
  transporter: Transporter,
  record: ProspectEmailModel
) {
  const email = buildEmail(record);
  const info = await transporter.sendMail({
    from: `"${getFromName()}" <${getFromEmail() || getSmtpUser()}>`,
    to: record.email,
    subject: email.subject,
    text: email.text,
    html: email.html,
  });

  return {
    info,
    email,
  };
}

async function sendCustomEmailWithTransporter(params: {
  transporter: Transporter;
  prospectId?: string;
  to: string;
  subject: string;
  message: string;
  report?: CrawlEmailReport | null;
  attachment?: { filename: string; content: Buffer };
  prospect?: Pick<Prospect, "source" | "recommendedOffer">;
}) {
  const branding = params.prospect && isSeoCrawlerProspect(params.prospect)
    ? SEO_CRAWLER_BRANDING
    : { ctaLabel: "Platicar con AionSite" };
  const email = renderPremiumOutreachEmail({
    message: params.message,
    report: params.report,
    attachmentName: params.attachment?.filename,
    ...branding,
  });
  const trackingId = params.prospectId && isEmailTrackingConfigured() ? randomUUID() : "";
  const tracked = trackingId
    ? addEmailTracking(email.html, email.text, params.prospectId!, trackingId)
    : email;
  const info = await params.transporter.sendMail({
    from: `"${getFromName()}" <${getFromEmail() || getSmtpUser()}>`,
    to: params.to,
    subject: params.subject,
    text: tracked.text,
    html: tracked.html,
    ...(params.attachment ? { attachments: [params.attachment] } : {}),
  });
  return { ...info, ...(trackingId ? { trackingId } : {}) };
}

async function getProspectCrawlAttachment(prospectId: string, crawlSiteRunId?: string) {
  if (!crawlSiteRunId) return undefined;
  const history = await getPrismaClient().prospectCrawl.findFirst({
    where: { prospectId, crawlSiteRunId },
    select: { status: true, error: true, summary: true, pdfData: true, pdfFilename: true },
  });
  if (!history || history.status !== "completed" || !history.pdfData || !history.pdfFilename) {
    throw new Error("El rastreo aún no terminó o no tiene su PDF guardado; no se envió el correo.");
  }
  return {
    attachment: { filename: history.pdfFilename, content: Buffer.from(history.pdfData) },
    report: getCrawlEmailReport(history.summary),
  };
}

function findPreviouslyContacted(record: MailerProspect, records: MailerProspect[]) {
  const historicalRecords = records.filter(
    (item) =>
      item.id !== record.id &&
      (item.contacted ||
        CONTACTED_STATUSES.includes(item.status) ||
        TERMINAL_STATUSES.includes(item.status))
  );

  return findDuplicate(record, historicalRecords);
}

function getDueFollowupPlan(record: MailerProspect) {
  if (!["contacted", "followup"].includes(record.status) || !record.contacted) {
    return null;
  }

  const plan = FOLLOWUP_SEQUENCE.find((item) => item.stage === record.followupStage);

  if (!plan) {
    return null;
  }

  if (daysSince(record.lastContactedAt) < plan.minDays) {
    return null;
  }

  return plan;
}

async function updateProspectWithEvent(params: {
  prospectId: string;
  status: ProspectStatus;
  eventType: string;
  metadata: Prisma.InputJsonObject;
  lastError?: string;
  lastMessageId?: string;
  sentAt?: Date;
  data?: Prisma.ProspectUpdateInput;
}) {
  const prisma = getPrismaClient();
  const timestamp = params.sentAt || new Date();

  await prisma.$transaction(async (tx) => {
    await tx.prospect.update({
      where: { id: params.prospectId },
      data: {
        ...(params.data || {}),
        status: params.status,
        lastCheckedAt: timestamp,
        lastError: params.lastError || "",
        ...(params.lastMessageId !== undefined
          ? { lastMessageId: params.lastMessageId }
          : {}),
      },
    });

    await tx.contactEvent.create({
      data: {
        prospectId: params.prospectId,
        eventType: params.eventType,
        metadata: params.metadata,
        createdAt: timestamp,
      },
    });
  });
}

async function loadRecords(): Promise<MailerProspect[]> {
  const prisma = getPrismaClient();

  return prisma.prospect.findMany({
    select: MAILER_PROSPECT_SELECT,
    orderBy: {
      createdAt: "asc",
    },
  });
}

function filterByIds<T extends { id: string }>(records: T[], ids: string[]) {
  const idsSet = new Set(ids);

  if (!idsSet.size) {
    return records;
  }

  return records.filter((record) => idsSet.has(record.id));
}

async function autoScheduleProspectForLater(
  record: MailerProspect,
  reason: "outside_business_hours" | "rate_limited",
  referenceDate = new Date()
) {
  const scheduledSendAt = await getNextAvailableScheduledSendAt(record, referenceDate, {
    excludeProspectId: record.id,
  });

  await updateProspectWithEvent({
    prospectId: record.id,
    status: record.status,
    eventType: "send_auto_scheduled",
    data: {
      scheduledSendAt,
    },
    metadata: {
      fromStatus: record.status,
      toStatus: record.status,
      note: "Prospect scheduled automatically for the next valid send window",
      reason,
      scheduledSendAt: scheduledSendAt.toISOString(),
    } as Prisma.InputJsonObject,
  });

  return scheduledSendAt;
}

export async function listDueFollowups(options: { prospectIds?: string[] } = {}) {
  const records = await loadRecords();
  const ids = Array.isArray(options.prospectIds) ? options.prospectIds : [];

  return filterByIds(records, ids)
    .map((record) => {
      const plan = getDueFollowupPlan(record);

      if (!plan) {
        return null;
      }

      const scoring = getProspectScoreCard(record);

      return {
        id: record.id,
        name: record.name,
        email: record.email,
        status: record.status,
        priority: scoring.priority,
        followupStage: record.followupStage,
        followupCount: record.followupCount,
        lastContactedAt: record.lastContactedAt?.toISOString() || null,
        daysSinceLastContact: daysSince(record.lastContactedAt),
        nextType: plan.type,
        minDays: plan.minDays,
        label: plan.label,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
}

export async function sendInitialProspectEmails(
  options: { prospectIds?: string[] } = {},
  budget?: SendBudget,
  loadedRecords?: MailerProspect[]
) {
  const records = loadedRecords || (await loadRecords());
  const ids = Array.isArray(options.prospectIds) ? options.prospectIds : [];
  const now = new Date();
  const readyRecords = filterByIds(records, ids).filter((record) => record.status === "ready");
  const scheduledRecords = readyRecords.filter((record) => !isScheduledSendDue(record, now));
  const pendingRecords = sortProspectsForDelivery(
    readyRecords.filter((record) => isScheduledSendDue(record, now))
  );
  const summary = createEmptySendSummary(records.length);
  const sendBudget = budget || (await createSendBudget());

  summary.pending = pendingRecords.length;
  summary.scheduled = scheduledRecords.length;
  summary.scheduledItems = scheduledRecords
    .filter((record) => Boolean(record.scheduledSendAt))
    .map((record) => ({
      id: record.id,
      city: record.city,
      scheduledSendAt: record.scheduledSendAt!.toISOString(),
    }));

  console.log(`[send:initial] Registros cargados: ${records.length}`);
  console.log(`[send:initial] Prospectos por enviar: ${pendingRecords.length}`);
  console.log(`[send:initial] Prospectos programados para despues: ${scheduledRecords.length}`);

  if (!pendingRecords.length) {
    return summary;
  }

  const transporter = createTransporter();

  for (const record of pendingRecords) {
    if (!canSendMore(sendBudget)) {
      summary.scheduled += 1;
      summary.scheduledCreated += 1;

      const scheduledSendAt = await autoScheduleProspectForLater(record, "rate_limited", now);
      summary.scheduledItems.push({
        id: record.id,
        city: record.city,
        scheduledSendAt: scheduledSendAt.toISOString(),
      });

      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "send_rate_limited",
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note: "Reached send budget and auto-scheduled for the next valid window",
          remainingRun: sendBudget.remainingRun,
          remainingDay: sendBudget.remainingDay,
          scheduledSendAt: scheduledSendAt.toISOString(),
        } as Prisma.InputJsonObject,
      });

      continue;
    }

    const previousContact = findPreviouslyContacted(record, records);

    if (record.contacted || previousContact) {
      summary.skippedPreviouslySent += 1;

      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "send_skipped",
        lastError: "Skipped because prospect is already marked as contacted",
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note: `Skipped duplicate by ${
            previousContact ? previousContact.reason : "status"
          }`,
          contacted: record.contacted,
        } as Prisma.InputJsonObject,
      });

      continue;
    }

    if (!isValidEmail(normalizeEmail(record.email))) {
      summary.failed += 1;

      if (isRepeatedSkip(record, "Invalid or empty email")) {
        continue;
      }

      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "invalid_email",
        lastError: "Invalid or empty email",
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note: "Skipped because email is invalid or empty",
          error: "Invalid or empty email",
        } as Prisma.InputJsonObject,
      });

      continue;
    }

    if (!record.subject.trim() || !record.message.trim() || record.status !== "ready") {
      summary.blocked += 1;

      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "send_blocked",
        lastError: "Blocked because prospect is not ready for outreach",
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note:
            "Blocked because contacted must be false, status must be ready, and subject/message must exist",
          contacted: record.contacted,
          hasSubject: Boolean(record.subject.trim()),
          hasMessage: Boolean(record.message.trim()),
        } as Prisma.InputJsonObject,
      });

      continue;
    }

    if (!isGoodTimeToSend(record, now)) {
      summary.scheduled += 1;
      summary.scheduledCreated += 1;

      const scheduledSendAt = await autoScheduleProspectForLater(
        record,
        "outside_business_hours",
        now
      );
      summary.scheduledItems.push({
        id: record.id,
        city: record.city,
        scheduledSendAt: scheduledSendAt.toISOString(),
      });

      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "send_outside_business_hours",
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note: "Current hour is outside business hours and the send was auto-scheduled",
          scheduledSendAt: scheduledSendAt.toISOString(),
          currentHour: now.getHours(),
        } as Prisma.InputJsonObject,
      });

      continue;
    }

    const crossChannelBlock = await getCrossChannelBlock(record.id, "initial", now);
    if (crossChannelBlock) {
      summary.skippedPreviouslySent += 1;
      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "send_skipped",
        lastError: `Skipped: ${crossChannelBlock}`,
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note: "Skipped to keep one contact per prospect (re-checked right before sending)",
          reason: crossChannelBlock,
        } as Prisma.InputJsonObject,
      });
      continue;
    }

    try {
      const sentAt = new Date();
      const crawlReport = await getProspectCrawlAttachment(record.id, record.crawlSiteRunId);
      const info = await sendCustomEmailWithTransporter({
        transporter,
        prospectId: record.id,
        prospect: record,
        to: record.email,
        subject: record.subject.trim(),
        message: record.message.trim(),
        report: crawlReport?.report,
        attachment: crawlReport?.attachment,
      });

      summary.sent += 1;
      consumeSendBudget(sendBudget);

      await updateProspectWithEvent({
        prospectId: record.id,
        status: "contacted",
        eventType: "send_success",
        lastMessageId: info.messageId,
        sentAt,
        data: {
          contacted: true,
          scheduledSendAt: null,
          lastContactedAt: sentAt,
          followupStage: record.followupStage + 1,
        },
        metadata: {
          fromStatus: "ready",
          toStatus: "contacted",
          note: "Outbound email sent",
          messageId: info.messageId,
          ...(info.trackingId ? { trackingId: info.trackingId } : {}),
          followupStage: record.followupStage + 1,
        } as Prisma.InputJsonObject,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown email error";
      summary.failed += 1;

      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "send_error",
        lastError: message,
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note: "Outbound email failed",
          error: message,
        } as Prisma.InputJsonObject,
      });
    }
  }

  return summary;
}

export async function sendDueFollowupEmails(
  options: { prospectIds?: string[] } = {},
  budget?: SendBudget,
  loadedRecords?: MailerProspect[]
) {
  const records = loadedRecords || (await loadRecords());
  const ids = Array.isArray(options.prospectIds) ? options.prospectIds : [];
  const now = new Date();
  const dueRecords = filterByIds(records, ids).filter((record) => Boolean(getDueFollowupPlan(record)));
  const scheduledRecords = dueRecords.filter((record) => !isScheduledSendDue(record, now));
  const candidates = sortProspectsForDelivery(
    dueRecords.filter((record) => isScheduledSendDue(record, now))
  )
    .map((record) => {
      const plan = getDueFollowupPlan(record);
      return plan ? { record, plan } : null;
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const summary = createEmptySendSummary(records.length);
  const sendBudget = budget || (await createSendBudget());

  summary.dueFollowups = candidates.length;
  summary.scheduled = scheduledRecords.length;
  summary.scheduledItems = scheduledRecords
    .filter((record) => Boolean(record.scheduledSendAt))
    .map((record) => ({
      id: record.id,
      city: record.city,
      scheduledSendAt: record.scheduledSendAt!.toISOString(),
    }));

  console.log(`[send:followups] Registros cargados: ${records.length}`);
  console.log(`[send:followups] Followups por enviar: ${candidates.length}`);
  console.log(`[send:followups] Followups programados para despues: ${scheduledRecords.length}`);

  if (!candidates.length) {
    return summary;
  }

  const transporter = createTransporter();

  for (const { record, plan } of candidates) {
    if (!canSendMore(sendBudget)) {
      summary.scheduled += 1;
      summary.scheduledCreated += 1;
      const scheduledSendAt = await autoScheduleProspectForLater(record, "rate_limited", now);
      summary.scheduledItems.push({
        id: record.id,
        city: record.city,
        scheduledSendAt: scheduledSendAt.toISOString(),
      });

      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "followup_rate_limited",
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note: "Reached send budget and auto-scheduled follow-up for the next valid window",
          remainingRun: sendBudget.remainingRun,
          remainingDay: sendBudget.remainingDay,
          followupStage: record.followupStage,
          scheduledSendAt: scheduledSendAt.toISOString(),
        } as Prisma.InputJsonObject,
      });

      continue;
    }

    if (!isValidEmail(normalizeEmail(record.email))) {
      summary.failed += 1;

      if (isRepeatedSkip(record, "Invalid or empty email for follow-up")) {
        continue;
      }

      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "followup_invalid_email",
        lastError: "Invalid or empty email for follow-up",
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note: "Skipped follow-up because email is invalid or empty",
          error: "Invalid or empty email for follow-up",
          followupStage: record.followupStage,
        } as Prisma.InputJsonObject,
      });

      continue;
    }

    const scoring = getProspectScoreCard(record);

    // "alto" (>=80): recibe los 3 follow-ups
    // "medio" (>=50): recibe etapas 1 y 2 (recordatorio + nuevo angulo), no el cierre
    // "bajo": sin follow-up automatico
    const isEligibleForFollowup =
      scoring.priority === "alto" ||
      (scoring.priority === "medio" && plan.stage <= 2);

    if (!isEligibleForFollowup) {
      summary.blocked += 1;
      const skipReason = `Skipped follow-up: priority ${scoring.priority} not eligible for stage ${plan.stage}`;

      if (isRepeatedSkip(record, skipReason)) {
        continue;
      }

      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "followup_skipped",
        lastError: skipReason,
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note: `Skipped follow-up: priority ${scoring.priority} not eligible for stage ${plan.stage}`,
          priority: scoring.priority,
          followupCount: record.followupCount,
          followupStage: record.followupStage,
        } as Prisma.InputJsonObject,
      });

      continue;
    }

    if (!isGoodTimeToSend(record, now)) {
      summary.scheduled += 1;
      summary.scheduledCreated += 1;
      const scheduledSendAt = await autoScheduleProspectForLater(
        record,
        "outside_business_hours",
        now
      );
      summary.scheduledItems.push({
        id: record.id,
        city: record.city,
        scheduledSendAt: scheduledSendAt.toISOString(),
      });
      const localParts = getTimeZoneParts(now, getProspectTimeZone(record.city));

      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "followup_outside_business_hours",
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note: "Current time is outside the allowed windows and the follow-up was auto-scheduled",
          followupStage: record.followupStage,
          scheduledSendAt: scheduledSendAt.toISOString(),
          currentHour: localParts.hour,
          currentMinute: localParts.minute,
        } as Prisma.InputJsonObject,
      });

      continue;
    }

    const followupBlock = await getCrossChannelBlock(record.id, "followup", now);
    if (followupBlock) {
      summary.blocked += 1;
      const skipReason = `Skipped follow-up: ${followupBlock}`;
      if (!isRepeatedSkip(record, skipReason)) {
        await updateProspectWithEvent({
          prospectId: record.id,
          status: record.status,
          eventType: "followup_skipped",
          lastError: skipReason,
          metadata: {
            fromStatus: record.status,
            toStatus: record.status,
            note: "Skipped follow-up because WhatsApp reached this prospect recently",
            reason: followupBlock,
            followupStage: record.followupStage,
          } as Prisma.InputJsonObject,
        });
      }
      continue;
    }

    try {
      const draft = buildProspectOutreachDraft(record, plan.type);
      const sentAt = new Date();
      const crawlReport = await getProspectCrawlAttachment(record.id, record.crawlSiteRunId);
      const info = await sendCustomEmailWithTransporter({
        transporter,
        prospectId: record.id,
        prospect: record,
        to: record.email,
        subject: draft.subject,
        message: draft.message,
        report: crawlReport?.report,
        attachment: crawlReport?.attachment,
      });

      summary.followupsSent += 1;
      consumeSendBudget(sendBudget);

      await updateProspectWithEvent({
        prospectId: record.id,
        status: "contacted",
        eventType: plan.eventType,
        lastMessageId: info.messageId,
        sentAt,
        data: {
          contacted: true,
          scheduledSendAt: null,
          lastContactedAt: sentAt,
          followupCount: record.followupCount + 1,
          followupStage: record.followupStage + 1,
          subject: draft.subject,
          message: draft.message,
        },
        metadata: {
          fromStatus: record.status,
          toStatus: "contacted",
          note: `Automated ${plan.label} sent`,
          messageId: info.messageId,
          ...(info.trackingId ? { trackingId: info.trackingId } : {}),
          followupCount: record.followupCount + 1,
          followupStage: record.followupStage + 1,
          type: plan.type,
        } as Prisma.InputJsonObject,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown follow-up error";
      summary.failed += 1;

      await updateProspectWithEvent({
        prospectId: record.id,
        status: record.status,
        eventType: "followup_error",
        lastError: message,
        metadata: {
          fromStatus: record.status,
          toStatus: record.status,
          note: "Automated follow-up failed",
          error: message,
          followupCount: record.followupCount,
          followupStage: record.followupStage,
          type: plan.type,
        } as Prisma.InputJsonObject,
      });
    }
  }

  return summary;
}

export async function sendProspectEmails(options: {
  prospectIds?: string[];
  mode?: "all" | "initial" | "followups";
  runLimit?: number;
  sentToday?: number;
} = {}) {
  const mode = options.mode || "all";
  const budget = await createSendBudget(options.runLimit, options.sentToday);

  if (mode === "initial") {
    return sendInitialProspectEmails(options, budget);
  }

  if (mode === "followups") {
    return sendDueFollowupEmails(options, budget);
  }

  const records = await loadRecords();
  const initial = await sendInitialProspectEmails(options, budget, records);
  const followups = await sendDueFollowupEmails(options, budget, records);

  return mergeSendSummaries(initial, followups);
}

export async function sendTestEmail(input: ManualProspectInput = {}) {
  const prepared = validateManualProspect(input, {
    requireEmail: true,
  });

  if (!isValidEmail(normalizeEmail(prepared.email))) {
    throw new Error("El correo de prueba no es válido.");
  }

  const transporter = createTransporter();
  const { info, email } = await sendEmailWithTransporter(transporter, prepared);

  return {
    messageId: info.messageId,
    subject: email.subject,
    to: prepared.email,
  };
}

export async function sendProspectEmailById(input: {
  prospectId: string;
  subject: string;
  message: string;
}) {
  const prisma = getPrismaClient();
  const prospect = await prisma.prospect.findUnique({
    where: { id: input.prospectId },
  });

  if (!prospect) {
    throw new Error("Prospecto no encontrado.");
  }

  if (prospect.contacted) {
    throw new Error("El prospecto ya fue contactado y se omite el envío.");
  }

  if (["replied", "closed", "rejected"].includes(prospect.status)) {
    throw new Error("El prospecto no está disponible para envío.");
  }

  if (!isValidEmail(normalizeEmail(prospect.email))) {
    throw new Error("El prospecto no tiene un correo válido.");
  }

  if (!prospect.message.trim()) {
    throw new Error("El prospecto está bloqueado: falta el mensaje.");
  }

  if (prospect.status !== "ready") {
    throw new Error("El prospecto está bloqueado: el estado debe ser 'listo'.");
  }

  const subject = input.subject.trim() || prospect.subject.trim();
  const message = input.message.trim() || prospect.message.trim();

  if (!subject) {
    throw new Error("El asunto es obligatorio.");
  }

  if (!message) {
    throw new Error("El mensaje es obligatorio.");
  }

  const now = new Date();

  if (!isScheduledSendDue(prospect, now)) {
    return {
      id: prospect.id,
      email: prospect.email,
      subject,
      status: "scheduled" as const,
      scheduledSendAt: prospect.scheduledSendAt?.toISOString() || null,
    };
  }

  if (!isGoodTimeToSend(prospect, now)) {
    const scheduledSendAt = await autoScheduleProspectForLater(
      prospect,
      "outside_business_hours",
      now
    );

    await updateProspectWithEvent({
      prospectId: prospect.id,
      status: prospect.status,
      eventType: "send_outside_business_hours",
      metadata: {
        fromStatus: prospect.status,
        toStatus: prospect.status,
        note: "Manual send was auto-scheduled because current time is outside allowed windows",
        scheduledSendAt: scheduledSendAt.toISOString(),
      } as Prisma.InputJsonObject,
    });

    return {
      id: prospect.id,
      email: prospect.email,
      subject,
      status: "scheduled" as const,
      scheduledSendAt: scheduledSendAt.toISOString(),
    };
  }

  const transporter = createTransporter();

  try {
    const sentAt = new Date();
    const crawlReport = await getProspectCrawlAttachment(prospect.id, prospect.crawlSiteRunId);
    const info = await sendCustomEmailWithTransporter({
      transporter,
      prospectId: prospect.id,
      prospect,
      to: prospect.email,
      subject,
      message,
      report: crawlReport?.report,
      attachment: crawlReport?.attachment,
    });

    await updateProspectWithEvent({
      prospectId: prospect.id,
      status: "contacted",
      eventType: "send_success",
      lastMessageId: info.messageId,
      sentAt,
        data: {
          contacted: true,
          scheduledSendAt: null,
          lastContactedAt: sentAt,
          followupStage: prospect.followupStage + 1,
      },
      metadata: {
        fromStatus: prospect.status,
        toStatus: "contacted",
        note: "Outbound email sent from prospect endpoint",
        messageId: info.messageId,
        ...(info.trackingId ? { trackingId: info.trackingId } : {}),
        subject,
        followupStage: prospect.followupStage + 1,
      } as Prisma.InputJsonObject,
    });

    return {
      id: prospect.id,
      email: prospect.email,
      subject,
      messageId: info.messageId,
      status: "contacted" as const,
      followupStage: prospect.followupStage + 1,
      lastContactedAt: sentAt.toISOString(),
    };
  } catch (error) {
    const messageText = error instanceof Error ? error.message : "Unknown email error";

    await updateProspectWithEvent({
      prospectId: prospect.id,
      status: prospect.status,
      eventType: "send_error",
      lastError: messageText,
      metadata: {
        fromStatus: prospect.status,
        toStatus: prospect.status,
        note: "Outbound email failed from prospect endpoint",
        error: messageText,
        subject,
      } as Prisma.InputJsonObject,
    });

    throw error;
  }
}
