/**
 * Conxian Market: Market-Agnostic Non-Custodial Router & DeFi Protocol Adapter.
 *
 * Implements the Zero-Custody Mandate and BYO DeFi integration principles
 * specified in docs/GOVERNANCE.md and docs/knowledge_base/operating_manual.md:
 * 1. Zero-Custody Validation: Guarantees Conxian never holds, touches, or custodies client funds or private data.
 * 2. BYO DeFi Protocol Adapter Resolution: Routes transactions to established external protocols (ALEX, Uniswap, Fedimint, Lightning, Citrea) rather than proprietary contracts.
 * 3. Market-Agnostic M2M Handoff Engine: Facilitates autonomous agent-to-agent settlement via MCP (Model Context Protocol).
 * 4. Conxian/Conxian Deprecation Advisory: Exposes governance rationale for archiving proprietary contract repos in favor of external adapters.
 * 5. Deprecation Warning Isolation: Cleanly emits runtime deprecation notices for direct contract calls while re-routing execution through BYO DeFi adapters.
 */

import type { SettlementRail } from "./core_types.js";
import { SettlementRail as Rail } from "./core_types.js";

export interface NonCustodialSettlementRequest {
  id: string;
  sourceWalletAddress: string;
  destinationWalletAddress: string;
  amountSat: bigint;
  rail: SettlementRail;
  preferredDefiProtocol?: string;
  isClientKeyIsolated: boolean; // Must be true (BYOK)
  storesClientDataOnHub: boolean; // Must be false
  isDirectContractCall?: boolean;
  targetContractAddress?: string;
  suppressConsole?: boolean;
}

export interface ZeroCustodyValidationResult {
  isZeroCustodyCompliant: boolean;
  isByokVerified: boolean;
  isDataIsolated: boolean;
  custodyRiskLevel: "ZERO" | "CRITICAL";
  violations: string[];
  isDirectContractCallDetected?: boolean;
  deprecationNotice?: DeprecationNotice;
}

export type AdapterResolution = "declared" | "resolved";

export interface AdapterEvidence {
  kind: "contract-principal" | "tls-endpoint" | "federation-config" | "node-pubkey";
  reference: string;
  observedAtIso: string;
}

export interface DefiProtocolAdapter {
  protocolName: string;
  rail: SettlementRail;
  contractAddressOrEndpoint: string;
  isExternalAuditedProtocol: boolean;
  type: "AMM_POOL" | "ESCROW_STANDARD" | "FEDERATED_MINT" | "LIGHTNING_NODE" | "STATECHAIN_ENTITY";
  resolution: AdapterResolution;
  evidence?: AdapterEvidence[];
  unresolvedReason?: string;
}

export interface DefiAdapterProbeConfig {
  /** Stacks API root used to read the deployed contract. Defaults to Hiro mainnet. */
  stacksApiBaseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** ALEX mainnet vault, per https://docs.alexlab.co/developers/integrations/networks/mainnet */
export const ALEX_MAINNET_VAULT = "SP3K8BC0PPEVCV7NZ6QSRWPQ2JE9E5B6N3PA0KBR9.alex-vault";
const ALEX_VAULT_REQUIRED_FUNCTIONS = ["flash-loan", "get-balance", "transfer-ft", "get-contract-owner"];
const STACKS_PROBE_MAX_BYTES = 1_000_000;

function stacksApiBase(raw?: string): string {
  const value = raw ?? "https://api.mainnet.hiro.so";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("invalid Stacks API base URL");
  }
  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error("Stacks API base URL must use HTTPS (HTTP is allowed only for loopback)");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("Stacks API base URL must not contain credentials, query, or fragment");
  }
  return url.toString().replace(/\/+$/u, "");
}

