/**
 * Conxian Market SDK Index Entrypoint
 *
 * Core exports for non-custodial value routing, SLA enforcement, TrustTier pricing,
 * telemetry monitoring, BOS yield splitting, ERC-8183 escrow management, attestation proof verification,
 * x402 gateway integration with attestation proof artifacts, autonomous SLA gap card auto-resolution,
 * multi-dimensional scoring engine, multi-cloud telemetry watcher, and BitVM3 fraud proof verification.
 */

export * from "./core_types.js";
export { readRegistrationDiagnostic, validateRegistrationManifest, REGISTRATION_MAX_BYTES, dlcCetAvailableFrom } from "./provider_discovery.js";
export type { RegistrationOwner, RegistrationDiagnostic } from "./provider_discovery.js";
export {
  X402_V2_WIRE_PROFILE, X402_V2_MAX_BYTES, X402_V2_HEADERS,
  X402V2RequirementsSchema, X402V2RequiredSchema, X402V2PayloadSchema, X402V2SettlementSchema,
  parseX402V2, encodeX402V2Header, decodeX402V2Header, x402V2McpRequired, x402V2McpPayment,
} from "./x402_v2_wire.js";
export type { X402V2Required, X402V2Payload, X402V2Settlement } from "./x402_v2_wire.js";
export {
  REPLAY_GUARD_PROFILE, DEFAULT_REPLAY_WINDOW_MS, DEFAULT_REPLAY_MAX_ENTRIES,
  REPLAY_MAX_IDENTIFIER_BYTES, replayKeyFor, ReplayGuard,
} from "./replay_guard.js";
export type { ReplayConsumptionResult, ReplayGuardOptions } from "./replay_guard.js";
export {
  ENTITLEMENT_RESOLVER_PROFILE, unverifiedObserverLicense, isUsableEntitlement,
  resolveClientEntitlement,
} from "./entitlement_resolver.js";
export type { EntitlementPurchaseReference, EntitlementResolver } from "./entitlement_resolver.js";
export { GatewayClient } from "./gateway_client.js";
export { SettlementResultSchema, ProtocolFeeRecordSchema, M2MSettlementResponseSchema } from "./wire_contract.js";
export type { ValidatedSettlementResult } from "./wire_contract.js";
export { GatewayVerifier, UniversalVerificationAdapter, detectTrustTierStatic, degradeTierForP0Gaps } from "./verification.js";
export type { AttestationCapabilities } from "./verification.js";
export { SettlementOrchestrator } from "./settlement.js";
export type { SettlementProofVerificationResult } from "./settlement.js";
export { SlaEngine, DEFAULT_SLA_RULESET, URGENCY_PRICING_TABLE } from "./sla_engine.js";
export type {
  GapCard,
  SlaEvaluationResult,
  BuilderReputationRecord,
  UrgencyTier,
  SlaRule,
  GapCardAutoResolutionInput,
  GapCardAutoResolutionResult,
} from "./sla_engine.js";
export { MonitoringWatcher, DEFAULT_TARGET_ALLOCATION } from "./monitoring_watcher.js";
export {
  generateMonthlyTreasuryReport,
  renderTreasuryDashboard,
  RUNWAY_THRESHOLDS,
  DAILY_VOLUME_THRESHOLDS,
  MONTHLY_REVENUE_THRESHOLDS,
  STABLECOIN_PCT_THRESHOLDS,
  FEE_DISTRIBUTION_TARGETS,
} from "./treasury_report.js";
export type {
  TreasuryReport,
  TreasuryReportInput,
  HealthIndicator,
  AllocationStatus,
  FeeDistributionSummary,
  ThresholdBand,
} from "./treasury_report.js";
export type {
  HealthStatus,
  SbtcHealthInput,
  SbtcHealthResult,
  FedimintMintInput,
  FedimintHealthResult,
  BabylonStakingInput,
  BabylonHealthResult,
  AssetAllocation,
  TreasuryRunwayInput,
  TreasuryRunwayResult,
  SlaGapKind,
  SlaGapRuleViolation,
  JobCardSlaAuditInput,
  SlaHealthInput,
  SlaHealthResult,
  UnifiedHealthSnapshot,
} from "./monitoring_watcher.js";
export { TrustTierMiddleware, TrustTierLifecycleEngine, SLA_TEMPLATES, RAIL_ROUTING_MATRIX } from "../packages/market-settlement/src/trust_tier_middleware.js";
export type {
  TrustTierHeaders,
  TrustTierPipelineRequest,
  TrustTierPipelineResult,
  SlaTemplate,
  PipelineWireHeaders,
  TierUpgradeRequest,
  TierUpgradeResult,
  TierDowngradeRequest,
  TierDowngradeResult,
  TierTransitionStatus,
  AuthenticateOptions,
  AuthenticateResult,
} from "../packages/market-settlement/src/trust_tier_middleware.js";
export { BosYieldSplitter } from "../packages/market-settlement/src/bos_yield_splitter.js";
export type {
  YieldSplit,
  RealtimeYieldSplitValidation,
  ProtocolFeeDistribution,
  FounderVestingInput,
  FounderVestingResult,
  InferencePolicyInput,
  InferencePolicyResult,
} from "../packages/market-settlement/src/bos_yield_splitter.js";

