import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api";
import { requireBearer } from "@/lib/auth";
import { getPrismaClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Candidate profile used by the job-autofill browser extension (extensions/job-autofill).
// Personal data: requires the dashboard session or the internal API key.
export async function GET(request: NextRequest) {
  const unauthorized = requireBearer(request);
  if (unauthorized) return unauthorized;
  try {
    const settings = await getPrismaClient().jobSettings.findUnique({ where: { id: 1 }, select: { profile: true } });
    return ok({ profile: settings?.profile ?? null });
  } catch (error) {
    return fail("JOB_PROFILE_FAILED", error instanceof Error ? error.message : "No se pudo leer el perfil.", 500);
  }
}
