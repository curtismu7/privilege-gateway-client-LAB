import React, { useEffect, useMemo, useRef, useState } from "react";
import SharedAgentColumn from "./agent-run/AgentColumn.jsx";
import SharedEvidenceColumn from "./agent-run/EvidenceColumn.jsx";
import AgentRunLayout from "./agent-run/AgentRunLayout.jsx";
import useRevealedHops from "./agent-run/useRevealedHops.js";
import { nowOf } from "./agent-run/nowLine.js";
import AgentTurn from "./AgentTurn.jsx";
import Icon from "./Icon.jsx";
import DiagramPanel from "./panels/DiagramPanel.jsx";
import TokensPanel from "./panels/TokensPanel.jsx";
import { Json } from "./components/JsonPane.jsx";
import { interpret, replyFor } from "./agent.js";
import { historyFor } from "./ChatTab.jsx";
import { decisionOf, labGovernance, OUTCOME, promptsOf, ranCounts, sharedTurn, statusOf, suggestionsFor } from "./agentRun.js";
import { visible } from "./safeText.js";

// The Agent run tab (the standard page, chat pattern): the agent column on the left (the visitor's messages and the agent's replies), the shared
// evidence column on the right (Sequence, Movie reel, the lab's own call-path Diagram and Tokens, the step detail). The lab's engine is unchanged:
// a message becomes one run (Mock: the simulated agent reads it and asks the lab's gateway) or one agent turn (Real: a Claude agent the server runs),
// and every surface reads the run it produced (lab.lastRun, its demo-hop/1 hops and verdict).
//
// This component is mounted for the whole life of the page (keyed by mode, door and Reset), so the turns and the reveal survive a switch of tab. The
// evidence column is drawn only while the tab is on show (`active`): the lab's page-level evidence views would otherwise be a second copy of the same
// test ids. The ONE selection is still the lab's stepper (Evidence, the panels and these views all follow it).
const STARTER_CAST = (real) => [
  { id: "browser", label: "Browser" }, { id: "lab", label: "Lab server" }, { id: "privilege", label: "Privilege gateway" },
  { id: "mcp", label: "Tool backend" }, { id: "idp", label: real ? "PingOne" : "Mock IdP (illustrative)" },
];