// Two-product rate model (ADR-007): rail vs matched job, one split rule.
export {
  classifyFeeProduct,
  resolveFeeProduct,
  hasMarketplaceSignal,
  splitPlatformTake,
  computeProductTake,
  MATCHED_JOB_TAKE_BPS,
  TAKE_SPLIT_BPS,
} from "./fee_product.js";
export type {
  FeeProduct,
  ProductSignals,
  ProductTake,
  ProductTakeInput,
  PlatformTakeSplit,
} from "./fee_product.js";
export { ALEX_MAINNET_VAULT, MarketAgnosticRouter } from "./market_agnostic_router.js";
export type {
  NonCustodialSettlementRequest,
  ZeroCustodyValidationResult,
  DefiAdapterProbeConfig,
  DefiProtocolAdapter,
  M2mRouteResult,
  DeprecationAdvisory,
  DeprecationNotice,
  DirectContractCallRequest,
  DirectContractRouteResult,
  RouterOptions,
} from "./market_agnostic_router.js";
export { JobCardEscrowEngine, EscrowState } from "../packages/market-settlement/src/job_card_escrow.js";
export type {
  EscrowCreationParams,
  JobOutputSubmission,
  EscrowReleaseResult,
  EscrowRefundResult,
  EscrowReconciliationResult,
  EscrowRecord,
} from "../packages/market-settlement/src/job_card_escrow.js";
export {
  X402_SCHEME,
  X402_CURRENCY,
  jobCardToDemand,
  jobCardToMultiRailDemands,
  verifyPaymentReceipt,
  verifyPaymentReceiptWithAttestation,
  createTrustProofArtifact,
  toEscrowParams,
  X402EscrowGateway,
} from "./x402_facade.js";
export type {
  X402PaymentDemand,
  X402PaymentReceipt,
  X402TrustProofArtifact,
  X402AttestationVerificationResult,
} from "./x402_facade.js";
export {
  HttpLightningPaymentVerifier,
  verifyLightningPayment,
  managedSubscriptionDemand,
} from "./lightning_payment.js";
export type {
  LightningInvoiceStatus,
  LightningPaymentVerifier,
  LightningPaymentVerification,
  ManagedSubscriptionPlan,
} from "./lightning_payment.js";
export { AgentRegistry, agentCardDigest } from "./agent_registry.js";
export type {
  AgentCard,
  AgentCapability,
  AgentIdentityAnchor,
  AgentReputationRecord,
  AgentRegistryEntry,
} from "./agent_registry.js";
export { Mcp402Facade } from "./mcp_402.js";
export type { McpToolCall, Mcp402PaymentGateResult } from "./mcp_402.js";
export {
  MPP_BRIDGE_PROFILE, MPP_HEADERS, MPP_AUTH_SCHEME, MPP_MAX_BYTES, MPP_INTENTS,
  mppIntentToProduct, MppRequestSchema, MppCredentialSchema, MppReceiptSchema,
  parseMppChallengeHeader, encodeMppChallengeHeader, decodeMppRequest,
  parseMppCredential, encodeMppCredentialHeader, parseMppReceipt, encodeMppReceiptHeader,
  MppBridge, buildMppReceipt,
} from "./mpp_bridge.js";
export type {
  MppIntent, MppRequest, MppChallenge, MppCredential, MppReceipt,
  MppChargeContext, MppBridgeResult, MppBridgeOptions,
} from "./mpp_bridge.js";
export { MultiDimensionalScoringEngine } from "./multi_dimensional_scoring.js";
export { ConxianMarketSDK } from "./sdk_bridge.js";

export { ClientInstallerEngine } from "./client_onboarding.js";
export type {
  ClientOnboardingConfig,
  ClientProvisioningResult,
  SystemConnectivityReport,
  ZeroCustodySanityCheck,
  ConnectivityDiagnosticItem,
  ClientEntitlementLicense,
  ClientDeploymentManifest,
  AssetConnectivityProbeResult,
  UnifiedCliInstallerRunResult,
} from "./core_types.js";

// Session 69: Export SLA Policy and Statutory Exemption Types
export type {
  SlaExemptionReason,
  EnterpriseSlaPolicyConfig,
  SlaPolicyEvaluationResult,
} from "./core_types.js";

