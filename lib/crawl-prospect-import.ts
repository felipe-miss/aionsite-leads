import { findDuplicate } from "@/lib/dedupe";
import { normalizeEmail, normalizeName, normalizePhone, normalizeWebsite } from "@/lib/normalizers";

// Rows exported by Crawl-Site's prospect search (prospectos-AAAA-MM-DD.xlsx), keyed by header.
export type CrawlProspectRow = Record<string, string | number | null | undefined>;

export type ExistingProspect = { name: string; email: string; phone: string; website: string };

const OFFER_BY_SEGMENT: Record<string, string> = {
  Agencia: "SEO Crawler – plan Agency",
  "E-commerce": "SEO Crawler – plan Starter/Pro",
  Local: "SEO Crawler – plan Basic/Starter",
};

const text = (value: unknown) => String(value ?? "").trim();

export function mapCrawlRowToProspect(row: CrawlProspectRow, runId: string) {
  const name = text(row["Negocio"]);
  const segment = text(row["Segmento"]);
  const email = text(row["Email(s)"]).split(",")[0]?.trim() || "";
  const phone = text(row["Teléfono"]);
  const website = text(row["Sitio"]);
  const issues = [row["Problema 1"], row["Problema 2"], row["Problema 3"]].map(text).filter(Boolean);
  const seoScore = Number(row["Puntaje SEO"]);
  const reviews = Number(row["Reseñas"]);
  const unreachable = issues[0]?.startsWith("El sitio no respondió") ?? false;
  const now = new Date();

  return {
    name,
    normalizedName: normalizeName(name),
    contactName: "",
    city: text(row["Ciudad"]),
    languageCode: "es",
    email,
    normalizedEmail: normalizeEmail(email),
    phone,
    normalizedPhone: normalizePhone(phone),
    type: text(row["Categoría"]) || segment.toLowerCase() || "negocio_local",
    website,
    rating: text(row["Rating"]),
    websiteFetchFailed: unreachable,
    mapsUrl: "",
    opportunity: issues.join(" · "),
    recommendedSite: "",
    pitchAngle: "",
    segmentIdeal: segment,
    painPoint: issues[0] || "",
    evidence: {
      origin: "crawl-site-prospect-search",
      seoScore: Number.isFinite(seoScore) ? seoScore : null,
      issues,
      reviews: Number.isFinite(reviews) && text(row["Reseñas"]) !== "" ? reviews : null,
      address: text(row["Dirección"]),
      contactPage: text(row["Contacto (página)"]),
      searches: text(row["Búsquedas"]),
      otherEmails: text(row["Email(s)"]).split(",").slice(1).map((value) => value.trim()).filter(Boolean),
    },
    recommendedOffer: OFFER_BY_SEGMENT[segment] || "SEO Crawler",
    nextAction: "Revisar y aprobar antes de contactar",
    contacted: false,
    hotLead: false,
    // Never auto-qualified: "ready" is what the mailer sends, so imports wait for manual approval.
    status: "analyzed" as const,
    source: "crawl-site-prospect",
    createdAt: now,
    lastCheckedAt: now,
    businessStatus: unreachable ? "" : "OPERATIONAL",
    primaryType: text(row["Categoría"]),
    runId,
  };
}

export type MappedCrawlProspect = ReturnType<typeof mapCrawlRowToProspect>;

// Splits rows into new prospects and duplicates (against the DB and within the file).
export function planCrawlImport(rows: CrawlProspectRow[], existing: ExistingProspect[], runId: string) {
  const known = [...existing];
  const knownSites = new Set(existing.map((record) => normalizeWebsite(record.website)).filter(Boolean));
  const toCreate: MappedCrawlProspect[] = [];
  const duplicates: Array<{ name: string; reason: string }> = [];

  for (const row of rows) {
    const prospect = mapCrawlRowToProspect(row, runId);
    if (!prospect.name) continue;
    const site = normalizeWebsite(prospect.website);
    if (site && knownSites.has(site)) {
      duplicates.push({ name: prospect.name, reason: "website" });
      continue;
    }
    const duplicate = findDuplicate(prospect, known);
    if (duplicate) {
      duplicates.push({ name: prospect.name, reason: duplicate.reason });
      continue;
    }
    toCreate.push(prospect);
    known.push({ name: prospect.name, email: prospect.email, phone: prospect.phone, website: prospect.website });
    if (site) knownSites.add(site);
  }

  return { toCreate, duplicates };
}
