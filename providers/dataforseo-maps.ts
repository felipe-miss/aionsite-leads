import type { ProspectCandidate, SearchSpec } from "@/lib/types";
import { getFirstEnvValue } from "@/lib/env";

// Alternative to providers/google-places.ts with the same return shape, so the pipeline can switch
// when a manual run asks for provider "dataforseo-maps". Every request is paid: see estimateDataForSeoMapsCost.
const DATAFORSEO_MAPS_URL = "https://api.dataforseo.com/v3/serp/google/maps/live/advanced";
const MEXICO_LOCATION_CODE = 2484;
// Observed price: ~US$0.002 per task for each block of 100 results.
const COST_PER_100_RESULTS_USD = 0.002;

type DataForSeoMapsItem = {
  type?: string;
  title?: string;
  url?: string;
  domain?: string;
  phone?: string;
  address?: string;
  category?: string;
  additional_categories?: string[] | null;
  cid?: string;
  place_id?: string;
  rating?: { value?: number | null; votes_count?: number | null } | null;
  total_photos?: number | null;
  work_hours?: { current_status?: string | null; timetable?: Record<string, unknown> | null } | null;
};

export type DataForSeoMapsResult = {
  candidates: ProspectCandidate[];
  requestCount: number;
  quotaExceeded: boolean;
  costUsd: number;
};

export type ProspectSearchProvider = "google-places" | "dataforseo-maps";

// DataForSEO is paid per request, so it only runs when a manual search asks for it; cron always uses Google Places.
export function parseProspectSearchProvider(value: unknown): ProspectSearchProvider {
  return value === "dataforseo-maps" || value === "dataforseo" ? "dataforseo-maps" : "google-places";
}

function getCredentials() {
  const login = getFirstEnvValue(["DATAFORSEO_LOGIN"]);
  const password = getFirstEnvValue(["DATAFORSEO_PASSWORD"]);
  if (!login || !password) throw new Error("Falta DATAFORSEO_LOGIN o DATAFORSEO_PASSWORD en el entorno.");
  return Buffer.from(`${login}:${password}`).toString("base64");
}

export function getDataForSeoMapsDepth(search: SearchSpec) {
  return Math.min(700, Math.max(20, search.pageSize || 20));
}

export function getDataForSeoMapsMaxRequests() {
  const value = Number(getFirstEnvValue(["DATAFORSEO_MAPS_MAX_REQUESTS_PER_RUN"]));
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 20;
}

export function estimateDataForSeoMapsCost(searches: SearchSpec[]) {
  const limited = searches.slice(0, getDataForSeoMapsMaxRequests());
  const totalUsd = limited.reduce((sum, search) => sum + COST_PER_100_RESULTS_USD * Math.ceil(getDataForSeoMapsDepth(search) / 100), 0);
  return { requests: limited.length, totalUsd };
}

export function buildDataForSeoMapsPayload(search: SearchSpec) {
  return {
    keyword: search.textQuery,
    location_code: MEXICO_LOCATION_CODE,
    language_code: search.languageCode || "es",
    device: "desktop",
    depth: getDataForSeoMapsDepth(search),
  };
}

function hasTimetable(item: DataForSeoMapsItem) {
  const timetable = item.work_hours?.timetable;
  return !!timetable && Object.keys(timetable).length > 0;
}