// Session 72/73: Export ADR-004 Dynamic Fee Floor Report & Mempool Load Oracle Types & Functions
export {
  generateDynamicFeeReport,
  resolveSystemLoadFromMempool,
  loadFactorFromMempoolPercentile,
  getRailDefaultFlatFloor,
  calculateVolumeDecayedBps,
  selectVolumeDecayTier,
  calibrateRailFloorFromMeasuredCost,
  VOLUME_TIER_THRESHOLDS_SAT,
  TIER_HYSTERESIS_BPS,
  calculateDynamicFee,
} from "./fee_calculator.js";
export {
  PAYSTACK_ZA,
  OPS_BUCKET_BPS,
  paystackFeeZar,
  paystackFeeBps,
  paystackGrossUpZar,
  fullyLoadedCogs,
  fullyLoadedFloorZar,
  opsBucketMargin,
  crossoverTicketZar,
} from "./payment_costs.js";
export type {
  PaymentChannel,
  OperatingCostInputs,
  CogsBreakdown,
  OpsBucketMargin,
} from "./payment_costs.js";
export type {
  DynamicSettlementEvent,
  DynamicFeeBreakdownByRail,
  DynamicFeeReport,
  MempoolFeeSample,
  LoadOracleAdapterConfig,
} from "./core_types.js";
export { RoundhouseClient, RoundhouseUnsupportedError } from './roundhouse_client.js';
export type { RoundhouseEndpoint, RoundhouseSettlementEvent, VerifiedByConxianCertificate, RoundhouseClientConfig } from './roundhouse_client.js';

// Session 76: Export Decentralized System Readiness, Issue Fallback & Opportunity Types & Functions
export {
  evaluateSystemReadiness,
  resolveIssueFallback,
  scoreBusinessOpportunity,
  DEFAULT_RAIL_PROFILES,
} from "./decentralized_systems.js";
export type {
  DecentralizedSystemRail,
  SystemReadinessTier,
  DecentralizedSystemReadinessInput,
  DecentralizedSystemReadinessReport,
  IssueFallbackEvaluation,
  BusinessOpportunityInput,
  BusinessOpportunityScorecard,
} from "./core_types.js";

// Session 77: M2M (machine-to-machine) service authentication
export {
  MachineTokenAuthority,
  M2M_TOKEN_ALG,
  M2M_EDDSA_ALG,
  generateEd25519SigningKey,
  bearerFromHeader,
} from "./m2m_auth.js";
export type {
  MachineClient,
  SigningKey,
  SigningKeyStatus,
  M2MAlg,
  TokenClaims,
  IssuedToken,
  VerifyFailure,
  VerifyResult,
  AuthorityOptions,
} from "./m2m_auth.js";

// Session 77: verification of the ORGANIZATION M2M service JWTs (conxius-platform contract)
export {
  verifyOrgM2mJwt,
  parseOrgBearer,
  ORG_M2M_ALG,
  ORG_M2M_TYP,
  ORG_JWT_SERVICE_IDS,
  ORG_KNOWN_SCOPES,
  ORG_SERVICE_PERMISSIONS,
} from "./org_m2m.js";
export type { OrgM2mConfig, OrgM2mResult, OrgM2mFailure } from "./org_m2m.js";

// Protocol fee settlement planning (TREASURY-VAULT routing + 50/30/20 sweep)
export { buildProtocolFeeSettlement, planTreasuryUtilisation, TREASURY_PURPOSES } from "../packages/market-settlement/src/protocol_fee_settlement.js";
export type {
  FeeSettlementConfig,
  FeeSettlementInput,
  ProtocolFeeSettlementPlan,
  RolePrincipal,
  SettlementInstruction,
  SettlementRole,
  TreasuryUtilisationLine,
  TreasuryUtilisationPlan,
  VaultSweepPlan,
} from "../packages/market-settlement/src/protocol_fee_settlement.js";
export {
  buildRevenueShareAssignment,
  assignmentProgress,
  ASSIGNABLE_BUCKET,
} from "./revenue_share_assignment.js";
export type {
  RevenueShareAssignment,
  AssignmentResult,
  AssignedLeg,
  AssignmentBucket,
} from "./revenue_share_assignment.js";

// Unified logistics surface (provider-neutral quote/book/track/cancel; no custody)
export {
  LOGISTICS_SURFACE_PROFILE,
  DEFAULT_LOGISTICS_QUOTE_TTL_MS,
  DEFAULT_LOGISTICS_MAX_QUOTES,
  DEFAULT_LOGISTICS_MAX_SHIPMENTS,
  LOGISTICS_MAX_IDENTIFIER_BYTES,
  LOGISTICS_MAX_TEXT_BYTES,
  SHIPMENT_STATUSES,
  LogisticsSurface,
} from "./logistics_surface.js";
export type {
  LogisticsProvider,
  LogisticsQuote,
  LogisticsQuoteRequest,
  LogisticsSurfaceOptions,
  Parcel,
  PostalAddress,
  Shipment,
  ShipmentStatus,
  TrackingEvent,
} from "./logistics_surface.js";
