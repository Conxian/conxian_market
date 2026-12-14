// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Conxian Labs (Pty) Ltd
//
// Part of the @conxian/market-sdk revenue moat. This file is licensed
// AGPL-3.0-or-later, NOT MIT: see LICENSING.md. Running a modified version
// of this file as a network service obliges you to offer the corresponding
// source to your users (AGPL-3.0 section 13), or to obtain a commercial
// licence from Conxian Labs.
/**
 * ERC-8183 Job Card Escrow & Programmable Settlement Engine.
 *
 * Implements non-custodial programmable escrow lifecycle for autonomous AI agent labor
 * per ERC-8183 / CJCS specifications in docs/knowledge_base/trust_tier_pricing.md
 * and docs/knowledge_base/operating_manual.md.
 */

import {
  TrustTier,
  SettlementRail,
  JobCardStatus,
  type JobCard,
  type AttestationCertificate,
  type SlaTemplate,
} from "../../../src/core_types.js";
import { SlaEngine, type SlaEvaluationResult } from "../../../src/sla_engine.js";
import { BosYieldSplitter, type YieldSplit } from "./bos_yield_splitter.js";
import type { FeeProduct } from "../../../src/fee_product.js";
import {
  buildProtocolFeeSettlement,
  type FeeSettlementConfig,
  type ProtocolFeeSettlementPlan,
} from "./protocol_fee_settlement.js";
import {
  MarketAgnosticRouter,
  type M2mRouteResult,
  type NonCustodialSettlementRequest,
} from "../../../src/market_agnostic_router.js";

/** Fail-closed default: no principal configured, so the plan is not settleable. */
const UNCONFIGURED_SETTLEMENT: FeeSettlementConfig = {
  builder: { role: "BUILDER" },
  vault: { role: "TREASURY_VAULT" },
  operations: { role: "OPERATIONS" },
  founders: { role: "FOUNDERS" },
  ecosystem: { role: "ECOSYSTEM" },
};

export enum EscrowState {
  Open = "OPEN",
  Submitted = "SUBMITTED",
  Released = "RELEASED",
  Disputed = "DISPUTED",
  Refunded = "REFUNDED",
}

export interface EscrowCreationParams {
  jobId: string;
  clientDid: string;
  agentProviderDid: string;
  evaluatorDid?: string;
  budgetSat: bigint;
  deadlineTimestamp: number;
  tier: TrustTier;
  rail: SettlementRail;
  preferredProtocol?: string;
  slaTemplate?: SlaTemplate;
  clientWalletAddress?: string;
}

export interface JobOutputSubmission {
  jobId: string;
  outputHash: string;
  outputPayload?: string;
  completedAtTimestamp: number;
  attestation?: AttestationCertificate;
}

export interface EscrowReleaseResult {
  jobId: string;
  status: EscrowState;
  grossBudgetSat: bigint;
  /** The platform's take: 10% of gross on a matched job (ADR-007). */
  feeSat: bigint;
  /** Builder payout: `gross − take` (90% on a matched job). */
  netPayoutSat: bigint;
  product: FeeProduct;
  yieldSplit: YieldSplit;
  /**
   * The complete recipient instruction set (builder + vault intake + 50/30/20
   * sweep), so no leg is dropped. `isSettleable` is false while any role
   * principal is unconfigured (fail-closed).
   */
  settlementPlan: ProtocolFeeSettlementPlan;
  m2mRoute: M2mRouteResult;
  slaResult: SlaEvaluationResult;
  releasedAt: number;
}

export interface EscrowRefundResult {
  jobId: string;
  status: EscrowState;
  refundAmountSat: bigint;
  bountyAmountSat: bigint;
  m2mRoute: M2mRouteResult;
  slaResult: SlaEvaluationResult;
  refundedAt: number;
  reason: string;
}

export interface EscrowReconciliationResult {
  jobId: string;
  isReconciled: boolean;
  onChainState: EscrowState;
  jobCardStatus: JobCardStatus;
  discrepancies: string[];
  reconciledAtIso: string;
}

export interface EscrowRecord {
  jobId: string;
  clientDid: string;
  agentProviderDid: string;
  evaluatorDid: string;
  budgetSat: bigint;
  deadlineTimestamp: number;
  tier: TrustTier;
  rail: SettlementRail;
  preferredProtocol?: string;
  clientWalletAddress?: string;
  state: EscrowState;
  createdAt: number;
  submission?: JobOutputSubmission;
  releaseResult?: EscrowReleaseResult;
  refundResult?: EscrowRefundResult;
}

export class JobCardEscrowEngine {
  private escrows: Map<string, EscrowRecord> = new Map();
  private slaEngine: SlaEngine;

  constructor(slaEngine?: SlaEngine) {
    this.slaEngine = slaEngine || new SlaEngine();
  }

