import http from "node:http";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createLab } from "../../server/src/lab.js";
import { createMockGateway, MOCK_ORIGIN } from "../../server/src/mockGateway.js";
import { sampleArgsFor, TOOLS } from "../../server/src/doors.js";
import catalog from "../../server/src/vendor/hop-catalog.json";
import { MOCK_PHRASINGS, suggestionsFor } from "./agentRun.js";
import { exchangeOf } from "./exchange.js";
import { consoleData } from "./consoleData.js";

const NAMES = TOOLS.map((t) => t.name);
const ALL = "lab-banking-full";
const TEST_KEYS = { [ALL]: "TESTONLY-all-tools-0001-abcdef", "lab-banking-limited": "TESTONLY-some-tools-0002-abcdef", "lab-banking-blocked": "TESTONLY-blocked-0003-abcdef" };
const realEnv = (origin) => ({
  PGC_GW_URL: origin, PGC_GW_APPS: Object.keys(TEST_KEYS).join(","),
  PGC_GW_KEY_LAB_BANKING_FULL: TEST_KEYS[ALL], PGC_GW_KEY_LAB_BANKING_LIMITED: TEST_KEYS["lab-banking-limited"], PGC_GW_KEY_LAB_BANKING_BLOCKED: TEST_KEYS["lab-banking-blocked"],
});
let stub = null;
afterEach(async () => { await stub?.close(); stub = null; });

// The Real upstream is a separate in-process mock engine behind loopback HTTP. Nothing reaches a tenant or any other network.
async function startStubGateway({ fail = 0 } = {}) {
  const gateway = createMockGateway({ keys: TEST_KEYS });
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      if (fail) { res.writeHead(fail, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "stub_failure", message: "stub failed on purpose" })); return; }
      const out = await gateway.handle(new URL(`${MOCK_ORIGIN}${req.url}`), { method: req.method, headers: req.headers, body: Buffer.concat(chunks).toString("utf8") });
      res.writeHead(out.status, Object.fromEntries(out.headers));
      res.end(Buffer.from(await out.arrayBuffer()));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }) };
}

function flattenGroups(groups) {
  return groups.flatMap((g) => g.items);
}

describe("Console data comes from the lab's existing prompts and one run record", () => {
  test("Mock discovery preserves hop identity and order, derives its trace, and bounds Step without sending", async () => {
    const lab = createLab({ env: { MODE: "mock" }, catalog });
    const run = await lab.discover({ door: ALL });
    const send = vi.spyOn(globalThis, "fetch");
    const data = consoleData({ source: run.source, catalogNames: NAMES, run, revealed: 1 });
    const first = consoleData({ source: run.source, catalogNames: NAMES, run, revealed: 0 });

    expect(data.runId).toBe(run.id);
    expect(data.traceId).toBe(run.traceId);
    expect(data.verdict).toBe(run.verdict);
    expect(data.hops).toBe(run.hops);
    expect(data.hops.map((h) => h.n)).toEqual(run.hops.map((h) => h.n));
    expect(data.trace).toEqual([exchangeOf(run)]);
    expect(first.shownHops).toEqual([]);
    expect(first.canStep).toBe(true);
    expect(data.shownHops).toEqual(run.hops.filter((h) => h.verdict !== "skip").slice(0, 1));
    expect(data.nextReveal).toBe(2);
    expect(send).not.toHaveBeenCalled();
    send.mockRestore();
  });

  test("allowed Mock calls expose raw and decoded MOCK tokens through the existing token flow", async () => {
    const run = await createLab({ env: { MODE: "mock" }, catalog }).call({ door: ALL, tool: "get_investment_balance", args: sampleArgsFor("get_investment_balance") });
    const data = consoleData({ source: "mock", run });
    expect(run.verdict.id).toBe("allowed");
    expect(data.tokens.length).toBeGreaterThan(0);
    expect(data.tokens.every((t) => t.mock && t.label === "MOCK")).toBe(true);
    expect(data.tokens.some((t) => typeof t.raw === "string" && t.raw.split(".").length === 3 && t.header && t.claims && t.signature)).toBe(true);
    expect(data.tokens.every((t) => Number.isInteger(t.hopN) && data.hops.some((h) => h.n === t.hopN))).toBe(true);
    expect(data.tokensEmpty).toBeNull();
    expect(data.refusalHopN).toBeNull();
  });

  test("a refusal marks only a recorded deny hop and retains its verdict; an empty run is explicit", async () => {
    const run = await createLab({ env: { MODE: "mock" }, catalog }).discover({ door: "lab-banking-blocked" });
    const data = consoleData({ source: "mock", run, revealed: 999 });
    expect(run.verdict.id).toBe("blocked");
    expect(data.verdict.id).toBe("blocked");
    expect(data.refusalHopN).not.toBeNull();
    expect(data.hops.find((h) => h.n === data.refusalHopN)).toMatchObject({ kind: "policy-check", verdict: "deny" });
    expect(data.hops.filter((h) => h.verdict === "deny").map((h) => h.n)).toContain(data.refusalHopN);
    expect(data.canStep).toBe(false);
    expect(data.nextReveal).toBe(data.shownHops.length);

    const empty = consoleData({ source: "mock" });
    expect(empty).toMatchObject({ runId: null, traceId: null, hops: [], shownHops: [], trace: [], tokens: [], canStep: false, nextReveal: 0, refusalHopN: null });
    expect(empty.tokensEmpty).toMatch(/no run/i);
    expect(consoleData({ source: "mock", run: { ...run, hops: [...run.hops, { ...run.hops[0], n: 999, verdict: "skip" }] }, revealed: 999 }).shownHops.some((h) => h.n === 999)).toBe(false);
  });

  test("Mock and Real groups contain exactly the existing suggestions, with no new prompt copy", () => {
    for (const source of ["mock", "real"]) {
      const data = consoleData({ source, catalogNames: NAMES });
      const groups = data.promptGroups;
      const flat = flattenGroups(groups);
      expect(data.prompts).toEqual(flat);
      expect(groups.length).toBeGreaterThan(1);
      expect(groups.every((g) => typeof g.category === "string" && g.category && g.items.length > 0)).toBe(true);
      expect(flat.map((p) => p.text).sort()).toEqual(suggestionsFor(source, NAMES).map((p) => p.text).sort());
      expect(flat.every((p) => p.id === p.text && typeof p.category === "string" && p.category)).toBe(true);
      expect(new Set(flat.map((p) => p.text)).size).toBe(flat.length);
      if (source === "mock") {
        const discovery = MOCK_PHRASINGS.find(([intent]) => intent === "list")[1];
        expect(flat.filter((p) => discovery.includes(p.text)).map((p) => p.category)).toEqual(discovery.map(() => "Discover"));
      }
    }
  });
});

