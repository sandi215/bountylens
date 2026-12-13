import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { checkProgram, scopeCheck, duplicateScreen, triageReport } from "../src/core.mjs";

test("check_program finds Cantina and flags the deposit gate", () => {
  const r = checkProgram("Cantina");
  assert.equal(r.found, true);
  assert.equal(r.status, "live");
  assert.ok(r.blockersForZeroBudgetHunter.some((b) => b.startsWith("deposit")));
});

test("check_program unknown program returns known list, no crash", () => {
  const r = checkProgram("NoSuchProgramXYZ");
  assert.equal(r.found, false);
  assert.ok(r.knownPrograms.includes("Bugcrowd"));
});

test("scope_check: idor in scope on Bugcrowd, rounding-dust out on Cantina", () => {
  assert.equal(scopeCheck("Bugcrowd", "idor").verdict, "in-scope");
  assert.equal(scopeCheck("Cantina", "rounding-dust").verdict, "out-of-scope");
  assert.equal(scopeCheck("Bugcrowd", "quantum-teleport").verdict, "unknown");
});

test("duplicate_screen flags bypass-of-fix and rounding patterns", () => {
  const r = duplicateScreen("This is a bypass of the previous fix, mitigation bypass still vulnerable");
  assert.equal(r.level, "high");
  assert.ok(r.matches.some((m) => m.pattern === "bypass-of-fix"));
  const clean = duplicateScreen("Cross-account IDOR: changing the invoice id returns another tenant's invoice PDF");
  assert.equal(clean.level, "low");
});

test("triage_report: strong IDOR with PoC on Bugcrowd = GAS", () => {
  const r = triageReport({
    program: "Bugcrowd", findingClass: "idor",
    description: "Changing the invoice id in the API returns another tenant's invoice",
    pocConfirmed: true, zeroBudget: true,
  });
  assert.equal(r.verdict, "GAS");
  assert.ok(r.score >= 65);
});

test("triage_report: rounding dust, no PoC, deposit-gated = SKIP", () => {
  const r = triageReport({
    program: "Cantina", findingClass: "rounding-dust",
    description: "Rounding truncation loses 1 wei of dust per swap",
    pocConfirmed: false, zeroBudget: true,
  });
  assert.equal(r.verdict, "SKIP");
});

test("MCP server speaks JSON-RPC: initialize, tools/list, tools/call", async () => {
  const proc = spawn("node", ["src/server.mjs"], { cwd: new URL("..", import.meta.url).pathname });
  const lines = [];
  proc.stdout.on("data", (d) => lines.push(...d.toString().split("\n").filter(Boolean)));
  const send = (o) => proc.stdin.write(JSON.stringify(o) + "\n");
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "triage_report", arguments: { program: "Bugcrowd", findingClass: "idor", description: "cross-tenant invoice access", pocConfirmed: true } } });
  for (let i = 0; i < 100 && lines.length < 3; i++) await new Promise((r) => setTimeout(r, 100));
  proc.kill();
  const msgs = lines.map((l) => JSON.parse(l));
  assert.equal(msgs.find((m) => m.id === 1).result.serverInfo.name, "bountylens");
  assert.equal(msgs.find((m) => m.id === 2).result.tools.length, 4);
  const call = JSON.parse(msgs.find((m) => m.id === 3).result.content[0].text);
  assert.equal(call.verdict, "GAS");
});
