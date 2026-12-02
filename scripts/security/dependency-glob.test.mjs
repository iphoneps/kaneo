import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";

const mobileRequire = createRequire(
  new URL("../../apps/mobile/package.json", import.meta.url),
);
const expoRequire = createRequire(mobileRequire.resolve("expo/package.json"));
const cliRequire = createRequire(expoRequire.resolve("@expo/cli/package.json"));
assert.equal(
  cliRequire("glob/package.json").version,
  "13.0.7",
  "Update this backport test when Expo changes its glob dependency",
);
const { glob, globSync, Ignore } = cliRequire("glob");
const cwd = new URL("../..", import.meta.url).pathname;

function countingFs() {
  const fsOverride = {
    ...fs,
    reads: 0,
    readdir: (...args) => (fsOverride.reads++, fs.readdir(...args)),
    readdirSync: (...args) => (fsOverride.reads++, fs.readdirSync(...args)),
    promises: {
      ...fs.promises,
      readdir: (...args) => (fsOverride.reads++, fs.promises.readdir(...args)),
    },
  };
  return fsOverride;
}

// GHSA-3g3m-2fjr-6pw4 (fixed in glob 13.0.7): an aborted walk must stop
// reading directories.
test("Expo's glob stops walking once its signal is aborted", async () => {
  const fsOverride = countingFs();
  await assert.rejects(
    glob("**/*", { cwd, fs: fsOverride, signal: AbortSignal.abort() }),
  );
  await delay(50);
  assert.equal(fsOverride.reads, 0);
});

test("Expo's glob still matches files without a signal", async () => {
  const files = await glob("apps/mobile/*.json", { cwd });
  assert.ok(files.includes("apps/mobile/package.json"));
});

// GHSA-qxr8-q827-836c; upstream fix: isaacs/node-glob 17cb207 (14.0.6).
// Ignore patterns get the same braceExpandMax default (10,000) as patterns.
test("Expo's glob limits brace expansion in ignore patterns", () => {
  // 5^6 = 15,625 expansions
  const ignore = new Ignore(["{a,b,c,d,e}".repeat(6)], { platform: "linux" });
  assert.equal(ignore.relative.length, 10_000);
});

test("Expo's glob limits **/.. splits in ignore patterns", () => {
  // 14 '**/..' groups -> 2^14 = 16,384 patterns
  const payload = Array.from({ length: 14 }, (_, i) => `**/../x${i}/y${i}`);
  const ignore = new Ignore([payload.join("/")], { platform: "linux" });
  assert.equal(ignore.relative.length, 10_000);
});

test("Expo's glob honors braceExpandMax for ignore patterns", () => {
  const ignore = new Ignore(["{a,b,c,d,e}".repeat(3)], {
    platform: "linux",
    braceExpandMax: 10,
  });
  assert.equal(ignore.relative.length, 10);
});

test("Expo's glob still applies brace ignore patterns", () => {
  const files = globSync("apps/mobile/*.json", {
    cwd,
    ignore: ["apps/mobile/{package,app}.json"],
  });
  assert.ok(files.length > 0);
  assert.ok(!files.includes("apps/mobile/package.json"));
});
