// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Conxian Labs (Pty) Ltd
//
// Links the AGPL enforcement path (escrow / protocol-fee / trust-tier gating),
// so this file is AGPL-3.0-or-later. See LICENSING.md.

import {
  evaluateSystemReadiness,
  resolveIssueFallback,
  scoreBusinessOpportunity,
} from "./decentralized_systems.js";
import type {
  DecentralizedSystemRail,
  DecentralizedSystemReadinessInput,
  DecentralizedSystemReadinessReport,
  IssueFallbackEvaluation,
  BusinessOpportunityInput,
  BusinessOpportunityScorecard,
} from "./core_types.js";
import { ClientInstallerEngine } from "./client_onboarding.js";
import { AgentRegistry, type AgentCard, type AgentRegistryEntry, type AgentReputationRecord } from "./agent_registry.js";
import { Mcp402Facade, type McpToolCall, type Mcp402PaymentGateResult } from "./mcp_402.js";
import { MppBridge, type MppBridgeResult, type MppChallenge, type MppChargeContext, type MppCredential } from "./mpp_bridge.js";
import { MultiDimensionalScoringEngine } from "./multi_dimensional_scoring.js";
import { UniversalVerificationAdapter } from "./verification.js";
import type {
  AgentPerformanceMetrics,
  BitVM3GarbledCircuitProof,
  MultiCloudTelemetryInput,
  MultiCloudTelemetryScorecard,
  MultiDimensionalScoreResult,
  NetworkValuationEvaluation,
} from "./core_types.js";
import type { RealtimeYieldSplitValidation } from "../packages/market-settlement/src/bos_yield_splitter.js";

/**
 * Conxian Market SDK Bridge — Unified Client Interface for Marketplace Services.
 *
 * Integrates:
 *   - Gateway Client (relay, RWA verification, blocks, NTT)
 *   - Gateway Verifier (attestation cert verification, trust tier detection, BitVM3 garbled circuits)
 *   - Universal Verification Adapter (CXIP-1317 unified proof verification)
 *   - Settlement Orchestrator (cross-chain settlement routing across 8 rails & non-custodial proof verification)
 *   - SLA Engine (autonomous SLA evaluation, gap card bounties & auto-resolution, multi-cloud SLA health)
 *   - Monitoring Watcher (sBTC, Fedimint, Babylon, Treasury, and Multi-cloud telemetry watcher)
 *   - TrustTier Middleware (HTTP/MCP request verification & routing pipeline)
 *   - BOS Yield Splitter (two-product take, 50/30/20 split of the take, real-time yield validation, founder vesting, inference policy)
 *   - Market-Agnostic Router (Zero-custody validation, BYO DeFi protocol adapter resolution)
 *   - Job Card Escrow Engine (ERC-8183 programmable escrow creation, output submission)
 *   - Fee Calculator (ADR-005 dynamic fee with tier/rail breakdown)
 *   - x402 Escrow Gateway (Multi-rail HTTP 402 payment demands)
 *   - Client Installer Engine (Client onboarding, system setup, domain routing firewall)
 *   - Multi-Dimensional Scoring Engine (WPS and network valuation impact using live x402 volume and escrow state)
 */

