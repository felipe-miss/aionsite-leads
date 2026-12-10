// Outreach copy for prospects that should be offered SEO Crawler (https://dashboard.aionsite.com.mx)
// instead of an AionSite website. Used for prospects imported from Crawl-Site's prospect search.
import { normalizeWebsite } from "@/lib/normalizers";

export const SEO_CRAWLER_URL = "https://dashboard.aionsite.com.mx";
export const SEO_CRAWLER_SIGNUP_URL = `${SEO_CRAWLER_URL}/register`;
const SIGN_OFF = "Felipe\nAionSite · SEO Crawler";
const OPT_OUT = "Si no les interesa, respondan \"no\" y no vuelvo a escribirles.";

export type SeoCrawlerProspect = {
  name: string;
  contactName: string;
  website: string;
  source?: string | null;
  segmentIdeal?: string | null;
  recommendedOffer?: string | null;
  painPoint?: string | null;
  opportunity?: string | null;
  evidence?: unknown;
};

export type SeoCrawlerMessageType = "first_contact" | "followup_1" | "followup_2" | "followup_3";

export function isSeoCrawlerProspect(prospect: Pick<SeoCrawlerProspect, "source" | "recommendedOffer">) {
  return prospect.source === "crawl-site-prospect" || /^SEO Crawler/i.test(prospect.recommendedOffer || "");
}

// Rendering options for the HTML email: the button goes to the free signup, not to WhatsApp.
export const SEO_CRAWLER_BRANDING = {
  tagline: "SEO Crawler",
  ctaLabel: "Crear cuenta gratis",
  ctaUrl: SEO_CRAWLER_SIGNUP_URL,
  preheader: "Hallazgos SEO concretos en su sitio y un reporte sin costo.",
} as const;

// Crawl-Site's prospect export read the "1" of "H1" as the heading count ("Tiene 1 encabezados H1…"),
// so the real count is unknown for those rows.
function cleanIssue(issue: string) {
  return issue.replace(/^Tiene \d+ encabezados H1/i, "Tiene varios encabezados H1");
}

function getIssues(prospect: SeoCrawlerProspect) {
  const evidence = prospect.evidence && typeof prospect.evidence === "object" ? prospect.evidence as { issues?: unknown } : null;
  const fromEvidence = Array.isArray(evidence?.issues) ? evidence.issues.map((issue) => cleanIssue(String(issue || "").trim())).filter(Boolean) : [];
  if (fromEvidence.length) return fromEvidence.slice(0, 3);
  const fromOpportunity = String(prospect.opportunity || "").split(" · ").map((issue) => issue.trim()).filter(Boolean);
  if (fromOpportunity.length) return fromOpportunity.slice(0, 3);
  return prospect.painPoint ? [prospect.painPoint.trim()] : [];
}

function getSiteLabel(prospect: SeoCrawlerProspect) {
  return normalizeWebsite(prospect.website || "").split("/")[0] || "su sitio";
}

function isAgency(prospect: SeoCrawlerProspect) {
  return /agencia/i.test(prospect.segmentIdeal || "") || /agency/i.test(prospect.recommendedOffer || "");
}

function greeting(prospect: SeoCrawlerProspect) {
  return prospect.contactName ? `Hola ${prospect.contactName},` : `Hola equipo de ${prospect.name},`;
}

function bulletList(issues: string[]) {
  return issues.map((issue) => `• ${issue}`).join("\n");
}

