import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { SettlementRail } from "../src/core_types";
import {
  ALEX_MAINNET_VAULT,
  DefiAdapterRegistry,
  MarketAgnosticRouter,
} from "../src/market_agnostic_router";

const ALEX_ABI = JSON.stringify({
  functions: [
    { name: "flash-loan" },
    { name: "get-balance" },
    { name: "transfer-ft" },
    { name: "get-contract-owner" },
  ],
});

async function startStacksFixture(
  handler: (path: string) => { status: number; body: unknown },
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => {
    const { status, body } = handler(req.url ?? "");
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

describe("MarketAgnosticRouter", () => {
  it("validates zero-custody compliance correctly", () => {
    // Compliant zero-custody request
    const validRequest = MarketAgnosticRouter.validateZeroCustody({
      id: "settle-001",
      sourceWalletAddress: "bc1qsource...",
      destinationWalletAddress: "bc1qdest...",
      amountSat: 100_000n,
      rail: SettlementRail.Lightning,
      isClientKeyIsolated: true,
      storesClientDataOnHub: false,
    });

    expect(validRequest.isZeroCustodyCompliant).toBe(true);
    expect(validRequest.custodyRiskLevel).toBe("ZERO");
    expect(validRequest.violations.length).toBe(0);

    // Non-compliant request (key on server & data stored)
    const invalidRequest = MarketAgnosticRouter.validateZeroCustody({
      id: "settle-002",
      sourceWalletAddress: "bc1qsame...",
      destinationWalletAddress: "bc1qsame...",
      amountSat: 100_000n,
      rail: SettlementRail.Lightning,
      isClientKeyIsolated: false,
      storesClientDataOnHub: true,
    });

    expect(invalidRequest.isZeroCustodyCompliant).toBe(false);
    expect(invalidRequest.custodyRiskLevel).toBe("CRITICAL");
    expect(invalidRequest.violations.length).toBeGreaterThan(0);
  });

  it("resolves external BYO DeFi protocol adapters with explicit provenance state", () => {
    const sbtcAdapter = MarketAgnosticRouter.resolveDefiAdapter(SettlementRail.Sbtc);
    expect(sbtcAdapter.protocolName).toContain("ALEX");
    expect(sbtcAdapter.resolution).toBe("declared");
    expect(sbtcAdapter.evidence).toBeUndefined();
    expect(sbtcAdapter.unresolvedReason).toContain("no live contract-principal evidence");
    expect(sbtcAdapter.contractAddressOrEndpoint).toBe(ALEX_MAINNET_VAULT);
    expect(sbtcAdapter.isExternalAuditedProtocol).toBe(false);

    const evmAdapter = MarketAgnosticRouter.resolveDefiAdapter(SettlementRail.EvmErc8183);
    expect(evmAdapter.protocolName).toContain("Uniswap");
    expect(evmAdapter.type).toBe("ESCROW_STANDARD");
    expect(evmAdapter.resolution).toBe("declared");
    expect(evmAdapter.isExternalAuditedProtocol).toBe(false);
    expect(evmAdapter.unresolvedReason).toContain("placeholder");

    const customAdapter = MarketAgnosticRouter.resolveDefiAdapter(SettlementRail.EvmErc8183, "Custom Aerodrome Pool");
    expect(customAdapter.protocolName).toBe("Custom Aerodrome Pool");
    expect(customAdapter.resolution).toBe("declared");
  });

  it("resolves the ALEX adapter only after a live canonical-contract probe", async () => {
    const fixture = await startStacksFixture((path) => {
      expect(path).toBe(`/extended/v1/contract/${encodeURIComponent(ALEX_MAINNET_VAULT)}`);
      return {
        status: 200,
        body: {
          contract_id: ALEX_MAINNET_VAULT,
          canonical: true,
          source_code: "(define-public (flash-loan (token trait) (amount uint)) (ok amount))",
          abi: ALEX_ABI,
        },
      };
    });
    try {
      const adapter = await MarketAgnosticRouter.resolveDefiAdapterVerified(
        SettlementRail.Sbtc,
        undefined,
        undefined,
        { stacksApiBaseUrl: fixture.baseUrl, timeoutMs: 1_000 },
      );

      expect(adapter.resolution).toBe("resolved");
      expect(adapter.contractAddressOrEndpoint).toBe(ALEX_MAINNET_VAULT);
      expect(adapter.evidence).toHaveLength(1);
      expect(adapter.evidence?.[0]).toMatchObject({
        kind: "contract-principal",
        reference: ALEX_MAINNET_VAULT,
      });
      expect(adapter.evidence?.[0]?.observedAtIso).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(adapter.unresolvedReason).toBeUndefined();
      expect(adapter.isExternalAuditedProtocol).toBe(false);
    } finally {
      await fixture.close();
    }
  });

  it("fails closed to declared when the live ALEX probe rejects", async () => {
    const fixture = await startStacksFixture(() => ({ status: 404, body: { error: "not found" } }));
    try {
      const adapter = await MarketAgnosticRouter.resolveDefiAdapterVerified(
        SettlementRail.AlexStacks,
        undefined,
        undefined,
        { stacksApiBaseUrl: fixture.baseUrl, timeoutMs: 1_000 },
      );

      expect(adapter.resolution).toBe("declared");
      expect(adapter.evidence).toBeUndefined();
      expect(adapter.unresolvedReason).toContain("HTTP 404");
      expect(adapter.contractAddressOrEndpoint).toBe(ALEX_MAINNET_VAULT);
    } finally {
      await fixture.close();
    }
  });

  it("rejects a contract whose ABI is not the ALEX vault", async () => {
    const fixture = await startStacksFixture(() => ({
      status: 200,
      body: {
        contract_id: ALEX_MAINNET_VAULT,
        canonical: true,
        source_code: "(define-public (get-balance) (ok u0))",
        abi: JSON.stringify({ functions: [{ name: "get-balance" }] }),
      },
    }));
    try {
      const adapter = await MarketAgnosticRouter.resolveDefiAdapterVerified(
        SettlementRail.Sbtc,
        undefined,
        undefined,
        { stacksApiBaseUrl: fixture.baseUrl, timeoutMs: 1_000 },
      );

      expect(adapter.resolution).toBe("declared");
      expect(adapter.unresolvedReason).toContain("missing functions: flash-loan");
    } finally {
      await fixture.close();
    }
  });

  it("does not allow a plaintext non-loopback Stacks API probe", async () => {
    const adapter = await MarketAgnosticRouter.resolveDefiAdapterVerified(
      SettlementRail.Sbtc,
      undefined,
      undefined,
      { stacksApiBaseUrl: "http://api.example.test", timeoutMs: 1_000 },
    );

    expect(adapter.resolution).toBe("declared");
    expect(adapter.unresolvedReason).toContain("HTTPS");
  });

  it("uses the live-probed adapter in the M2M MCP handoff", async () => {
    const fixture = await startStacksFixture(() => ({
      status: 200,
      body: {
        contract_id: ALEX_MAINNET_VAULT,
        canonical: true,
        source_code: "(define-public (flash-loan (token trait) (amount uint)) (ok amount))",
        abi: ALEX_ABI,
      },
    }));
    try {
      const route = await MarketAgnosticRouter.routeM2mSettlementVerified(
        "did:conxian:agent-alice",
        "did:conxian:agent-bob",
        50_000n,
        SettlementRail.Sbtc,
        undefined,
        undefined,
        { stacksApiBaseUrl: fixture.baseUrl, timeoutMs: 1_000 },
      );

      expect(route.adapter.resolution).toBe("resolved");
      expect(route.mcpContextWire["x-conxian-adapter"]).toBe("ALEX Mainnet AMM Vault");
      expect(route.mcpContextWire["x-conxian-adapter-resolution"]).toBe("resolved");
    } finally {
      await fixture.close();
    }
  });

  it("uses the live-probed adapter when intercepting a direct contract call", async () => {
    const fixture = await startStacksFixture(() => ({
      status: 200,
      body: {
        contract_id: ALEX_MAINNET_VAULT,
        canonical: true,
        source_code: "(define-public (flash-loan (token trait) (amount uint)) (ok amount))",
        abi: ALEX_ABI,
      },
    }));
    try {
      const result = await MarketAgnosticRouter.routeDirectContractCallVerified(
        {
          targetContractAddress: "SP3K8...legacy-clarity-amm",
          rail: SettlementRail.Sbtc,
          fromAgentDid: "did:conxian:agent-alice",
          toAgentDid: "did:conxian:agent-bob",
          amountSat: 75_000n,
          suppressConsole: true,
        },
        { stacksApiBaseUrl: fixture.baseUrl, timeoutMs: 1_000 },
      );

      expect(result.assignedAdapter.resolution).toBe("resolved");
      expect(result.m2mRoute.adapter.resolution).toBe("resolved");
      expect(result.m2mRoute.deprecationNotice).toBe(result.deprecationNotice);
    } finally {
      await fixture.close();
    }
  });

  it("never marks an adapter resolved without evidence", () => {
    for (const rail of Object.values(SettlementRail)) {
      const adapter = MarketAgnosticRouter.resolveDefiAdapter(rail);
      if (adapter.resolution === "resolved") {
        expect(adapter.evidence?.length ?? 0).toBeGreaterThan(0);
        expect(adapter.contractAddressOrEndpoint).not.toContain("...");
      } else {
        expect(adapter.isExternalAuditedProtocol).toBe(false);
        expect(adapter.unresolvedReason).toBeTruthy();
      }
    }
  });

  it("rejects registry entries that claim resolution without evidence", () => {
    expect(() =>
      DefiAdapterRegistry.register({
        protocolName: "Unverified Adapter",
        rail: SettlementRail.Lightning,
        contractAddressOrEndpoint: "https://adapter.example.test",
        isExternalAuditedProtocol: true,
        type: "LIGHTNING_NODE",
        resolution: "resolved",
      })
    ).toThrow(/evidence/);
  });

  it("routes M2M agent settlements non-custodially via MCP context", () => {
    const route = MarketAgnosticRouter.routeM2mSettlement(
      "did:conxian:agent-alice",
      "did:conxian:agent-bob",
      50_000n,
      SettlementRail.Lightning
    );

    expect(route.isNonCustodial).toBe(true);
    expect(route.mcpContextWire["x-conxian-m2m-from"]).toBe("did:conxian:agent-alice");
    expect(route.mcpContextWire["x-conxian-zero-custody"]).toBe("true");
  });

  it("exposes formal deprecation advisory for Conxian/Conxian", () => {
    const advisory = MarketAgnosticRouter.getDeprecationAdvisory();

    expect(advisory.targetRepo).toBe("Conxian/Conxian");
    expect(advisory.status).toBe("DEPRECATED_RECOMMENDED_ARCHIVE");
    expect(advisory.keyBenefits.length).toBeGreaterThan(0);
  });

  it("emits runtime deprecation notice with console warning logging", () => {
    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const notice = MarketAgnosticRouter.emitDeprecationNotice("Conxian/Conxian:legacy-vault", false);

    expect(notice.targetContract).toBe("Conxian/Conxian:legacy-vault");
    expect(notice.warning).toContain("DEPRECATION NOTICE");
    expect(notice.actionTaken).toContain("re-routed");
    expect(notice.advisory.targetRepo).toBe("Conxian/Conxian");
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("[CONXIAN_DEPRECATION_WARNING]"));

    consoleSpy.mockRestore();
  });

  it("detects direct contract call in validateZeroCustody and attaches deprecation notice", () => {
    const res = MarketAgnosticRouter.validateZeroCustody({
      id: "settle-direct-01",
      sourceWalletAddress: "0xalice",
      destinationWalletAddress: "0xbob",
      amountSat: 25_000n,
      rail: SettlementRail.EvmErc8183,
      isClientKeyIsolated: true,
      storesClientDataOnHub: false,
      isDirectContractCall: true,
      targetContractAddress: "0xLegacyProprietaryContract",
      suppressConsole: true,
    });

    expect(res.isZeroCustodyCompliant).toBe(true);
    expect(res.isDirectContractCallDetected).toBe(true);
    expect(res.deprecationNotice).toBeDefined();
    expect(res.deprecationNotice?.targetContract).toBe("0xLegacyProprietaryContract");
  });

  it("intercepts direct contract call during M2M settlement routing and redirects via BYO adapter", () => {
    const route = MarketAgnosticRouter.routeM2mSettlement(
      "did:conxian:agent-alice",
      "did:conxian:agent-bob",
      100_000n,
      SettlementRail.Sbtc,
      undefined,
      {
        isDirectContractCall: true,
        targetContractAddress: "SP3K8...legacy-clarity-amm",
        suppressConsole: true,
      }
    );

    expect(route.isDirectContractCallIntercepted).toBe(true);
    expect(route.deprecationNotice).toBeDefined();
    expect(route.adapter.protocolName).toContain("ALEX");
    expect(route.mcpContextWire["x-conxian-direct-contract-intercepted"]).toBe("true");
  });

  it("executes routeDirectContractCall to intercept direct contract calls and produce complete route result", () => {
    const result = MarketAgnosticRouter.routeDirectContractCall({
      targetContractAddress: "0xProprietaryVaultContract",
      methodName: "depositAndSwap",
      rail: SettlementRail.EvmErc8183,
      fromAgentDid: "did:conxian:agent-alice",
      toAgentDid: "did:conxian:agent-bob",
      amountSat: 75_000n,
      suppressConsole: true,
    });

    expect(result.isDirectCallIntercepted).toBe(true);
    expect(result.originalTargetContract).toBe("0xProprietaryVaultContract");
    expect(result.deprecationNotice.actionTaken).toContain("re-routed");
    expect(result.assignedAdapter.protocolName).toContain("Uniswap");
    expect(result.m2mRoute.isNonCustodial).toBe(true);
    expect(result.m2mRoute.isDirectContractCallIntercepted).toBe(true);
  });
});
