// Imports a prospect list exported by Crawl-Site (prospectos-AAAA-MM-DD.xlsx) into leads.
//
//   npx tsx scripts/import-crawl-prospects.ts <archivo.xlsx>           # dry run: counts only, writes nothing
//   npx tsx scripts/import-crawl-prospects.ts <archivo.xlsx> --apply   # creates the new prospects
//
// Imported prospects get status "analyzed": nothing is emailed until they are approved in the dashboard.
import path from "node:path";
import { config as loadEnv } from "dotenv";
import ExcelJS from "exceljs";
import { PrismaClient } from "@/generated/prisma";
import { PrismaPg } from "@prisma/adapter-pg";
import { getDatabaseUrl } from "@/lib/env";
import { planCrawlImport, type CrawlProspectRow } from "@/lib/crawl-prospect-import";

loadEnv({ path: process.env.DOTENV_PATH || path.join(process.cwd(), ".env.local") });

async function readRows(file: string) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const sheet = workbook.worksheets[0];
  const headers: string[] = [];
  sheet.getRow(1).eachCell((cell, col) => { headers[col] = String(cell.value ?? "").trim(); });
  const rows: CrawlProspectRow[] = [];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const record: CrawlProspectRow = {};
    headers.forEach((header, col) => {
      if (!header) return;
      const value = row.getCell(col).value as unknown;
      record[header] = value && typeof value === "object" ? String((value as { text?: string; hyperlink?: string }).text || (value as { hyperlink?: string }).hyperlink || "") : (value as string | number | null);
    });
    rows.push(record);
  });
  return rows;
}

async function main() {
  const file = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!file) throw new Error("Uso: npx tsx scripts/import-crawl-prospects.ts <archivo.xlsx> [--apply]");

  const rows = await readRows(path.resolve(file));
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: getDatabaseUrl() }) });
  try {
    const existing = await prisma.prospect.findMany({ select: { name: true, email: true, phone: true, website: true } });
    const { toCreate, duplicates } = planCrawlImport(rows, existing, "pending");
    const withEmail = toCreate.filter((prospect) => prospect.email).length;
    console.log(`Filas en el Excel: ${rows.length} · ya existentes en leads: ${existing.length}`);
    console.log(`Nuevos: ${toCreate.length} (${withEmail} con email) · duplicados omitidos: ${duplicates.length}`);
    const byReason = duplicates.reduce<Record<string, number>>((acc, item) => ((acc[item.reason] = (acc[item.reason] || 0) + 1), acc), {});
    if (duplicates.length) console.log(`Duplicados por motivo: ${Object.entries(byReason).map(([k, v]) => `${k} ${v}`).join(" · ")}`);

    if (!apply) {
      console.log("\nModo prueba: no se escribió nada. Agrega --apply para importar.");
      return;
    }

    const run = await prisma.run.create({ data: { source: "crawl-site-import", status: "running", searchesCount: 0, placesFound: rows.length, duplicatesFiltered: duplicates.length, emailsFound: withEmail, prospectsSaved: 0, googlePlacesRequests: 0, websiteFetches: 0 } });
    const data = toCreate.map((prospect) => ({ ...prospect, runId: run.id }));
    const created = await prisma.prospect.createMany({ data, skipDuplicates: true });
    await prisma.run.update({ where: { id: run.id }, data: { status: "completed", prospectsSaved: created.count } });
    console.log(`\nImportados: ${created.count} prospectos en estado "analyzed" (run ${run.id}).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(`Error: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
