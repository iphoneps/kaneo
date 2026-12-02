import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import test from "node:test";

const mobileRequire = createRequire(
  new URL("../../apps/mobile/package.json", import.meta.url),
);
const expoRequire = createRequire(mobileRequire.resolve("expo/package.json"));
const cliRequire = createRequire(expoRequire.resolve("@expo/cli/package.json"));
const globRequire = createRequire(cliRequire.resolve("glob/package.json"));
assert.equal(
  globRequire("minimatch/package.json").version,
  "10.2.6",
  "Update this backport test when the minimatch override changes",
);
const cjs = globRequire("minimatch");
const esm = await import(
  pathToFileURL(globRequire.resolve("minimatch").replace("/commonjs/", "/esm/"))
);
const optimizationLevel = 2;

for (const [
  format,
  { Minimatch, minimatch, escape, unescape, braceExpand },
] of [
  ["cjs", cjs],
  ["esm", esm],
]) {
  // GHSA-g3hv-75wg-m249; upstream fix: isaacs/minimatch 77a0f5c4 (11.0.1).
  test(`minimatch ${format} stops **/.. splits at braceExpandMax`, () => {
    const pattern = Array(30).fill("**/../a/b").join("/");
    const limited = new Minimatch(pattern, {
      optimizationLevel,
      braceExpandMax: 64,
    });
    assert.equal(limited.set.length, 64);
    assert.equal(
      new Minimatch(pattern, { optimizationLevel }).set.length,
      100_000,
    );
  });

  test(`minimatch ${format} still splits and matches below the max`, () => {
    const mm = new Minimatch("**/../a/b/**/../c/d", { optimizationLevel });
    assert.equal(mm.set.length, 4);
    assert.equal(mm.match("../a/b/../c/d"), true);
    assert.equal(mm.match("x/a/b/y/c/d"), true);
  });

  test(`minimatch ${format} skips dedupe for large pattern sets`, () => {
    const small = new Minimatch("{x,*}/{0..9}", { optimizationLevel });
    assert.equal(small.set.length, 10);
    const large = new Minimatch("{x,*}/{0..999}", { optimizationLevel });
    assert.equal(large.set.length, 2000);
    assert.equal(large.match("x/5"), true);
    assert.equal(large.match("y/999"), true);
    assert.equal(large.match(".y/5"), false);
  });

  // GHSA-c859-jr93-m5j4; upstream fix: isaacs/minimatch 784603e (11.0.8).
  // escape() output must only match the literal string that was escaped.
  const posix = {};
  const win = { windowsPathsNoEscape: true };
  const posixBraces = { magicalBraces: true };
  const winBraces = { windowsPathsNoEscape: true, magicalBraces: true };

  test(`minimatch ${format} escape() does not leave a leading ! negation`, () => {
    for (const o of [posix, win, posixBraces, winBraces]) {
      const p = escape("!secret.txt", o);
      assert.equal(minimatch("!secret.txt", p, o), true, p);
      assert.equal(minimatch("passwd", p, o), false, p);
      assert.equal(minimatch("secret.txt", p, o), false, p);
      assert.equal(unescape(p, o), "!secret.txt");
    }
    // with extglobs disabled, the windows encoding fails closed
    const p = escape("!a", win);
    assert.equal(minimatch("b", p, { ...win, noext: true }), false);
    assert.equal(minimatch("a", p, { ...win, noext: true }), false);
  });

  test(`minimatch ${format} escape() does not leave a leading # comment`, () => {
    for (const o of [posix, win, posixBraces, winBraces]) {
      const p = escape("#notes.md", o);
      assert.equal(minimatch("#notes.md", p, o), true, p);
      assert.equal(minimatch("notes.md", p, o), false, p);
      assert.equal(unescape(p, o), "#notes.md");
    }
  });

  test(`minimatch ${format} escaped backslashes survive brace expansion`, () => {
    const p = `${escape("x\\*")}.{js,ts}`;
    assert.equal(minimatch("x\\*.js", p), true);
    assert.equal(minimatch("x\\*.ts", p), true);
    assert.equal(minimatch("x\\anything.js", p), false);
    assert.equal(minimatch("x\\.js", p), false);

    // brace group from the escaped text itself, default options
    const p2 = escape("x\\*{,}");
    assert.equal(minimatch("x\\anything", p2), false);
    assert.equal(minimatch("x\\*", p2), true);

    // literal backslash before an escaped brace
    const p3 = `${escape("\\{", posixBraces)}.{js,ts}`;
    assert.equal(minimatch("\\{.js", p3, posixBraces), true);
    assert.equal(minimatch("{.js", p3, posixBraces), false);

    // odd runs still escape the next character as before
    assert.deepEqual(braceExpand("a\\{b,c}"), ["a{b,c}"]);
    assert.deepEqual(braceExpand("a\\\\{b,c}"), ["a\\\\b", "a\\\\c"]);
    assert.equal(minimatch("a\\b", "a\\\\{b,c}"), true);
    assert.equal(minimatch("ab", "a\\\\{b,c}"), false);
  });

  test(`minimatch ${format} windows escape() keeps braces literal`, () => {
    const p = escape("x{a,b}", winBraces);
    assert.equal(minimatch("x{a,b}", p, winBraces), true);
    assert.equal(minimatch("xa", p, winBraces), false);
    assert.equal(minimatch("xb", p, winBraces), false);
    const p2 = `${p}.{js,ts}`;
    assert.equal(minimatch("x{a,b}.js", p2, winBraces), true);
    assert.equal(minimatch("x{a,b}.ts", p2, winBraces), true);
    assert.equal(minimatch("xa.js", p2, winBraces), false);
  });
}
