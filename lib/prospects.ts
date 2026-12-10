import { Prisma, type ProspectStatus } from "@/generated/prisma";
import { getPrismaClient } from "@/lib/db";
import { ProspectNotFoundError } from "@/lib/prospect-errors";
import { findDuplicate } from "@/lib/dedupe";
import { createManualProspect } from "@/lib/manual-prospects";
import { getWhatsAppPhoneFromUrl } from "@/lib/contact-links";
import { inferLeadType, normalizeLeadType } from "@/lib/lead-types";
import { buildOpportunity } from "@/lib/opportunity";
import {
  buildProspectOutreachDraft,
  type OutreachMessageType,
} from "@/lib/outreach";
import {
  getProspectScoreCard,
  getProspectScoreBreakdown,
  AUTO_READY_PROSPECT_SCORE,
  shouldAutoAdvanceProspect,
} from "@/lib/prospect-scoring";
import { getNextAvailableScheduledSendAt } from "@/lib/send-scheduler";
import {
  normalizeEmail,
  normalizeName,
  normalizePhone,
  normalizeWhitespace,
} from "@/lib/normalizers";
import { classifyReply, CRM_PROMPT_VERSION } from "@/lib/crm-prompts";
import { normalizeCrawlUrl } from "@/lib/crawl-url-policy";

const PROSPECT_STATUSES = [
  "generated",
  "analyzed",
  "approved",
  "ready",
  "contacted",
  "second_attempt",
  "replied",
  "followup",
  "closed",
  "rejected",
  "uncontactable",
] as const satisfies readonly ProspectStatus[];

export const EDITABLE_PROSPECT_STATUSES = PROSPECT_STATUSES;

const prospectListSelect = {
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
  websiteFetchFailed: true,
  websiteLoadTimeMs: true,
  hasWhatsappCta: true,
  hasContactCta: true,
  isMobileFriendly: true,
  mapsUrl: true,
  opportunity: true,
  recommendedSite: true,
  pitchAngle: true,
  segmentIdeal: true,
  painPoint: true,
  evidence: true,
  recommendedOffer: true,
  nextAction: true,
  owner: true,
  nextFollowupAt: true,
  fitScore: true,
  urgencyScore: true,
  contactabilityScore: true,
  activityScore: true,
  promptVersion: true,
  responseCategory: true,
  meetingAt: true,
  proposalAt: true,
  closedAt: true,
  revenue: true,
  subject: true,
  message: true,
  contacted: true,
  hotLead: true,
  scheduledSendAt: true,
  lastContactedAt: true,
  followupCount: true,
  followupStage: true,
  status: true,
  source: true,
  createdAt: true,
  lastCheckedAt: true,
  updatedAt: true,
  businessStatus: true,
  primaryType: true,
  formattedAddress: true,
  userRatingCount: true,
  lastError: true,
  lastMessageId: true,
  runId: true,
} satisfies Prisma.ProspectSelect;

const prospectDetailSelect = {
  ...prospectListSelect,
  run: {
    select: {
      id: true,
      source: true,
      status: true,
      createdAt: true,
    },
  },
  contactEvents: {
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: 10,
    select: {
      id: true,
      eventType: true,
      metadata: true,
      createdAt: true,
    },
  },
} satisfies Prisma.ProspectSelect;

type ProspectListRecord = Prisma.ProspectGetPayload<{
  select: typeof prospectListSelect;
}>;

type ProspectDetailRecord = Prisma.ProspectGetPayload<{
  select: typeof prospectDetailSelect;
}>;

export type ProspectActionPayload = {
  action?: string;
  ids?: string[];
  status?: string;
  prospect?: {
    name?: string;
    contactName?: string;
    city?: string;
    email?: string;
    phone?: string;
    type?: string;
    website?: string;
  };
};

