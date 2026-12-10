import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api";
import { requireBearer } from "@/lib/auth";
import { ProspectNotFoundError } from "@/lib/prospect-errors";
import { DATABASE_ENV_KEYS, formatMissingEnvError } from "@/lib/env";
import { getProspectDetail, softDeleteProspect, updateProspect } from "@/lib/prospects";

export const runtime = "nodejs";

type ProspectRouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: NextRequest, context: ProspectRouteContext) {
  const authError = requireBearer(request);

  if (authError) {
    return authError;
  }

  const configError = formatMissingEnvError("la base de datos", DATABASE_ENV_KEYS);

  if (configError) {
    return fail("DATABASE_CONFIG_MISSING", configError, 503);
  }

  try {
    const { id } = await context.params;
    const item = await getProspectDetail(id);

    return ok({ item });
  } catch (error) {
    const notFound = error instanceof ProspectNotFoundError;
    return fail(
      "PROSPECT_GET_FAILED",
      notFound ? "Prospecto no encontrado." : "No se pudo obtener el prospecto.",
      notFound ? 404 : 500
    );
  }
}

export async function PATCH(request: NextRequest, context: ProspectRouteContext) {
  const authError = requireBearer(request);

  if (authError) {
    return authError;
  }

  const configError = formatMissingEnvError("la base de datos", DATABASE_ENV_KEYS);

  if (configError) {
    return fail("DATABASE_CONFIG_MISSING", configError, 503);
  }

  try {
    const { id } = await context.params;
    const input: unknown = await request.json().catch(() => null);
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return fail("INVALID_PAYLOAD", "El cuerpo debe ser un objeto JSON válido.", 400);
    }
    const payload = input as Record<string, unknown>;
    const fields = Object.fromEntries(Object.entries({
      name: typeof payload.name === "string" ? payload.name : undefined,
      contactName: typeof payload.contactName === "string" ? payload.contactName : undefined,
      city: typeof payload.city === "string" ? payload.city : undefined,
      email: typeof payload.email === "string" ? payload.email : undefined,
      phone: typeof payload.phone === "string" ? payload.phone : undefined,
      type: typeof payload.type === "string" ? payload.type : undefined,
      website: typeof payload.website === "string" ? payload.website : undefined,
      rating: typeof payload.rating === "string" ? payload.rating : undefined,
      mapsUrl: typeof payload.mapsUrl === "string" ? payload.mapsUrl : undefined,
      opportunity: typeof payload.opportunity === "string" ? payload.opportunity : undefined,
      recommendedSite:
        typeof payload.recommendedSite === "string" ? payload.recommendedSite : undefined,
      pitchAngle: typeof payload.pitchAngle === "string" ? payload.pitchAngle : undefined,
      segmentIdeal: typeof payload.segmentIdeal === "string" ? payload.segmentIdeal : undefined,
      painPoint: typeof payload.painPoint === "string" ? payload.painPoint : undefined,
      evidence: payload.evidence && typeof payload.evidence === "object" ? payload.evidence as Record<string, unknown> : undefined,
      recommendedOffer: typeof payload.recommendedOffer === "string" ? payload.recommendedOffer : undefined,
      nextAction: typeof payload.nextAction === "string" ? payload.nextAction : undefined,
      owner: typeof payload.owner === "string" ? payload.owner : undefined,
      nextFollowupAt: typeof payload.nextFollowupAt === "string" || payload.nextFollowupAt === null ? payload.nextFollowupAt : undefined,
      promptVersion: typeof payload.promptVersion === "string" ? payload.promptVersion : undefined,
      responseCategory: typeof payload.responseCategory === "string" ? payload.responseCategory : undefined,
      meetingAt: typeof payload.meetingAt === "string" || payload.meetingAt === null ? payload.meetingAt : undefined,
      proposalAt: typeof payload.proposalAt === "string" || payload.proposalAt === null ? payload.proposalAt : undefined,
      closedAt: typeof payload.closedAt === "string" || payload.closedAt === null ? payload.closedAt : undefined,
      revenue: typeof payload.revenue === "number" || payload.revenue === null ? payload.revenue : undefined,
      subject: typeof payload.subject === "string" ? payload.subject : undefined,
      message: typeof payload.message === "string" ? payload.message : undefined,
      contacted: typeof payload.contacted === "boolean" ? payload.contacted : undefined,
      hotLead: typeof payload.hotLead === "boolean" ? payload.hotLead : undefined,
      scheduledSendAt:
        typeof payload.scheduledSendAt === "string" || payload.scheduledSendAt === null
          ? payload.scheduledSendAt
          : undefined,
      lastContactedAt:
        typeof payload.lastContactedAt === "string" || payload.lastContactedAt === null
          ? payload.lastContactedAt
          : undefined,
      followupCount:
        typeof payload.followupCount === "number" ? payload.followupCount : undefined,
      followupStage:
        typeof payload.followupStage === "number" ? payload.followupStage : undefined,
      businessStatus:
        typeof payload.businessStatus === "string" ? payload.businessStatus : undefined,
      source: typeof payload.source === "string" ? payload.source : undefined,
    }).filter(([, value]) => value !== undefined));
    if (!Object.keys(fields).length) {
      return fail("INVALID_PAYLOAD", "No se enviaron campos editables.", 400);
    }
    const item = await updateProspect(id, fields);

    return ok({ item });
  } catch (error) {
    return fail(
      "PROSPECT_UPDATE_FAILED",
      error instanceof Error ? error.message : "No se pudo actualizar el prospecto.",
      400
    );
  }
}

export async function DELETE(request: NextRequest, context: ProspectRouteContext) {
  const authError = requireBearer(request);

  if (authError) {
    return authError;
  }

  const configError = formatMissingEnvError("la base de datos", DATABASE_ENV_KEYS);

  if (configError) {
    return fail("DATABASE_CONFIG_MISSING", configError, 503);
  }

  try {
    const { id } = await context.params;
    const result = await softDeleteProspect(id);

    return ok({ result });
  } catch (error) {
    return fail(
      "PROSPECT_DELETE_FAILED",
      error instanceof Error ? error.message : "No se pudo eliminar el prospecto.",
      400
    );
  }
}
