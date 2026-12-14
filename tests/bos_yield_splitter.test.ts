import { describe, expect, it } from "vitest";
import { BosYieldSplitter } from "../packages/market-settlement/src/bos_yield_splitter";
import { SettlementRail, TrustTier } from "../src/core_types";

describe("BosYieldSplitter", () => {
  it("calculates the take split for a matched job (10% take, builder keeps 90%)", () => {
    const grossSat = 1_000_000n; // 1M sats
    // No product/signals given => fail-closed to the matched-job rate.
    const split = BosYieldSplitter.calculateYieldSplit(grossSat);

    expect(split.grossAmountSat).toBe(1_000_000n);
    expect(split.product).toBe("matched_job");
    expect(split.builderSat).toBe(900_000n);  // 90%
    expect(split.takeSat).toBe(100_000n);     // 10%
    expect(split.operationsSat).toBe(50_000n); // 50% of the take
    expect(split.foundersSat).toBe(30_000n);   // 30% of the take
    expect(split.ecosystemSat).toBe(20_000n);  // 20% of the take
    expect(split.operationsSat + split.foundersSat + split.ecosystemSat).toBe(split.takeSat);
    expect(split.builderSat + split.takeSat).toBe(grossSat);
  });

  it("prices a raw rail call with the ADR-005 dynamic fee", () => {
    const grossSat = 1_000_000n;
    const split = BosYieldSplitter.calculateYieldSplit(grossSat, {
      product: "rail",
      tier: TrustTier.Expedient,
      rail: SettlementRail.Lightning,
    });
    expect(split.product).toBe("rail");
    // 50 bps of 1,000,000 = 5,000 sat (above the Lightning floor).
    expect(split.takeSat).toBe(5_000n);
    expect(split.builderSat).toBe(995_000n);
    expect(split.operationsSat).toBe(2_500n);
    expect(split.foundersSat).toBe(1_500n);
    expect(split.ecosystemSat).toBe(1_000n);
  });

  it("has no second fee regime — the protocol fee lives only in fee_calculator (ADR-005)", () => {
    // The former static 2.0/1.5/1.0% decay was removed: there must be no
    // rate-computing surface left on the BOS splitter.
    const surface = BosYieldSplitter as unknown as Record<string, unknown>;
    expect(surface.getEffectiveFeeRateBps).toBeUndefined();
    expect(surface.distributeProtocolFee).toBeUndefined();
  });

  it("applies the ADR-007 matched-job take: 90/10, then 50/30/20 on the take", () => {
    const grossSat = 10_000_000n; // 10M sats
    const split = BosYieldSplitter.calculateYieldSplit(grossSat);

    expect(split.builderSat).toBe(9_000_000n);        // builder keeps 90%
    expect(split.takeSat).toBe(1_000_000n);           // platform take 10%
    expect(split.operationsSat).toBe(500_000n);       // 50% of take
    expect(split.foundersSat).toBe(300_000n);         // 30% of take
    expect(split.ecosystemSat).toBe(200_000n);        // 20% of take
    expect(split.builderSat + split.takeSat).toBe(grossSat);
    expect(split.operationsSat + split.foundersSat + split.ecosystemSat).toBe(split.takeSat);
  });

  it("evaluates founder vesting, performance caps, and emergency limits", () => {
    // Case 1: Pre-cliff (<12 months)
    const preCliff = BosYieldSplitter.evaluateFounderVesting({
      monthsElapsed: 6,
      totalAllocatedSat: 12_000_000n,
      monthlyBaseCapSat: 100_000n,
      daoBonusSat: 50_000n,
      escrowSat: 200_000n,
    });

    expect(preCliff.isVested).toBe(false);
    expect(preCliff.authorizedMonthlyBaseSat).toBe(0n);
    expect(preCliff.violations.length).toBeGreaterThan(0);

    // Case 2: Post-cliff (24 months = 50% vested) with bonus cap breach & valid escrow
    const postCliff = BosYieldSplitter.evaluateFounderVesting({
      monthsElapsed: 24,
      totalAllocatedSat: 12_000_000n,
      monthlyBaseCapSat: 100_000n,
      daoBonusSat: 150_000n, // Exceeds 100K base cap
      escrowSat: 500_000n,   // Within 600K limit (6 * 100K)
    });

    expect(postCliff.isVested).toBe(true);
    expect(postCliff.vestedRatio).toBe(0.5);
    expect(postCliff.vestedAmountSat).toBe(6_000_000n);
    expect(postCliff.authorizedBonusSat).toBe(100_000n); // Capped at 100K
    expect(postCliff.isEscrowWithinLimit).toBe(true);
    expect(postCliff.violations).toContain("DAO bonus capped at 50% of total monthly compensation");
  });

  it("verifies Sovereign OS Thin Orchestrator and BYOK security policy", () => {
    // Compliant edge agent
    const validAgent = BosYieldSplitter.verifyInferencePolicy({
      isCentralizedInference: false,
      handlesPrivateKeys: true,
      usesMcpHandoff: true,
      usesEnclaveSdk: true,
    });

    expect(validAgent.compliant).toBe(true);
    expect(validAgent.violations.length).toBe(0);

    // Non-compliant centralized agent with raw key handling
    const invalidAgent = BosYieldSplitter.verifyInferencePolicy({
      isCentralizedInference: true,
      handlesPrivateKeys: true,
      usesMcpHandoff: false,
      usesEnclaveSdk: false,
    });

    expect(invalidAgent.compliant).toBe(false);
    expect(invalidAgent.violations).toContain("Centralized heavy AI inference prohibited; must run at edge or via user keys");
    expect(invalidAgent.violations).toContain("Agent handoffs must use Model Context Protocol (MCP)");
    expect(invalidAgent.violations).toContain("Sensitive key handling requires conxius-enclave-sdk integration");
  });

  it("validates Treasury Multi-Sig 48-Hour Timelock & Signature Quorum", () => {
    const nowIso = "2026-09-08T12:00:00Z";
    const earlyExecutionIso = "2026-09-09T12:00:00Z"; // only 24 hours
    const validExecutionIso = "2026-09-10T12:00:00Z"; // 48 hours

    // High-value transfer ($100K = 200M sats > 100M sats threshold) with early execution and insufficient signers
    const invalidTransfer = BosYieldSplitter.validateTimelockAndMultisig({
      transactionId: "TX-TREASURY-001",
      proposedByDid: "did:conxian:treasurer",
      amountSat: 200_000_000n,
      targetAddress: "0xec23...",
      purpose: "RWA Allocation",
      proposedAtTimestampIso: nowIso,
      executionTimestampIso: earlyExecutionIso,
      signerSignatures: ["sig1", "sig2"], // Only 2 signers (needs 3)
    });

    expect(invalidTransfer.requiresTimelock).toBe(true);
    expect(invalidTransfer.timelockSatisfied).toBe(false);
    expect(invalidTransfer.signerQuorumMet).toBe(false);
    expect(invalidTransfer.authorized).toBe(false);
    expect(invalidTransfer.violations.length).toBe(2);

    // Valid high-value transfer meeting timelock and 3-of-5 multisig
    const validTransfer = BosYieldSplitter.validateTimelockAndMultisig({
      transactionId: "TX-TREASURY-002",
      proposedByDid: "did:conxian:treasurer",
      amountSat: 200_000_000n,
      targetAddress: "0xec23...",
      purpose: "RWA Allocation",
      proposedAtTimestampIso: nowIso,
      executionTimestampIso: validExecutionIso,
      signerSignatures: ["sig1", "sig2", "sig3"],
    });

    expect(validTransfer.requiresTimelock).toBe(true);
    expect(validTransfer.timelockSatisfied).toBe(true);
    expect(validTransfer.signerQuorumMet).toBe(true);
    expect(validTransfer.authorized).toBe(true);
    expect(validTransfer.violations.length).toBe(0);
  });

  it("processes Founder Compensation Escrow Payouts with vesting and DAO bonus caps", () => {
    // Post-cliff (24 months = 50% vested) with DAO bonus approval
    const validPayout = BosYieldSplitter.processFounderEscrowPayout({
      founderId: "did:founder:alice",
      totalAllocatedSat: 24_000_000n,
      monthsElapsed: 24,
      monthlyBaseCapSat: 200_000n,
      requestedBonusSat: 100_000n,
      daoApprovedBonus: true,
      escrowBalanceSat: 1_000_000n, // Within 1.2M limit (6 * 200K)
    });

    expect(validPayout.isVested).toBe(true);
    expect(validPayout.vestedAmountSat).toBe(12_000_000n);
    expect(validPayout.authorizedMonthlyBaseSat).toBe(200_000n);
    expect(validPayout.authorizedBonusSat).toBe(100_000n);
    expect(validPayout.totalPayoutSat).toBe(300_000n);
    expect(validPayout.isEscrowWithinLimit).toBe(true);
    expect(validPayout.violations.length).toBe(0);

    // Rejected bonus without DAO vote
    const unapprovedBonusPayout = BosYieldSplitter.processFounderEscrowPayout({
      founderId: "did:founder:bob",
      totalAllocatedSat: 24_000_000n,
      monthsElapsed: 24,
      monthlyBaseCapSat: 200_000n,
      requestedBonusSat: 100_000n,
      daoApprovedBonus: false,
      escrowBalanceSat: 1_000_000n,
    });

    expect(unapprovedBonusPayout.authorizedBonusSat).toBe(0n);
    expect(unapprovedBonusPayout.totalPayoutSat).toBe(200_000n);
    expect(unapprovedBonusPayout.violations).toContain("Requested bonus rejected: DAO vote approval required");
  });
});