function firstContact(prospect: SeoCrawlerProspect) {
  const site = getSiteLabel(prospect);
  const issues = getIssues(prospect);
  const findings = issues.length
    ? `Pasé la página principal de ${site} por SEO Crawler, nuestra herramienta de auditoría SEO, y encontré esto:\n\n${bulletList(issues)}`
    : `Pasé la página principal de ${site} por SEO Crawler, nuestra herramienta de auditoría SEO, y preparé un reporte con lo que conviene revisar.`;
  const offer = isAgency(prospect)
    ? `Como trabajan sitios de clientes, quizá les sirva la herramienta: rastrea cada sitio, detecta errores 404, páginas en noindex, redirecciones y metadatos faltantes, y exporta el reporte en Excel para entregarlo. Pueden probarla gratis aquí: ${SEO_CRAWLER_SIGNUP_URL}`
    : `Estos puntos pueden afectar cómo aparece su sitio en Google. Si prefieren revisarlo ustedes mismos, pueden crear una cuenta gratis y auditar hasta 20 páginas: ${SEO_CRAWLER_SIGNUP_URL}`;
  const subject = issues.length ? `${prospect.name}: ${issues.length === 1 ? "1 hallazgo SEO" : `${issues.length} hallazgos SEO`} en su sitio` : `${prospect.name}: revisión SEO de su sitio`;

  return {
    subject,
    message: [
      greeting(prospect),
      "Soy Felipe, de AionSite.",
      findings,
      "Si les sirve, les mando el reporte completo sin costo.",
      offer,
      "¿Les mando el reporte?",
      SIGN_OFF,
      OPT_OUT,
    ].join("\n\n"),
    analysis: `SEO Crawler: primer contacto ${isAgency(prospect) ? "para agencia (reventa a clientes)" : "para negocio (reporte + cuenta gratis)"}.`,
  };
}

function followup1(prospect: SeoCrawlerProspect) {
  const site = getSiteLabel(prospect);
  const [mainIssue] = getIssues(prospect);
  return {
    subject: `${prospect.name}: ¿vieron el hallazgo SEO?`,
    message: [
      greeting(prospect),
      "Solo confirmo si vieron mi mensaje anterior.",
      mainIssue ? `El punto principal que encontré en ${site} fue: ${mainIssue.charAt(0).toLowerCase()}${mainIssue.slice(1)}.` : `Tengo listo el reporte SEO de ${site}.`,
      `Si quieren, les mando el reporte completo sin costo, o pueden revisarlo con una cuenta gratis: ${SEO_CRAWLER_SIGNUP_URL}`,
      SIGN_OFF,
      OPT_OUT,
    ].join("\n\n"),
    analysis: "SEO Crawler: follow-up 1, recordatorio con el hallazgo principal.",
  };
}

function followup2(prospect: SeoCrawlerProspect) {
  const body = isAgency(prospect)
    ? "Una idea: muchas agencias cobran a sus clientes una auditoría SEO mensual. Con SEO Crawler el rastreo y el reporte en Excel salen en minutos, para todos sus proyectos."
    : "Un error 404 o una página en noindex puede pasar meses sin que nadie lo note, y mientras tanto Google no la muestra. SEO Crawler revisa el sitio y avisa qué corregir primero.";
  return {
    subject: `${prospect.name}: una idea sobre SEO`,
    message: [
      greeting(prospect),
      body,
      `Pueden probarlo gratis aquí: ${SEO_CRAWLER_SIGNUP_URL}`,
      SIGN_OFF,
      OPT_OUT,
    ].join("\n\n"),
    analysis: `SEO Crawler: follow-up 2, ${isAgency(prospect) ? "ángulo de reventa" : "ángulo de errores silenciosos"}.`,
  };
}

function followup3(prospect: SeoCrawlerProspect) {
  return {
    subject: `${prospect.name}: último mensaje`,
    message: [
      greeting(prospect),
      "Este es mi último mensaje.",
      `Si en algún momento quieren revisar el SEO de ${getSiteLabel(prospect)}, la cuenta gratis sigue disponible: ${SEO_CRAWLER_SIGNUP_URL}`,
      "Que les vaya muy bien.",
      SIGN_OFF,
    ].join("\n\n"),
    analysis: "SEO Crawler: follow-up 3, cierre.",
  };
}

export function buildSeoCrawlerDraft(prospect: SeoCrawlerProspect, type: SeoCrawlerMessageType) {
  const draft = type === "followup_1" ? followup1(prospect)
    : type === "followup_2" ? followup2(prospect)
    : type === "followup_3" ? followup3(prospect)
    : firstContact(prospect);
  return { ...draft, opportunity: getIssues(prospect).join(" · ") };
}
