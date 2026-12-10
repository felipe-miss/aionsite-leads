import { describe, expect, it } from "vitest";
import { performance } from "node:perf_hooks";
import { writeFileSync } from "node:fs";
import { areNamesSimilar, findDuplicate } from "@/lib/dedupe";
import { normalizeName } from "@/lib/normalizers";

// Independent reference preserves the original multiset matching and thresholds.
function reference(left: string, right: string) {
  const a = normalizeName(left), b = normalizeName(right);
  if (!a || !b) return false;
  if (a === b || (a.length > 8 && b.includes(a)) || (b.length > 8 && a.includes(b))) return true;
  const bigrams = (s: string) => Array.from({ length: s.length + 1 }, (_, i) => ` ${s} `.slice(i, i + 2));
  const x = bigrams(a), y = bigrams(b), remaining = [...y];
  let matches = 0;
  for (const gram of x) {
    const index = remaining.indexOf(gram);
    if (index >= 0) { matches++; remaining.splice(index, 1); }
  }
  if ((2 * matches) / (x.length + y.length) >= 0.88) return true;
  const at = new Set(a.split(" ").filter(Boolean)), bt = new Set(b.split(" ").filter(Boolean));
  return [...at].filter(t => bt.has(t)).length / new Set([...at, ...bt]).size >= 0.8;
}

describe("duplicate name equivalence", () => {
  it("preserves repeated bigrams, accents, empty names and fuzzy thresholds", () => {
    const names = ["", "  ", "Café Mérida", "Cafe Merida", "abcabcabc", "abccabcab", "Restaurante norte centro", "Restaurante centro norte", "aaaabbbb", "bbbbaaaa"];
    let seed = 42;
    for (let i = 0; i < 80; i++) {
      let name = "";
      for (let j = 0; j < 24; j++) { seed = (seed * 1664525 + 1013904223) >>> 0; name += "aabbcc de"[seed % 9]; }
      names.push(name);
    }
    for (const a of names) for (const b of names) expect(areNamesSimilar(a, b)).toBe(reference(a, b));
  });

  it("retains first record and reason precedence", () => {
    const first = { name: "Cafe Merida", email: "other@example.invalid", phone: "" };
    const second = { name: "Other", email: "same@example.invalid", phone: "" };
    expect(findDuplicate({ name: "Café Mérida", email: second.email, phone: "" }, [first, second])).toEqual({ reason: "name", existing: first });
    expect(findDuplicate(first, [first])).toEqual({ reason: "email", existing: first });
  });

  it("measures synthetic long-name comparisons without database access", () => {
    const left = "ab".repeat(500) + " centro", right = "cd".repeat(500) + " norte";
    const start = performance.now();
    for (let i = 0; i < 300; i++) expect(areNamesSimilar(left, right)).toBe(false);
    const elapsedMs = performance.now() - start;
    if (process.env.LEADS_DEDUPE_EVIDENCE) writeFileSync(process.env.LEADS_DEDUPE_EVIDENCE, JSON.stringify({ comparisons: 300, elapsedMs, realQueries: 0, fixture: "synthetic long names; not production latency" }, null, 2));
  });
});
