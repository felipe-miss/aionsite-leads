import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api";
import { requireBearer } from "@/lib/auth";
import { executeProspectRun, getRunExecutionConfigError } from "@/lib/runs";
import { buildManualSearchPlan, parseManualSearchOptions } from "@/lib/search-config";
import {
  estimateDataForSeoMapsCost,
  getDataForSeoMapsMaxRequests,
  parseProspectSearchProvider,
} from "@/providers/dataforseo-maps";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Manual prospect search. Body (all optional):
 * {
 *   "provider": "google-places" | "dataforseo-maps",   // default google-places
 *   "cities": ["merida", "Guadalajara"],                // city slugs or names
 *   "niches": ["dentists"],                             // niche slugs or labels
 *   "queries": ["agencias de marketing digital"],       // free-text business types
 *   "maxSearches": 10,
 *   "preview": true                                     // only show the plan and cost, runs nothing
 * }
 * With no filters it searches the same list the cron uses.
 */
export async function POST(request: NextRequest) {
  const authError = requireBearer(request);

  if (authError) {
    return authError;
  }

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const provider = parseProspectSearchProvider(body?.provider ?? request.nextUrl.searchParams.get("provider"));
  const plan = buildManualSearchPlan(parseManualSearchOptions(body));

  if (plan.unknownCities.length || plan.unknownNiches.length) {
    return fail(
      "RUN_UNKNOWN_TARGETS",
      [
        plan.unknownCities.length ? `Ciudades no configuradas: ${plan.unknownCities.join(", ")}.` : "",
        plan.unknownNiches.length ? `Nichos no configurados: ${plan.unknownNiches.join(", ")}. Usa "queries" para un tipo de negocio libre.` : "",
      ].filter(Boolean).join(" "),
      400
    );
  }

  if (!plan.searches.length) {
    return fail("RUN_EMPTY_PLAN", "No hay búsquedas para esos filtros.", 400);
  }

  // DataForSEO only runs the first N searches (DATAFORSEO_MAPS_MAX_REQUESTS_PER_RUN).
  const searchesToRun = provider === "dataforseo-maps"
    ? plan.searches.slice(0, getDataForSeoMapsMaxRequests())
    : plan.searches;
  const estimatedCostUsd = provider === "dataforseo-maps" ? estimateDataForSeoMapsCost(searchesToRun).totalUsd : 0;

  if (body?.preview === true || request.nextUrl.searchParams.get("preview") === "1") {
    return ok({
      preview: {
        provider,
        searches: searchesToRun.map((search) => search.label),
        estimatedCostUsd,
      },
    });
  }

  const configError = getRunExecutionConfigError();

  if (configError) {
    return fail("RUN_CONFIG_MISSING", configError, 503);
  }

  try {
    const result = await executeProspectRun(provider, { ...plan, searches: searchesToRun });

    return ok({ result, estimatedCostUsd });
  } catch (error) {
    return fail(
      "RUN_EXECUTION_FAILED",
      error instanceof Error ? error.message : "No se pudo ejecutar la búsqueda manual.",
      500
    );
  }
}