export type ProspectUpdateInput = {
  name?: string;
  contactName?: string;
  city?: string;
  email?: string;
  phone?: string;
  type?: string;
  website?: string;
  rating?: string;
  mapsUrl?: string;
  opportunity?: string;
  recommendedSite?: string;
  pitchAngle?: string;
  segmentIdeal?: string;
  painPoint?: string;
  evidence?: Record<string, unknown> | null;
  recommendedOffer?: string;
  nextAction?: string;
  owner?: string;
  nextFollowupAt?: string | null;
  promptVersion?: string;
  responseCategory?: string;
  meetingAt?: string | null;
  proposalAt?: string | null;
  closedAt?: string | null;
  revenue?: number | null;
  subject?: string;
  message?: string;
  contacted?: boolean;
  hotLead?: boolean;
  scheduledSendAt?: string | null;
  lastContactedAt?: string | null;
  followupCount?: number;
  followupStage?: number;
  businessStatus?: string;
  source?: string;
};

export type TransitionConfig = {
  fromStatuses?: ProspectStatus[];
  nextStatus: ProspectStatus;
  eventType: string;
  note: string;
  clearError?: boolean;
  data?: Prisma.ProspectUpdateInput;
};

function serializeProspect(record: ProspectListRecord) {
  const scoring = getProspectScoreCard(record);
  const scoreBreakdown = getProspectScoreBreakdown(record);

  return {
    ...record,
    hotLead: record.hotLead,
    scheduledSendAt: record.scheduledSendAt ? record.scheduledSendAt.toISOString() : null,
    lastContactedAt: record.lastContactedAt ? record.lastContactedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    lastCheckedAt: record.lastCheckedAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    score: scoring.score,
    priority: scoring.priority,
    scoreBreakdown,
  };
}

function hasStoredDraft(record: { subject: string; message: string }) {
  return Boolean(
    normalizeWhitespace(record.subject || "") && normalizeWhitespace(record.message || "")
  );
}

function shouldBeReady(
  record: Pick<
    ProspectListRecord,
    | "name"
    | "contactName"
    | "city"
    | "email"
    | "phone"
    | "type"
    | "website"
    | "rating"
    | "mapsUrl"
    | "opportunity"
    | "recommendedSite"
    | "pitchAngle"
    | "status"
    | "source"
    | "createdAt"
    | "lastCheckedAt"
    | "businessStatus"
    | "subject"
    | "message"
  >
) {
  return hasStoredDraft(record);
}

function shouldAutoPrepareForOutreach(
  record: Pick<
    ProspectListRecord,
    | "name"
    | "contactName"
    | "city"
    | "email"
    | "phone"
    | "type"
    | "website"
    | "rating"
    | "mapsUrl"
    | "opportunity"
    | "recommendedSite"
    | "pitchAngle"
    | "status"
    | "source"
    | "createdAt"
    | "lastCheckedAt"
    | "businessStatus"
    | "subject"
    | "message"
  >
) {
  return shouldAutoAdvanceProspect(getProspectScoreCard(record).score);
}

function resolveStatusAfterApproval(record: ProspectListRecord): ProspectStatus {
  return shouldBeReady(record) ? "ready" : "approved";
}

function resolveStatusAfterDraft(record: ProspectListRecord): ProspectStatus {
  if (
    record.status === "contacted" ||
    record.status === "second_attempt" ||
    record.status === "followup" ||
    record.status === "replied" ||
    record.status === "closed" ||
    record.status === "rejected"
    || record.status === "uncontactable"
  ) {
    return record.status;
  }

  if (shouldBeReady(record) && shouldAutoPrepareForOutreach(record)) {
    return "ready";
  }

  if (record.status === "approved" || record.status === "ready") {
    return shouldBeReady(record) ? "ready" : "approved";
  }

  return shouldBeReady(record) ? "approved" : "analyzed";
}

function serializeProspectDetail(record: ProspectDetailRecord) {
  return {
    ...serializeProspect(record),
    run: record.run
      ? {
          ...record.run,
          createdAt: record.run.createdAt.toISOString(),
        }
      : null,
    contactEvents: record.contactEvents.map((event) => ({
      ...event,
      createdAt: event.createdAt.toISOString(),
    })),
  };
}

function normalizeWebsiteInput(value: string) {
  const website = normalizeWhitespace(value);

  if (!website) {
    return "";
  }

  if (/^https?:\/\//i.test(website)) {
    return website;
  }

  return `https://${website}`;
}