import { GatewayClient, type GatewayConfig } from "./gateway_client.js";
import { GatewayVerifier, degradeTierForP0Gaps } from "./verification.js";
import { SettlementOrchestrator, type SettlementProofVerificationResult } from "./settlement.js";
import {
  SlaEngine,
  type BuilderReputationRecord,
  type SlaEvaluationResult,
  type GapCard,
  type GapCardAutoResolutionInput,
  type GapCardAutoResolutionResult,
} from "./sla_engine.js";
import {
  detectTrustTier as detectTier,
  calculateRailFee,
  calculateDynamicFee,
  calculateVolumeDecayedBps,
  getRailDefaultFlatFloor,
  projectRevenue,
  projectDynamicRevenueScenario,
  generateDynamicFeeReport,
  resolveSystemLoadFromMempool,
} from "./fee_calculator.js";
import {
  TrustTier,
  SettlementRail,
  TrustTier as Tier,
  DEFAULT_FEATURE_FLAGS,
  type AttestationCertificate,
  type FeatureFlags,
  type JobCard,
  type JobCardStatus,
  type ProtocolFeeRecord as FeeResult,
  type FeeOptions,
  type DynamicFeeResult,
  type VolumeDecayTier,
  type RevenueProjection,
  type DynamicRevenueProjection,
  type RevenueScenario,
  type DynamicRevenueScenario,
  type SettlementRequest,
  type SettlementResult,
  type CapabilitySummary,
  type SLAPenaltySettlementRequest,
  type SLAPenaltySettlementResult,
  type SLAPenaltyClawbackRecord,
  type TimelockTransactionRequest,
  type TimelockValidationResult,
  type FounderEscrowSchedule,
  type FounderEscrowPayoutResult,
} from "./core_types.js";
import { MonitoringWatcher, type SlaHealthResult, type UnifiedHealthSnapshot } from "./monitoring_watcher.js";
import type {
  BabylonStakingInput,
  FedimintMintInput,
  SbtcHealthInput,
  TreasuryRunwayInput,
} from "./monitoring_watcher.js";
import {
  TrustTierMiddleware,
  TrustTierLifecycleEngine,
  type TrustTierPipelineRequest,
  type TrustTierPipelineResult,
  type TierUpgradeRequest,
  type TierUpgradeResult,
  type TierDowngradeRequest,
  type TierDowngradeResult,
} from "../packages/market-settlement/src/trust_tier_middleware.js";
import {
  BosYieldSplitter,
  type FounderVestingInput,
  type FounderVestingResult,
  type InferencePolicyInput,
  type InferencePolicyResult,
  type ProtocolFeeDistribution,
  type YieldSplit,
} from "../packages/market-settlement/src/bos_yield_splitter.js";
import {
  MarketAgnosticRouter,
  type DeprecationAdvisory,
  type DeprecationNotice,
  type DefiAdapterProbeConfig,
  type DefiProtocolAdapter,
  type DirectContractCallRequest,
  type DirectContractRouteResult,
  type M2mRouteResult,
  type NonCustodialSettlementRequest,
  type RouterOptions,
  type ZeroCustodyValidationResult,
} from "./market_agnostic_router.js";
import {
  JobCardEscrowEngine,
  type EscrowCreationParams,
  type EscrowRecord,
  type EscrowRefundResult,
  type EscrowReleaseResult,
  type EscrowReconciliationResult,
  type JobOutputSubmission,
} from "../packages/market-settlement/src/job_card_escrow.js";
import {
  jobCardToDemand,
  jobCardToMultiRailDemands,
  verifyPaymentReceiptWithAttestation,
  X402EscrowGateway,
  type X402PaymentDemand,
  type X402PaymentReceipt,
  type X402TrustProofArtifact,
  type X402AttestationVerificationResult,
} from "./x402_facade.js";
import {
  buildProtocolFeeSettlement,
  planTreasuryUtilisation,
  type FeeSettlementConfig,
  type FeeSettlementInput,
  type ProtocolFeeSettlementPlan,
  type TreasuryUtilisationPlan,
  type VaultSweepPlan,
} from "../packages/market-settlement/src/protocol_fee_settlement.js";
import {
  buildRevenueShareAssignment,
  type RevenueShareAssignment,
  type AssignmentResult,
} from "./revenue_share_assignment.js";

export class ConxianMarketSDK {
  readonly gateway: GatewayClient;
  readonly verifier: GatewayVerifier;
  readonly settlement: SettlementOrchestrator;
  readonly slaEngine: SlaEngine;
  readonly monitoringWatcher: MonitoringWatcher;
  readonly trustTierMiddleware: TrustTierMiddleware;
  readonly bosYieldSplitter: typeof BosYieldSplitter;
  readonly marketAgnosticRouter: typeof MarketAgnosticRouter;
  readonly jobCardEscrowEngine: JobCardEscrowEngine;
  readonly x402EscrowGateway: X402EscrowGateway;
  readonly agentRegistry: AgentRegistry;
  readonly mcp402Facade: Mcp402Facade;
  readonly mppBridge: MppBridge;
  readonly multiDimensionalScoring: MultiDimensionalScoringEngine;
  readonly universalVerificationAdapter: UniversalVerificationAdapter;
  readonly flags: FeatureFlags;

