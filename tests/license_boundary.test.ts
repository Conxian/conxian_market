import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Regression guard for #278.
//
// The earlier version of this test checked where files live, which passed while
// MIT modules still imported AGPL modules — so the published package could not
// lawfully be MIT. This version checks the property that actually matters: the
// transitive import closure. Any file that links the AGPL enforcement path must
// carry the AGPL header, and the MIT root must not be in that closure.
const root = fileURLToPath(new URL("..", import.meta.url));
const read = (p: string) => readFileSync(join(root, p), "utf8");
const AGPL = /SPDX-License-Identifier:\s*AGPL-3\.0-or-later/;

function sources(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(join(root, dir))) {
    const rel = join(dir, name);
    if (statSync(join(root, rel)).isDirectory()) sources(rel, acc);
    else if (rel.endsWith(".ts")) acc.push(rel);
  }
  return acc;
}

const files = [...sources("src"), ...sources("packages/market-settlement/src")];
const isAgpl = (f: string) => AGPL.test(read(f));

const imports = new Map<string, string[]>();
for (const f of files) {
  const targets: string[] = [];
  for (const m of read(f).matchAll(/from\s+"([^"]+)"/g)) {
    if (m[1].startsWith(".")) targets.push(resolve(root, dirname(f), m[1].replace(/\.js$/, ".ts")));
  }
  imports.set(resolve(root, f), targets);
}

const closure = new Set(files.filter(isAgpl).map((f) => resolve(root, f)));
for (let changed = true; changed; ) {
  changed = false;
  for (const [file, targets] of imports) {
    if (closure.has(file)) continue;
    if (targets.some((t) => closure.has(t))) {
      closure.add(file);
      changed = true;
    }
  }
}
const inClosure = (f: string) => closure.has(resolve(root, f));

describe("MIT adoption core / AGPL settlement boundary (#278)", () => {
  it("the manifest declares both licences it actually ships", () => {
    // The tarball contains MIT core files and AGPL settlement files, so a bare
    // "MIT" declaration would be false. The MIT entry point is still the root.
    expect(JSON.parse(read("package.json")).license).toBe("(MIT AND AGPL-3.0-or-later)");
    const pkg = JSON.parse(read("packages/market-settlement/package.json"));
    expect(pkg.name).toBe("@conxian/market-settlement");
    expect(pkg.license).toBe("AGPL-3.0-or-later");
    expect(existsSync(join(root, "packages/market-settlement/LICENSE"))).toBe(true);
  });

  it("every file that links the AGPL path carries the AGPL header", () => {
    const undeclared = [...closure]
      .map((p) => relative(root, p).split("\\").join("/"))
      .filter((p) => !isAgpl(p))
      .sort();
    expect(undeclared).toEqual([]);
  });

  it("the MIT root never links the AGPL path", () => {
    expect(inClosure("src/index.ts")).toBe(false);
    const agplModules = files.filter(isAgpl).map((p) => p.split("\\").join("/"));
    const index = read("src/index.ts");
    for (const m of agplModules) {
      expect(index).not.toContain(m.replace(/\.ts$/, ".js"));
    }
  });

  it("the AGPL surface is the only entry that reaches the moat", () => {
    expect(inClosure("src/settlement_surface.ts")).toBe(true);
    const exportsMap = JSON.parse(read("package.json")).exports ?? {};
    expect(exportsMap["./settlement"]).toBeTruthy();
  });

  it("fee enforcement and escrow live in the AGPL package, not the MIT core", () => {
    for (const m of ["job_card_escrow", "protocol_fee_settlement", "trust_tier_middleware", "bos_yield_splitter"]) {
      expect(existsSync(join(root, `packages/market-settlement/src/${m}.ts`))).toBe(true);
      expect(existsSync(join(root, `src/${m}.ts`))).toBe(false);
    }
  });
});