export function isProspectStatus(value: string): value is ProspectStatus {
  return PROSPECT_STATUSES.includes(value as ProspectStatus);
}

export function parseProspectStatus(value: string | null) {
  if (!value) {
    return null;
  }

  return isProspectStatus(value) ? value : null;
}

export function parseLimit(value: string | null, fallback = 20) {
  if (!value) {
    return fallback;
  }

  if (!/^\d+$/.test(value.trim())) {
    return null;
  }
  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return null;
  }

  return Math.min(parsed, 100);
}

export async function listProspects(options: {
  status?: ProspectStatus | null;
  limit?: number;
} = {}) {
  const prisma = getPrismaClient();
  const safeLimit = Number.isFinite(options.limit)
    ? Math.min(Math.max(Math.trunc(options.limit || 20), 1), 100)
    : 20;
  const where = options.status ? { status: options.status } : undefined;

  const prospects = await prisma.prospect.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: safeLimit,
    select: prospectListSelect,
  });

  return prospects.map(serializeProspect);
}

export async function getProspectDetail(id: string) {
  const prisma = getPrismaClient();
  const prospect = await prisma.prospect.findUnique({
    where: { id },
    select: prospectDetailSelect,
  });

  if (!prospect) {
    throw new ProspectNotFoundError();
  }

  return serializeProspectDetail(prospect);
}

export async function getProspectForMessage(id: string) {
  const prisma = getPrismaClient();
  const prospect = await prisma.prospect.findUnique({
    where: { id },
    select: prospectListSelect,
  });

  if (!prospect) {
    throw new Error("Prospecto no encontrado.");
  }

  return prospect;
}

export async function createProspect(input: {
  name?: string;
  contactName?: string;
  city?: string;
  email?: string;
  phone?: string;
  type?: string;
  website?: string;
  rating?: string;
  businessStatus?: string;
}) {
  const prisma = getPrismaClient();
  const prospect = await createManualProspect(input);
  await autoPrepareProspectsForOutreach({
    prospectIds: [prospect.id],
  });
  const updated = await prisma.prospect.findUnique({
    where: { id: prospect.id },
    select: prospectListSelect,
  });

  if (!updated) {
    throw new Error("Prospecto no encontrado.");
  }

  return serializeProspect(updated);
}

export async function autoPrepareProspectsForOutreach(options: {
  prospectIds?: string[];
  runId?: string;
} = {}) {
  const prisma = getPrismaClient();
  const prospectIds = Array.isArray(options.prospectIds) ? options.prospectIds : [];
  const records = await prisma.prospect.findMany({
    where: {
      ...(prospectIds.length ? { id: { in: prospectIds } } : {}),
      ...(options.runId ? { runId: options.runId } : {}),
      status: { in: ["generated", "analyzed", "approved", "ready"] },
    },
    orderBy: { createdAt: "desc" },
    select: prospectListSelect,
  });
  const result = {
    evaluated: records.length,
    eligible: 0,
    prepared: 0,
    skippedMissingEmail: 0,
    ids: [] as string[],
    statuses: [] as Array<{
      id: string;
      status: ProspectStatus;
      scriptVariant: string | null;
    }>,
  };

  for (const record of records) {
    if (!shouldAutoPrepareForOutreach(record)) {
      continue;
    }

    result.eligible += 1;

    if (!normalizeEmail(record.email)) {
      result.skippedMissingEmail += 1;
      continue;
    }

    const drafted = await generateProspectDraft(record.id);

    result.prepared += 1;
    result.ids.push(drafted.item.id);
    result.statuses.push({
      id: drafted.item.id,
      status: drafted.item.status as ProspectStatus,
      scriptVariant:
        "scriptVariant" in drafted && typeof drafted.scriptVariant === "string"
          ? drafted.scriptVariant
          : null,
    });
  }

  return result;
}