export default function AgentRunTab({ lab, stepper, active, boxes, onMoveBox, onResetBoxes, verdictCard = null, evidenceDetail = null }) {
  const source = lab.info.source === "mock" ? "mock" : "real";
  const mock = source === "mock";
  const agent = lab.info.agent ?? { available: false, reason: null, model: null };
  const realOff = !mock && !agent.available;
  const [turns, setTurns] = useState([]);
  const [sending, setSending] = useState(false);
  const [freshKey, setFreshKey] = useState("");
  const busyRef = useRef(false); // a second send in the same breath is refused before React re-renders
  const seq = useRef(0);

  const run = lab.lastRun;
  const hops = run?.hops ?? [];
  const key = run?.id ?? "";
  // Animate only the run just sent: say() marks its id in the same batch as the result arrives (React renders the new run and `sending` turning false
  // together, so `sending` itself cannot say "this one is new"). A run that is only being re-shown (a step chip, a tab switch, a run from the Tools tab
  // or a story) is not marked, so it appears at once.
  const live = useRevealedHops({ hops, runKey: key, animate: key !== "" && key === freshKey, holds: "terminal" });
  useEffect(() => { if (freshKey && key !== freshKey) setFreshKey(""); }, [key, freshKey]); // another run is on screen: showing the marked one again is instant

  // The reveal drives the lab's one selection: the newest hop that ran. Only for a fresh run on show, so a run made on another tab never moves the walk.
  const lastRan = [...live.shown].reverse().find((h) => h.verdict !== "skip");
  // Once per (run, hop): coming back to the tab must not move the walk again over a step the visitor picked since.
  const applied = useRef("");
  useEffect(() => {
    const mark = lastRan ? `${key}:${lastRan.n}` : "";
    if (active && key === freshKey && lastRan && applied.current !== mark) { applied.current = mark; stepper.select(lastRan.n); }
  }, [lastRan?.n, key, active]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (id, fn) => setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, ...fn(t) } : t)));

  async function say(raw) {
    const message = String(raw ?? "").trim();
    if (!message || busyRef.current || lab.busy) return;
    busyRef.current = true;
    const id = ++seq.current;
    try {
      if (mock) {
        const names = lab.info.catalog.map((t) => t.name);
        const plan = interpret(message, names);
        if (plan.intent === "help") { setTurns((ts) => [...ts, { id, said: message, status: "done", reply: { ...replyFor(plan, {}) } }]); return; }
        setTurns((ts) => [...ts, { id, said: message, status: "running" }]); setSending(true);
        let ran = null;
        try {
          if (plan.intent === "list") ran = await lab.discover();
          else ran = await lab.callTool(plan.tool, lab.info.catalog.find((t) => t.name === plan.tool)?.args ?? {});
          if (ran) setFreshKey(ran.id); // same batch as the run arriving: it is the one to animate
        } finally { setSending(false); }
        if (!ran) {
          patch(id, () => ({ status: "done", reply: { text: lab.busy ? "I am still waiting for the previous call. Try again in a moment." : "I could not reach the gateway through this lab's server, so I could not call any tool." } }));
          return;
        }
        patch(id, () => ({ status: "done", run: ran, reply: replyFor(plan, { run: ran, door: lab.door, name: ran.identity?.name }) }));
        return;
      }
      // Real: a Claude agent the lab server runs. The history is only what the server accepts (historyFor).
      const earlier = turns.flatMap((t) => (t.status === "done" ? [{ who: "you", text: t.said, local: t.localYou }, { who: "agent", text: t.reply?.text ?? "", local: t.reply?.local }] : []));
      const history = historyFor(earlier, message);
      setTurns((ts) => [...ts, { id, said: message, status: "running" }]); setSending(true);
      try {
        const out = await lab.agentTurn(history);
        if (out) {
          const runs = (out.steps ?? []).map((s) => s.run).filter(Boolean);
          if (runs.length) setFreshKey(runs[runs.length - 1].id); // same batch as the run arriving: it is the one to animate
          patch(id, () => ({ status: "done", reply: { text: out.reply, by: out.by, stopped: out.stopped }, steps: out.steps, run: runs[runs.length - 1] ?? null }));
        } else {
          // Not sent (another call was still running, or the door or mode changed): say so, and keep the message out of later history.
          patch(id, () => ({ status: "done", localYou: true, reply: { local: true, text: "Not sent: another call in this lab was still running. Send it again when it finishes.", stopped: "not-sent" } }));
        }
      } catch (e) {
        patch(id, () => ({ status: "done", reply: { local: true, text: `This lab could not run the agent: ${e?.message ?? "the request failed"}`, stopped: "lab-error" } }));
      } finally { setSending(false); }
    } finally { busyRef.current = false; }
  }

  // The turn whose run is on screen: the governance line and the saved file refer to that run only.
  const evTurn = run ? [...turns].reverse().find((t) => t.run?.id === run.id || (t.steps ?? []).some((s) => s.run?.id === run.id)) : null;
  const last = turns[turns.length - 1];
  const busy = Boolean(lab.busy) || sending;
  const names = useMemo(() => lab.info.catalog.map((t) => t.name), [lab.info.catalog]);
  const modelName = visible(agent.model ?? "Claude");
  const door = visible(lab.door ?? "");

  const note = mock
    ? <p className="pgc-note pgc-note--sim" data-testid="chat-sim-note"><strong>SIMULATED agent.</strong> No model is called. It reads your message, asks the lab's simulated gateway, and tells you what that gateway decided. Switch to Real for the real agent.</p>
    : <p className="pgc-note pgc-note--real" data-testid="chat-real-note"><strong>REAL agent</strong> ({modelName}). {agent.via === "llm-gateway" ? "Each message calls the model through the Privilege LLM gateway, with this lab's llm-scoped agent key." : "Each message calls the model through the Anthropic API, billed to the key in this lab's .env."} Every tool it picks goes to the real gateway with this door's agent key, and the gateway decides.</p>;
  const starter = realOff ? (
    <div className="pgc-empty" data-testid="chat-real-off">
      <Icon name="key" className="pgc-empty__ico" />
      <h3>The real agent is not configured</h3>
      <p>{agent.reason ?? "The real agent is not available."}</p>
      <p>The Tools tab still runs any listed tool against the real gateway.</p>
    </div>
  ) : mock
    ? { title: "Ask the agent to use the tools on this door", blurb: "Try: “list my tools”, “get investment balance” or “call sensitive_tax_record”." }
    : { title: `Ask the agent to do something with the tools on ${door}`, blurb: "Try: “who has access to prod-db-primary?”, “what entitlements does carol.nguyen have?” or “what can you do here?”." };

  const agentColumn = (
    <SharedAgentColumn
      agent={{ initials: "AI", name: mock ? "Simulated agent" : `Claude agent`, actingFor: `the door ${door}` }}
      now={turns.length > 0 && run ? nowOf(live) : null}
      status={statusOf({ busy, playing: live.playing, run: turns.length > 0 ? run : null })}
      starter={starter}
      turns={turns.map(sharedTurn)}
      renderTurn={(st) => (
        <AgentTurn key={st.id} turn={st.lab} source={source} model={agent.model} onShow={lab.showRun} stepper={stepper} currentId={run?.id}
          governance={st.lab.id === evTurn?.id && st.lab.status === "done" && live.done ? labGovernance(run, hops) : null} />
      )}
      scrollKey={last ? `${last.id}:${last.status}:${live.done ? "drawn" : ""}` : ""}
      foot={realOff ? undefined : note}
      // Every prompt the agent offers sends at once through say(), like Send (criterion 21; AI-DEMO-Standalone
      // docs/specs/2026-12-05-chat-consistency.md). There is no fill-only list.
      picker={realOff ? undefined : {
        heading: "All prompts", label: "Pick a prompt to send",
        groups: [{ label: mock ? "The simulated agent understands" : "Ask the real agent", items: suggestionsFor(source, names).map((s) => ({ ...s, onPick: () => say(s.text) })) }],
      }}
      composer={realOff ? undefined : {
        kind: "chat", onSubmit: say, running: busy, maxLength: 2000, history: promptsOf(turns),
        placeholder: "Ask the agent, or pick a prompt",
      }}
    />
  );

  // What the lab's own panels (Diagram, Tokens) get: the run as far as it has been drawn, with no verdict until the reveal is done.
  const revealRun = useMemo(() => (run ? { ...run, hops: live.shown, verdict: live.done ? run.verdict : { ...run.verdict, id: "working", word: "Running", sentence: "" } } : null), [run, live.shown, live.done]);
  const sel = live.shown.some((h) => h.n === stepper.selected) ? stepper.selected : null;
  const { ranTotal, ranShown, skipped } = ranCounts(hops, live.shown);
  const evidence = active ? (
    <SharedEvidenceColumn
      hops={hops} shown={live.shown} started={Boolean(run)} selected={sel} onSelect={stepper.select} onCloseDetail={stepper.reset}
      decision={run && live.done ? decisionOf(run) : null}
      JsonView={Json} holds="terminal" working={live.playing} onReplay={live.replay} onSkip={live.skip}
      saveTurns={evTurn ? [{ you: evTurn.said, text: evTurn.reply?.text ?? "", outcome: OUTCOME[run?.verdict?.id] ?? run?.verdict?.word }] : []}
      count={run ? `${ranShown} of ${ranTotal} steps ran${skipped ? `, +${skipped} not in this run` : ""}` : undefined}
      starterCast={STARTER_CAST(!mock)}
      hint="Click a step, an actor or a tool-call pill for its full detail."
      viewContent={{
        topology: <div className="pgc-agentrun-view"><DiagramPanel compact run={revealRun} stepper={stepper} live={false} boxes={boxes} onMoveBox={onMoveBox} onResetBoxes={onResetBoxes} /></div>,
        tokens: <TokensPanel compact run={revealRun} stepper={stepper} live={false} />,
      }}
    >
      {(!run || live.done) && verdictCard}
      {live.done && evidenceDetail}
    </SharedEvidenceColumn>
  ) : null;

  // The verdict is announced here, always mounted: the verdict card (a live region of its own) is drawn only once the reveal is done, and only on this tab.
  const said = active && run && live.done && turns.length > 0 ? `${visible(run.verdict.word)}. ${visible(run.verdict.sentence ?? "")}` : "";
  return (
    <>
      <p className="sr-only" role="status" data-testid="agent-verdict-announce">{said}</p>
      <AgentRunLayout agent={agentColumn} evidence={evidence} />
    </>
  );
}
