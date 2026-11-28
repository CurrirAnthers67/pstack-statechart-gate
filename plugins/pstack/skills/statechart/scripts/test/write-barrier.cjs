// Test-only preload, inherited by the worker through process.execArgv.
const fs = require("node:fs");
const path = require("node:path");

if (path.basename(process.argv[1] || "") === "worker.ts") {
  const target = path.join(process.argv[2], "draft", "chart.mmd");
  const receipt = process.env.STATECHART_WRITE_BARRIER;
  const open = fs.openSync;
  const write = fs.writeSync;
  let chart;
  let held = false;
  fs.openSync = function (file, ...args) {
    const fd = open.call(this, file, ...args);
    if (file === target) chart = fd;
    return fd;
  };
  fs.writeSync = function (fd, buffer, ...args) {
    if (!receipt || fd !== chart || held) return write.call(this, fd, buffer, ...args);
    held = true;
    // Hold inside the first write, with most of its bytes still unwritten.
    // A bounded wait releases even when a broken supervisor never cancels us.
    const written = write.call(this, fd, buffer.subarray(0, 64));
    const pending = `${receipt}.pending`;
    fs.writeFileSync(pending, JSON.stringify({
      pid: process.pid, file: target, size: fs.fstatSync(fd).size,
      remaining: buffer.length - written, heldAt: process.hrtime.bigint().toString(),
      holdMs: 10_000,
    }));
    fs.renameSync(pending, receipt);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10_000);
    fs.writeFileSync(`${receipt}.released`, "");
    return written + write.call(this, fd, buffer.subarray(written));
  };
}