export async function transitionProspects(ids: string[], config: TransitionConfig) {
  if (!ids.length) {
    throw new Error("Selecciona al menos un registro.");
  }

  const prisma = getPrismaClient();
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const records = await tx.prospect.findMany({
      where: {
        id: {
          in: ids,
        },
      },
      select: {
        id: true,
        status: true,
        lastError: true,
      },
    });

    const matchingRecords = records.filter((record) =>
      config.fromStatuses ? config.fromStatuses.includes(record.status) : true
    );

    if (!matchingRecords.length) {
      throw new Error("No hay registros válidos para esa acción.");
    }

    for (const record of matchingRecords) {
      await tx.prospect.update({
        where: { id: record.id, status: record.status },
        data: {
          ...(config.data || {}),
          status: config.nextStatus,
          lastCheckedAt: now,
          lastError: config.clearError ? "" : record.lastError,
        },
      });

      await tx.contactEvent.create({
        data: {
          prospectId: record.id,
          eventType: config.eventType,
          createdAt: now,
          metadata: {
            fromStatus: record.status,
            toStatus: config.nextStatus,
            note: config.note,
          } as Prisma.InputJsonObject,
        },
      });
    }

    return {
      changed: matchingRecords.length,
      ids: matchingRecords.map((record) => record.id),
    };
  });
}

export async function transitionProspect(id: string, config: TransitionConfig) {
  const result = await transitionProspects([id], config);

  return {
    id,
    changed: result.changed,
    status: config.nextStatus,
  };
}