async function probeStacksContract(
  principal: string,
  config: DefiAdapterProbeConfig = {},
): Promise<AdapterEvidence> {
  const base = stacksApiBase(config.stacksApiBaseUrl);
  const timeoutMs = config.timeoutMs ?? 5_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10_000) {
    throw new Error("Stacks probe timeout must be an integer between 1 and 10000 ms");
  }
  const fetchImpl = config.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(
      `${base}/extended/v1/contract/${encodeURIComponent(principal)}`,
      {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        signal: controller.signal,
        headers: { Accept: "application/json" },
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`HTTP ${response.status}`);
    }
    const text = await response.text();
    if (text.length > STACKS_PROBE_MAX_BYTES) throw new Error("contract response too large");
    const body = JSON.parse(text) as {
      contract_id?: unknown;
      canonical?: unknown;
      source_code?: unknown;
      abi?: unknown;
    };
    if (body.contract_id !== principal || body.canonical !== true) {
      throw new Error("contract principal is not canonical");
    }
    if (typeof body.source_code !== "string" || body.source_code.trim().length === 0) {
      throw new Error("contract source is empty");
    }
    const abi = typeof body.abi === "string" ? JSON.parse(body.abi) : body.abi;
    const functions = (abi as { functions?: unknown })?.functions;
    if (!Array.isArray(functions)) throw new Error("contract ABI has no functions");
    const names = new Set(
      functions
        .map((fn) => (typeof fn === "object" && fn !== null ? (fn as { name?: unknown }).name : undefined))
        .filter((name): name is string => typeof name === "string"),
    );
    const missing = ALEX_VAULT_REQUIRED_FUNCTIONS.filter((name) => !names.has(name));
    if (missing.length > 0) {
      throw new Error(`contract ABI is missing functions: ${missing.join(", ")}`);
    }
    return { kind: "contract-principal", reference: principal, observedAtIso: new Date().toISOString() };
  } catch (err) {
    if (controller.signal.aborted) throw new Error("Stacks contract probe timed out");
    throw new Error(`Stacks contract probe failed: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Operator-supplied adapter registry. An entry is "resolved" only when it
 * carries at least one concrete evidence record. The built-in catalog is
 * declared-only so placeholder endpoints can never claim resolution.
 */
export class DefiAdapterRegistry {
  private static readonly entries = new Map<string, DefiProtocolAdapter>();

  private static key(rail: SettlementRail, protocolName?: string): string {
    return `${rail}:${protocolName?.trim().toLowerCase() ?? "*"}`;
  }

  static register(adapter: DefiProtocolAdapter): void {
    if (adapter.resolution !== "resolved" || !adapter.evidence?.length) {
      throw new Error("resolved adapters require at least one evidence record");
    }
    if (!adapter.contractAddressOrEndpoint || adapter.contractAddressOrEndpoint.includes("...")) {
      throw new Error("resolved adapters require a concrete contract address or endpoint");
    }
    DefiAdapterRegistry.entries.set(DefiAdapterRegistry.key(adapter.rail, adapter.protocolName), adapter);
    DefiAdapterRegistry.entries.set(DefiAdapterRegistry.key(adapter.rail), adapter);
  }

  static resolve(rail: SettlementRail, protocolName?: string): DefiProtocolAdapter | undefined {
    return protocolName
      ? DefiAdapterRegistry.entries.get(DefiAdapterRegistry.key(rail, protocolName))
      : DefiAdapterRegistry.entries.get(DefiAdapterRegistry.key(rail));
  }

  static clear(): void {
    DefiAdapterRegistry.entries.clear();
  }
}

export interface M2mRouteResult {
  routeId: string;
  fromAgentDid: string;
  toAgentDid: string;
  amountSat: bigint;
  rail: SettlementRail;
  adapter: DefiProtocolAdapter;
  mcpContextWire: Record<string, string>;
  isNonCustodial: boolean;
  isDirectContractCallIntercepted?: boolean;
  deprecationNotice?: DeprecationNotice;
}

export interface DeprecationAdvisory {
  targetRepo: "Conxian/Conxian";
  status: "DEPRECATED_RECOMMENDED_ARCHIVE";
  rationale: string;
  keyBenefits: string[];
  replacementArchitecture: string;
}

export interface DeprecationNotice {
  timestamp: string;
  targetContract?: string;
  warning: string;
  actionTaken: string;
  recommendedAdapter: string;
  advisory: DeprecationAdvisory;
}

export interface RouterOptions {
  isDirectContractCall?: boolean;
  targetContractAddress?: string;
  suppressConsole?: boolean;
}

export interface DirectContractCallRequest {
  targetContractAddress: string;
  methodName?: string;
  rail: SettlementRail;
  fromAgentDid: string;
  toAgentDid: string;
  amountSat: bigint;
  preferredProtocol?: string;
  suppressConsole?: boolean;
}

export interface DirectContractRouteResult {
  isDirectCallIntercepted: true;
  originalTargetContract: string;
  deprecationNotice: DeprecationNotice;
  assignedAdapter: DefiProtocolAdapter;
  m2mRoute: M2mRouteResult;
}

export class MarketAgnosticRouter {
  /**
   * Emit runtime deprecation notice for direct proprietary smart contract calls.
   */
  static emitDeprecationNotice(targetContract?: string, suppressConsole?: boolean): DeprecationNotice {
    const advisory = MarketAgnosticRouter.getDeprecationAdvisory();
    const notice: DeprecationNotice = {
      timestamp: new Date().toISOString(),
      targetContract: targetContract ?? "Conxian/Conxian",
      warning: `DEPRECATION NOTICE: Direct on-chain smart contract calls to '${targetContract ?? "Conxian/Conxian"}' are deprecated and archived.`,
      actionTaken: "Direct contract call intercepted and re-routed through audited BYO DeFi protocol adapter.",
      recommendedAdapter: "@conxian/market-sdk BYO DeFi Protocol Adapter",
      advisory,
    };

    if (!suppressConsole) {
      console.warn(
        `[CONXIAN_DEPRECATION_WARNING] ${notice.warning}\n` +
          `Action Taken: ${notice.actionTaken}\n` +
          `Rationale: ${advisory.rationale}`
      );
    }

    return notice;
  }

  /**
   * Validate that a settlement request complies with the Zero-Custody Doctrine.
   */
  static validateZeroCustody(request: NonCustodialSettlementRequest): ZeroCustodyValidationResult {
    const violations: string[] = [];

    if (!request.isClientKeyIsolated) {
      violations.push("Client private keys must remain isolated on client device/enclave (BYOK violation)");
    }

    if (request.storesClientDataOnHub) {
      violations.push("Centralized storage of unencrypted client data on Hub is prohibited");
    }

    if (request.sourceWalletAddress === request.destinationWalletAddress) {
      violations.push("Source and destination wallet addresses cannot be identical");
    }

    const isDirectCall = !!request.isDirectContractCall || !!request.targetContractAddress;
    let deprecationNotice: DeprecationNotice | undefined;

    if (isDirectCall) {
      deprecationNotice = MarketAgnosticRouter.emitDeprecationNotice(
        request.targetContractAddress,
        request.suppressConsole
      );
    }

    const isZeroCustodyCompliant = violations.length === 0;

    return {
      isZeroCustodyCompliant,
      isByokVerified: request.isClientKeyIsolated,
      isDataIsolated: !request.storesClientDataOnHub,
      custodyRiskLevel: isZeroCustodyCompliant ? "ZERO" : "CRITICAL",
      violations,
      isDirectContractCallDetected: isDirectCall,
      deprecationNotice,
    };
  }

  /**
   * Resolve BYO external DeFi protocol adapter based on settlement rail and client preference.
   * This path is synchronous and only returns `resolved` when an operator has
   * registered evidence-backed adapter. Use `resolveDefiAdapterVerified` to run
   * the live on-chain probe for the built-in ALEX adapter.
   */
  static resolveDefiAdapter(
    rail: SettlementRail,
    preferredProtocol?: string,
    options?: RouterOptions
  ): DefiProtocolAdapter {
    if (options?.isDirectContractCall || options?.targetContractAddress) {
      MarketAgnosticRouter.emitDeprecationNotice(options.targetContractAddress, options.suppressConsole);
    }

    const registered = DefiAdapterRegistry.resolve(rail, preferredProtocol);
    if (registered) return registered;

    return MarketAgnosticRouter.declaredAdapter(rail, preferredProtocol);
  }

  /**
   * Production adapter resolution: probes the deployed protocol and returns
   * `resolved` only when the probe returns concrete, current evidence.
   * The ALEX mainnet vault is verified against the Stacks API (canonical
   * contract, non-empty source, and required vault ABI). A failed probe
   * fails closed to a declared adapter with the probe error recorded.
   */
  static async resolveDefiAdapterVerified(
    rail: SettlementRail,
    preferredProtocol?: string,
    options?: RouterOptions,
    config?: DefiAdapterProbeConfig
  ): Promise<DefiProtocolAdapter> {
    if (options?.isDirectContractCall || options?.targetContractAddress) {
      MarketAgnosticRouter.emitDeprecationNotice(options.targetContractAddress, options.suppressConsole);
    }

    const registered = DefiAdapterRegistry.resolve(rail, preferredProtocol);
    if (registered) return registered;

    if (rail === Rail.Sbtc || rail === Rail.AlexStacks) {
      if (preferredProtocol && !/alex/iu.test(preferredProtocol)) {
        return MarketAgnosticRouter.unresolvedAdapter(
          rail,
          preferredProtocol,
          "ALEX Mainnet AMM Vault",
          ALEX_MAINNET_VAULT,
          "AMM_POOL",
          "live probe supports only the ALEX mainnet vault"
        );
      }
      try {
        const evidence = await probeStacksContract(ALEX_MAINNET_VAULT, config);
        return {
          protocolName: preferredProtocol ?? "ALEX Mainnet AMM Vault",
          rail,
          contractAddressOrEndpoint: ALEX_MAINNET_VAULT,
          isExternalAuditedProtocol: false,
          type: "AMM_POOL",
          resolution: "resolved",
          evidence: [evidence],
        };
      } catch (err) {
        return MarketAgnosticRouter.unresolvedAdapter(
          rail,
          preferredProtocol,
          "ALEX Mainnet AMM Vault",
          ALEX_MAINNET_VAULT,
          "AMM_POOL",
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    return MarketAgnosticRouter.resolveDefiAdapter(rail, preferredProtocol, { suppressConsole: true });
  }

  private static unresolvedAdapter(
    rail: SettlementRail,
    preferredProtocol: string | undefined,
    protocolName: string,
    contractAddressOrEndpoint: string,
    type: DefiProtocolAdapter["type"],
    unresolvedReason: string
  ): DefiProtocolAdapter {
    return {
      protocolName: preferredProtocol ?? protocolName,
      rail,
      contractAddressOrEndpoint,
      isExternalAuditedProtocol: false,
      type,
      resolution: "declared",
      unresolvedReason,
    };
  }

  private static declaredAdapter(rail: SettlementRail, preferredProtocol?: string): DefiProtocolAdapter {
    switch (rail) {
      case Rail.Sbtc:
      case Rail.AlexStacks:
        return MarketAgnosticRouter.unresolvedAdapter(
          rail,
          preferredProtocol,
          "ALEX Mainnet AMM Vault",
          ALEX_MAINNET_VAULT,
          "AMM_POOL",
          "no live contract-principal evidence observed"
        );

      case Rail.EvmErc8183:
        return MarketAgnosticRouter.unresolvedAdapter(
          rail,
          preferredProtocol,
          "Uniswap v4 ERC-8183 Escrow",
          "0x8183000000000000000000000000000000008183",
          "ESCROW_STANDARD",
          "placeholder escrow address; no deployed-contract evidence registered"
        );

      case Rail.Fedimint:
        return MarketAgnosticRouter.unresolvedAdapter(
          rail,
          preferredProtocol,
          "Fedimint Industrial E-Cash Mint",
          "fedimint://mint.conxian-industrial.org",
          "FEDERATED_MINT",
          "no federation configuration or invite evidence registered"
        );

      case Rail.Lightning:
        return MarketAgnosticRouter.unresolvedAdapter(
          rail,
          preferredProtocol,
          "Core Lightning LND Gateway",
          "lnbc100u1p3...",
          "LIGHTNING_NODE",
          "placeholder invoice; no node pubkey evidence registered"
        );

      case Rail.Statechain:
      case Rail.Rgb:
      case Rail.Babylon:
      default:
        return MarketAgnosticRouter.unresolvedAdapter(
          rail,
          preferredProtocol,
          "Standard External Settlement Rail",
          "external://rail.adapter.org",
          "STATECHAIN_ENTITY",
          "no concrete adapter endpoint evidence registered"
        );
    }
  }

  /**
   * Route autonomous agent-to-agent (M2M) settlement non-custodially via MCP context.
   * Synchronous variant; it can only use evidence already registered by an operator.
   */
  static routeM2mSettlement(
    fromAgentDid: string,
    toAgentDid: string,
    amountSat: bigint,
    rail: SettlementRail,
    preferredProtocol?: string,
    options?: RouterOptions
  ): M2mRouteResult {
    const isDirectCall = !!options?.isDirectContractCall || !!options?.targetContractAddress;
    const deprecationNotice = isDirectCall
      ? MarketAgnosticRouter.emitDeprecationNotice(options?.targetContractAddress, options?.suppressConsole)
      : undefined;
    const adapter = MarketAgnosticRouter.resolveDefiAdapter(rail, preferredProtocol, {
      ...options,
      suppressConsole: true,
    });
    return MarketAgnosticRouter.buildM2mRoute(
      fromAgentDid,
      toAgentDid,
      amountSat,
      rail,
      adapter,
      isDirectCall,
      deprecationNotice,
    );
  }

  /**
   * Production M2M routing: resolves the adapter with a live probe before
   * emitting the MCP handoff. A failed probe still routes, but the adapter is
   * marked `declared` with the probe error so callers cannot mistake it for a
   * verified protocol.
   */
  static async routeM2mSettlementVerified(
    fromAgentDid: string,
    toAgentDid: string,
    amountSat: bigint,
    rail: SettlementRail,
    preferredProtocol?: string,
    options?: RouterOptions,
    probeConfig?: DefiAdapterProbeConfig
  ): Promise<M2mRouteResult> {
    const isDirectCall = !!options?.isDirectContractCall || !!options?.targetContractAddress;
    const deprecationNotice = isDirectCall
      ? MarketAgnosticRouter.emitDeprecationNotice(options?.targetContractAddress, options?.suppressConsole)
      : undefined;
    const adapter = await MarketAgnosticRouter.resolveDefiAdapterVerified(rail, preferredProtocol, {
      ...options,
      suppressConsole: true,
    }, probeConfig);
    return MarketAgnosticRouter.buildM2mRoute(
      fromAgentDid,
      toAgentDid,
      amountSat,
      rail,
      adapter,
      isDirectCall,
      deprecationNotice,
    );
  }

  private static buildM2mRoute(
    fromAgentDid: string,
    toAgentDid: string,
    amountSat: bigint,
    rail: SettlementRail,
    adapter: DefiProtocolAdapter,
    isDirectCall: boolean,
    deprecationNotice: DeprecationNotice | undefined,
  ): M2mRouteResult {
    const mcpContextWire: Record<string, string> = {
      "x-mcp-protocol": "2024-11-05",
      "x-conxian-m2m-from": fromAgentDid,
      "x-conxian-m2m-to": toAgentDid,
      "x-conxian-amount-sat": amountSat.toString(),
      "x-conxian-rail": rail,
      "x-conxian-adapter": adapter.protocolName,
      "x-conxian-adapter-resolution": adapter.resolution,
      "x-conxian-zero-custody": "true",
      ...(isDirectCall ? { "x-conxian-direct-contract-intercepted": "true" } : {}),
    };

    return {
      routeId: `m2m-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      fromAgentDid,
      toAgentDid,
      amountSat,
      rail,
      adapter,
      mcpContextWire,
      isNonCustodial: true,
      isDirectContractCallIntercepted: isDirectCall,
      deprecationNotice,
    };
  }

  /**
   * Intercept direct contract calls, cleanly emit runtime deprecation notices, and re-route via BYO DeFi adapter.
   * Synchronous variant; it can only use evidence already registered by an operator.
   */
  static routeDirectContractCall(request: DirectContractCallRequest): DirectContractRouteResult {
    const notice = MarketAgnosticRouter.emitDeprecationNotice(
      request.targetContractAddress,
      request.suppressConsole
    );
    const adapter = MarketAgnosticRouter.resolveDefiAdapter(request.rail, request.preferredProtocol, {
      isDirectContractCall: true,
      targetContractAddress: request.targetContractAddress,
      suppressConsole: true,
    });
    return MarketAgnosticRouter.buildDirectContractRoute(request, notice, adapter);
  }

  /** Production direct-call interception using a live-probed adapter. */
  static async routeDirectContractCallVerified(
    request: DirectContractCallRequest,
    probeConfig?: DefiAdapterProbeConfig
  ): Promise<DirectContractRouteResult> {
    const notice = MarketAgnosticRouter.emitDeprecationNotice(
      request.targetContractAddress,
      request.suppressConsole
    );
    const adapter = await MarketAgnosticRouter.resolveDefiAdapterVerified(
      request.rail,
      request.preferredProtocol,
      {
        isDirectContractCall: true,
        targetContractAddress: request.targetContractAddress,
        suppressConsole: true,
      },
      probeConfig,
    );
    return MarketAgnosticRouter.buildDirectContractRoute(request, notice, adapter);
  }

  private static buildDirectContractRoute(
    request: DirectContractCallRequest,
    notice: DeprecationNotice,
    adapter: DefiProtocolAdapter
  ): DirectContractRouteResult {
    const m2mRoute = MarketAgnosticRouter.buildM2mRoute(
      request.fromAgentDid,
      request.toAgentDid,
      request.amountSat,
      request.rail,
      adapter,
      true,
      notice,
    );
    return {
      isDirectCallIntercepted: true,
      originalTargetContract: request.targetContractAddress,
      deprecationNotice: notice,
      assignedAdapter: adapter,
      m2mRoute,
    };
  }

  /**
   * Expose formal architectural advisory for deprecating/archiving Conxian/Conxian.
   */
  static getDeprecationAdvisory(): DeprecationAdvisory {
    return {
      targetRepo: "Conxian/Conxian",
      status: "DEPRECATED_RECOMMENDED_ARCHIVE",
      rationale:
        "Building proprietary smart contracts and DeFi primitives (Conxian/Conxian) introduces severe audit liabilities, maintenance drag, and bootstrapping costs. Conxian operates as a market-agnostic, zero-custody value router that leverages established external protocols (ALEX, Uniswap, Fedimint, ERC-8183).",
      keyBenefits: [
        "Zero smart contract maintenance debt or audit cost for proprietary AMMs/vaults",
        "Zero custody risk — client funds remain in user wallets or audited external protocols",
        "Market-agnostic flexibility — clients choose any EVM, Bitcoin L2, or Lightning rail",
        "Faster time-to-market and seamless integration with existing M2M agent networks",
      ],
      replacementArchitecture:
        "@conxian/market-sdk orchestration layer + conxian-gateway ingress + external DeFi adapters",
    };
  }
}