  private constructor(
    config: GatewayConfig,
    flags: FeatureFlags = DEFAULT_FEATURE_FLAGS
  ) {
    this.flags = flags;
    this.gateway = new GatewayClient(config);
    this.verifier = new GatewayVerifier(this.gateway, flags);
    this.settlement = new SettlementOrchestrator(
      this.gateway,
      this.verifier,
      flags
    );
    this.slaEngine = new SlaEngine();
    this.monitoringWatcher = new MonitoringWatcher();
    this.trustTierMiddleware = new TrustTierMiddleware(flags);
    this.bosYieldSplitter = BosYieldSplitter;
    this.marketAgnosticRouter = MarketAgnosticRouter;
    this.jobCardEscrowEngine = new JobCardEscrowEngine(this.slaEngine);
    this.x402EscrowGateway = new X402EscrowGateway(this.jobCardEscrowEngine);
    this.agentRegistry = new AgentRegistry();
    this.mcp402Facade = new Mcp402Facade();
    this.mppBridge = new MppBridge();
    this.multiDimensionalScoring = new MultiDimensionalScoringEngine();
    this.universalVerificationAdapter = new UniversalVerificationAdapter(this.verifier);
  }

  /** Connect to gateway and instantiate full Market SDK Bridge */
  static async connect(
    config: GatewayConfig,
    flags: FeatureFlags = DEFAULT_FEATURE_FLAGS
  ): Promise<ConxianMarketSDK> {
    return new ConxianMarketSDK(config, flags);
  }

  // ── Capability 1: Control Model (TrustTier Detection & P0 Degradation) ──

  async detectTrustTier(headers: {
    "x-conxian-tee-proof"?: string;
    "x-conxian-zk-proof"?: string;
    "x-conxian-enclave-attestation"?: string;
    "x-conxian-light-proof"?: string;
  }): Promise<TrustTier> {
    const detected = detectTier(headers);
    return degradeTierForP0Gaps(detected, this.flags);
  }

  // ── Capability 2: CJCS Job Cards & Escrow ──

  async settleJobCard(card: JobCard): Promise<SettlementResult> {
    return this.gateway.settleJobCard(card);
  }

  // ── Capability 3: Verification (Attestation via Gateway/Nexus) ──

  async verifyAttestation(cert: AttestationCertificate): Promise<boolean> {
    const tier = await this.verifier.detectTier(cert);
    return tier !== Tier.ObserverOnly;
  }

  // ── Capability 4: Fee Calculator & Revenue Model ──

  calculateFee(
    amountSat: bigint,
    tier: TrustTier,
    rail: SettlementRail
  ): FeeResult {
    const feeInfo = calculateRailFee(amountSat, tier, rail);
    return {
      settlementId: `fee-${Date.now()}`,
      rail,
      tier,
      amountSat,
      feeSat: feeInfo.feeSat,
      feeBps: feeInfo.feeBps,
      timestamp: Date.now(),
      builderId: "system",
    };
  }

  projectRevenue(scenario: RevenueScenario): RevenueProjection {
    return projectRevenue(scenario);
  }

  calculateDynamicFee(options: FeeOptions): DynamicFeeResult {
    return calculateDynamicFee(options);
  }

  getVolumeDecayedBps(tier: VolumeDecayTier): number {
    return calculateVolumeDecayedBps(tier);
  }

  getRailDefaultFlatFloor(rail: SettlementRail): bigint {
    return getRailDefaultFlatFloor(rail);
  }

  projectDynamicRevenue(scenario: DynamicRevenueScenario): DynamicRevenueProjection {
    return projectDynamicRevenueScenario(scenario);
  }

  generateDynamicFeeReport(
    events: import("./core_types.js").DynamicSettlementEvent[],
    periodStart: number,
    periodEnd: number
  ): import("./core_types.js").DynamicFeeReport {
    return generateDynamicFeeReport(events, periodStart, periodEnd);
  }

  resolveSystemLoadFromMempool(
    config: import("./core_types.js").LoadOracleAdapterConfig
  ): number {
    return resolveSystemLoadFromMempool(config);
  }

  // ── Capability 5: Settlement Orchestration & Non-Custodial Proof Verification ──

  async executeSettlement(
    request: SettlementRequest
  ): Promise<SettlementResult> {
    return this.settlement.execute(request);
  }

  async verifyNonCustodialSettlementProof(
    settlementId: string,
    attestation?: AttestationCertificate,
    timestampIso?: string
  ): Promise<SettlementProofVerificationResult> {
    return this.settlement.verifyNonCustodialSettlementProof(
      settlementId,
      attestation,
      timestampIso
    );
  }

  // ── Capability 6: Autonomous SLA Enforcement, CJCS Gap Cards & Auto-Resolution ──