  /**
   * Create a new non-custodial ERC-8183 Job Card Escrow.
   */
  createEscrow(params: EscrowCreationParams): EscrowRecord {
    if (this.escrows.has(params.jobId)) {
      throw new Error(`Escrow already exists for jobId: ${params.jobId}`);
    }

    if (params.budgetSat <= 0n) {
      throw new Error("Budget must be greater than zero satoshis");
    }

    // Zero custody validation
    const zeroCustodyReq: NonCustodialSettlementRequest = {
      id: `escrow-req-${params.jobId}`,
      sourceWalletAddress: params.clientWalletAddress || params.clientDid,
      destinationWalletAddress: params.agentProviderDid,
      amountSat: params.budgetSat,
      rail: params.rail,
      preferredDefiProtocol: params.preferredProtocol,
      isClientKeyIsolated: true,
      storesClientDataOnHub: false,
    };

    const validation = MarketAgnosticRouter.validateZeroCustody(zeroCustodyReq);
    if (!validation.isZeroCustodyCompliant) {
      throw new Error(`Zero-custody validation failed: ${validation.violations.join(", ")}`);
    }

    const record: EscrowRecord = {
      jobId: params.jobId,
      clientDid: params.clientDid,
      agentProviderDid: params.agentProviderDid,
      evaluatorDid: params.evaluatorDid || "did:conxian:evaluator:default",
      budgetSat: params.budgetSat,
      deadlineTimestamp: params.deadlineTimestamp,
      tier: params.tier,
      rail: params.rail,
      preferredProtocol: params.preferredProtocol,
      clientWalletAddress: params.clientWalletAddress,
      state: EscrowState.Open,
      createdAt: Date.now(),
    };

    this.escrows.set(params.jobId, record);
    return record;
  }

  /**
   * Submit job completion output by agent provider.
   */
  submitJobOutput(submission: JobOutputSubmission): EscrowRecord {
    const record = this.escrows.get(submission.jobId);
    if (!record) {
      throw new Error(`Escrow not found for jobId: ${submission.jobId}`);
    }

    if (record.state !== EscrowState.Open) {
      throw new Error(`Cannot submit output for escrow in state: ${record.state}`);
    }

    if (!submission.outputHash) {
      throw new Error("Output hash is required for submission");
    }

    record.submission = submission;
    record.state = EscrowState.Submitted;
    return record;
  }

  /**
   * Evaluate SLA and release escrow funds.
   *
   * A job card is a matched job (ADR-007): the platform take is 10% of gross,
   * the builder keeps 90%, and the take is split 50/30/20 via TREASURY-VAULT.
   * The full recipient instruction set is returned in `settlementPlan`, so the
   * treasury and ecosystem legs are no longer dropped.
   */
  evaluateAndRelease(
    jobId: string,
    currentTimeIso: string,
    options?: {
      actualTrustTier?: TrustTier;
      settlementConfig?: FeeSettlementConfig;
      /** Override the matched-job take (basis points). Defaults to 10%. */
      matchedJobTakeBps?: number;
    }
  ): EscrowReleaseResult {
    const record = this.escrows.get(jobId);
    if (!record) {
      throw new Error(`Escrow not found for jobId: ${jobId}`);
    }

    if (record.state !== EscrowState.Submitted && record.state !== EscrowState.Open) {
      throw new Error(`Cannot release escrow in state: ${record.state}`);
    }

    const completedAtIso = record.submission
      ? new Date(record.submission.completedAtTimestamp).toISOString()
      : currentTimeIso;

    // SLA Evaluation
    const mockJobCard: JobCard = {
      id: record.jobId,
      title: `Job ${record.jobId}`,
      description: "M2M Agent Labor Task",
      bountySat: record.budgetSat,
      rail: record.rail,
      tier: record.tier,
      status: JobCardStatus.Completed,
      createdAt: record.createdAt,
      deadline: record.deadlineTimestamp,
    };

    const slaResult = this.slaEngine.evaluateJobCard(mockJobCard, currentTimeIso, {
      lastActivityTimeIso: completedAtIso,
      actualTrustTier: options?.actualTrustTier || record.tier,
    });

    // Two-product take: a job card is a matched job (10% take, builder 90%).
    const yieldSplit = BosYieldSplitter.calculateYieldSplit(record.budgetSat, {
      product: "matched_job",
      matchedJobTakeBps: options?.matchedJobTakeBps,
    });
    const feeSat = yieldSplit.takeSat;
    const netPayoutSat = yieldSplit.builderSat;

    // The complete settlement plan (builder + vault intake + sweep), fail-closed
    // until the role principals are configured. This is what stops the treasury
    // and ecosystem legs being dropped.
    const settlementPlan = buildProtocolFeeSettlement(
      {
        settlementId: record.jobId,
        rail: record.rail,
        tier: record.tier,
        grossAmountSat: record.budgetSat,
        product: "matched_job",
        matchedJobTakeBps: options?.matchedJobTakeBps,
      },
      options?.settlementConfig ?? UNCONFIGURED_SETTLEMENT,
    );

    // Route Non-Custodial M2M Payment for the builder's direct payout.
    const m2mRoute = MarketAgnosticRouter.routeM2mSettlement(
      record.clientDid,
      record.agentProviderDid,
      netPayoutSat,
      record.rail,
      record.preferredProtocol
    );

    const releaseResult: EscrowReleaseResult = {
      jobId: record.jobId,
      status: EscrowState.Released,
      grossBudgetSat: record.budgetSat,
      feeSat,
      netPayoutSat,
      product: yieldSplit.product,
      yieldSplit,
      settlementPlan,
      m2mRoute,
      slaResult,
      releasedAt: Date.now(),
    };

    record.state = EscrowState.Released;
    record.releaseResult = releaseResult;
    return releaseResult;
  }

