// BountyLens core triage logic — shared by the MCP server and the tests.
// The web playground (index.html) embeds the same rules for the browser.
import { PROGRAMS, DUPLICATE_PATTERNS, SNAPSHOT_DATE } from "./data.mjs";

const norm = (s) => String(s ?? "").toLowerCase().trim();

export function findProgram(query) {
  const q = norm(query);
  if (!q) return null;
  return (
    PROGRAMS.find((p) => p.id === q || norm(p.name) === q) ||
    PROGRAMS.find((p) => norm(p.name).includes(q) || q.includes(p.id)) ||
    null
  );
}

export function checkProgram(query) {
  const p = findProgram(query);
  if (!p) {
    return {
      found: false,
      query,
      knownPrograms: PROGRAMS.map((x) => x.name),
      advice: "Program not in the curated snapshot. Verify liveness, gates and scope on the official program page before auditing.",
      snapshotDate: SNAPSHOT_DATE,
    };
  }
  const blockers = [];
  if (p.depositGate) blockers.push("deposit/fee gate — zero-budget hunters may be blocked");
  if (p.kycGate) blockers.push("KYC/identity verification required");
  return {
    found: true,
    program: p.name,
    platform: p.platform,
    url: p.url,
    status: p.status,
    rewardTier: p.rewardTier,
    gates: p.gates,
    blockersForZeroBudgetHunter: blockers,
    scopeClasses: p.scopeClasses,
    outOfScope: p.outOfScope,
    reportPath: p.reportPath,
    notes: p.notes,
    snapshotDate: SNAPSHOT_DATE,
    advice: p.depositGate
      ? "Check the exact deposit for this competition first — if you cannot post it, skip before spending audit hours."
      : "No deposit gate in snapshot. Confirm scope and disclosed reports, then audit.",
  };
}

export function scopeCheck(programQuery, findingClass) {
  const p = findProgram(programQuery);
  const fc = norm(findingClass).replace(/\s+/g, "-");
  if (!p) return { found: false, query: programQuery, verdict: "unknown", advice: "Program not in snapshot; read the official scope page." };
  if (p.outOfScope.includes(fc)) {
    return { found: true, program: p.name, findingClass: fc, verdict: "out-of-scope", advice: `"${fc}" is listed out of scope for ${p.name} in the snapshot. Do not submit; look for a different impact class.` };
  }
  if (p.scopeClasses.includes(fc)) {
    return { found: true, program: p.name, findingClass: fc, verdict: "in-scope", advice: `"${fc}" is an accepted class for ${p.name}. Next: duplicate_screen your specific mechanism before writing the report.` };
  }
  return {
    found: true, program: p.name, findingClass: fc, verdict: "unknown",
    acceptedClasses: p.scopeClasses, excludedClasses: p.outOfScope,
    advice: "Class not explicitly listed. Map your finding to the closest accepted class and cite the scope page in the report.",
  };
}

export function duplicateScreen(description) {
  const text = norm(description);
  const matches = DUPLICATE_PATTERNS
    .map((pat) => {
      const hits = pat.keywords.filter((k) => text.includes(k));
      return hits.length ? { pattern: pat.id, label: pat.label, matchedKeywords: hits, risk: pat.risk, advice: pat.advice } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.risk - a.risk);
  const risk = matches.length ? Math.min(0.97, matches[0].risk + 0.05 * (matches.length - 1)) : 0.15;
  return {
    duplicateRisk: Number(risk.toFixed(2)),
    level: risk >= 0.7 ? "high" : risk >= 0.4 ? "medium" : "low",
    matches,
    advice: matches.length
      ? "Address every matched pattern explicitly in the report, or reframe around a different root cause / larger proven impact."
      : "No known duplicate pattern matched. Still search disclosed reports for the same mechanism before submitting.",
  };
}

export function triageReport({ program, findingClass, description = "", pocConfirmed = false, zeroBudget = true } = {}) {
  const prog = checkProgram(program);
  const scope = scopeCheck(program, findingClass);
  const dup = duplicateScreen(description);
  let score = 50;
  const reasons = [];
  if (!prog.found) { score -= 20; reasons.push("Program not in curated snapshot (-20): verify liveness/gates manually."); }
  else {
    if (prog.status === "live") { score += 10; reasons.push("Program live in snapshot (+10)."); }
    if (zeroBudget && prog.blockersForZeroBudgetHunter?.some((b) => b.startsWith("deposit"))) {
      score -= 35; reasons.push("Deposit/fee gate vs zero budget (-35): likely blocked before submission.");
    }
  }
  if (scope.verdict === "in-scope") { score += 15; reasons.push("Finding class in scope (+15)."); }
  if (scope.verdict === "out-of-scope") { score -= 40; reasons.push("Finding class explicitly out of scope (-40)."); }
  if (scope.verdict === "unknown") { score -= 5; reasons.push("Scope class unlisted (-5): map to an accepted class."); }
  const dupPenalty = Math.round(dup.duplicateRisk * 30);
  score -= dupPenalty;
  reasons.push(`Duplicate risk ${dup.level} (${dup.duplicateRisk}) (-${dupPenalty}).`);
  if (pocConfirmed) { score += 20; reasons.push("Working PoC confirmed (+20): shows real impact, the strongest triage signal."); }
  else { score -= 10; reasons.push("No confirmed PoC yet (-10): build the PoC before submitting."); }
  score = Math.max(0, Math.min(100, score));
  const verdict = score >= 65 ? "GAS" : score >= 40 ? "CAUTION" : "SKIP";
  return {
    verdict, score, reasons,
    program: prog, scope, duplicate: dup,
    nextSteps:
      verdict === "GAS"
        ? ["Write the report with the PoC first, impact in funds/users, and explicit answers to any matched duplicate pattern.", "Re-verify scope + gates on the official page right before submitting."]
        : verdict === "CAUTION"
          ? ["Fix the weakest reason above (usually: confirm the PoC or reframe the mechanism) before spending report-writing time.", "Search disclosed reports for the same mechanism."]
          : ["Do not submit this as-is. Either find a different impact class on this program or move to a program without the blocking gate.", "Re-run triage_report after reframing."],
    snapshotDate: SNAPSHOT_DATE,
  };
}