  evaluateSla(
    jobCard: JobCard,
    currentTimeIso: string,
    options?: {
      lastActivityTimeIso?: string;
      actualTrustTier?: TrustTier;
      collectedFeeBps?: number;
      disputeCount?: number;
    }
  ): SlaEvaluationResult {
    return this.slaEngine.evaluateJobCard(jobCard, currentTimeIso, options);
  }

  autoResolveGapCard(input: GapCardAutoResolutionInput): GapCardAutoResolutionResult {
    return this.slaEngine.autoResolveGapCard(input);
  }

  settleSLAPenalty(
    request: SLAPenaltySettlementRequest,
    currentReputation?: BuilderReputationRecord,
    timestampIso?: string
  ): SLAPenaltySettlementResult {
    return this.slaEngine.settleSLAPenalty(request, currentReputation, timestampIso);
  }

  processSLAPenaltyClawback(
    jobId: string,
    totalPenaltySats: bigint,
    timestampIso: string
  ): SLAPenaltyClawbackRecord {
    return this.slaEngine.processSLAPenaltyClawback(jobId, totalPenaltySats, timestampIso);
  }

  evaluateReputationRecovery(
    builder: BuilderReputationRecord,
    consecutiveCompletionsToAdd = 1
  ): BuilderReputationRecord {
    return this.slaEngine.evaluateReputationRecovery(builder, consecutiveCompletionsToAdd);
  }

  updateBuilderReputation(
    current: BuilderReputationRecord,
    event:
      | "sla_breach"
      | "abandonment"
      | "gap_resolved"
      | "quality_dispute"
      | "job_completed"
  ): BuilderReputationRecord {
    return SlaEngine.updateBuilderReputation(current, event);
  }

  // ── Capability 7: Telemetry & Treasury Health Watcher ──

  getHealthSnapshot(params: {
    sbtc: SbtcHealthInput;
    fedimints: FedimintMintInput[];
    babylon: BabylonStakingInput;
    treasury: TreasuryRunwayInput;
  }): UnifiedHealthSnapshot {
    return this.monitoringWatcher.createSnapshot(params);
  }

  // ── Capability 8: TrustTier Pricing & Routing Middleware Pipeline ──

  runTrustTierPipeline(
    request: TrustTierPipelineRequest
  ): TrustTierPipelineResult {
    return this.trustTierMiddleware.executePipeline(request);
  }

  evaluateTierUpgrade(req: TierUpgradeRequest): TierUpgradeResult {
    return this.trustTierMiddleware.evaluateTierUpgrade(req);
  }

  evaluateTierDowngrade(req: TierDowngradeRequest): TierDowngradeResult {
    return this.trustTierMiddleware.evaluateTierDowngrade(req);
  }

  // ── Capability 9: BOS Yield Splitter & Treasury Multi-Sig Timelock ──

  calculateYieldSplit(
    grossAmountSat: bigint,
    options?: Parameters<typeof BosYieldSplitter.calculateYieldSplit>[1],
  ): YieldSplit {
    return BosYieldSplitter.calculateYieldSplit(grossAmountSat, options);
  }

  /**
   * Distribute a protocol fee 50% Ops / 30% Founders / 20% Ecosystem.
   *
   * `feeSat` is the fee produced by the canonical dynamic model
   * (`calculateDynamicFee`, ADR-004/ADR-005) — this method only splits it, it
   * does not compute a rate. Use `calculateDynamicFee`/`calculateFee` for the
   * amount.
   */
  distributeProtocolFee(feeSat: bigint): ProtocolFeeDistribution {
    const operationsTreasurySat = (feeSat * 50n) / 100n;
    const founderCompensationSat = (feeSat * 30n) / 100n;
    const ecosystemGrowthSat = feeSat - operationsTreasurySat - founderCompensationSat;
    return {
      feeSat,
      operationsTreasurySat,
      founderCompensationSat,
      ecosystemGrowthSat,
    };
  }

  evaluateFounderVesting(input: FounderVestingInput): FounderVestingResult {
    return BosYieldSplitter.evaluateFounderVesting(input);
  }

  /**
   * Build the complete recipient instruction set for a released settlement:
   * builder payout, TREASURY-VAULT intake, ecosystem payout, and the vault's
   * 50/30/20 sweep. Fails closed while any role principal is unconfigured.
   */
  planProtocolFeeSettlement(
    input: FeeSettlementInput,
    config: FeeSettlementConfig
  ): ProtocolFeeSettlementPlan {
    return buildProtocolFeeSettlement(input, config);
  }

