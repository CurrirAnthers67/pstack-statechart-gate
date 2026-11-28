import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";

function fixture(t: TestContext) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "statechart-lookup-"));
  const fixedJar = path.join(home, ".local/share/pstack/tla2tools.jar");
  const javaLog = path.join(home, "java-args");
  const miseLog = path.join(home, "mise-called");
  fs.writeFileSync(path.join(home, "java"), '#!/bin/sh\nprintf "%s\\n" "$@" >> "$JAVA_LOG"\nexit 1\n', { mode: 0o755 });
  fs.writeFileSync(path.join(home, "mise"), '#!/bin/sh\nprintf "called\\n" >> "$MISE_LOG"\nexit 1\n', { mode: 0o755 });
  t.after(() => {
    try {
      assert.equal(fs.existsSync(miseLog), false, "mise was called");
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: home,
    PATH: `${home}${path.delimiter}${process.env.PATH}`,
    JAVA_LOG: javaLog,
    MISE_LOG: miseLog,
  };
  delete env.TLA2TOOLS;
  delete env.JAVA;
  delete env.PSTACK_ALLOW_INSTALL;
  const cli = path.join(import.meta.dirname, "../statechart.ts");
  const spec = path.join(import.meta.dirname, "corpus/Counter/Counter.tla");
  return {
    home,
    fixedJar,
    run: () => spawnSync(process.execPath, [cli, spec, "--out", path.join(home, "out")], { encoding: "utf8", env }),
    env,
    javaLog,
    addFixedJar() {
      fs.mkdirSync(path.dirname(fixedJar), { recursive: true });
      fs.writeFileSync(fixedJar, "fake jar");
    },
  };
}

test("TLA2TOOLS takes precedence over the jar under HOME", (t) => {
  const setup = fixture(t);
  setup.addFixedJar();
  const explicitJar = path.join(setup.home, "explicit.jar");
  fs.writeFileSync(explicitJar, "fake jar");
  setup.env.TLA2TOOLS = explicitJar;

  setup.run();

  const args = fs.readFileSync(setup.javaLog, "utf8").split("\n");
  assert.ok(args.includes(explicitJar));
  assert.ok(!args.includes(setup.fixedJar));
});

test("statechart passes the jar under HOME to java when TLA2TOOLS is unset", (t) => {
  const setup = fixture(t);
  setup.addFixedJar();

  setup.run();

  assert.ok(fs.readFileSync(setup.javaLog, "utf8").split("\n").includes(setup.fixedJar));
});

for (const allowInstall of [undefined, "1"]) {
  test(`missing TLC exits with the same one-line error (PSTACK_ALLOW_INSTALL=${allowInstall})`, (t) => {
    const setup = fixture(t);
    if (allowInstall !== undefined) setup.env.PSTACK_ALLOW_INSTALL = allowInstall;

    const result = setup.run();

    assert.equal(result.status, 2);
    assert.equal(
      result.stderr.trimEnd(),
      "Cannot find TLC: set TLA2TOOLS to tla2tools.jar, or put tla2tools.jar 1.7.4 at ~/.local/share/pstack/tla2tools.jar. pstack installs nothing.",
    );
    assert.equal(fs.existsSync(setup.javaLog), false);
  });
}
