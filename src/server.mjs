#!/usr/bin/env node
// BountyLens MCP server — zero-dependency Model Context Protocol server
// over stdio (JSON-RPC 2.0, newline-delimited). Works with any MCP client
// (Claude Desktop, Cursor, etc.):  node src/server.mjs
import { createInterface } from "node:readline";
import { checkProgram, scopeCheck, duplicateScreen, triageReport } from "./core.mjs";

const TOOLS = [
  {
    name: "check_program",
    description: "Check a bug-bounty program/platform: live status, reward tier, deposit/KYC gates, accepted and excluded finding classes, and how to report. Call this before auditing anything.",
    inputSchema: { type: "object", properties: { program: { type: "string", description: "Program or platform name, e.g. 'Cantina', 'Bugcrowd', 'YesWeHack'" } }, required: ["program"] },
  },
  {
    name: "scope_check",
    description: "Check whether a finding class (e.g. 'idor', 'reentrancy', 'rounding-dust') is in scope, out of scope, or unlisted for a program.",
    inputSchema: { type: "object", properties: { program: { type: "string" }, findingClass: { type: "string" } }, required: ["program", "findingClass"] },
  },
  {
    name: "duplicate_screen",
    description: "Screen a finding description against known duplicate/rejection patterns from public triage feedback. Returns a duplicate-risk score and how to reframe.",
    inputSchema: { type: "object", properties: { description: { type: "string", description: "Plain-language description of the finding mechanism and impact" } }, required: ["description"] },
  },
  {
    name: "triage_report",
    description: "Full triage verdict (GAS / CAUTION / SKIP) with a 0-100 score and reasons, combining program gates, scope, duplicate risk and PoC status. Use before writing or submitting a report.",
    inputSchema: {
      type: "object",
      properties: {
        program: { type: "string" },
        findingClass: { type: "string" },
        description: { type: "string" },
        pocConfirmed: { type: "boolean", description: "True only if a working PoC demonstrates real impact" },
        zeroBudget: { type: "boolean", description: "True if the hunter cannot post deposits/fees (default true)" },
      },
      required: ["program", "findingClass"],
    },
  },
];

function callTool(name, args = {}) {
  switch (name) {
    case "check_program": return checkProgram(args.program);
    case "scope_check": return scopeCheck(args.program, args.findingClass);
    case "duplicate_screen": return duplicateScreen(args.description ?? "");
    case "triage_report": return triageReport(args);
    default: throw new Error(`Unknown tool: ${name}`);
  }
}

const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // notification
  try {
    let result;
    if (method === "initialize") {
      result = {
        protocolVersion: params?.protocolVersion ?? "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "bountylens", version: "1.0.0" },
      };
    } else if (method === "tools/list") {
      result = { tools: TOOLS };
    } else if (method === "tools/call") {
      const out = callTool(params.name, params.arguments ?? {});
      result = { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
    } else if (method === "ping") {
      result = {};
    } else {
      send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
      return;
    }
    send({ jsonrpc: "2.0", id, result });
  } catch (err) {
    send({ jsonrpc: "2.0", id, error: { code: -32603, message: String(err?.message ?? err) } });
  }
});
