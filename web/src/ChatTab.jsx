import React, { useState } from "react";
import Icon from "./Icon.jsx";
import { visible } from "./safeText.js";
import MovieReel from "./evidence/MovieReel.jsx";
import { shownBasis } from "./verdictView.js";

export const ICON = { allowed: "check", blocked: "lock", held: "hourglass", upstream: "unplug", "needs-sign-in": "key", "bad-request": "alert" };

// The chat pieces the Agent run tab (AgentRunTab.jsx) is built from: the history the server accepts, the ready-made prompts, the step list and the inline
// evidence. The page itself is the shared agent column and evidence column.
// The chat sends the server only text, and only as much recent history as the server accepts: each message at most MESSAGE_CHARS (an
// earlier agent reply is cut to that), at most HISTORY_MESSAGES messages, and HISTORY_BYTES of UTF-8 JSON (the server reads at most 16 kB).
export const MESSAGE_CHARS = 2000;
export const HISTORY_MESSAGES = 40;
export const HISTORY_BYTES = 12000;
const jsonBytes = (s) => new TextEncoder().encode(JSON.stringify(s)).length;
export function historyFor(msgs, next) {
  const all = [...msgs.filter((m) => !m.local).map((m) => ({ role: m.who === "you" ? "user" : "assistant", text: String(m.text).slice(0, MESSAGE_CHARS) })), { role: "user", text: next }];
  const out = [];
  let used = 0;
  for (let i = all.length - 1; i >= 0 && out.length < HISTORY_MESSAGES; i -= 1) {
    used += jsonBytes(all[i].text) + 32;
    if (used > HISTORY_BYTES && out.length) break;
    out.unshift(all[i]);
  }
  while (out.length > 1 && out[0].role !== "user") out.shift();
  return out;
}

// The model is asked for plain text but may still write Markdown. The reply stays text (never HTML): bold markers are dropped and its line
// breaks are kept (the CSS shows them), so a list does not read as "**name:** ... - **name:**".
export const plainReply = (s) => String(s ?? "").replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/__([^_\n]+)__/g, "$1").replace(/^#{1,6}\s+/gm, "");

// Ready-made prompts (owner 2026-11-23). On the Agent run page a pick from All prompts sends at once (criterion 21, 2026-12-05). Real prompts are for the Claude agent;
// Mock prompts use words the simulated agent reads (agent.js).
export const REAL_PROMPTS = Object.freeze([
  "What tools can you use on this door?",
  "Who has access to prod-db-primary?",
  "Who holds the prod-db-admin role?",
  "What entitlements does carol.nguyen have?",
  "Call sensitive_holdings for account inv_5520.",
  "Open a ticket to review carol.nguyen's access to prod-db-primary.",
]);
export const MOCK_PROMPTS = Object.freeze([
  "list my tools",
  "who has role prod-db-admin",
  "get access grants",
  "get investment balance",
  "call sensitive_tax_record",
  "open a ticket",
]);

// One run's evidence, inline under the chat message (owner 2026-11-23): the verdict in words and the movie reel of its hops. There is still
// ONE walkthrough on the page: a frame of a run that is not the page's current run first loads that run (Evidence and the panels follow),
// and after that the frames walk the page's one walkthrough.
function InlineEvidence({ run, stepper, current, onShow }) {
  const v = run.verdict;
  const hops = run.hops ?? [];
  const pick = (n) => { if (!current || !stepper) onShow(run); else stepper.select(n); };
  return (
    <div className="pgc-inlev" data-testid="chat-evidence" data-verdict={v.id}>
      <p className="pgc-inlev__verdict"><Icon name={ICON[v.id] ?? "alert"} /><b>{v.word}</b> <span>{visible(v.sentence ?? "")}</span></p>
      <dl className="pgc-inlev__facts">
        <dt>Door</dt><dd>{visible(run.door ?? "")}</dd>
        <dt>Tool</dt><dd>{run.tool ? visible(run.tool) : "Discovery (tools/list)"}</dd>
        <dt>How decided</dt><dd>{visible(shownBasis(v.basis, run.simulated) ?? "")}</dd>
      </dl>
      {hops.length > 0 && (<>
        <MovieReel hops={hops} selected={current && stepper ? stepper.selected : null} onSelect={pick} />
        <p className="pgc-inlev__hint">{current ? "This run is in Evidence: click a frame to walk it." : "Click a frame to load this run into Evidence and walk it."}</p>
      </>)}
    </div>
  );
}

export function EvidenceToggle({ run, stepper, current, onShow }) {
  const [open, setOpen] = useState(false);
  if (!run) return null;
  return (<>
    <button type="button" className="pgc-linkbtn" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid="chat-evidence-toggle">{open ? "Hide evidence" : "Evidence"}</button>
    {open && <InlineEvidence run={run} stepper={stepper} current={current} onShow={onShow} />}
  </>);
}

export function Chip({ run, onShow }) {
  if (!run) return null;
  const v = run.verdict;
  return (
    <button type="button" className="pgc-chipword pgc-chipword--btn" data-verdict={v.id} onClick={() => onShow(run)} title="Show this run in Evidence and the panels" data-testid="chat-step-chip">
      <Icon name={ICON[v.id] ?? "alert"} />{v.word}
    </button>
  );
}

// What the agent did in one turn: the discovery, then each tool call with the gateway's verdict. A chip opens that run in Evidence; the
// Evidence toggle shows it inline.
export function Steps({ steps, onShow, stepper, currentId }) {
  if (!steps?.length) return null;
  return (
    <ol className="pgc-steps" data-testid="chat-steps">
      {steps.map((s, i) => (
        <li key={i} data-testid={`chat-step-${s.kind}`}>
          {s.kind === "discover"
            ? <span>Asked the gateway for this door's tools{s.run?.tools ? `: ${s.run.tools.length} listed` : ""}</span>
            : <span>{s.unlisted ? "Asked the gateway for a tool it did not list: " : "Called "}<code>{visible(s.tool)}</code> <code className="pgc-steps__args">{visible(JSON.stringify(s.args ?? {})).slice(0, 160)}</code>{s.labError ? ` — not sent: ${visible(s.labError)}` : ""}</span>}
          <Chip run={s.run} onShow={onShow} />
          <EvidenceToggle run={s.run} stepper={stepper} current={Boolean(s.run) && s.run.id === currentId} onShow={onShow} />
        </li>
      ))}
    </ol>
  );
}
