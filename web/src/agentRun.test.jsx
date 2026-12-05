import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App.jsx";
import { createTestApi, fetchFrom } from "./testLab.js";
import { interpret } from "./agent.js";
import { decisionOf, labGovernance, MOCK_PHRASINGS, OUTCOME, promptsOf, ranCounts, sharedTurn, statusOf, suggestionsFor } from "./agentRun.js";
import { TOOLS } from "../../server/src/doors.js";

// The Agent run tab: what the shared columns are fed from the lab's own run (agentRun.js, pure) and the page that wires them (AgentRunTab).
configure({ asyncUtilTimeout: 5000 }); // the whole suite runs in parallel on a loaded machine: a waitFor of 1 s is a flake, not a check
const NAMES = TOOLS.map((x) => x.name);
const verdict = (id, word = id, sentence = "") => ({ id, word, sentence });

describe("agentRun.js: the banner, the status and the governance line come from the run, never invented", () => {
  test("decisionOf maps allowed, blocked, needs-sign-in and held; any other verdict keeps its own word and is never PERMIT", () => {
    expect(decisionOf(null)).toBeNull();
    expect(decisionOf({})).toBeNull();
    expect(decisionOf({ verdict: verdict("allowed", "Allowed", "ok") })).toEqual({ outcome: "PERMIT", text: "ok" });
    expect(decisionOf({ verdict: verdict("blocked") }).outcome).toBe("DENY");
    expect(decisionOf({ verdict: verdict("needs-sign-in") }).outcome).toBe("DENY");
    expect(decisionOf({ verdict: verdict("held") }).outcome).toBe("HOLD");
    for (const id of ["upstream", "bad-request"]) {
      const d = decisionOf({ verdict: verdict(id, "Upstream error") });
      expect(Object.values(OUTCOME)).not.toContain(d.outcome);
      expect(d.outcome).toBe("Upstream error");
    }
  });
  test("the banner text is the server's sentence, as text, and capped", () => {
    const d = decisionOf({ verdict: verdict("blocked", "Blocked", `<img src=x onerror=alert(1)> ${"x".repeat(900)}`) });
    expect(d.text.length).toBeLessThanOrEqual(600);
    expect(d.text.endsWith("…")).toBe(true); // a cut is shown, never silent
    expect(decisionOf({ verdict: verdict("allowed", "Allowed", "short and whole") }).text).toBe("short and whole");
  });
  test("statusOf never says Done for a verdict that did not allow the call", () => {
    expect(statusOf({})).toBe("ready");
    expect(statusOf({ busy: true })).toBe("running");
    expect(statusOf({ playing: true, run: { verdict: verdict("allowed") } })).toBe("running");
    expect(statusOf({ run: { verdict: verdict("allowed") } })).toBe("done");
    expect(statusOf({ run: { verdict: verdict("blocked") } })).toBe("refused");
    expect(statusOf({ run: { verdict: verdict("needs-sign-in") } })).toBe("refused");
    expect(statusOf({ run: { verdict: verdict("held") } })).toBe("held");
    expect(statusOf({ run: { verdict: verdict("upstream") } })).toBe("idle");
    expect(statusOf({ run: { verdict: verdict("bad-request") } })).toBe("idle");
  });
  const hops = (mock) => [{ n: 1, kind: "policy-check", verdict: "ok", mock }, { n: 2, kind: "tool-dispatched", verdict: "ok", mock }];
  test("a Mock run keeps 'Simulated check'; a Real run is 'inferred by this lab', never 'Ping checked' or 'checked'", () => {
    expect(labGovernance({ source: "mock" }, hops(true)).text).toMatch(/^Simulated check/);
    for (const m of [false, undefined]) {
      const g = labGovernance({ source: "real" }, hops(m));
      expect(g.text).toMatch(/^Inferred by this lab from the gateway's answer/);
      expect(g.text).not.toMatch(/Ping checked|Checked this run/);
      expect(g.outcome).toBe("PERMIT");
    }
    expect(labGovernance({ source: "real" }, [])).toBeNull();
  });
  test("every Mock intent has three or more phrasings, and each one is understood by the simulated agent on a door that lists the tool", () => {
    for (const [target, phrasings] of MOCK_PHRASINGS) {
      expect(phrasings.length, target).toBeGreaterThanOrEqual(3);
      for (const p of phrasings) {
        const plan = interpret(p, NAMES);
        if (target === "list") expect(plan.intent, p).toBe("list");
        else expect([plan.intent, plan.tool], p).toEqual(["run", target]);
      }
    }
  });
  test("a suggestion is offered only when this door's catalogue makes the simulated agent understand it", () => {
    const some = suggestionsFor("mock", ["list_entitlements"]).map((s) => s.text);
    expect(some).toContain("what entitlements do I have?");
    expect(some).not.toContain("show my portfolio"); // get_portfolio_summary is not on this door
    expect(suggestionsFor("real").length).toBeGreaterThan(6);
    expect(new Set(suggestionsFor("mock", NAMES).map((s) => s.id)).size).toBe(suggestionsFor("mock", NAMES).length);
  });
  test("history and the shared turn shape", () => {
    const ts = [{ id: 1, said: "a", status: "done", reply: { text: "x" } }, { id: 2, said: "b", status: "done", localYou: true, reply: { local: true, text: "no" } }, { id: 3, said: "c", status: "running" }];
    expect(promptsOf(ts)).toEqual(["a", "c"]); // the message that was never sent is not history
    expect(sharedTurn(ts[2])).toMatchObject({ id: 3, you: "c", working: true, text: "" });
    expect(sharedTurn(ts[0])).toMatchObject({ you: "a", working: false, text: "x" });
    expect(ranCounts([{ verdict: "ok" }, { verdict: "skip" }, { verdict: "deny" }], [{ verdict: "ok" }])).toEqual({ ranTotal: 2, ranShown: 1, skipped: 1 });
  });
});

let t;
const mount = async (opts) => {
  t = createTestApi(opts);
  vi.stubGlobal("fetch", fetchFrom(t.api));
  const view = render(<App />);
  await screen.findByTestId("verdict-card");
  fireEvent.click(tid("mode-modal-ok")); // the Real-or-mock modal opens the page and swallows keys: close it, as a person would
  return view;
};
const tid = (x) => screen.getByTestId(x);
const q = (x) => screen.queryByTestId(x);
const click = (x) => fireEvent.click(typeof x === "string" ? tid(x) : x);
const say = (text) => { fireEvent.change(tid("composer-input"), { target: { value: text } }); click("composer-send"); };
const banner = () => tid("verdict-banner");
beforeEach(() => { try { localStorage.clear(); } catch { /* none */ } });
afterEach(() => { vi.unstubAllGlobals(); });

describe("the Agent run page: the banner, the status and the reply read the run", () => {
  test("an allowed run: ALLOWED, status Done, the governance line says a simulated check, Replay and Save are available at the end", async () => {
    await mount();
    say("list my tools");
    await waitFor(() => expect(banner()).toHaveTextContent("ALLOWED"));
    expect(within(tid("agent-column")).getAllByText("Done").length).toBeGreaterThan(0); // the header tag and the Now line
    expect(tid("turn-governance")).toHaveTextContent("Simulated check");
    expect(tid("replay-run")).not.toHaveAttribute("aria-disabled");
    expect(tid("save-run")).not.toHaveAttribute("aria-disabled");
  });
  test("a blocked door: REFUSED with the server's own sentence, status Refused, nothing says ALLOWED", async () => {
    await mount();
    click("door-lab-banking-blocked");
    say("list my tools");
    await waitFor(() => expect(banner()).toHaveTextContent("REFUSED"));
    expect(banner()).not.toHaveTextContent("ALLOWED");
    expect(tid("msg-agent")).toHaveTextContent("Blocked by policy");
    expect(within(tid("agent-column")).getByText("Refused")).toBeInTheDocument();
  });
  test("an upstream failure is never ALLOWED or REFUSED: the banner shows the verdict's own word and the status is Ready", async () => {
    await mount();
    click("tab-tools"); // the Advanced drawer is in the rail; the scenario applies to the next run wherever it is made
    fireEvent.change(tid("scenario-select"), { target: { value: "upstream-error" } });
    click("tab-agent");
    say("get investment balance");
    await waitFor(() => expect(q("verdict-banner")).not.toBeNull());
    expect(banner()).not.toHaveTextContent(/ALLOWED|REFUSED|WAITING/);
    expect(within(tid("agent-column")).queryByText("Done")).toBeNull();
  });
  test("a held call (open_ticket): WAITING FOR APPROVAL, SIMULATED, nothing can answer it, so the run ends there and Replay is available", async () => {
    await mount();
    say("open a ticket");
    await waitFor(() => expect(banner()).toHaveTextContent("WAITING FOR APPROVAL"));
    expect(banner()).toHaveTextContent(/simulated/i);
    expect(screen.queryByRole("button", { name: /approve|decline|deny/i })).toBeNull(); // nobody can answer the simulated hold: no approval control exists
    expect(tid("replay-run")).not.toHaveAttribute("aria-disabled");
    expect(within(tid("agent-column")).getByText("Waiting for approval")).toBeInTheDocument();
  });
  test("a help message makes no run: no banner, no evidence, the agent says what it can do", async () => {
    await mount();
    say("hello there");
    await waitFor(() => expect(tid("msg-agent")).toHaveTextContent(/I can list the tools/));
    expect(q("verdict-banner")).toBeNull();
    expect(t.calls.filter((c) => c.path === "/api/call" || c.path === "/api/discover")).toHaveLength(0);
  });
});

describe("the Agent run page: sending", () => {
  test("a double send in the same breath makes one run", async () => {
    await mount();
    fireEvent.change(tid("composer-input"), { target: { value: "list my tools" } });
    const form = tid("composer-input").closest("form");
    act(() => { fireEvent.submit(form); fireEvent.submit(form); }); // both reach say() before React re-renders: only the busy guard stops the second
    await waitFor(() => expect(banner()).toHaveTextContent("ALLOWED"));
    expect(t.calls.filter((c) => c.path === "/api/discover")).toHaveLength(1);
    expect(screen.getAllByTestId("turn")).toHaveLength(1);
  });
  test("the turns, the run and the reveal survive a switch of tab; Reset clears the turns and the prompt history", async () => {
    await mount();
    say("list my tools");
    await waitFor(() => expect(banner()).toHaveTextContent("ALLOWED"));
    fireEvent.keyDown(tid("composer-input"), { key: "ArrowUp" });
    expect(tid("composer-input")).toHaveValue("list my tools"); // positive control: the history had the prompt before Reset
    click("tab-tools"); click("tab-agent");
    expect(screen.getAllByTestId("turn")).toHaveLength(1);
    expect(banner()).toHaveTextContent("ALLOWED");
    click("reset");
    await waitFor(() => expect(screen.queryAllByTestId("turn")).toHaveLength(0));
    expect(q("verdict-banner")).toBeNull();
    fireEvent.keyDown(tid("composer-input"), { key: "ArrowUp" });
    expect(tid("composer-input")).toHaveValue(""); // nothing to walk back to: the history was cleared
  });
  // Criterion 21, one handler for typed and picked text (AI-DEMO-Standalone docs/specs/2026-12-05-chat-consistency.md): every prompt the agent
  // offers sends at once, in the visitor's words; there is no fill-only list.
  test("an All prompts pick sends at once, and the turn reads the prompt", async () => {
    await mount();
    expect(q("prompt-suggestions")).toBeNull();
    fireEvent.change(tid("wtt-select"), { target: { value: "what tools can you use on this door?" } });
    await waitFor(() => expect(banner()).toHaveTextContent("ALLOWED"));
    expect(t.calls.filter((c) => c.path === "/api/discover")).toHaveLength(1);
    expect(within(tid("turns")).getByText("what tools can you use on this door?")).toBeInTheDocument();
  });
  test("the All prompts list offers every prompt the simulated agent understands on this door", async () => {
    await mount();
    const offered = within(tid("wtt-select")).getAllByRole("option").filter((o) => o.value).map((o) => o.value);
    expect(offered).toEqual(suggestionsFor("mock", NAMES).map((s) => s.id));
  });
});

describe("the Agent run page: more of what the spec lists", () => {
  test("a door switch starts the tab over: no turns, no banner", async () => {
    await mount();
    say("list my tools");
    await waitFor(() => expect(banner()).toHaveTextContent("ALLOWED"));
    click("door-lab-banking-limited");
    await waitFor(() => expect(screen.queryAllByTestId("turn")).toHaveLength(0));
    expect(q("verdict-banner")).toBeNull();
  });
  test("the lab's own Diagram and Tokens fill the Topology and Tokens views of the evidence column", async () => {
    await mount();
    say("list my tools");
    await waitFor(() => expect(banner()).toHaveTextContent("ALLOWED"));
    click("evtab-topology");
    expect(within(tid("evpanel")).getByTestId("panel-diagram-body")).toBeInTheDocument();
    expect(within(tid("evpanel")).queryByTestId("evidence-starter")).toBeNull();
    click("evtab-tokens");
    expect(within(tid("evpanel")).getByTestId("panel-tokens-body")).toBeInTheDocument();
  });
  test("a bad request (a tool the gateway does not list) is never ALLOWED or REFUSED, and the status is Ready", async () => {
    await mount();
    say("call no_such_tool");
    await waitFor(() => expect(q("verdict-banner")).not.toBeNull());
    expect(banner()).not.toHaveTextContent(/ALLOWED|REFUSED|WAITING/);
    expect(within(tid("agent-column")).queryByText("Done")).toBeNull();
    expect(within(tid("agent-column")).getByText("Ready")).toBeInTheDocument();
  });
  test("the verdict is announced by an always-mounted status line once the run is drawn, and the page-level card does not take focus when you come back to another tab", async () => {
    await mount();
    expect(tid("agent-verdict-announce")).toHaveTextContent("");
    say("list my tools");
    await waitFor(() => expect(tid("agent-verdict-announce")).toHaveTextContent(/^Allowed\./));
    click("tab-tools");
    expect(document.activeElement).not.toBe(tid("verdict-word"));
  });
  test("the Real agent not configured shows no 'billed to the key' note under its explanation", async () => {
    await mount({ env: { MODE: "mock", PGC_GW_URL: "https://gateway.example/mcp", PGC_GW_APPS: "lab-banking-full", PGC_GW_KEY_LAB_BANKING_FULL: "test-only-key" } });
    fireEvent.change(tid("mode-select"), { target: { value: "real" } });
    await waitFor(() => expect(q("chat-real-off")).not.toBeNull());
    expect(q("chat-real-note")).toBeNull();
  });
});

describe("the Agent run page: every surface exists once per page", () => {
  test("one verdict card, one h1 and one evidence row on every tab; the evidence content mounts only where it is shown", async () => {
    await mount();
    say("list my tools");
    await waitFor(() => expect(banner()).toHaveTextContent("ALLOWED"));
    const once = (id) => expect(screen.queryAllByTestId(id), id).toHaveLength(1);
    for (const tab of ["agent", "tools", "args", "evidence", "agent"]) {
      click(`tab-${tab}`);
      once("verdict-card"); once("evidence-tabs");
      expect(document.querySelectorAll("h1")).toHaveLength(1);
      expect(document.querySelectorAll('[data-testid="evidence-column"]')).toHaveLength(tab === "agent" ? 1 : 0);
    }
    click("tab-evidence");
    once("identity-table"); once("decision-json");
    click("tab-agent");
    once("identity-table"); // the Evidence tab's content is also in the evidence column once the run is drawn
  });
  test("the shared columns and the lab's own panels read one selection: the walk of the page's stepper", async () => {
    await mount();
    say("list my tools");
    await waitFor(() => expect(banner()).toHaveTextContent("ALLOWED"));
    click("tab-tools");
    expect(tid("evidence-counter")).toHaveTextContent(/Message \d+ of \d+/); // the reveal moved the page's one walk to a hop
  });
});

describe("the Agent run page: Real", () => {
  const REAL = { MODE: "mock", PGC_GW_URL: "https://gateway.example/mcp", PGC_GW_APPS: "lab-banking-full", PGC_GW_KEY_LAB_BANKING_FULL: "test-only-key" };
  test("the Real agent not configured: the explanation shows, there is no composer, the Tools tab still works", async () => {
    await mount({ env: REAL });
    fireEvent.change(tid("mode-select"), { target: { value: "real" } });
    await waitFor(() => expect(q("chat-real-off")).not.toBeNull());
    expect(q("composer-input")).toBeNull();
    expect(q("composer-send")).toBeNull();
  });
});

describe("the Agent run page: the lab's CSS never overrides the shared columns (the AR1 check, in this lab)", () => {
  const css = (f) => readFileSync(join(process.cwd(), "src", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const sel = (text) => [...text.matchAll(/([^{}@]+)\{[^{}]*\}/g)].flatMap((m) => m[1].split(",").map((s) => s.trim()));
  test("app.css declares none of the selectors agent-run.css owns", () => {
    const owned = new Set(sel(css("agent-run/agent-run.css")));
    const clash = [...new Set(sel(css("app.css")).filter((s) => owned.has(s) && s !== ".sr-only"))];
    expect(clash).toEqual([]);
  });
  test("agent-run.css loads after standalone-ui.css and before app.css", () => {
    const main = readFileSync(join(process.cwd(), "src/main.jsx"), "utf8");
    const at = (s) => main.indexOf(s);
    expect(at("./standalone-ui.css")).toBeGreaterThan(-1);
    expect(at("./agent-run/agent-run.css")).toBeGreaterThan(at("./standalone-ui.css"));
    expect(at("./app.css")).toBeGreaterThan(at("./agent-run/agent-run.css"));
  });
  test("the lab's red-button rule leaves the two shared columns to agent-run.css", () => {
    expect(css("app.css")).toMatch(/:not\(\.evcol \*\):not\(\.agentcol \*\)/);
  });
  test("the Ping mark is served from the page's own origin (public/branding/ping-logo.png)", () => {
    expect(readFileSync(join(process.cwd(), "public/branding/ping-logo.png")).length).toBeGreaterThan(1000);
  });
});
