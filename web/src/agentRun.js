// Pure helpers for the Agent run tab: what the shared columns are fed from the lab's own run. Nothing here decides a verdict; it only words
// what the server's verdict and hops already say (rule: the reply, the banner and the status come from the run, never invented).
import { visible } from "./safeText.js";
import { interpret } from "./agent.js";
import { governanceOf } from "./agent-run/governance.js";
import { MOCK_PROMPTS, REAL_PROMPTS, plainReply } from "./ChatTab.jsx";

// The shared banner knows PERMIT / DENY / HOLD. Any other verdict (upstream, bad-request) is not mapped, so it shows its own word on a neutral card,
// never ALLOWED.
export const OUTCOME = { allowed: "PERMIT", blocked: "DENY", "needs-sign-in": "DENY", held: "HOLD" };

// The banner text is the server's own verdict sentence (a Real allowed or blocked is inferred, and the sentence already says so).
export function decisionOf(run) {
  const v = run?.verdict;
  if (!v) return null;
  const text = visible(v.sentence ?? "");
  return { outcome: OUTCOME[v.id] ?? v.word ?? "RESULT", text: text.length > 600 ? `${text.slice(0, 599)}…` : text }; // the server bounds the sentence; this only guards, and never cuts silently
}

// The tag in the agent column's header. A word that would over-claim is not used: upstream and bad-request are "Ready", not "Done".
const STATUS = { allowed: "done", blocked: "refused", "needs-sign-in": "refused", held: "held" };
export function statusOf({ busy = false, playing = false, run = null } = {}) {
  if (busy || playing) return "running";
  return STATUS[run?.verdict?.id] ?? (run ? "idle" : "ready");
}

// The governance line under a reply. The vendored governanceOf says "Ping checked this run" when every check hop is a real one, but a Real run's
// policy check is inferred by this lab from the gateway's answer (Ping does not report its checks), and the lab's rule is "observed or inferred, never
// checked" in Real. So a Real run gets its own lead; a Mock run keeps "Simulated check".
export function labGovernance(run, hops) {
  const g = governanceOf(hops ?? []);
  if (!g) return null;
  if (run?.source !== "real") return g;
  const tools = g.tools.length ? ` · tools covered: ${g.tools.join(", ")}` : "";
  return { ...g, source: "inferred", text: `Inferred by this lab from the gateway's answer (Ping does not report its checks): ${g.outcome}${tools}` };
}

// Three or more phrasings per intent of the SIMULATED agent. A suggestion is offered only when interpret() really maps it to that intent on this door,
// so the drop-down never offers a message the simulated agent would answer with "help".
export const MOCK_PHRASINGS = Object.freeze([
  ["list", ["list my tools", "what tools can you use on this door?", "what can I do here?"]],
  ["get_investment_balance", ["get investment balance", "what is my investment balance?", "check the balance"]],
  ["get_portfolio_summary", ["get portfolio summary", "show my portfolio", "portfolio summary please"]],
  ["get_investment_transactions", ["get investment transactions", "show my recent transactions", "list the transactions"]],
  ["list_entitlements", ["list entitlements", "what entitlements do I have?", "show my entitlements"]],
  ["who_has_role", ["who has role prod-db-admin", "who has the role prod-db-admin?", "who are the role holders"]],
  ["get_access_grants", ["get access grants", "show the access grants", "which grants exist?"]],
  ["open_ticket", ["open a ticket", "please open a ticket for me", "raise a ticket"]],
]);
export const REAL_EXTRA_PROMPTS = Object.freeze([
  "What can you do here?",
  "Which entitlements does the caller on this door have?",
  "List the roles you can look up.",
]);

const maps = (text, target, names) => {
  const plan = interpret(text, names);
  return target === "list" ? plan.intent === "list" : plan.intent === "run" && plan.tool === target;
};

// The All prompts list: a pick sends at once through say(), like Send. (The 2026-11-23 rule "fills the message, never sends" is superseded 2026-12-05 by final UI standard criterion 21 and the owner's request; AI-DEMO-Standalone docs/specs/2026-12-05-chat-consistency.md.)
export function suggestionsFor(source, catalogNames = []) {
  const texts = source === "mock"
    ? [...new Set([...MOCK_PROMPTS, ...MOCK_PHRASINGS.flatMap(([target, ps]) => ps.filter((p) => maps(p, target, catalogNames)))])]
    : [...new Set([...REAL_PROMPTS, ...REAL_EXTRA_PROMPTS])];
  return texts.map((text) => ({ id: text, text }));
}

// The prompts the visitor typed this session (the shared composer walks them with the arrow keys and marks suggestions "tried").
export const promptsOf = (turns) => turns.filter((t) => !t.localYou).map((t) => t.said); // a message that was never sent (another call was running) is not history

// The shared column reads you / working / text from a turn; the lab's own fields ride along in `lab`.
export const sharedTurn = (t) => ({ id: t.id, you: t.said, working: t.status === "running", text: t.reply?.text ?? "", lab: t });

// "Message N of M" counts, ignoring the hops that were not in this run.
export function ranCounts(hops = [], shown = []) {
  const ran = (hs) => hs.filter((h) => h.verdict !== "skip").length;
  return { ranTotal: ran(hops), ranShown: ran(shown), skipped: hops.length - ran(hops) };
}

export const replyText = (m) => visible(plainReply(m ?? ""));
