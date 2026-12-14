import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Regression guard for #278: the permissive SDK must not be able to drop the
// AGPL fee-enforcement path by forking the SDK alone. Enforcement modules live
// in packages/market-settlement (AGPL); the SDK imports them from there.
const url = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const read = (p: string) => readFileSync(url(p), "utf8");
const ENFORCEMENT = ["job_card_escrow", "protocol_fee_settlement", "trust_tier_middleware", "bos_yield_splitter"];

describe("MIT SDK / AGPL settlement boundary (#278)", () => {
  it("the SDK package is MIT", () => {
    expect(JSON.parse(read("package.json")).license).toBe("MIT");
  });

  it("the settlement package is AGPL-3.0-or-later with its own LICENSE", () => {
    const pkg = JSON.parse(read("packages/market-settlement/package.json"));
    expect(pkg.name).toBe("@conxian/market-settlement");
    expect(pkg.license).toBe("AGPL-3.0-or-later");
    expect(existsSync(url("packages/market-settlement/LICENSE"))).toBe(true);
  });

  it("fee enforcement/escrow/gating live in the AGPL package, not the MIT SDK", () => {
    for (const m of ENFORCEMENT) {
      expect(existsSync(url(`packages/market-settlement/src/${m}.ts`))).toBe(true);
      expect(existsSync(url(`src/${m}.ts`))).toBe(false);
    }
  });

  it("the MIT SDK imports enforcement from the AGPL package (cannot be stripped by forking the SDK alone)", () => {
    const index = read("src/index.ts");
    for (const m of ENFORCEMENT) {
      expect(index).toContain(`../packages/market-settlement/src/${m}.js`);
    }
  });
});