  /**
   * Map a vault sweep to the documented treasury purposes and target asset mix.
   * Descriptive only: it grants no spend authority.
   */
  planTreasuryUtilisation(sweep: VaultSweepPlan): TreasuryUtilisationPlan {
    return planTreasuryUtilisation(sweep);
  }

  /**
   * Apply capped revenue-share assignments to a vault sweep's OPERATIONS bucket.
   * Non-dilutive financing: a lender takes a slice of the Ops bucket until a
   * repayment cap, then 100% reverts. FOUNDERS/ECOSYSTEM are ring-fenced.
   * Off by default — pass no assignments and the bucket is untouched.
   */
  applyRevenueShareAssignment(
    sweep: VaultSweepPlan,
    assignments?: RevenueShareAssignment[]
  ): AssignmentResult {
    return buildRevenueShareAssignment({
      operationsSat: sweep.operationsSat,
      assignments,
    });
  }

  verifyInferencePolicy(input: InferencePolicyInput): InferencePolicyResult {
    return BosYieldSplitter.verifyInferencePolicy(input);
  }

  validateTimelockAndMultisig(
    req: TimelockTransactionRequest,
    options?: {
      highValueThresholdSats?: bigint;
      requiredQuorum?: number;
    }
  ): TimelockValidationResult {
    return BosYieldSplitter.validateTimelockAndMultisig(req, options);
  }

  processFounderEscrowPayout(
    schedule: FounderEscrowSchedule
  ): FounderEscrowPayoutResult {
    return BosYieldSplitter.processFounderEscrowPayout(schedule);
  }

  // ── Capability 10: Market-Agnostic Non-Custodial Router & BYO DeFi ──

  validateZeroCustody(
    request: NonCustodialSettlementRequest
  ): ZeroCustodyValidationResult {
    return MarketAgnosticRouter.validateZeroCustody(request);
  }

  resolveDefiAdapter(
    rail: SettlementRail,
    preferredProtocol?: string,
    options?: RouterOptions
  ): DefiProtocolAdapter {
    return MarketAgnosticRouter.resolveDefiAdapter(rail, preferredProtocol, options);
  }

  async resolveDefiAdapterVerified(
    rail: SettlementRail,
    preferredProtocol?: string,
    options?: RouterOptions,
    probeConfig?: DefiAdapterProbeConfig
  ): Promise<DefiProtocolAdapter> {
    return MarketAgnosticRouter.resolveDefiAdapterVerified(
      rail,
      preferredProtocol,
      options,
      probeConfig
    );
  }

  routeM2mSettlement(
    fromAgentDid: string,
    toAgentDid: string,
    amountSat: bigint,
    rail: SettlementRail,
    preferredProtocol?: string,
    options?: RouterOptions
  ): M2mRouteResult {
    return MarketAgnosticRouter.routeM2mSettlement(
      fromAgentDid,
      toAgentDid,
      amountSat,
      rail,
      preferredProtocol,
      options
    );
  }

  async routeM2mSettlementVerified(
    fromAgentDid: string,
    toAgentDid: string,
    amountSat: bigint,
    rail: SettlementRail,
    preferredProtocol?: string,
    options?: RouterOptions,
    probeConfig?: DefiAdapterProbeConfig
  ): Promise<M2mRouteResult> {
    return MarketAgnosticRouter.routeM2mSettlementVerified(
      fromAgentDid,
      toAgentDid,
      amountSat,
      rail,
      preferredProtocol,
      options,
      probeConfig
    );
  }

  routeDirectContractCall(
    request: DirectContractCallRequest
  ): DirectContractRouteResult {
    return MarketAgnosticRouter.routeDirectContractCall(request);
  }

  async routeDirectContractCallVerified(
    request: DirectContractCallRequest,
    probeConfig?: DefiAdapterProbeConfig
  ): Promise<DirectContractRouteResult> {
    return MarketAgnosticRouter.routeDirectContractCallVerified(request, probeConfig);
  }

  emitDeprecationNotice(
    targetContract?: string,
    suppressConsole?: boolean
  ): DeprecationNotice {
    return MarketAgnosticRouter.emitDeprecationNotice(targetContract, suppressConsole);
  }

  getDeprecationAdvisory(): DeprecationAdvisory {
    return MarketAgnosticRouter.getDeprecationAdvisory();
  }

  // ── Capability 11: ERC-8183 Job Card Escrow Engine & Reconciliation ──

