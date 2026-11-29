// The vendored agent-run folder (src/agent-run) must stay byte for byte what agent-run.sha256 pins (family rule: re-vendor, never edit). Its logo lives in
// public/branding/ because the Ping mark is served from the page's own origin. To update: copy shared/agent-run from AI-DEMO-Standalone main again, then re-pin.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "agent-run");
const sha = (f) => createHash("sha256").update(fs.readFileSync(f)).digest("hex");

describe("vendored agent-run", () => {
  const text = fs.readFileSync(path.join(dir, "agent-run.sha256"), "utf8");
  const pins = text.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/));

  it("names its source on the first line", () => {
    expect(text.split("\n")[0]).toMatch(/^# vendored byte for byte from curtismu7\/AI-DEMO-Standalone shared\/agent-run/);
  });
  it("every pinned file matches its hash (the logo is checked at public/branding/ping-logo.png)", () => {
    expect(pins.length).toBeGreaterThanOrEqual(17);
    for (const [h, f] of pins) {
      const where = f === "branding/ping-logo.png" ? path.join(here, "..", "public", "branding", "ping-logo.png") : path.join(dir, f);
      expect(sha(where), f).toBe(h);
    }
  });
  it("the folder holds the pinned files and nothing else (a lab's own file never goes in here)", () => {
    const pinned = pins.map(([, f]) => f).filter((f) => !f.includes("/"));
    expect(fs.readdirSync(dir).sort()).toEqual([...pinned, "README.md", "agent-run.sha256"].sort());
  });
});
