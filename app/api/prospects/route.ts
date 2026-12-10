import { NextRequest } from "next/server";
import { getPrismaClient } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { requireBearer } from "@/lib/auth";
import { DATABASE_ENV_KEYS, formatMissingEnvError } from "@/lib/env";
import {
  autoPrepareProspectsForOutreach,
  approveProspect,
  createProspect,
  generateProspectDraft,
  listProspects,
  parseLimit,
  parseProspectStatus,
  transitionProspects,
  type ProspectActionPayload,
} from "@/lib/prospects";

export const runtime = "nodejs";

type CreateProspectPayload = ProspectActionPayload & {
  name?: unknown;
  contactName?: unknown;
  city?: unknown;
  email?: unknown;
  phone?: unknown;
  type?: unknown;
  website?: unknown;
  rating?: unknown;
  businessStatus?: unknown;
  status?: unknown;
};

export async function GET(request: NextRequest) {
  const authError = requireBearer(request);

  if (authError) {
    return authError;
  }

  const configError = formatMissingEnvError("la base de datos", DATABASE_ENV_KEYS);

  if (configError) {
    return fail("DATABASE_CONFIG_MISSING", configError, 503);
  }

  const statusValue = request.nextUrl.searchParams.get("status");
  const limitValue = request.nextUrl.searchParams.get("limit");
  const limit = parseLimit(limitValue, 20);

  if (limit === null) {
    return fail("INVALID_LIMIT", "El parámetro limit debe ser un entero positivo.", 400);
  }

  if (statusValue && !parseProspectStatus(statusValue)) {
    return fail("INVALID_STATUS", "El parámetro status no es válido.", 400, {
      allowed: [
        "generated",
        "analyzed",
        "approved",
        "ready",
        "contacted",
        "second_attempt",
        "followup",
        "replied",
        "closed",
        "rejected",
        "uncontactable",
      ],
    });
  }

  try {
    const items = await listProspects({
      status: parseProspectStatus(statusValue),
      limit,
    });

    return ok({
      items,
      count: items.length,
      filters: {
        status: parseProspectStatus(statusValue),
        limit,
      },
    });
  } catch {
    return fail(
      "PROSPECT_LIST_FAILED",
      "No se pudieron listar los prospectos.",
      500
    );
  }
}

