# Console run-data preparation spec

**Status:** draft  **Owner:** curtismu7

## Goal

Give the shared `ConsoleViews` component one lab-owned, pure data adapter for this lab's existing conversation prompts and server run record. The current Agent + Evidence page remains the Details page; no Console UI is built until the shared kit is published.

## Acceptance criteria

1. `npm test -w web -- consoleData.test.js` passes with Mock discovery, allowed call and refusal fixtures produced by the real lab engine. The adapter returns the run's hop objects unchanged, in run order; only reported hops can be revealed.
2. The same test groups every prompt from `suggestionsFor` without changing, duplicating or adding prompt text, separately for Mock and Real.
3. The same test derives token entries through the existing `buildTokenFlow` / vendored decoder. Mock tokens retain `raw`, `header`, `claims`, `signature` and a MOCK label. Real retains safe response claims and any decoded response token the server's redaction permits, never marked MOCK; an explicit empty-token message appears only when its flow has no entries. No token is fabricated.
4. The same test derives the trace with `exchangeOf(run)` and preserves the run id, trace id and run verdict, so Console and Details cannot silently use different records.
5. The same test proves stepping changes only the revealed prefix, never sends a request, handles an empty run and marks a refusal on its recorded deny hop rather than another hop.
6. Real adapter tests run against `startStubGateway`; every upstream is stubbed, Real hops and trace retain only `observed` / `inferred` provenance, and serialized adapter output contains none of the test agent keys. At least one test fails if the run is not actually Real.
7. The full test, build, doctor, pin, secret-scan and agent-standard checks pass; a Docker image boots in Mock without an env file. Existing Details browser behaviour is unchanged in light/dark and desktop/mobile checks.

## Unhappy paths

- No run: empty hops, trace and tokens; zero steps; no fetch or run POST.
- Policy refusal: only the run's recorded refusal is marked; no policy reason is invented.
- Real redaction / no flow entries: an honest empty panel message, no substitute token, no `checked` provenance and no agent key in serialized output; safe response claims and decoded response tokens that remain after redaction are retained.
- Repeated reveal requests: bounded by the number of hops that ran; skipped hops are not revealed by Step.
- Upstream error: preserved as `error`, not relabelled a policy refusal.
- Display text remains inert through the existing shared renderers; this adapter creates no HTML.

## Out of scope

Console JSX/CSS, view switching, sessionStorage, pop-outs, diagram drawing and `ConsoleViews` wiring: **BLOCKED: kit, ConsoleViews not published**. No Privilege object, door, key or policy changes; no live tenant calls; no changes to vendored files.

## Protected / must not break

The existing Details conversation and run, one shared walkthrough, Mock offline behaviour, Real redaction and provenance, reset/reload semantics, pins and the current UI.

## Verification plan

Write the adapter tests first and record the missing-module failure, then implement only the tested pure helper. Run all checks locally one at a time because `air-test` exits 3 (Air unreachable). Browser-proof the unchanged Details page; Console screenshots are blocked with the kit. Obtain independent review of the exact committed diff. Open a draft PR; do not merge.
