import { build } from "esbuild";
import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import { readFileSync, writeFileSync } from "node:fs";

// Isolated real-component harness: synthetic records, no server, no database.
const bundle = await build({
  stdin: { contents: `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import { ProspectTable } from './components/dashboard/prospect-table';
    const records = ['Alpha','Bravo','Charlie','Delta'].map((name,index) => ({
      id: name, name, status:'approved', city:'Prueba', type:'dentist', email:'', phone:'',
      website:'', source:'fixture', score:50, priority:'medium', scheduledSendAt:null,
      createdAt:'2026-11-07T12:00:00Z', updatedAt:'2026-11-07T12:00:00Z',
      lastCheckedAt:'2026-11-07T12:00:00Z', lastContactedAt:null,
    }));
    window.testRequests=[];
    window.testNavigations=[];
    window.fetch=async (url,options) => {
      window.testRequests.push({url,body:JSON.parse(options.body)});
      return {ok:true,json:async()=>({ok:true})};
    };
    function App(){const [page,setPage]=React.useState(1);
      const [serverMode,setServerMode]=React.useState(false);
      window.testServerMode=()=>{setPage(1);setServerMode(true)};
      return <ProspectTable
      title="Prueba" description="Fixtures" records={serverMode ? records.slice(0,2) : records} page={page} pageSize={2}
      totalCount={records.length} onPageChange={serverMode ? undefined : setPage} endpoint="/api/prospects"
      statusFilterOptions={[{value:'all',label:'Todas las etapas'},
        {value:'approved',label:'Aprobados'}, {value:'rejected',label:'Rechazados'}]}
      actions={[{action:'rejectRecords',label:'Acción de prueba'}]} emptyLabel="Sin resultados" />;}
    createRoot(document.getElementById('root')).render(<App/>);
  `, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true, write: false, platform: "browser",
  define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
  plugins: [{ name: "isolated-next", setup(plugin) {
    plugin.onResolve({ filter: /^next\/(link|navigation)$/ }, args => ({ path: args.path, namespace: "test-next" }));
    plugin.onLoad({ filter: /.*/, namespace: "test-next" }, args => ({
      contents: args.path === "next/link"
        ? "import React from 'react';export default function Link(props){return React.createElement('a',props)}"
        : "export function useRouter(){return {refresh(){},push(url){window.testNavigations.push(url)}}}",
      resolveDir: process.cwd(),
    }));
  } }],
});

const browser = await chromium.launch({ headless: true, channel: process.env.LEADS_TEST_BROWSER || "msedge" });
const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
page.setDefaultTimeout(5000);
page.on("pageerror", error => console.error("Fixture render error:", error.message));
let externalRequests = 0;
await page.route("**/*", route => { externalRequests++; return route.abort(); });
const results = [];
const start = performance.now();
try {
  await page.setContent('<div id="root"></div>');
  await page.addStyleTag({ content: readFileSync("app/globals.css", "utf8") });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const action = page.getByRole("button", { name: "Acción de prueba", exact: true });
  await page.locator('tbody input[type="checkbox"]').first().check();
  assert.equal(await action.isEnabled(), true);
  // Ascending then descending moves selected Alpha off the first page.
  await page.getByRole("button", { name: "Negocio", exact: true }).click();
  await page.getByRole("button", { name: "Negocio", exact: true }).click();
  await page.waitForTimeout(50);
  results.push({ check: "hidden selection disables bulk action", passed: await action.isDisabled() });
  await page.locator('thead input[type="checkbox"]').check();
  await action.click();
  await page.waitForTimeout(50);
  const sent = await page.evaluate(() => window.testRequests);
  results.push({ check: "bulk action contains only visible contacts", passed:
    JSON.stringify(sent[0]?.body.ids) === JSON.stringify(["Delta", "Charlie"]) });
  await page.locator('tbody input[type="checkbox"]').first().check();
  await page.getByPlaceholder("Buscar negocio, email o ciudad").fill("Alpha");
  await page.waitForTimeout(50);
  results.push({ check: "search removes hidden selections", passed: await action.isDisabled() });
  await page.getByPlaceholder("Buscar negocio, email o ciudad").fill("");
  await page.locator('tbody input[type="checkbox"]').first().check();
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await page.waitForTimeout(50);
  results.push({ check: "page change clears selection", passed: await action.isDisabled()
    && await page.locator('tbody input:checked').count() === 0 });
  await page.getByRole("button", { name: "Anterior", exact: true }).click();
  await page.waitForTimeout(50);
  results.push({ check: "returning to page does not restore cleared selection", passed:
    await action.isDisabled() && await page.locator('tbody input:checked').count() === 0 });
  await page.locator('tbody input[type="checkbox"]').first().check();
  await page.locator('.panel__header select').selectOption('rejected');
  await page.locator('.empty-state').waitFor();
  await page.locator('.panel__header select').selectOption('all');
  await page.waitForTimeout(50);
  results.push({ check: "stage filter clears selection without restoring it", passed:
    await action.isDisabled() && await page.locator('tbody input:checked').count() === 0 });
  await page.evaluate(() => window.testServerMode());
  await page.waitForTimeout(50);
  results.push({ check: "server page search states its limited scope", passed:
    await page.getByPlaceholder("Buscar en esta página", { exact: true }).count() === 1 });
  await page.locator('input.crm-search').fill('Charlie');
  await page.waitForTimeout(50);
  results.push({ check: "unmatched server page search does not claim the collection is empty", passed:
    await page.getByText('No hay coincidencias en esta página.', { exact: true }).count() === 1 });
  const nextPage = page.getByRole('button', { name: 'Siguiente', exact: true });
  const canNavigate = await nextPage.count() === 1 && await nextPage.isEnabled();
  results.push({ check: "empty page search retains server pagination", passed: canNavigate });
  if (canNavigate) await nextPage.click();
  results.push({ check: "empty page search can request the next server page", passed:
    await page.evaluate(() => window.testNavigations.includes('?page=2')) });
  results.push({ check: "no external requests", passed: externalRequests === 0 });
  const output = process.env.LEADS_SELECTION_EVIDENCE;
  if (output) {
    await page.screenshot({ path: output + ".png", fullPage: true });
    writeFileSync(output + ".json", JSON.stringify({ environment: "browser with synthetic fixtures; mocked fetch",
      elapsedMs: Number((performance.now() - start).toFixed(3)), databaseQueries: 0,
      externalRequests, results }, null, 2));
  }
  for (const result of results) assert.equal(result.passed, true, result.check);
  console.log(`${results.length} browser checks passed`);
} finally {
  await browser.close();
}
