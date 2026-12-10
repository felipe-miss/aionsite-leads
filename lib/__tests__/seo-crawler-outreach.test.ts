import { describe, expect, it } from "vitest";
import { buildEmail, renderPremiumOutreachEmail } from "@/lib/email-template";
import { buildProspectOutreachDraft } from "@/lib/outreach";
import { buildSeoCrawlerDraft, isSeoCrawlerProspect, SEO_CRAWLER_BRANDING, SEO_CRAWLER_SIGNUP_URL } from "@/lib/seo-crawler-outreach";

const base = {
  name: "Agencia Uno", contactName: "", city: "Mérida", languageCode: "es", email: "hola@agenciauno.mx", type: "Agencia de marketing",
  website: "https://www.agenciauno.mx/", rating: "4.8", opportunity: "", recommendedSite: "", pitchAngle: "", primaryType: "",
};
const crawler = {
  ...base, source: "crawl-site-prospect", segmentIdeal: "Agencia", recommendedOffer: "SEO Crawler – plan Agency",
  evidence: { issues: ["No tiene meta description: Google inventa el texto del resultado", "No tiene encabezado H1 que diga a Google de qué trata la página", "12 imágenes sin texto alternativo"] },
};
const local = { ...crawler, name: "Clínica Sonrisa", segmentIdeal: "Local", recommendedOffer: "SEO Crawler – plan Basic/Starter" };

describe("SEO Crawler outreach", () => {
  it("detects prospects by origin or offer, and leaves website prospects alone", () => {
    expect(isSeoCrawlerProspect(crawler)).toBe(true);
    expect(isSeoCrawlerProspect({ source: "google-places", recommendedOffer: "SEO Crawler – plan Agency" })).toBe(true);
    expect(isSeoCrawlerProspect({ source: "google-places", recommendedOffer: "" })).toBe(false);
  });

  it("first contact lists the real findings, the domain, the free report and the signup link", () => {
    const draft = buildSeoCrawlerDraft(crawler, "first_contact");
    expect(draft.subject).toBe("Agencia Uno: 3 hallazgos SEO en su sitio");
    expect(draft.message).toContain("agenciauno.mx");
    expect(draft.message).toContain("• No tiene meta description");
    expect(draft.message).toContain("reporte completo sin costo");
    expect(draft.message).toContain(SEO_CRAWLER_SIGNUP_URL);
    expect(draft.message).toContain("no vuelvo a escribirles");
    expect(draft.message).not.toMatch(/desarrollador web|canva/i);
  });

  it("pitches resale to agencies and the free 20-page account to other businesses", () => {
    expect(buildSeoCrawlerDraft(crawler, "first_contact").message).toMatch(/sitios de clientes/);
    expect(buildSeoCrawlerDraft(local, "first_contact").message).toMatch(/hasta 20 páginas/);
    expect(buildSeoCrawlerDraft(crawler, "followup_2").message).toMatch(/agencias/);
    expect(buildSeoCrawlerDraft(local, "followup_2").message).toMatch(/404/);
  });

  it("falls back to opportunity text and still writes a sane email without findings", () => {
    expect(buildSeoCrawlerDraft({ ...crawler, evidence: null, opportunity: "Sin H1 · Sin GA4" }, "first_contact").subject).toBe("Agencia Uno: 2 hallazgos SEO en su sitio");
    const empty = buildSeoCrawlerDraft({ ...crawler, evidence: null }, "first_contact");
    expect(empty.subject).toBe("Agencia Uno: revisión SEO de su sitio");
    expect(empty.message).not.toContain("•");
  });

  it("routes outreach drafts and follow-ups for Crawl-Site prospects", () => {
    expect(buildProspectOutreachDraft(crawler, "first_contact").subject).toContain("hallazgos SEO");
    expect(buildProspectOutreachDraft(crawler, "followup_1")).toMatchObject({ type: "followup_1", scriptVariant: null });
    expect(buildProspectOutreachDraft(crawler, "closing")).toMatchObject({ type: "followup_3", subject: "Agencia Uno: último mensaje" });
    expect(buildProspectOutreachDraft(base, "first_contact").message).toMatch(/desarrollador web/);
  });

  it("renders the HTML email with the SEO Crawler label and a signup button instead of WhatsApp", () => {
    const email = buildEmail(crawler);
    expect(email.html).toContain("SEO Crawler");
    expect(email.html).toContain(`href="${SEO_CRAWLER_SIGNUP_URL}"`);
    expect(email.html).not.toContain("wa.me");
    const website = renderPremiumOutreachEmail({ message: "Hola", ctaLabel: "Platicar" });
    expect(website.html).toContain("wa.me");
    expect(website.html).toContain("Presencia digital");
    expect(renderPremiumOutreachEmail({ message: "Hola", ...SEO_CRAWLER_BRANDING }).html).toContain("Crear cuenta gratis");
  });
});

describe("Crawl-Site evidence cleanup", () => {
  it("does not repeat the misread H1 count from the Crawl-Site export", () => {
    const draft = buildSeoCrawlerDraft({ ...crawler, evidence: { issues: ["Tiene 1 encabezados H1 compitiendo entre sí"] } }, "first_contact");
    expect(draft.message).toContain("• Tiene varios encabezados H1 compitiendo entre sí");
    expect(draft.message).not.toContain("1 encabezados");
  });
});
