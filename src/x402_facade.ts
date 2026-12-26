// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Conxian Labs (Pty) Ltd
//
// Links the AGPL enforcement path (escrow / protocol-fee / trust-tier gating),
// so this file is AGPL-3.0-or-later. See LICENSING.md.

/**
 * x402 (HTTP 402 Payment Required) facade over the ERC-8183/CJCS escrow engine.
 *
 * Bridges the broader agent-commerce ecosystem (Coinbase x402, OKX Agent
 * Payments Protocol, XRPL Agent Commerce, Nevermined, MoltJobs) onto Conxian's
 * non-custodial escrow + SLA substrate. A job card's bounty is exposed as an
 * x402 payment demand; a validated payment receipt maps to the escrow budget
 * lock (EscrowState::Open), keeping ERC-8183/CJCS as the on-chain escrow layer.
 *
 * Now expanded with Attestation-Backed x402 Verification & Trust Layer Proofs.
 */

import { createHash } from "node:crypto";
import type { AttestationCertificate, JobCard, SettlementRail, TrustTier } from "./core_types.js";
import { SettlementRail as Rail, TrustTier as Tier } from "./core_types.js";
import type { EscrowCreationParams, EscrowRecord } from "../packages/market-settlement/src/job_card_escrow.js";
import { JobCardEscrowEngine } from "../packages/market-settlement/src/job_card_escrow.js";
import { BosYieldSplitter } from "../packages/market-settlement/src/bos_yield_splitter.js";
import { GatewayVerifier } from "./verification.js";

export const X402_SCHEME = "x402" as const;
export const X402_CURRENCY = "sats" as const;

/** x402 payment demand (HTTP 402 response body) for an agent-labor job. */
export interface X402PaymentDemand {
  scheme: "x402";
  /** Bounty in satoshis as a decimal string (bigint-safe over JSON). */
  amount: string;
  currency: "sats";
  /** Payment pointer for the escrow resource. */
  paymentPointer: string;
  /** Echoed resource/job id. */
  resourceId: string;
  description?: string;
  expiresAt?: number;
  /** Target settlement rail. */
  rail?: SettlementRail;
}

/** Caller-supplied receipt fields; not independently verified payment evidence. */
export interface X402PaymentReceipt {
  demandId: string;
  transactionId: string;
  amountSat: string;
  paidAt: number;
  payerDid: string;
}

/** Unsigned local correlation record, not a payment/finality or issuer signature proof. */
export interface X402TrustProofArtifact {
  artifactKind: "local-correlation-record/v1";
  paymentVerified: false;
  proofId: string;
  jobId: string;
  demandId: string;
  transactionId: string;
  payerDid: string;
  agentProviderDid: string;
  verifiedTier: TrustTier;
  verifiedAt: number;
  attestationVerified: boolean;
  attestationSummary: string;
  proofHash: string;
  issuer: "conxian.org/trust-layer";
}

/** Result of attestation-backed x402 payment verification. */
export interface X402AttestationVerificationResult {
  valid: boolean;
  demand: X402PaymentDemand;
  receipt: X402PaymentReceipt;
  verifiedTier: TrustTier;
  attestationValid: boolean;
  trustProof: X402TrustProofArtifact;
  error?: string;
}

/** Build an x402 payment demand from a job card's bounty and optional rail. */
export function jobCardToDemand(
  job: Pick<JobCard, "id" | "title" | "description" | "bountySat" | "deadline">,
  rail?: SettlementRail
): X402PaymentDemand {
  if (job.bountySat <= 0n) {
    throw new Error("Bounty must be greater than zero satoshis");
  }
  const railQuery = rail ? `?rail=${rail}` : "";
  return {
    scheme: X402_SCHEME,
    amount: job.bountySat.toString(),
    currency: X402_CURRENCY,
    paymentPointer: `$conxian.com/market/job/${job.id}${railQuery}`,
    resourceId: job.id,
    description: job.description || job.title,
    expiresAt: job.deadline,
    rail,
  };
}

/** Build multi-rail x402 payment demands for a set of settlement rails. */
export function jobCardToMultiRailDemands(
  job: Pick<JobCard, "id" | "title" | "description" | "bountySat" | "deadline">,
  rails: SettlementRail[]
): X402PaymentDemand[] {
  return rails.map((rail) => jobCardToDemand(job, rail));
}

/** Check receipt field consistency only. This does not verify network payment/finality. */
export function verifyPaymentReceipt(
  demand: X402PaymentDemand,
  receipt: X402PaymentReceipt
): boolean {
  if (receipt.demandId !== demand.resourceId) return false;
  if (receipt.amountSat !== demand.amount) return false;
  if (receipt.payerDid.length === 0 || receipt.transactionId.length === 0) {
    return false;
  }
  if (demand.expiresAt !== undefined && receipt.paidAt > demand.expiresAt) {
    return false;
  }
  return true;
}

/**
 * Verify x402 payment receipt accompanied by a hardware/enclave attestation certificate.
 * Requires a validating backend; returns an unsigned local correlation record.
 * Certificate verification does not establish receipt payment or transaction binding.
 */
