import type { SearchSpec } from "@/lib/types";
import { normalizeKey, SEARCH_CITIES, SEARCH_NICHES, type SearchNicheTarget } from "@/lib/search-targets";

export const DESIRED_PROSPECT_COUNT = 20;
export const REQUIRED_TYPES: string[] = [];
export const REQUIRE_EMAIL_FOR_FINAL_PROSPECTS = true;
export const MAX_SEARCHES_PER_RUN = Number.isFinite(
  Number(process.env.MAX_SEARCHES_PER_RUN)
)
  ? Math.max(1, Math.floor(Number(process.env.MAX_SEARCHES_PER_RUN)))
  : 80;
export const MAX_SOCIAL_SEARCHES_PER_RUN = Number.isFinite(
  Number(process.env.MAX_SOCIAL_SEARCHES_PER_RUN)
)
  ? Math.max(1, Math.floor(Number(process.env.MAX_SOCIAL_SEARCHES_PER_RUN)))
  : 12;
const MIN_PHOTO_AGE_DAYS = Number.isFinite(Number(process.env.MIN_PHOTO_AGE_DAYS))
  ? Math.max(0, Math.floor(Number(process.env.MIN_PHOTO_AGE_DAYS)))
  : undefined;

function buildSearchSpecs(
  city: (typeof SEARCH_CITIES)[number],
  niche: (typeof SEARCH_NICHES)[number]
): SearchSpec[] {
  const queries = Array.from(
    new Set([
      niche.textQuery,
      ...(niche.queryVariants || []),
    ])
  );

  return queries.map((query, index) => ({
    id: `${niche.slug}-${city.slug}${queries.length > 1 ? `-${index + 1}` : ""}`,
    city: city.city,
    state: city.state,
    label: `${niche.label} en ${city.city}${queries.length > 1 ? ` (${index + 1})` : ""}`,
    textQuery: `${query} en ${city.queryLocation}`,
    queryVariant: query,
    regionCode: city.regionCode || "MX",
    languageCode: city.languageCode || "es",
    potentialScore: (city.priority ?? 50) + (niche.priority ?? 50),
    typeLabel: niche.typeLabel,
    includedType: niche.includedType,
    pageSize: niche.pageSize ?? 20,
    excludeStatuses: ["CLOSED_PERMANENTLY"],
    minPhotoAge: MIN_PHOTO_AGE_DAYS,
  }));
}

export const SEARCHES: SearchSpec[] = SEARCH_CITIES.flatMap((city) =>
  SEARCH_NICHES.flatMap((niche) => buildSearchSpecs(city, niche))
).sort((left, right) => {
  const leftScore = left.potentialScore ?? 0;
  const rightScore = right.potentialScore ?? 0;

  return rightScore - leftScore || left.id.localeCompare(right.id);
});

export const SEARCHES_FOR_RUN = SEARCHES.slice(0, MAX_SEARCHES_PER_RUN);
export const SOCIAL_SEARCHES_FOR_RUN = SEARCHES.slice(0, MAX_SOCIAL_SEARCHES_PER_RUN);

export type ManualSearchOptions = {
  /** City slugs or names, e.g. ["merida", "Ciudad de México"]. Empty = every configured city. */
  cities?: string[];
  /** Niche slugs or labels from search-targets, e.g. ["dentists"]. */
  niches?: string[];
  /** Free-text business types, e.g. ["agencias de marketing digital"]. Used as extra niches. */
  queries?: string[];
  /** Cap on searches for this run. Defaults to MAX_SEARCHES_PER_RUN. */
  maxSearches?: number;
};

export type ManualSearchPlan = {
  searches: SearchSpec[];
  socialSearches: SearchSpec[];
  unknownCities: string[];
  unknownNiches: string[];
};

function matchesTarget(wanted: string, keys: string[]) {
  const key = normalizeKey(wanted);
  return key !== "" && keys.some((candidate) => normalizeKey(candidate) === key);
}

function toList(value: unknown) {
  return (Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [])
    .map((item) => String(item ?? "").trim())
    .filter(Boolean);
}

export function parseManualSearchOptions(input: unknown): ManualSearchOptions {
  const raw = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const maxSearches = Number(raw.maxSearches);
  return {
    cities: toList(raw.cities),
    niches: toList(raw.niches),
    queries: toList(raw.queries).slice(0, 10),
    maxSearches: Number.isFinite(maxSearches) && maxSearches > 0 ? Math.floor(maxSearches) : undefined,
  };
}

/** Builds the search list for a manual run. With no filters it returns the same list the cron uses. */
export function buildManualSearchPlan(options: ManualSearchOptions = {}): ManualSearchPlan {
  const wantedCities = options.cities ?? [];
  const wantedNiches = options.niches ?? [];
  const queries = options.queries ?? [];
  const limit = Math.min(options.maxSearches ?? MAX_SEARCHES_PER_RUN, MAX_SEARCHES_PER_RUN);

  if (!wantedCities.length && !wantedNiches.length && !queries.length) {
    return {
      searches: SEARCHES.slice(0, limit),
      socialSearches: SEARCHES.slice(0, Math.min(limit, MAX_SOCIAL_SEARCHES_PER_RUN)),
      unknownCities: [],
      unknownNiches: [],
    };
  }

  const cityKeys = (city: (typeof SEARCH_CITIES)[number]) => [city.slug, city.city, city.queryLocation, ...(city.aliases || [])];
  const cities = wantedCities.length
    ? SEARCH_CITIES.filter((city) => wantedCities.some((wanted) => matchesTarget(wanted, cityKeys(city))))
    : SEARCH_CITIES;
  const unknownCities = wantedCities.filter((wanted) => !SEARCH_CITIES.some((city) => matchesTarget(wanted, cityKeys(city))));

  const nicheKeys = (niche: SearchNicheTarget) => [niche.slug, niche.label];
  const configuredNiches = wantedNiches.length
    ? SEARCH_NICHES.filter((niche) => wantedNiches.some((wanted) => matchesTarget(wanted, nicheKeys(niche))))
    : queries.length ? [] : SEARCH_NICHES;
  const unknownNiches = wantedNiches.filter((wanted) => !SEARCH_NICHES.some((niche) => matchesTarget(wanted, nicheKeys(niche))));
  const customNiches: SearchNicheTarget[] = queries.map((query) => ({
    slug: `custom-${normalizeKey(query)}`,
    label: query,
    textQuery: query,
    typeLabel: query,
    priority: 50,
  }));
  const niches = [...configuredNiches, ...customNiches];

  const searches = cities
    .flatMap((city) => niches.flatMap((niche) => buildSearchSpecs(city, niche)))
    .sort((left, right) => (right.potentialScore ?? 0) - (left.potentialScore ?? 0) || left.id.localeCompare(right.id));

  return {
    searches: searches.slice(0, limit),
    socialSearches: searches.slice(0, Math.min(limit, MAX_SOCIAL_SEARCHES_PER_RUN)),
    unknownCities,
    unknownNiches,
  };
}
