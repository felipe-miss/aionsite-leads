import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api";
import { requireBearer } from "@/lib/auth";
import { executeProspectRun, getRunExecutionConfigError } from "@/lib/runs";
import { parseProspectSearchProvider } from "@/providers/dataforseo-maps";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const authError = requireBearer(request);

  if (authError) {
    return authError;
  }

  const configError = getRunExecutionConfigError();

  if (configError) {
    return fail("RUN_CONFIG_MISSING", configError, 503);
  }

  try {
    // Opt in per run: {"provider":"dataforseo-maps"} or ?provider=dataforseo-maps. Default is Google Places.
    const body = await request.json().catch(() => null) as { provider?: unknown } | null;
    const provider = parseProspectSearchProvider(body?.provider ?? request.nextUrl.searchParams.get("provider"));
    const result = await executeProspectRun(provider);

    return ok({ result });
  } catch (error) {
    return fail(
      "RUN_EXECUTION_FAILED",
      error instanceof Error ? error.message : "No se pudo ejecutar la búsqueda manual.",
      500
    );
  }
}
