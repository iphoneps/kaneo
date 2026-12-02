import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
const sdk = createRequire(
  require.resolve("browserstack-node-sdk/package.json"),
);
const archiver = createRequire(sdk.resolve("archiver/package.json"));
const utils = createRequire(archiver.resolve("archiver-utils/package.json"));
const glob = createRequire(utils.resolve("glob/package.json"));
assert.equal(
  glob("minimatch/package.json").version,
  "9.0.9",
  "Update this backport test when glob changes its minimatch dependency",
);
const cjs = glob("minimatch");
const esm = await import(
  pathToFileURL(glob.resolve("minimatch").replace("/commonjs/", "/esm/"))
);
const optimizationLevel = 2;

// GHSA-g3hv-75wg-m249; minimatch 9 has no braceExpandMax option, so the
// backport uses the 11.0.1 default limit of 100,000 patterns.
for (const [
  format,
  { Minimatch, minimatch, escape, unescape, braceExpand },
] of [
  ["cjs", cjs],
  ["esm", esm],
]) {
  test(`minimatch ${format} caps **/.. splits`, () => {
    const pattern = Array(30).fill("**/../a/b").join("/");
    const mm = new Minimatch(pattern, { optimizationLevel });
    assert.equal(mm.set.length, 100_000);
  });

  test(`minimatch ${format} still splits and matches below the cap`, () => {
    const mm = new Minimatch("**/../a/b/**/../c/d", { optimizationLevel });
    assert.equal(mm.set.length, 4);
    assert.equal(mm.match("../a/b/../c/d"), true);
    assert.equal(mm.match("x/a/b/y/c/d"), true);
  });

  test(`minimatch ${format} skips dedupe for large pattern sets`, () => {
    const large = new Minimatch("{x,*}/{0..999}", { optimizationLevel });
    assert.equal(large.set.length, 2000);
    assert.equal(large.match("y/999"), true);
    assert.equal(large.match(".y/5"), false);
  });

  // GHSA-c859-jr93-m5j4; upstream fix: isaacs/minimatch 784603e (11.0.8).
  // minimatch 9 escape() has no magicalBraces option, so only the leading
  // !/# and escaped-backslash parts apply.
  const win = { windowsPathsNoEscape: true };

  test(`minimatch ${format} escape() does not leave a leading ! negation`, () => {
    for (const o of [{}, win]) {
      const p = escape("!secret.txt", o);
      assert.equal(minimatch("!secret.txt", p, o), true, p);
      assert.equal(minimatch("passwd", p, o), false, p);
      assert.equal(minimatch("secret.txt", p, o), false, p);
      assert.equal(unescape(p, o), "!secret.txt");
    }
    const p = escape("!a", win);
    assert.equal(minimatch("b", p, { ...win, noext: true }), false);
    assert.equal(minimatch("a", p, { ...win, noext: true }), false);
  });

  test(`minimatch ${format} escape() does not leave a leading # comment`, () => {
    for (const o of [{}, win]) {
      const p = escape("#notes.md", o);
      assert.equal(minimatch("#notes.md", p, o), true, p);
      assert.equal(minimatch("notes.md", p, o), false, p);
      assert.equal(unescape(p, o), "#notes.md");
    }
  });

  test(`minimatch ${format} escaped backslashes survive brace expansion`, () => {
    const p = `${escape("x\\*")}.{js,ts}`;
    assert.equal(minimatch("x\\*.js", p), true);
    assert.equal(minimatch("x\\anything.js", p), false);
    const p2 = escape("x\\*{,}");
    assert.equal(minimatch("x\\anything", p2), false);
    assert.equal(minimatch("x\\*", p2), true);
    assert.deepEqual(braceExpand("a\\{b,c}"), ["a{b,c}"]);
    assert.deepEqual(braceExpand("a\\\\{b,c}"), ["a\\\\b", "a\\\\c"]);
    assert.equal(minimatch("a\\b", "a\\\\{b,c}"), true);
    assert.equal(minimatch("ab", "a\\\\{b,c}"), false);
  });
}
