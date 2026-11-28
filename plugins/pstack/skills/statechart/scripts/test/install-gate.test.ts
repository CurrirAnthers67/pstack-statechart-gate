import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

for (const allow of ["", "0", "1"]) {
  test(`TLC installation requires exact opt-in (${JSON.stringify(allow)})`, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "statechart-gate-"));
    try {
      const log = path.join(dir, "calls");
      fs.writeFileSync(path.join(dir, "mise"), '#!/bin/sh\nprintf "%s\\n" "$1" >> "$STATECHART_GATE_LOG"\nexit 1\n', { mode: 0o755 });
      const spec = path.join(import.meta.dirname, "corpus/Counter/Counter.tla");
      const r = spawnSync(process.execPath, [path.join(import.meta.dirname, "../statechart.ts"), spec, "--out", path.join(dir, "out")], {
        encoding: "utf8",
        env: { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`, TLA2TOOLS: "", JAVA: "", PSTACK_ALLOW_INSTALL: allow, STATECHART_GATE_LOG: log },
      });
      assert.equal(r.status, 2);
      const calls = fs.readFileSync(log, "utf8").trim().split("\n");
      assert.equal(calls.includes("install"), allow === "1");
      if (allow !== "1") assert.match(r.stderr, /PSTACK_ALLOW_INSTALL=1/);
      assert.equal(fs.existsSync(path.join(dir, "out")), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}
