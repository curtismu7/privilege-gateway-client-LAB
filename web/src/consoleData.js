// The data the shared ConsoleViews needs from this lab's existing prompts and one server run record.
// No run, verdict, hop, token or trace is created here: Details and Console read the same evidence.
import { suggestionsFor } from "./agentRun.js";
import { exchangeOf } from "./exchange.js";
import { buildTokenFlow } from "./panels/tokenFlow.js";

function promptGroups(source, catalogNames) {
  const prompts = suggestionsFor(source, catalogNames);
  // Keep the existing list's order within each family. Categories are presentation only; no prompt text changes.
  const categories = new Map(prompts.map((p) => [p.text, promptCategory(p.text, source)]));
  const order = [];
  for (const p of prompts) {
    const category = categories.get(p.text);
    if (!order.includes(category)) order.push(category);
  }
  return order.map((category) => ({ category, items: prompts.filter((p) => categories.get(p.text) === category).map((p) => ({ ...p, category })) }));
}

function promptCategory(text, source) {
  const lower = text.toLowerCase();
  if (source === "real") {
    if (/tool|what can you do/.test(lower)) return "Discover";
    if (/ticket/.test(lower)) return "Actions";
    if (/sensitive|balance|portfolio|holdings/.test(lower)) return "Portfolio";
    return "Access";
  }
  if (/tool/.test(lower)) return "Discover";
  if (/ticket/.test(lower)) return "Actions";
  if (/balance|portfolio|transaction/.test(lower)) return "Portfolio";
  if (/sensitive/.test(lower)) return "Protected records";
  return "Access";
}

// A pure view over the run: `revealed` is the number of reported hops to show. It never sends or mutates the run.
export function consoleData({ source = "mock", catalogNames = [], run = null, revealed = Number.POSITIVE_INFINITY } = {}) {
  const hops = run?.hops ?? [];
  const ran = hops.filter((h) => h.verdict !== "skip");
  const count = Math.max(0, Math.min(Number.isFinite(revealed) ? Math.floor(revealed) : ran.length, ran.length));
  const tokenHops = run?.source === "mock" ? buildTokenFlow(hops).filter((row) => row.tokens.length > 0) : [];
  const tokens = tokenHops.flatMap(({ hop, tokens: found }) => found.map((token, index) => ({
    id: `${run.id}:${hop.n}:${index}`,
    hopN: hop.n,
    label: "MOCK",
    mock: true,
    ...token,
  })));
  const shownHops = ran.slice(0, count);
  const prompts = promptGroups(source, catalogNames);
  return {
    runId: run?.id ?? null,
    traceId: run?.traceId ?? null,
    verdict: run?.verdict ?? null,
    promptGroups: prompts,
    prompts: prompts.flatMap((group) => group.items),
    hops,
    shownHops,
    canStep: count < ran.length,
    nextReveal: Math.min(count + 1, ran.length),
    refusalHopN: ran.find((h) => h.kind === "policy-check" && h.verdict === "deny")?.n ?? ran.find((h) => h.verdict === "deny")?.n ?? null,
    trace: run ? [exchangeOf(run)] : [],
    tokens,
    tokensEmpty: tokens.length ? null : run ? run.source === "real" ? "This Real run has no tokens to show. Nothing is fabricated; gateway credentials stay redacted." : "This Mock run carries no tokens." : "No run yet. Run a prompt to see any tokens the run carries.",
  };
}