export async function updateProspect(id: string, input: ProspectUpdateInput) {
  if (input.nextFollowupAt && !Number.isFinite(new Date(input.nextFollowupAt).getTime())) {
    throw new Error("La fecha de seguimiento no es válida.");
  }
  for (const [field, label] of [
    ["meetingAt", "reunión"],
    ["proposalAt", "propuesta"],
    ["closedAt", "cierre"],
  ] as const) {
    const value = input[field];
    if (value && !Number.isFinite(new Date(value).getTime())) {
      throw new Error(`La fecha de ${label} no es válida.`);
    }
  }
  const prisma = getPrismaClient();
  const current = await prisma.prospect.findUnique({
    where: { id },
    select: prospectListSelect,
  });

  if (!current) {
    throw new Error("Prospecto no encontrado.");
  }

  const data: Prisma.ProspectUpdateInput = {};

  if ("name" in input) {
    const value = normalizeWhitespace(input.name || "");

    if (!value) {
      throw new Error("El nombre no puede quedar vacio.");
    }

    data.name = value;
    data.normalizedName = normalizeName(value);
  }

  if ("contactName" in input) {
    data.contactName = normalizeWhitespace(input.contactName || "");
  }

  if ("city" in input) {
    const value = normalizeWhitespace(input.city || "");

    if (!value) {
      throw new Error("La ciudad no puede quedar vacia.");
    }

    data.city = value;
  }

  if ("email" in input) {
    const value = normalizeEmail(input.email || "");
    data.email = value;
    data.normalizedEmail = normalizeEmail(value);
  }

  if ("phone" in input) {
    const value = normalizePhone(input.phone || "");
    data.phone = value;
    data.normalizedPhone = normalizePhone(value);
  }

  if ("type" in input) {
    const value = normalizeLeadType(input.type || "");

    if (!value) {
      throw new Error("El tipo de lead no es válido.");
    }

    data.type = value;
  }

  if ("website" in input) {
    const website = normalizeCrawlUrl(normalizeWebsiteInput(input.website || "")) || "";
    const whatsappPhone = getWhatsAppPhoneFromUrl(website);
    data.website = whatsappPhone ? "" : website;
    if (whatsappPhone && !("phone" in input)) {
      data.phone = whatsappPhone;
      data.normalizedPhone = whatsappPhone;
    }
  }

  if ("rating" in input) {
    data.rating = normalizeWhitespace(input.rating || "");
  }

  if ("mapsUrl" in input) {
    data.mapsUrl = normalizeWhitespace(input.mapsUrl || "");
  }

  if ("opportunity" in input) {
    data.opportunity = normalizeWhitespace(input.opportunity || "");
  }

  if ("recommendedSite" in input) {
    data.recommendedSite = normalizeWhitespace(input.recommendedSite || "");
  }

  if ("pitchAngle" in input) {
    data.pitchAngle = normalizeWhitespace(input.pitchAngle || "");
  }

  for (const field of ["segmentIdeal", "painPoint", "recommendedOffer", "nextAction", "owner", "promptVersion", "responseCategory"] as const) {
    if (field in input) {
      data[field] = normalizeWhitespace(input[field] || "");
    }
  }

  if ("evidence" in input) data.evidence = input.evidence ? input.evidence as Prisma.InputJsonValue : Prisma.JsonNull;
  if ("nextFollowupAt" in input) data.nextFollowupAt = input.nextFollowupAt ? new Date(input.nextFollowupAt) : null;
  if ("meetingAt" in input) data.meetingAt = input.meetingAt ? new Date(input.meetingAt) : null;
  if ("proposalAt" in input) data.proposalAt = input.proposalAt ? new Date(input.proposalAt) : null;
  if ("closedAt" in input) data.closedAt = input.closedAt ? new Date(input.closedAt) : null;
  if ("revenue" in input) data.revenue = input.revenue ?? null;

  if ("subject" in input) {
    data.subject = normalizeWhitespace(input.subject || "");
  }

  if ("message" in input) {
    data.message = normalizeWhitespace(input.message || "");
  }

  if ("contacted" in input && typeof input.contacted === "boolean") {
    data.contacted = input.contacted;
  }

  if ("hotLead" in input && typeof input.hotLead === "boolean") {
    data.hotLead = input.hotLead;
  }

  if ("scheduledSendAt" in input) {
    data.scheduledSendAt = input.scheduledSendAt
      ? await getNextAvailableScheduledSendAt(
          {
            type: current.type,
            city: current.city,
          },
          new Date(input.scheduledSendAt),
          {
            excludeProspectId: current.id,
          }
        )
      : null;
  }

  if ("lastContactedAt" in input) {
    data.lastContactedAt = input.lastContactedAt ? new Date(input.lastContactedAt) : null;
  }

  if ("followupCount" in input) {
    const value = Number(input.followupCount);

    if (!Number.isInteger(value) || value < 0) {
      throw new Error("followupCount debe ser un entero mayor o igual a 0.");
    }

    data.followupCount = value;
  }

  if ("followupStage" in input) {
    const value = Number(input.followupStage);

    if (!Number.isInteger(value) || value < 0) {
      throw new Error("followupStage debe ser un entero mayor o igual a 0.");
    }

    data.followupStage = value;
  }

  if ("businessStatus" in input) {
    data.businessStatus = normalizeWhitespace(input.businessStatus || "");
  }

  if ("source" in input) {
    data.source = normalizeWhitespace(input.source || "");
  }

  const mergedWebsite =
    typeof data.website === "string" ? data.website : current.website;
  const mergedRating =
    typeof data.rating === "string" ? data.rating : current.rating;
  const mergedType =
    typeof data.type === "string"
      ? data.type
      : "website" in input || "rating" in input
        ? inferLeadType({
            website: mergedWebsite,
            rating: mergedRating,
            userRatingCount: null,
          })
        : current.type;

  if ("type" in input || "website" in input || "rating" in input) {
    data.type = mergedType;
  }
  const derived = buildOpportunity({
    type: mergedType,
    website: mergedWebsite,
    rating: mergedRating,
    userRatingCount: null,
  });

  if (!("opportunity" in input)) {
    data.opportunity = derived.opportunity;
  }

  if (!("recommendedSite" in input)) {
    data.recommendedSite = derived.recommendedSite;
  }

  if (!("pitchAngle" in input)) {
    data.pitchAngle = derived.pitchAngle;
  }

  if (current.status === "approved" || current.status === "ready") {
    const nextSnapshot = {
      ...current,
      ...data,
      createdAt: current.createdAt,
      lastCheckedAt: current.lastCheckedAt,
    } as ProspectListRecord;
    data.status = shouldBeReady(nextSnapshot) ? "ready" : "approved";
  }

  if (!Object.keys(data).length) {
    throw new Error("No se enviaron campos editables.");
  }

  const scoreBreakdown = getProspectScoreBreakdown({ ...current, ...data } as ProspectListRecord);
  data.fitScore = scoreBreakdown.fit;
  data.urgencyScore = scoreBreakdown.urgency;
  data.contactabilityScore = scoreBreakdown.contactability;
  data.activityScore = scoreBreakdown.activity;

  const duplicateCandidate = {
    name: String(data.name || current.name),
    email: typeof data.email === "string" ? data.email : current.email,
    phone: typeof data.phone === "string" ? data.phone : current.phone,
  };
  const comparisonPool = await prisma.prospect.findMany({
    where: {
      id: {
        not: id,
      },
    },
    select: {
      name: true,
      email: true,
      phone: true,
    },
  });
  const duplicate = findDuplicate(duplicateCandidate, comparisonPool);

  if (duplicate) {
    throw new Error("Ya existe un prospecto similar con esos datos.");
  }

  const timestamp = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const prospect = await tx.prospect.update({
      where: { id },
      data: {
        ...data,
        lastCheckedAt: timestamp,
      },
      select: prospectListSelect,
    });

    await tx.contactEvent.create({
      data: {
        prospectId: id,
        eventType: "updated_manual",
        createdAt: timestamp,
        metadata: {
          note: "Prospect updated via API",
          changedFields: Object.keys(data),
        } as Prisma.InputJsonObject,
      },
    });

    return prospect;
  });

  return serializeProspect(updated);
}