export async function verifyPaymentReceiptWithAttestation(
  demand: X402PaymentDemand,
  receipt: X402PaymentReceipt,
  cert: AttestationCertificate,
  agentProviderDid: string,
  verifier?: GatewayVerifier
): Promise<X402AttestationVerificationResult> {
  const isReceiptValid = verifyPaymentReceipt(demand, receipt);
  if (!isReceiptValid) {
    const fallbackProof = createTrustProofArtifact(
      demand,
      receipt,
      agentProviderDid,
      Tier.ObserverOnly,
      false,
      "Receipt mismatch or expired"
    );
    return {
      valid: false,
      demand,
      receipt,
      verifiedTier: Tier.ObserverOnly,
      attestationValid: false,
      trustProof: fallbackProof,
      error: "x402 payment receipt does not match demand or is expired",
    };
  }

  let verifiedTier: TrustTier = Tier.ObserverOnly;
  let attestationValid = false;

  if (verifier) {
    try {
      const res = await verifier.verifyAttestation(cert);
      if (res.valid === true && [Tier.Expedient, Tier.Managed, Tier.Strict].includes(res.tier)) {
        verifiedTier = res.tier;
        attestationValid = true;
      }
    } catch {
      // Missing/rejected/unavailable verifier cannot fall back to proof strings.
    }
  }

  const summary = attestationValid
    ? `Attestation verified at TrustTier: ${verifiedTier}`
    : "Attestation unverified; no validating backend evidence";

  const trustProof = createTrustProofArtifact(
    demand,
    receipt,
    agentProviderDid,
    verifiedTier,
    attestationValid,
    summary
  );

  return {
    valid: isReceiptValid && attestationValid,
    demand,
    receipt,
    verifiedTier,
    attestationValid,
    trustProof,
  };
}

/** Hash a local record. Caller fields and this checksum are not signed authority. */
export function createTrustProofArtifact(
  demand: X402PaymentDemand,
  receipt: X402PaymentReceipt,
  agentProviderDid: string,
  verifiedTier: TrustTier,
  attestationVerified: boolean,
  summary: string
): X402TrustProofArtifact {
  const verifiedAt = Date.now();
  const proofId = `proof-x402-${demand.resourceId}-${verifiedAt}`;
  const rawData = JSON.stringify([
    "CONXIAN-X402-CORRELATION/v1", proofId, demand, receipt,
    agentProviderDid, verifiedTier, attestationVerified, summary, verifiedAt,
  ]);
  const proofHash = `0x${createHash("sha256").update(rawData).digest("hex")}`;

  return {
    artifactKind: "local-correlation-record/v1",
    paymentVerified: false,
    proofId,
    jobId: demand.resourceId,
    demandId: demand.resourceId,
    transactionId: receipt.transactionId,
    payerDid: receipt.payerDid,
    agentProviderDid,
    verifiedTier,
    verifiedAt,
    attestationVerified,
    attestationSummary: summary,
    proofHash,
    issuer: "conxian.org/trust-layer",
  };
}

/** Convert a valid (demand, receipt) pair into escrow budget-lock params. */
export function toEscrowParams(
  demand: X402PaymentDemand,
  receipt: X402PaymentReceipt,
  agentProviderDid: string,
  rail: EscrowCreationParams["rail"],
  tier: EscrowCreationParams["tier"]
): EscrowCreationParams {
  if (!verifyPaymentReceipt(demand, receipt)) {
    throw new Error("x402 payment receipt does not match the demand");
  }
  return {
    jobId: demand.resourceId,
    clientDid: receipt.payerDid,
    agentProviderDid,
    budgetSat: BigInt(demand.amount),
    deadlineTimestamp: demand.expiresAt ?? 0,
    tier,
    rail: demand.rail ?? rail,
  };
}

/** In-memory escrow bookkeeping; these methods do not submit or verify on-chain locks. */
export class X402EscrowGateway {
  constructor(private readonly escrowEngine: JobCardEscrowEngine) {}

  /** Lock escrow budget upon receiving a valid x402 payment receipt. */
  processPaymentAndLockEscrow(
    demand: X402PaymentDemand,
    receipt: X402PaymentReceipt,
    agentProviderDid: string,
    rail: SettlementRail,
    tier: TrustTier
  ): EscrowRecord {
    const params = toEscrowParams(demand, receipt, agentProviderDid, rail, tier);
    return this.escrowEngine.createEscrow(params);
  }

  /**
   * Lock escrow budget upon receiving a valid x402 payment receipt AND verifying
   * hardware/enclave attestation certificate. Attaches trust proof artifact.
   */
  async processPaymentAndLockEscrowWithAttestation(
    demand: X402PaymentDemand,
    receipt: X402PaymentReceipt,
    agentProviderDid: string,
    rail: SettlementRail,
    cert: AttestationCertificate,
    verifier?: GatewayVerifier
  ): Promise<{ escrowRecord: EscrowRecord; trustProof: X402TrustProofArtifact }> {
    const verificationResult = await verifyPaymentReceiptWithAttestation(
      demand,
      receipt,
      cert,
      agentProviderDid,
      verifier
    );

    if (!verificationResult.valid) {
      throw new Error(
        `Attestation-backed x402 payment verification failed: ${verificationResult.error || "Invalid attestation"}`
      );
    }

    const escrowRecord = this.processPaymentAndLockEscrow(
      demand,
      receipt,
      agentProviderDid,
      rail,
      verificationResult.verifiedTier
    );

    return {
      escrowRecord,
      trustProof: verificationResult.trustProof,
    };
  }

  /** Preview the take split for an x402 demand (a rail call by default). */
  previewYieldSplit(demand: X402PaymentDemand, product: "rail" | "matched_job" = "rail") {
    const grossAmount = BigInt(demand.amount);
    return BosYieldSplitter.calculateYieldSplit(grossAmount, {
      product,
      tier: Tier.Managed,
      rail: demand.rail ?? Rail.Lightning,
    });
  }
}