describe("Real runs use the same adapter with every upstream stubbed", () => {
  async function realLab() {
    stub = await startStubGateway({ keys: TEST_KEYS });
    return createLab({ env: realEnv(stub.origin), catalog });
  }

  test("Real discovery is genuinely Real, has observed/inferred hops and trace, and honestly has no tokens", async () => {
    const lab = await realLab();
    const run = await lab.discover({ door: ALL });
    const data = consoleData({ source: "real", run });
    expect(run.source).toBe("real");
    expect(run.simulated).toBe(false);
    expect(data.runId).toBe(run.id);
    expect(data.trace).toEqual([exchangeOf(run)]);
    expect(data.hops.length).toBeGreaterThan(0);
    expect(data.hops.every((h) => ["observed", "inferred"].includes(h.basis))).toBe(true);
    expect(data.trace[0].trace.decisions.every((d) => ["observed", "inferred"].includes(d.basis))).toBe(true);
    expect(data.hops.every((h) => h.mock === false && !h.illustrative)).toBe(true);
    expect(data.tokens).toEqual([]);
    expect(data.tokensEmpty).toMatch(/real run.*no tokens|no tokens.*real run/i);
    for (const key of Object.values(TEST_KEYS)) expect(JSON.stringify(data)).not.toContain(key);
  });

  test("a stubbed Real policy refusal keeps the same deny evidence and no secret leaks", async () => {
    const lab = await realLab();
    const run = await lab.call({ door: "lab-banking-limited", tool: "sensitive_tax_record", args: { taxpayer_id: "example" } });
    const data = consoleData({ source: "real", run, revealed: 1 });
    expect(run.source).toBe("real");
    expect(run.verdict.id).toBe("blocked");
    expect(data.refusalHopN).not.toBeNull();
    expect(data.hops.find((h) => h.n === data.refusalHopN)).toMatchObject({ verdict: "deny", basis: expect.stringMatching(/^(observed|inferred)$/) });
    expect(data.shownHops).toEqual(data.hops.filter((h) => h.verdict !== "skip").slice(0, 1));
    for (const key of Object.values(TEST_KEYS)) expect(JSON.stringify(data)).not.toContain(key);
  });

  test("Real retains the same safe response claims and decoded tokens as Details, never labelled MOCK", async () => {
    stub = await startStubGateway();
    const lab = createLab({ env: realEnv(stub.origin), catalog });
    const run = await lab.call({ door: ALL, tool: "who_has_role", args: { role: "example" } });
    const hop = run.hops.find((h) => h.response?.body && !h.response.body.error);
    const raw = [JSON.stringify({ alg: "HS256", typ: "JWT" }), JSON.stringify({ sub: "stub-user" }), "stub-signature"].map((part, i) => i < 2 ? Buffer.from(part).toString("base64url") : part).join(".");
    // Simulate a response that has already passed the server's Real redaction; no live tenant or key is used.
    for (const body of [{ active: true, sub: "stub-user", scope: "read" }, { access_token: raw }]) {
      hop.response.body = body;
      const realData = consoleData({ source: "real", run });
      expect(realData.tokens.length).toBeGreaterThan(0);
      expect(realData.tokensEmpty).toBeNull();
      expect(realData.tokens.every((t) => !t.mock && t.label !== "MOCK" && t.hopN === hop.n)).toBe(true);
    }
  });

  test("a stubbed Real upstream failure stays error, never becomes a policy denial", async () => {
    stub = await startStubGateway({ keys: TEST_KEYS, fail: 502, failMessage: "stub failed on purpose" });
    const lab = createLab({ env: realEnv(stub.origin), catalog });
    const run = await lab.call({ door: ALL, tool: "who_has_role", args: { role: "example" } });
    const data = consoleData({ source: "real", run });
    expect(run.source).toBe("real");
    expect(run.verdict.id).toBe("upstream");
    expect(data.refusalHopN).toBeNull();
    expect(data.hops.some((h) => h.verdict === "error")).toBe(true);
    expect(data.hops.every((h) => h.verdict !== "deny")).toBe(true);
    expect(data.trace[0].trace.response.status).toBe(502);
  });
});