export function mapDataForSeoItemToProspect(item: DataForSeoMapsItem, search: SearchSpec): ProspectCandidate {
  const rating = item.rating?.value;
  const votes = item.rating?.votes_count;
  const closed = /closed_forever|permanently/i.test(item.work_hours?.current_status || "");
  return {
    name: String(item.title || "").trim(),
    contactName: "",
    city: search.city,
    email: "",
    phone: String(item.phone || "").trim(),
    type: search.typeLabel?.toLowerCase() || item.category || "negocio_local",
    website: String(item.url || "").trim(),
    rating: typeof rating === "number" ? String(rating) : "",
    userRatingCount: typeof votes === "number" ? votes : null,
    mapsUrl: item.cid ? `https://www.google.com/maps?cid=${item.cid}` : "",
    opportunity: "",
    recommendedSite: "",
    pitchAngle: "",
    status: "generated",
    source: "dataforseo-maps",
    createdAt: "",
    lastCheckedAt: "",
    businessStatus: closed ? "CLOSED_PERMANENTLY" : "OPERATIONAL",
    placeId: item.place_id || "",
    formattedAddress: String(item.address || "").trim(),
    primaryType: item.category || "",
    hasRecentPhotos: false,
    mostRecentPhotoDate: null,
    photoCount: typeof item.total_photos === "number" ? item.total_photos : 0,
    hasCompleteHours: hasTimetable(item),
    openingHours: null,
    businessTypes: [item.category, ...(item.additional_categories || [])].filter((value): value is string => !!value),
    languageCode: search.languageCode || "es",
  };
}

function isQuotaOrPaymentError(status: number, taskStatus: number) {
  return status === 402 || status === 429 || taskStatus === 40200 || taskStatus === 40202;
}

async function searchOne(search: SearchSpec, credentials: string) {
  const response = await fetch(DATAFORSEO_MAPS_URL, {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/json" },
    body: JSON.stringify([buildDataForSeoMapsPayload(search)]),
    signal: AbortSignal.timeout(60_000),
  });
  const body = (await response.json().catch(() => ({}))) as {
    status_message?: string;
    tasks?: Array<{ status_code?: number; status_message?: string; cost?: number; result?: Array<{ items?: DataForSeoMapsItem[] }> }>;
  };
  const task = body.tasks?.[0];
  const cost = Number(task?.cost ?? 0) || 0;
  const taskStatus = Number(task?.status_code ?? 0);
  if (!response.ok || taskStatus !== 20000) {
    const error = new Error(`[dataforseo-maps] ${search.label}: ${task?.status_message || body.status_message || response.status}`) as Error & { quota?: boolean; cost?: number };
    error.quota = isQuotaOrPaymentError(response.status, taskStatus);
    error.cost = cost;
    throw error;
  }
  const items = task?.result?.[0]?.items || [];
  const candidates = items
    .filter((item) => item?.type === "maps_search" || item?.type === "maps_paid_item")
    .map((item) => mapDataForSeoItemToProspect(item, search))
    .filter((candidate) => candidate.name && !search.excludeStatuses?.includes(candidate.businessStatus));
  return { candidates, cost };
}

export async function searchBusinessesWithDataForSeo(searches: SearchSpec[]): Promise<DataForSeoMapsResult> {
  const credentials = getCredentials();
  const limited = searches.slice(0, getDataForSeoMapsMaxRequests());
  const estimate = estimateDataForSeoMapsCost(searches);
  console.log(`[dataforseo-maps] ${estimate.requests} búsquedas, costo estimado ~US$${estimate.totalUsd.toFixed(3)}.`);

  const candidates: ProspectCandidate[] = [];
  let requestCount = 0;
  let quotaExceeded = false;
  let costUsd = 0;

  for (const search of limited) {
    requestCount += 1;
    try {
      const result = await searchOne(search, credentials);
      costUsd += result.cost;
      candidates.push(...result.candidates);
      console.log(`[dataforseo-maps] ${search.label}: ${result.candidates.length} resultados.`);
    } catch (error) {
      const failure = error as Error & { quota?: boolean; cost?: number };
      costUsd += failure.cost || 0;
      console.error(failure.message);
      if (failure.quota) {
        quotaExceeded = true;
        break;
      }
    }
  }

  console.log(`[dataforseo-maps] Gasto real: US$${costUsd.toFixed(3)} en ${requestCount} búsquedas.`);
  return { candidates, requestCount, quotaExceeded, costUsd };
}