export async function softDeleteProspect(id: string) {
  return transitionProspect(id, {
    nextStatus: "rejected",
    eventType: "rejected",
    note: "Record rejected via API",
  });
}

export async function approveProspect(id: string) {
  const prisma = getPrismaClient();
  const current = await prisma.prospect.findUnique({
    where: { id },
    select: prospectListSelect,
  });

  if (!current) {
    throw new Error("Prospecto no encontrado.");
  }

  if (!["generated", "analyzed", "approved", "ready"].includes(current.status)) {
    throw new Error("El prospecto no se puede aprobar desde su estado actual.");
  }

  const shouldSchedule =
    shouldBeReady(current) && Boolean(normalizeWhitespace(current.email || ""));
  const scheduledSendAt = shouldSchedule && !current.scheduledSendAt
    ? await getNextAvailableScheduledSendAt(
        {
          type: current.type,
          city: current.city,
        },
        new Date(),
        { excludeProspectId: current.id }
      )
    : current.scheduledSendAt;
  const nextStatus = scheduledSendAt ? "ready" : resolveStatusAfterApproval(current);
  const timestamp = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.prospect.update({
      where: { id },
      data: {
        status: nextStatus,
        scheduledSendAt,
        lastCheckedAt: timestamp,
        lastError: "",
      },
    });

    await tx.contactEvent.create({
      data: {
        prospectId: id,
        eventType: "approval_reviewed",
        createdAt: timestamp,
        metadata: {
          fromStatus: current.status,
          toStatus: nextStatus,
          note: scheduledSendAt
            ? "Record approved and scheduled for automatic sending"
            : "Record approval reviewed through API",
          scheduledSendAt: scheduledSendAt?.toISOString() || null,
        } as Prisma.InputJsonObject,
      },
    });
  });

  return {
    id,
    status: nextStatus,
  };
}

export async function rejectProspect(id: string) {
  return transitionProspect(id, {
    fromStatuses: ["generated", "analyzed", "approved", "ready"],
    nextStatus: "rejected",
    eventType: "rejected",
    note: "Record rejected through API",
    clearError: true,
  });
}

