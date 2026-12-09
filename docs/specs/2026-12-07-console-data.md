# Console run-data preparation spec

**Status:** draft  **Owner:** curtismu7

**Governing standard:** AI-DEMO-Standalone `docs/specs/2026-12-08-console-then-details.md` on `origin/main` (#1186, #1189), fetched and read 2026-12-08. It supersedes the earlier four-column and Agent + Decision notices. The owner's 2026-12-09 first-viewport standard also applies to later kit adoption; its draft sections are being merged into that governing spec.

## Goal

Give the shared `ConsoleViews` component one lab-owned, pure data adapter for this lab's existing conversation prompts and server run record. Console is the first UI; **Show details** opens the unchanged Agent + Evidence page on the same conversation and run, without re-running or losing it. No Console UI is built until the shared kit is published.

## Acceptance criteria

1. `npm test -w web -- consoleData.test.js` passes with Mock discovery, allowed call and refusal fixtures produced by the real lab engine. The adapter returns the run's hop objects unchanged, in run order; only reported hops can be revealed.
2. The same test groups every prompt from `suggestionsFor` without changing, duplicating or adding prompt text, separately for Mock and Real. Prompt ids and text stay unchanged for the kit's fill-then-send behavior; preset highlighting and submission are kit wiring.
3. The same test derives token entries through the existing `buildTokenFlow` / vendored decoder. Mock tokens retain `raw`, `header`, `claims`, `signature` and a MOCK label. Real retains safe response claims and any decoded response token the server's redaction permits, never marked MOCK; an explicit empty-token message appears only when its flow has no entries. No token is fabricated. The kit must render these with the shared `TokensView` / `RawToken`, never a lab token viewer.
4. The same test derives the trace with `exchangeOf(run)` and preserves the run id, trace id and run verdict, so Console and Details cannot silently use different records.
5. The same test proves stepping changes only the revealed prefix, never sends a request, handles an empty run and marks a refusal on its recorded deny hop rather than another hop.
6. Real adapter tests run against `startStubGateway`; every upstream is stubbed, Real hops and trace retain only `observed` / `inferred` provenance, and serialized adapter output contains none of the test agent keys. At least one test fails if the run is not actually Real.
7. The full test, build, doctor, pin, secret-scan and agent-standard checks pass; a Docker image boots in Mock without an env file. Existing Agent + Evidence browser behaviour is unchanged in light/dark and desktop/mobile checks.

## Unhappy paths

- No run: empty hops, trace and tokens; zero steps; no fetch or run POST.
- Policy refusal: only the run's recorded refusal is marked; no policy reason is invented.
- Real redaction / no flow entries: an honest empty panel message, no substitute token, no `checked` provenance and no agent key in serialized output; safe response claims and decoded response tokens that remain after redaction are retained.
- Repeated reveal requests: bounded by the number of hops that ran; skipped hops are not revealed by Step.
- Upstream error: preserved as `error`, not relabelled a policy refusal.
- Display text remains inert through the existing shared renderers; this adapter creates no HTML.

## Out of scope

Console JSX/CSS, Console-first routing, Show details switching, one-run conversation wiring, preset submission/highlighting, sessionStorage, separate Request/Response disclosures, pop-outs, resizable/collapsible panels, diagram drawing, shared token rendering and `ConsoleViews` wiring: **BLOCKED: kit, ConsoleViews not published**. Do not hand-build these or build/vend the shared kit in this lab PR. No Privilege object, door, key or policy changes; no live tenant calls; no changes to vendored files; no merge, submodule pin or deploy.

## First-viewport acceptance for later kit adoption (owner, 2026-12-09)

Do not adopt an older kit layout. The merged shared kit must:

1. Use the available width for larger, readable actor boxes instead of shrinking the graph into a blank panel.
2. Keep the section holding the diagram as short as possible.
3. Keep the Agent chat prompt and Send fully visible without scrolling on first load before a run and after Reset.
4. Put the lead sentence immediately under the title, above the four numbered steps.
5. Prove actor geometry and the fully visible prompt/Send in a real browser at 1600×1000 and 375×812, light and dark, before any run and after Reset. A wrapper screenshot alone is not proof.

No such Console exists in this PR, so these geometry checks are not runnable here and must not be claimed as passing. They bind the later reviewed re-vendor of the merged kit, not the pure data adapter or unchanged Agent + Evidence page.

## Protected / must not break

The existing Agent + Evidence conversation and run, one shared walkthrough, Mock offline behaviour, Real redaction and provenance, reset/reload semantics, pins and the current UI.

## Verification plan

Write the adapter tests first and record the missing-module failure, then implement only the tested pure helper. Run all checks locally one at a time because `air-test` exits 3 (Air unreachable). Browser-proof the unchanged Agent + Evidence page; Console screenshots are blocked with the kit. Obtain independent review of the exact committed diff. Keep the PR draft; do not merge, pin or deploy.
