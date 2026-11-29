import React from "react";
import PingSpinner from "./agent-run/PingSpinner.jsx";
import CopyButton from "./agent-run/CopyButton.jsx";
import Icon from "./Icon.jsx";
import { Chip, EvidenceToggle, ICON, Steps } from "./ChatTab.jsx";
import { replyText } from "./agentRun.js";
import { apiPrefix } from "./api.js";
import { visible } from "./safeText.js";

// One exchange of the Agent run tab: what the visitor typed, then ONE reply: the agent's words, the verdict chip, what it did (the steps, each a chip
// that loads that run into the evidence column), the inline evidence toggle, a Copy button and the governance line. The shared column's renderTurn
// slot replaces ITS default turn, so this one carries what every agent has (the Ping mark while it works, Copy, governance).
//   turn  { id, said, status: "running" | "done", reply: { text, by?, stopped?, local?, chip? }, run?, steps? }   source "mock" | "real"
export default function AgentTurn({ turn, source, model, governance, onShow, stepper, currentId }) {
  const r = turn.reply ?? {};
  const stopped = r.local || (r.stopped && r.stopped !== "done");
  const who = source === "mock" ? "Agent (simulated)" : r.by === "lab" || r.local ? "Lab (agent stopped)" : `Agent (${visible(model ?? "Claude")})`;
  const text = replyText(r.text);
  const spinnerSrc = `${apiPrefix(typeof window === "undefined" ? "" : window.location.pathname)}/branding/ping-logo.png`;
  return (
    <li className="turn" data-testid="turn" data-status={turn.status}>
      <div className="turn__you">
        <span className="avatar" aria-hidden="true">You</span>
        <p className="turn__said" data-testid="msg-you">{visible(turn.said)}</p>
      </div>
      <div className="turn__agent">
        <span className="avatar avatar--agent" aria-hidden="true">AI</span>
        <div className={`turn__body${stopped ? " pgc-msg--stopped" : ""}`} data-testid="msg-agent" data-stopped={r.stopped ?? undefined}>
          {turn.status === "running" ? (
            <div data-testid="chat-thinking"><PingSpinner size={44} src={spinnerSrc} label={source === "mock" ? "Asking the gateway…" : "Thinking and asking the gateway…"} /></div>
          ) : (
            <div className="turn__answer" data-testid="turn-answer">
              <p className="turn__who kicker" data-testid="turn-who">{who}</p>
              <p className="pgc-msg__text" data-testid="turn-answer-text">{text}</p>
              <div className="turn__tools">
                {r.chip && <span className="pgc-chipword" data-verdict={r.chip.id}><Icon name={ICON[r.chip.id] ?? "alert"} />{r.chip.word}</span>}
                {text && <CopyButton text={text} label="Copy reply" />}
                {source === "mock" && turn.run && <EvidenceToggle run={turn.run} stepper={stepper} current={turn.run.id === currentId} onShow={onShow} />}
              </div>
              {governance && <p className="turn__gov" data-testid="turn-governance"><span className="turn__gov-k">Governance</span> {governance.text}</p>}
              <Steps steps={turn.steps} onShow={onShow} stepper={stepper} currentId={currentId} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
