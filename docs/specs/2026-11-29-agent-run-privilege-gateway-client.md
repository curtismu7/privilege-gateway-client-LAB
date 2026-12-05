# Agent run tab for privilege-gateway-client-LAB spec

**Status:** built, verified (see the PR) (owner: "convert the next agent lab"; precedents customer-agent-LAB #61 and hitl-mfa-lab #83)   **Owner:** curtismu7   **Tier:** 2 (the lab has an SE-hosted Real instance: `k8s/`, `docs/hosted.md`)
**Guide:** AI-DEMO-Standalone `docs/AGENT-RUN-ADOPTION-GUIDE.md` (chat pattern, section 7; lessons, section 18)

## Goal
Make the lab's Agent chat the standard "Agent run" tab (agent column left, evidence column right, Sequence / Movie reel / Topology / Tokens), the first and default tab, so it looks and behaves like every other agent demo. Nothing the lab does today is lost: the engine, the three doors, Mock and Real, the stories, the talk track, the Tools and Arguments tabs, the Evidence tab, the verdict card and the lab's own call-path diagram stay.

## Decisions taken (owner can overrule)
1. **The chat becomes the Agent run tab.** TABS become `agent "Agent run"`, `tools`, `args`, `evidence`. The old `chat` tab id goes away (a second copy of the chat would duplicate state and the Real model calls). Same as customer-agent-LAB, whose "Agent" tab became "Agent run".
2. ~~**Prompts fill, never send** (owner rule 2026-11-23, tested today). Kept through the shared composer's `suggestions` (a drop-down that fills the box). No sending picker.~~ **Superseded 2026-12-05:** the prompts are the shared All prompts `picker` and a pick sends at once (superseded 2026-12-05 by final UI standard criterion 21 and the owner's request; AI-DEMO-Standalone docs/specs/2026-12-05-chat-consistency.md).
3. **Calm colour kept.** The panel stays inside `.pgc-calm`, so a refusal edge is amber. The lab's base rule paints every button Ping Red unless excluded, so the two shared columns are excluded from it; inside the calm tabs the shared one solid Send is then ink, and the chips, Copy, Replay and Save are the shared quiet buttons.
4. **Real agent not configured:** the shared column renders its composer only when one is passed, so the starter explains it (`chat-real-off` kept) and no composer is passed. No change to the canonical components.
5. **Status words never over-claim:** allowed -> done; blocked, needs-sign-in -> refused; held -> held (the hold is SIMULATED, nobody can answer, nothing ran); bad-request, upstream -> ready (neutral card with the outcome's own word, never ALLOWED).

## What already exists (no server change)
- Every run carries `demo-hop/1` hops (`server/src/hops.js`, validated) and a verdict (`server/src/verdict.js`); `run.id` is a ready `runKey`. The Mock hold (`tool-held`) is simulated and unanswerable, so `holds: "terminal"`.
- Real: one agent turn can make several runs; the evidence column shows the last (as today), earlier ones load through the step chips.

## Acceptance criteria (each a runnable check)
1. **Default tab.** Empty page: "Agent run" is the first and default tab; Tools, Arguments and response, Evidence still open; Reset and a mode switch return to it; a door switch starts the tab over (turns cleared) wherever it is. (vitest, App.test.jsx)
2. **Reply is derived from the run.** A refused run gives REFUSED and the banner text is the server's own verdict sentence; a held run gives WAITING FOR APPROVAL with the SIMULATED words; upstream and bad-request never say ALLOWED. (vitest, mutation-checked)
3. **No replay of a finished run.** The reveal plays only for the run just sent; picking an earlier step chip, switching tab or returning does not replay. (vitest + browser live-reveal check)
4. **Terminal hold.** A held Mock run ends at the hold: `done`, Replay and Save available. (vitest)
5. **Evidence mounted once.** The lab's `EvidenceTabs`, the Evidence-tab content and the verdict card exist once per page (no duplicated `data-testid`): on the Agent run tab they live in the evidence column's children; on the other tabs they stay at page level. (vitest: each id count is 1 on every tab)
6. **One selection.** The lab's `useRunStepper` stays the single selection store; the shared views follow it and never show a step that is not yet drawn. (vitest)
7. **Diagram and Tokens keep the lab's own panels** (the call-path diagram; decoded tokens), fed the revealed slice so they never show the verdict or the whole path early. (vitest)
8. **Real never over-claims.** A Real run's governance line says "Inferred by this lab from the gateway's answer", never "Ping checked"; a Real run's saved file holds no token. (vitest)
9. **Double send makes one run; Reset clears turns, history and selection.** (vitest)
10. **Vendoring.** `evidence/` re-vendored from `origin/main` (own commit), `agent-run/` vendored with pin test and `ping-logo.png`; `agent-run.css` imported after `standalone-ui.css` and before `app.css`; the lab stylesheets declare no selector `agent-run.css` owns (AR1 test). (vitest)
11. **Gate:** whole web, server and scripts suites green; build; `e2e/ui-patterns.sh`; a browser pass (guide section 12) at 1600, 1280 and 375, light and dark, Mock and (if reachable) Real, Presenter mode and the Talk track not covering the evidence column.
12. **Phrasings.** Three or more phrasings per Mock intent in the suggestions, each asserted to map through `interpret()` to that intent. (vitest)

## Unhappy paths (each checked)
- No run yet: starter card and starter lines, no spoilers; Replay and Save absent.
- Real agent not configured: explanation shown, no composer, no crash.
- Hosted limits (429 daily cap, "Not sent"): shown as the agent's reply of the same turn.
- Door blocked / needs sign-in: REFUSED, amber, no tool result for a hop that never ran.
- Multi-run Real turn: the column shows the last run; earlier steps still load through the chips; the saved file is the run on screen only.
- Reset or door switch mid-reveal: a late result is dropped (generation counter), no stale hops.
- Hostile text in a prompt or tool result: rendered as text (`visible()`).
- Reduced motion / test mode: instant.

## Out of scope
- The Simulate / Pause / Prev / Next / Speed bar on the Agent run tab (it stays on the Tools, Arguments and Evidence tabs; this tab has the shared reveal with Replay and Show all steps). A Reset that is still awaiting the session reload while a message is sent can land it in the next tab without its turn (minor, accepted).
- Any server or engine change; the Tools, Arguments and Evidence tab behaviour; stories and the talk track content; presenter-mode scaling.
- A sending prompt picker (decision 2); multi-line input (the shared composer is one line, Enter sends: documented in the PR).
- Fixing `governanceOf` to read `hop.basis` in the canonical component (proposed as a follow-up; the lab post-processes instead).

## Protected / must not break
Auth and Mock sign-in rules, same-origin writes, Mock and Real separation, `GET /api/info`, agent keys write-only, Real honesty ("observed" or "inferred", never "checked"), the three-door cases (full, limited, blocked), vendored files byte for byte, the skip link as the first tab stop, one h1, the simulation banner first in `main`.

## Verification plan
Baseline first: `npm test` and the e2e scripts on the unmodified build, saved. Then per commit: vitest. At the end: full `npm test`, build, `e2e/ui-patterns.sh`, a Playwright pass with screenshots (idle, mid-run, done, deny, held, Real-off), an independent review of the diff (workflow), CI. Merge only after the owner says go; deploy to the SE cluster only after the owner says go.