  /**
   * Dispute escrow and issue non-custodial refund / auto-bounty.
   */
  disputeAndRefund(
    jobId: string,
    reason: string,
    currentTimeIso: string
  ): EscrowRefundResult {
    const record = this.escrows.get(jobId);
    if (!record) {
      throw new Error(`Escrow not found for jobId: ${jobId}`);
    }

    if (record.state === EscrowState.Released || record.state === EscrowState.Refunded) {
      throw new Error(`Cannot dispute escrow in final state: ${record.state}`);
    }

    const mockJobCard: JobCard = {
      id: record.jobId,
      title: `Job ${record.jobId}`,
      description: "M2M Agent Labor Task",
      bountySat: record.budgetSat,
      rail: record.rail,
      tier: record.tier,
      status: JobCardStatus.Disputed,
      createdAt: record.createdAt,
      deadline: record.deadlineTimestamp,
    };

    const slaResult = this.slaEngine.evaluateJobCard(mockJobCard, currentTimeIso, {
      disputeCount: 1,
    });

    // Auto-bounty or gap card penalty calculation
    const bountyAmountSat = slaResult.triggeredRules.length === 0 ? 0n : (record.budgetSat * 10n) / 100n; // 10% penalty
    const refundAmountSat = record.budgetSat - bountyAmountSat;

    const m2mRoute = MarketAgnosticRouter.routeM2mSettlement(
      record.agentProviderDid,
      record.clientDid,
      refundAmountSat,
      record.rail,
      record.preferredProtocol
    );

    const refundResult: EscrowRefundResult = {
      jobId: record.jobId,
      status: EscrowState.Refunded,
      refundAmountSat,
      bountyAmountSat,
      m2mRoute,
      slaResult,
      refundedAt: Date.now(),
      reason,
    };

    record.state = EscrowState.Refunded;
    record.refundResult = refundResult;
    return refundResult;
  }

  /**
   * Reconcile job card escrow state against expected status and on-chain contract state.
   */
  reconcileJobCardEscrow(
    jobId: string,
    expectedStatus?: JobCardStatus,
    timestampIso = new Date().toISOString()
  ): EscrowReconciliationResult {
    const record = this.escrows.get(jobId);
    if (!record) {
      return {
        jobId,
        isReconciled: false,
        onChainState: EscrowState.Open,
        jobCardStatus: expectedStatus || JobCardStatus.Open,
        discrepancies: [`Escrow record not found for jobId: ${jobId}`],
        reconciledAtIso: timestampIso,
      };
    }

    const discrepancies: string[] = [];
    let isReconciled = true;

    // Check status mapping
    if (expectedStatus) {
      if (record.state === EscrowState.Released && expectedStatus !== JobCardStatus.Completed) {
        discrepancies.push(`State mismatch: Escrow released but job card status is ${expectedStatus}`);
        isReconciled = false;
      }
      if (record.state === EscrowState.Refunded && expectedStatus !== JobCardStatus.Disputed && expectedStatus !== JobCardStatus.Cancelled) {
        discrepancies.push(`State mismatch: Escrow refunded but job card status is ${expectedStatus}`);
        isReconciled = false;
      }
    }

    return {
      jobId,
      isReconciled,
      onChainState: record.state,
      jobCardStatus: expectedStatus || (record.state === EscrowState.Released ? JobCardStatus.Completed : JobCardStatus.Open),
      discrepancies,
      reconciledAtIso: timestampIso,
    };
  }

  /**
   * Fetch an existing escrow record by ID.
   */
  getEscrowRecord(jobId: string): EscrowRecord | undefined {
    return this.escrows.get(jobId);
  }

  /**
   * List all stored escrow records.
   */
  listEscrows(): EscrowRecord[] {
    return Array.from(this.escrows.values());
  }
}
