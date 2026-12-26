// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Conxian Labs (Pty) Ltd
//
// Settlement surface of the Conxian Market package: settlement orchestration,
// escrow, protocol-fee enforcement, trust-tier gating, and the x402 / MCP-402 /
// MPP / Lightning rails. Every module here links the AGPL enforcement path, so
// the whole surface is AGPL-3.0-or-later (see LICENSING.md).
//
// The MIT adoption core is the package root, `@conxian/market-sdk`; this file
// is published as `@conxian/market-sdk/settlement`.

export { SettlementOrchestrator } from "./settlement.js";
export type { SettlementProofVerificationResult } from "./settlement.js";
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
export { ConxianMarketSDK } from "./sdk_bridge.js";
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

// The AGPL surface also re-exports the MIT adoption core, so a single import
// gives a settlement host everything it needs. The core files stay MIT.
export * from "./index.js";