  createJobCardEscrow(params: EscrowCreationParams): EscrowRecord {
    return this.jobCardEscrowEngine.createEscrow(params);
  }

  submitJobCardOutput(submission: JobOutputSubmission): EscrowRecord {
    return this.jobCardEscrowEngine.submitJobOutput(submission);
  }

  evaluateAndReleaseJobCardEscrow(
    jobId: string,
    currentTimeIso: string,
    options?: { actualTrustTier?: TrustTier }
  ): EscrowReleaseResult {
    return this.jobCardEscrowEngine.evaluateAndRelease(
      jobId,
      currentTimeIso,
      options
    );
  }

  disputeAndRefundJobCardEscrow(
    jobId: string,
    reason: string,
    currentTimeIso: string
  ): EscrowRefundResult {
    return this.jobCardEscrowEngine.disputeAndRefund(
      jobId,
      reason,
      currentTimeIso
    );
  }

  reconcileJobCardEscrow(
    jobId: string,
    expectedStatus?: JobCardStatus,
    timestampIso?: string
  ): EscrowReconciliationResult {
    return this.jobCardEscrowEngine.reconcileJobCardEscrow(
      jobId,
      expectedStatus,
      timestampIso
    );
  }

  // ── Capability 12: x402 Escrow Gateway & Attestation Proofs ──

  createX402Demand(
    job: Pick<JobCard, "id" | "title" | "description" | "bountySat" | "deadline">,
    rail?: SettlementRail
  ): X402PaymentDemand {
    return jobCardToDemand(job, rail);
  }

  createX402MultiRailDemands(
    job: Pick<JobCard, "id" | "title" | "description" | "bountySat" | "deadline">,
    rails: SettlementRail[]
  ): X402PaymentDemand[] {
    return jobCardToMultiRailDemands(job, rails);
  }

  processX402PaymentAndLockEscrow(
    demand: X402PaymentDemand,
    receipt: X402PaymentReceipt,
    agentProviderDid: string,
    rail: SettlementRail,
    tier: TrustTier
  ): EscrowRecord {
    return this.x402EscrowGateway.processPaymentAndLockEscrow(
      demand,
      receipt,
      agentProviderDid,
      rail,
      tier
    );
  }

  async verifyX402PaymentReceiptWithAttestation(
    demand: X402PaymentDemand,
    receipt: X402PaymentReceipt,
    cert: AttestationCertificate,
    agentProviderDid: string
  ): Promise<X402AttestationVerificationResult> {
    return verifyPaymentReceiptWithAttestation(
      demand,
      receipt,
      cert,
      agentProviderDid,
      this.verifier
    );
  }

  async processX402PaymentAndLockEscrowWithAttestation(
    demand: X402PaymentDemand,
    receipt: X402PaymentReceipt,
    agentProviderDid: string,
    rail: SettlementRail,
    cert: AttestationCertificate
  ): Promise<{ escrowRecord: EscrowRecord; trustProof: X402TrustProofArtifact }> {
    return this.x402EscrowGateway.processPaymentAndLockEscrowWithAttestation(
      demand,
      receipt,
      agentProviderDid,
      rail,
      cert,
      this.verifier
    );
  }

  // ── Capability 13: Client Onboarding & System Installation Engine ──

  validateClientConfig(config: import("./core_types.js").ClientOnboardingConfig): {
    valid: boolean;
    errors: string[];
  } {
    return ClientInstallerEngine.validateClientConfig(config);
  }

  testSystemConnectivity(
    config: import("./core_types.js").ClientOnboardingConfig,
    timestampIso?: string
  ): import("./core_types.js").SystemConnectivityReport {
    return ClientInstallerEngine.testSystemConnectivity(config, timestampIso);
  }

  auditZeroCustody(
    config: import("./core_types.js").ClientOnboardingConfig
  ): import("./core_types.js").ZeroCustodySanityCheck {
    return ClientInstallerEngine.auditZeroCustody(config);
  }

  provisionClientEnvironment(
    config: import("./core_types.js").ClientOnboardingConfig,
    timestampIso?: string
  ): import("./core_types.js").ClientProvisioningResult {
    return ClientInstallerEngine.provisionClientEnvironment(config, timestampIso);
  }

  verifyClientEntitlements(
    config: import("./core_types.js").ClientOnboardingConfig,
    licenseOverride?: Partial<import("./core_types.js").ClientEntitlementLicense>
  ): import("./core_types.js").ClientEntitlementLicense {
    return ClientInstallerEngine.verifyClientEntitlements(config, licenseOverride);
  }

