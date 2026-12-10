import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchSpec } from "@/lib/types";
import {
  buildDataForSeoMapsPayload, estimateDataForSeoMapsCost, parseProspectSearchProvider, mapDataForSeoItemToProspect, searchBusinessesWithDataForSeo,
} from "@/providers/dataforseo-maps";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const search: SearchSpec = { id: "merida-dentista", city: "Merida", label: "Dentistas Mérida", textQuery: "dentista en Merida, Yucatan, Mexico", typeLabel: "Dentista", pageSize: 20 };

const okResponse = (items: unknown[], cost = 0.002) => new Response(JSON.stringify({ tasks: [{ status_code: 20000, cost, result: [{ items }] }] }), { status: 200 });

describe("dataforseo maps provider", () => {
  it("stays on Google Places unless DataForSEO is chosen explicitly", () => {
    vi.stubEnv("PROSPECT_SEARCH_PROVIDER", "dataforseo-maps");
    expect(parseProspectSearchProvider(undefined)).toBe("google-places");
    expect(parseProspectSearchProvider("google-places")).toBe("google-places");
    expect(parseProspectSearchProvider("otra")).toBe("google-places");
    expect(parseProspectSearchProvider("dataforseo-maps")).toBe("dataforseo-maps");
    expect(parseProspectSearchProvider("dataforseo")).toBe("dataforseo-maps");
  });

  it("builds a Mexico-wide payload with the query text and a bounded depth", () => {
    expect(buildDataForSeoMapsPayload({ ...search, pageSize: 5 })).toEqual({ keyword: search.textQuery, location_code: 2484, language_code: "es", device: "desktop", depth: 20 });
  });

  it("estimates cost and caps the number of paid requests per run", () => {
    vi.stubEnv("DATAFORSEO_MAPS_MAX_REQUESTS_PER_RUN", "3");
    const estimate = estimateDataForSeoMapsCost(Array.from({ length: 10 }, () => search));
    expect(estimate.requests).toBe(3);
    expect(estimate.totalUsd).toBeCloseTo(0.006);
  });

  it("maps a Maps item to a prospect without inventing missing ratings", () => {
    const prospect = mapDataForSeoItemToProspect({ type: "maps_search", title: "Clínica Sonrisa", url: "https://sonrisa.mx/", phone: "+52 999 111 2233", cid: "123", category: "Dentista", work_hours: { timetable: { monday: [] } } }, search);
    expect(prospect).toMatchObject({ name: "Clínica Sonrisa", website: "https://sonrisa.mx/", rating: "", userRatingCount: null, mapsUrl: "https://www.google.com/maps?cid=123", source: "dataforseo-maps", hasCompleteHours: true, type: "dentista", status: "generated" });
  });

  it("returns candidates and the real cost reported by DataForSEO", async () => {
    vi.stubEnv("DATAFORSEO_LOGIN", "login");
    vi.stubEnv("DATAFORSEO_PASSWORD", "secret");
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => okResponse([{ type: "maps_search", title: "A" }, { type: "organic", title: "No" }], 0.002)));
    const result = await searchBusinessesWithDataForSeo([search, search]);
    expect(result.candidates).toHaveLength(2);
    expect(result.requestCount).toBe(2);
    expect(result.costUsd).toBeCloseTo(0.004);
  });

  it("stops on payment errors and flags quota", async () => {
    vi.stubEnv("DATAFORSEO_LOGIN", "login");
    vi.stubEnv("DATAFORSEO_PASSWORD", "secret");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ tasks: [{ status_code: 40200, status_message: "Payment Required" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await searchBusinessesWithDataForSeo([search, search, search]);
    expect(result.quotaExceeded).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses to run without credentials", async () => {
    vi.stubEnv("DATAFORSEO_LOGIN", "");
    vi.stubEnv("DATAFORSEO_PASSWORD", "");
    await expect(searchBusinessesWithDataForSeo([search])).rejects.toThrow(/DATAFORSEO_LOGIN/);
  });
});