export async function storeProspectDraft(id: string, draft: { subject: string; message: string; promptVersion?: string }) {
  const prisma = getPrismaClient();
  const current = await prisma.prospect.findUnique({
    where: { id },
    select: prospectListSelect,
  });

  if (!current) {
    throw new Error("Prospecto no encontrado.");
  }

  const subject = normalizeWhitespace(draft.subject || "");
  const message = normalizeWhitespace(draft.message || "");

  if (!subject || !message) {
    throw new Error("El borrador requiere subject y message.");
  }

  const nextSnapshot = {
    ...current,
    subject,
    message,
  };
  const scoreCard = getProspectScoreCard(nextSnapshot);
  const shouldAutoSchedule =
    scoreCard.score >= AUTO_READY_PROSPECT_SCORE ||
    (current.status === "approved" && Boolean(normalizeWhitespace(current.email || "")));
  const scheduledSendAt = shouldAutoSchedule && !current.scheduledSendAt
    ? await getNextAvailableScheduledSendAt(
        {
          type: current.type,
          city: current.city,
        },
        new Date(),
        {
          excludeProspectId: current.id,
        }
      )
    : current.scheduledSendAt;
  const nextStatus = scheduledSendAt ? "ready" : resolveStatusAfterDraft(nextSnapshot);
  const timestamp = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const prospect = await tx.prospect.update({
      where: { id },
      data: {
        subject,
        message,
        promptVersion: draft.promptVersion || CRM_PROMPT_VERSION,
        nextAction: "Revisar y aprobar el borrador antes de enviar",
        status: nextStatus,
        scheduledSendAt,
        lastCheckedAt: timestamp,
      },
      select: prospectListSelect,
    });

    await tx.contactEvent.create({
      data: {
        prospectId: id,
        eventType: "draft_generated",
        createdAt: timestamp,
        metadata: {
          fromStatus: current.status,
          toStatus: nextStatus,
          note: "Prospect draft generated and stored",
          subject,
        } as Prisma.InputJsonObject,
      },
    });

    return prospect;
  });

  return serializeProspect(updated);
}

export async function generateProspectDraft(
  id: string,
  type: OutreachMessageType = "first_contact"
) {
  const prospect = await getProspectForMessage(id);
  const draft = buildProspectOutreachDraft(prospect, type);
  const item = await storeProspectDraft(id, {
    subject: draft.subject,
    message: draft.message,
    promptVersion: CRM_PROMPT_VERSION,
  });

  return {
    ...draft,
    item,
  };
}

export async function markProspectReplied(
  id: string,
  details: {
    source?: string;
    messageId?: string;
    snippet?: string;
    receivedAt?: string;
  } = {}
) {
  const prisma = getPrismaClient();
  const current = await prisma.prospect.findUnique({
    where: { id },
    select: prospectListSelect,
  });

  if (!current) {
    throw new Error("Prospecto no encontrado.");
  }

  if (current.status === "closed" || current.status === "rejected" || current.status === "uncontactable") {
    throw new Error("El prospecto no puede marcarse como replied desde su estado actual.");
  }

  const receivedAt = details.receivedAt ? new Date(details.receivedAt) : new Date();

  if (Number.isNaN(receivedAt.getTime())) {
    throw new Error("receivedAt no es una fecha válida.");
  }

  const responseCategory = classifyReply(details.snippet || "");
  const nextAction = responseCategory === "interesado"
    ? "Proponer una llamada de 15 minutos"
    : responseCategory === "no_ahora"
      ? "Programar seguimiento en 30 días"
      : responseCategory === "referido"
        ? "Contactar al referido con contexto"
        : responseCategory === "baja"
          ? "No contactar nuevamente"
          : "Revisar respuesta y decidir siguiente paso";

  const updated = await prisma.$transaction(async (tx) => {
    const prospect = await tx.prospect.update({
      where: { id },
      data: {
        status: "replied",
        contacted: true,
        hotLead: true,
        lastCheckedAt: receivedAt,
        lastContactedAt: current.lastContactedAt || receivedAt,
        scheduledSendAt: null,
        lastError: "",
        responseCategory,
        nextAction,
      },
      select: prospectListSelect,
    });

    await tx.contactEvent.create({
      data: {
        prospectId: id,
        eventType: "reply_detected",
        createdAt: receivedAt,
        metadata: {
          fromStatus: current.status,
          toStatus: "replied",
          note: "Reply detected and prospect upgraded to hot lead",
          source: details.source || "manual",
          messageId: details.messageId || "",
          snippet: details.snippet || "",
          responseCategory,
        } as Prisma.InputJsonObject,
      },
    });

    return prospect;
  });

  return serializeProspect(updated);
}
