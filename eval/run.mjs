#!/usr/bin/env node
/**
 * VeriVoice accuracy check.
 *   node eval/run.mjs [--limit N]
 * Calls the deployed checker for every claim in eval/claims.json and scores it.
 */
import { readFileSync, writeFileSync } from "node:fs";

const API = "https://api.base44.app/api/apps/6a872ce7d269aa1bfda8a409/functions/verivoiceVerify";
const claims = JSON.parse(readFileSync(new URL("./claims.json", import.meta.url)));
const limit = process.argv.includes("--limit")
  ? Number(process.argv[process.argv.indexOf("--limit") + 1])
  : claims.length;

const rows = [];
for (const c of claims.slice(0, limit)) {
  const started = Date.now();
  try {
    const res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: c.text, lang: c.lang }),
    });
    const d = await res.json();
    const verdict = String(d.verdict || "ERROR");
    rows.push({
      id: c.id, lang: c.lang, text: c.text,
      expected: c.accept, got: verdict,
      correct: c.accept.includes(verdict),
      confidence: d.confidence, cited: (d.evidence || []).length,
      read: d.sourcesRead, ms: Date.now() - started, error: d.error || null,
    });
  } catch (e) {
    rows.push({ id: c.id, lang: c.lang, text: c.text, expected: c.accept, got: "ERROR", correct: false, error: String(e) });
  }
  const r = rows.at(-1);
  console.log(`${r.correct ? "PASS" : "FAIL"} | ${String(r.id).padStart(2)} ${r.lang} | got ${String(r.got).padEnd(12)} expected ${r.expected.join("/")} | ${r.ms || 0}ms | cited ${r.cited ?? 0}`);
}

const total = rows.length;
const correct = rows.filter((r) => r.correct).length;
const byVerdict = {};
for (const r of rows) {
  byVerdict[r.expected[0]] = byVerdict[r.expected[0]] || { n: 0, ok: 0 };
  byVerdict[r.expected[0]].n++;
  if (r.correct) byVerdict[r.expected[0]].ok++;
}
const falseAlarms = rows.filter((r) => r.expected.includes("TRUE") && ["FALSE"].includes(r.got)).length;
const cites = rows.filter((r) => (r.cited ?? 0) > 0).length;

console.log(`\n=== RESULT: ${correct}/${total} correct (${Math.round((correct / total) * 100)}%)`);
console.log(`false alarms (true claim marked false): ${falseAlarms}`);
console.log(`answers with at least one citation: ${cites}/${total}`);
for (const [k, v] of Object.entries(byVerdict)) console.log(`  ${k}: ${v.ok}/${v.n}`);
writeFileSync(new URL("./last-run.json", import.meta.url), JSON.stringify({ at: new Date().toISOString(), correct, total, rows }, null, 2));
