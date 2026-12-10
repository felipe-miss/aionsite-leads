import { describe, expect, it } from "vitest";
import { buildManualSearchPlan, parseManualSearchOptions, SEARCHES_FOR_RUN } from "@/lib/search-config";

describe("manual search plan", () => {
  it("uses the cron list when no filters are given", () => {
    expect(buildManualSearchPlan().searches).toEqual(SEARCHES_FOR_RUN);
  });

  it("filters by city name or slug, ignoring accents and case", () => {
    const plan = buildManualSearchPlan({ cities: ["Mérida", "guadalajara"] });
    expect(plan.searches.length).toBeGreaterThan(0);
    expect(new Set(plan.searches.map((search) => search.city))).toEqual(new Set(["Merida", "Guadalajara"]));
    expect(plan.unknownCities).toEqual([]);
  });

  it("filters by niche and reports unknown cities or niches", () => {
    const plan = buildManualSearchPlan({ cities: ["merida", "Atlantis"], niches: ["dentists", "astronautas"] });
    expect(plan.searches.every((search) => search.id.startsWith("dentists-merida"))).toBe(true);
    expect(plan.unknownCities).toEqual(["Atlantis"]);
    expect(plan.unknownNiches).toEqual(["astronautas"]);
  });

  it("builds free-text queries per city, alone when no niches are given", () => {
    const plan = buildManualSearchPlan({ cities: ["Ciudad de México"], queries: ["agencias de marketing digital"] });
    expect(plan.searches).toHaveLength(1);
    expect(plan.searches[0].textQuery.startsWith("agencias de marketing digital en ")).toBe(true);
    expect(plan.searches[0].city).toBe("Ciudad de Mexico");
  });

  it("caps the number of searches", () => {
    expect(buildManualSearchPlan({ cities: ["merida"], maxSearches: 3 }).searches).toHaveLength(3);
  });

  it("parses body input from arrays or comma-separated strings", () => {
    expect(parseManualSearchOptions({ cities: "merida, guadalajara", niches: ["dentists"], maxSearches: "5" })).toEqual({
      cities: ["merida", "guadalajara"], niches: ["dentists"], queries: [], maxSearches: 5,
    });
    expect(parseManualSearchOptions(null)).toEqual({ cities: [], niches: [], queries: [], maxSearches: undefined });
  });
});
