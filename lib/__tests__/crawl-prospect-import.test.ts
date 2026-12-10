import { describe, expect, it } from "vitest";
import { mapCrawlRowToProspect, planCrawlImport } from "@/lib/crawl-prospect-import";

const row = (overrides: Record<string, string | number> = {}) => ({
  "Negocio": "Agencia Uno", "Segmento": "Agencia", "Ciudad": "Mérida", "Sitio": "https://www.agenciauno.mx/",
  "Email(s)": "hola@agenciauno.mx, ventas@agenciauno.mx", "Teléfono": "999 123 4567", "Puntaje SEO": 42,
  "Problema 1": "No tiene meta description: Google inventa el texto del resultado", "Problema 2": "Sin H1", "Problema 3": "",
  "Rating": 4.8, "Reseñas": 31, "Categoría": "Agencia de marketing", ...overrides,
});

describe("crawl prospect import", () => {
  it("maps a Crawl-Site row to an analyzed prospect with its offer and evidence", () => {
    const prospect = mapCrawlRowToProspect(row(), "run-1");
    expect(prospect).toMatchObject({
      name: "Agencia Uno", email: "hola@agenciauno.mx", status: "analyzed", source: "crawl-site-prospect",
      recommendedOffer: "SEO Crawler – plan Agency", segmentIdeal: "Agencia", painPoint: expect.stringMatching(/meta description/), runId: "run-1",
    });
    expect(prospect.evidence).toMatchObject({ seoScore: 42, reviews: 31, otherEmails: ["ventas@agenciauno.mx"], issues: [expect.any(String), "Sin H1"] });
  });

  it("never marks imports as approved or ready, whatever the score", () => {
    expect(mapCrawlRowToProspect(row({ "Puntaje SEO": 0 }), "r").status).toBe("analyzed");
  });

  it("flags unreachable sites", () => {
    expect(mapCrawlRowToProspect(row({ "Problema 1": "El sitio no respondió (timeout)" }), "r").websiteFetchFailed).toBe(true);
  });

  it("skips prospects already in leads by website, email, phone or name, and duplicates inside the file", () => {
    const existing = [{ name: "Otra", email: "", phone: "", website: "agenciauno.mx" }];
    const plan = planCrawlImport([
      row(),
      row({ "Negocio": "Nueva Agencia", "Sitio": "https://nueva.mx", "Email(s)": "x@nueva.mx", "Teléfono": "" }),
      row({ "Negocio": "Nueva Agencia Copia", "Sitio": "https://nueva.mx/", "Email(s)": "", "Teléfono": "" }),
    ], existing, "r");
    expect(plan.toCreate.map((p) => p.name)).toEqual(["Nueva Agencia"]);
    expect(plan.duplicates.map((d) => d.reason)).toEqual(["website", "website"]);
  });
});
