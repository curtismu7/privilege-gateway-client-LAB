// Lab-owned shim, not a vendored file. The canonical shared/evidence/StepDetailPanel.jsx now imports "../components/JsonPane.jsx" directly; this
// shim stays for the lab's own panels (TokensPanel, EvidenceTab), which import "../json/JsonPane.jsx". Both paths reach ONE JsonPane module, so the
// Form/JSON choice (module-level state) never splits in two. The vendored copy lives in components/; this re-exports it.
export * from "../components/JsonPane.jsx";
export { default } from "../components/JsonPane.jsx";