export async function POST(request: NextRequest) {
  const authError = requireBearer(request);

  if (authError) {
    return authError;
  }

  const configError = formatMissingEnvError("la base de datos", DATABASE_ENV_KEYS);

  if (configError) {
    return fail("DATABASE_CONFIG_MISSING", configError, 503);
  }

  const input: unknown = await request.json().catch(() => null);
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return fail("INVALID_PAYLOAD", "El cuerpo debe ser un objeto JSON válido.", 400);
  }
  const payload = input as CreateProspectPayload;

  if (payload.action) {
    return handleLegacyDashboardAction(payload);
  }

  try {
    const prospect = await createProspect({
      name: typeof payload.name === "string" ? payload.name : undefined,
      contactName: typeof payload.contactName === "string" ? payload.contactName : undefined,
      city: typeof payload.city === "string" ? payload.city : undefined,
      email: typeof payload.email === "string" ? payload.email : undefined,
      phone: typeof payload.phone === "string" ? payload.phone : undefined,
      type: typeof payload.type === "string" ? payload.type : undefined,
      website: typeof payload.website === "string" ? payload.website : undefined,
      rating: typeof payload.rating === "string" ? payload.rating : undefined,
      businessStatus:
        typeof payload.businessStatus === "string" ? payload.businessStatus : undefined,
    });

    const draft =
      prospect.email && !(prospect.subject && prospect.message)
        ? await generateProspectDraft(prospect.id)
        : null;
    const item = draft?.item || prospect;

    return ok(
      {
        result: {
          item,
          draft: draft
            ? {
                subject: draft.subject,
                message: draft.message,
                analysis: draft.analysis,
                opportunity: draft.opportunity,
                scriptVariant: draft.scriptVariant ?? null,
              }
            : null,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return fail(
      "PROSPECT_CREATE_FAILED",
      error instanceof Error ? error.message : "No se pudo crear el prospecto.",
      400
    );
  }
}

async function handleLegacyDashboardAction(payload: ProspectActionPayload) {
  const requiresSelection = [
    "approveGenerated", "generateDrafts", "rejectRecords", "markContacted", "changeStatus", "markAsClient",
  ].includes(payload.action || "");
  if (requiresSelection && (
    !Array.isArray(payload.ids) || payload.ids.length === 0 ||
    payload.ids.some((id) => typeof id !== "string" || !id.trim())
  )) {
    return fail("INVALID_IDS", "Selecciona al menos un prospecto con identificador válido.", 400);
  }
  const prisma = getPrismaClient();
  const ids = Array.isArray(payload.ids) ? [...new Set(payload.ids)] : [];

  try {
    switch (payload.action) {
      case "approveGenerated": {
        const approved = await Promise.all(ids.map((id) => approveProspect(id)));
        const autoPrepared = await autoPrepareProspectsForOutreach({
          prospectIds: approved.map((item) => item.id),
        });
        const result = {
          changed: approved.length,
          ids: approved.map((item) => item.id),
          autoPrepared,
        };

        return ok({ result });
      }
      case "generateDrafts": {
        const drafted = await Promise.all(ids.map((id) => generateProspectDraft(id)));
        const result = {
          changed: drafted.length,
          ids: drafted.map((item) => item.item.id),
          statuses: drafted.map((item) => ({
            id: item.item.id,
            status: item.item.status,
          })),
        };

        return ok({ result });
      }
      case "approveAllGenerated": {
        const generatedIds = await prisma.prospect.findMany({
          where: { status: { in: ["generated", "analyzed"] } },
          select: { id: true },
        });
        const approved = await Promise.all(
          generatedIds.map((record) => approveProspect(record.id))
        );
        const autoPrepared = await autoPrepareProspectsForOutreach({
          prospectIds: approved.map((item) => item.id),
        });
        const result = {
          changed: approved.length,
          ids: approved.map((item) => item.id),
          autoPrepared,
        };

        return ok({ result });
      }
      case "rejectRecords": {
        const result = await transitionProspects(ids, {
          fromStatuses: ["generated", "analyzed", "approved", "ready"],
          nextStatus: "rejected",
          eventType: "rejected",
          note: "Record rejected from dashboard",
          clearError: true,
        });

        return ok({ result });
      }
      case "markContacted": {
        const result = await transitionProspects(ids, {
          fromStatuses: ["generated", "analyzed", "approved", "ready", "contacted", "second_attempt"],
          nextStatus: "contacted",
          eventType: "marked_contacted",
          note: "Record marked as contacted manually from dashboard",
          clearError: true,
          data: {
            contacted: true,
            lastContactedAt: new Date(),
            followupStage: 1,
          },
        });

        return ok({ result });
      }
      case "changeStatus": {
        const nextStatus =
          typeof payload.status === "string" ? parseProspectStatus(payload.status) : null;

        if (!nextStatus) {
          return fail("INVALID_STATUS", "Estado no válido.", 400);
        }

        const now = new Date();
          const isContactedStatus = ["contacted", "second_attempt", "followup", "replied", "closed"].includes(nextStatus);
        const result = await transitionProspects(ids, {
          nextStatus,
          eventType: "status_changed_manual",
          note: "Record status changed manually from dashboard",
          clearError: true,
          data: {
            contacted: isContactedStatus,
            lastContactedAt: isContactedStatus ? now : null,
            followupStage: isContactedStatus ? 1 : 0,
            ...(nextStatus === "ready" ? {} : { scheduledSendAt: null }),
          },
        });

        return ok({ result });
      }
      case "markAsClient": {
        const result = await transitionProspects(ids, {
          fromStatuses: ["contacted", "second_attempt", "replied"],
          nextStatus: "closed",
          eventType: "marked_client",
          note: "Record marked as client",
          clearError: true,
        });

        return ok({ result });
      }
      case "createManual": {
        const prospect = await createProspect(payload.prospect || {});

        return ok({
          result: {
            id: prospect.id,
            name: prospect.name,
            status: prospect.status,
          },
        });
      }
      default:
        return fail("UNSUPPORTED_ACTION", "Acción no soportada.", 400);
    }
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2025") {
      return fail("PROSPECT_CONFLICT", "Un prospecto cambió durante la acción. Actualiza la página y revisa la selección.", 409);
    }
    return fail(
      "LEGACY_ACTION_FAILED",
      error instanceof Error ? error.message : "No se pudo completar la acción.",
      500
    );
  }
}