  alignClientDeployment(
    config: import("./core_types.js").ClientOnboardingConfig,
    timestampIso?: string
  ): import("./core_types.js").ClientDeploymentManifest {
    return ClientInstallerEngine.alignClientDeployment(config, timestampIso);
  }

  probeAssetConnectivity(
    config: import("./core_types.js").ClientOnboardingConfig,
    timestampIso?: string
  ): import("./core_types.js").AssetConnectivityProbeResult {
    return ClientInstallerEngine.probeAssetConnectivity(config, timestampIso);
  }

  verifyDomainRoutingFirewall(
    config: import("./core_types.js").ClientOnboardingConfig,
    timestampIso?: string
  ): import("./core_types.js").DomainRoutingCheckResult {
    return ClientInstallerEngine.verifyDomainRoutingFirewall(config, timestampIso);
  }

  runUnifiedInstallerCli(
    config: import("./core_types.js").ClientOnboardingConfig,
    timestampIso?: string
  ): import("./core_types.js").UnifiedCliInstallerRunResult {
    return ClientInstallerEngine.runUnifiedInstallerCli(config, timestampIso);
  }

  // ── Capability 14: ERC-8004 Agent Identity Registry & MCP-402 Tool Payments ──

  registerAgent(card: AgentCard): AgentRegistryEntry {
    return this.agentRegistry.register(card);
  }

  getAgent(agentId: string): AgentRegistryEntry | undefined {
    return this.agentRegistry.get(agentId);
  }

  isAgentAuthorized(agentId: string, requiredTier: TrustTier): boolean {
    return this.agentRegistry.isAuthorized(agentId, requiredTier);
  }

  updateAgentReputation(record: AgentReputationRecord): void {
    this.agentRegistry.updateReputation(record);
  }

  createMcp402Demand(call: McpToolCall): X402PaymentDemand {
    return this.mcp402Facade.demand(call);
  }

  authorizeMcp402ToolCall(
    call: McpToolCall,
    receipt: X402PaymentReceipt
  ): Mcp402PaymentGateResult {
    return this.mcp402Facade.authorize(call, receipt);
  }

  /** Authorize an MPP (Machine Payments Protocol) Credential against the escrow gate (#371). */
  authorizeMppCredential(
    challenge: MppChallenge,
    credential: MppCredential,
    ctx: MppChargeContext
  ): MppBridgeResult {
    return this.mppBridge.authorize(challenge, credential, ctx);
  }

  // ── Capability 15: Multi-Dimensional Scoring Engine (x402 & ERC-8183) ──

  calculateMultiDimensionalScore(metrics: AgentPerformanceMetrics): MultiDimensionalScoreResult {
    return this.multiDimensionalScoring.calculateWps(metrics);
  }

  evaluateNetworkValuationImpact(agentMetrics: AgentPerformanceMetrics[]): NetworkValuationEvaluation {
    return this.multiDimensionalScoring.evaluateNetworkValuationImpact(agentMetrics);
  }

  // ── Capability 16: Multi-Cloud Telemetry & Live Yield Validation ──

  aggregateMultiCloudTelemetry(input: MultiCloudTelemetryInput): MultiCloudTelemetryScorecard {
    return this.monitoringWatcher.aggregateMultiCloudTelemetry(input);
  }

  evaluateMultiCloudSlaHealth(input: MultiCloudTelemetryInput, baseSla?: SlaHealthResult): SlaHealthResult {
    const scorecard = this.aggregateMultiCloudTelemetry(input);
    return this.slaEngine.evaluateMultiCloudSlaHealth(scorecard, baseSla);
  }

  validateYieldSplitRealtime(
    grossAmountSat: bigint,
    telemetryInput: MultiCloudTelemetryInput,
    options?: Omit<Parameters<typeof BosYieldSplitter.validateYieldSplitRealtime>[0], "grossAmountSat" | "telemetry">,
  ): RealtimeYieldSplitValidation {
    const scorecard = this.aggregateMultiCloudTelemetry(telemetryInput);
    return this.bosYieldSplitter.validateYieldSplitRealtime({ grossAmountSat, telemetry: scorecard, ...options });
  }

  // ── Capability 17: Universal Verification Adapter & BitVM3 Fraud Proofs ──

  async verifyBitVM3Proof(proof: BitVM3GarbledCircuitProof) {
    return this.verifier.verifyBitVM3Proof(proof);
  }

  async verifyUniversalProof(cert: AttestationCertificate) {
    return this.universalVerificationAdapter.verifyUniversalProof(cert);
  }

  runEnterpriseSlaDiagnostics(
    config: import("./core_types.js").ClientOnboardingConfig,
    latencyThresholdMs?: number,
    timestampIso?: string
  ): import("./core_types.js").EnterpriseSlaDiagnosticsReport {
    return ClientInstallerEngine.runEnterpriseSlaDiagnostics(config, latencyThresholdMs, timestampIso);
  }

    // ── Capability 18: Decentralized System Readiness, Issue Fallback & Opportunity ──

  evaluateDecentralizedReadiness(input: DecentralizedSystemReadinessInput): DecentralizedSystemReadinessReport {
    return evaluateSystemReadiness(input);
  }

  resolveIssueFallback(
    primaryRail: DecentralizedSystemRail,
    issueDetected: string,
    availableReports?: DecentralizedSystemReadinessReport[]
  ): IssueFallbackEvaluation {
    return resolveIssueFallback(primaryRail, issueDetected, availableReports);
  }

  scoreBusinessOpportunity(input: BusinessOpportunityInput): BusinessOpportunityScorecard {
    return scoreBusinessOpportunity(input);
  }

evaluateSlaPolicyAndExemptions(
    config: import("./core_types.js").ClientOnboardingConfig,
    isCommercialB2bContract: boolean = false,
    activeExemptions: import("./core_types.js").SlaExemptionReason[] = []
  ): import("./core_types.js").SlaPolicyEvaluationResult {
    return ClientInstallerEngine.evaluateSlaPolicyAndExemptions(config, isCommercialB2bContract, activeExemptions);
  }

  getCapabilitySummary(): CapabilitySummary {
    const p0Gaps: string[] = [];
    if (!this.flags.attestationAvailable) {
      p0Gaps.push(
        "enclave-sdk#242 (AWS Nitro)",
        "enclave-sdk#241 (Android KeyMint)",
        "enclave-sdk#240 (Attestation Roots)"
      );
    }

    return {
      coreCapabilities: 18,
      enclaveCapabilities: 16,
      totalCapabilities: 38,
      activeRails: this.settlement.availableRails(Tier.Strict),
      activeTiers: this.flags.attestationAvailable
        ? [Tier.ObserverOnly, Tier.Expedient, Tier.Managed, Tier.Strict]
        : [Tier.ObserverOnly, Tier.Expedient],
      p0GapsDetected: p0Gaps,
      coreModules: {
        controlModel: true,
        cjcs: true,
        verifier: true,
        stacks: true,
        rgb: true,
        babylon: true,
        fedimint: true,
        enclave: true,
        deployment: true,
        lightning: true,
        bitcoin: true,
      },
      enclaveModules: {
        statechain: this.flags.statechainAvailable,
        frost: this.flags.frostAvailable,
        dlc: this.flags.dlcCetAvailable,
        ark: true,
        swapRouter: true,
        settlementService: true,
        stablecoinOrchestrator: true,
        solver: true,
        economy: true,
        jobCard: true,
        identity: true,
        zkml: true,
        opportunity: true,
        credit: true,
        intent: true,
        sidl: true,
      },
      monitoringWatcherEnabled: true,
      trustTierMiddlewareEnabled: true,
      bosYieldSplitterEnabled: true,
      marketAgnosticRouterEnabled: true,
      jobCardEscrowEngineEnabled: true,
      x402EscrowGatewayEnabled: true,
      trustTierLifecycleEnabled: true,
      slaPenaltyEngineEnabled: true,
      treasuryGovernanceEnabled: true,
      clientInstallerEnabled: true,
      agentRegistryEnabled: true,
      mcp402FacadeEnabled: true,
      mppBridgeEnabled: true,
      multiDimensionalScoringEnabled: true,
      multiCloudTelemetryEnabled: true,
      universalVerificationEnabled: true,
    };
  }

  /** Get available rails for a tier (with P0 gap filtering) */
  getAvailableRails(tier: TrustTier): SettlementRail[] {
    return this.settlement.availableRails(tier);
  }
}

import { RoundhouseClient, type RoundhouseClientConfig } from './roundhouse_client.js';

/** Local unverified discovery only; external verification/publication remain unavailable. */
export function createRoundhouseClient(config?: RoundhouseClientConfig): RoundhouseClient {
  return new RoundhouseClient(config);
}
