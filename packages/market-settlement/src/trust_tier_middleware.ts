/**
 * Conxian Market: TrustTier Routing & Lifecycle Middleware.
 *
 * Implements the pipeline specified in docs/knowledge_base/trust_tier_pricing.md:
 * 1. Tier Detector: Evaluates attestation/proof headers and degrades tier for P0 gaps.
 * 2. SLA Enforcer: Selects SLA template guarantees and penalties for the detected tier.
 * 3. Rail Router: Selects optimal settlement rail and formats wire headers.
 * 4. Lifecycle Engine: Evaluates tier upgrade thresholds (Reputation >= 40, 70, 90) and downgrade triggers.
 */

import type { FeatureFlags, SettlementRail, TrustTier } from "../../../src/core_types.js";
import { DEFAULT_FEATURE_FLAGS, TrustTier as Tier, SettlementRail as Rail } from "../../../src/core_types.js";
import { degradeTierForP0Gaps, detectTrustTierStatic } from "../../../src/verification.js";
import { bearerFromHeader, type MachineTokenAuthority, type VerifyFailure } from "../../../src/m2m_auth.js";

/** Rail-selection preference (non-custodial routing only). */
export interface RailPreference {
  costSensitivity?: "low" | "medium" | "high";
  speedSensitivity?: "low" | "medium" | "high";
  privacyRequirement?: boolean;
}

/** Select an optimal settlement rail based on tier and user preferences. */
export function selectRail(
  tier: TrustTier,
  pref: RailPreference = {},
): SettlementRail | null {
  if (tier === Tier.ObserverOnly) return null;

  // Privacy-required → RGB > Statechain > Lightning
  if (pref.privacyRequirement) {
    if (tier === Tier.Strict || tier === Tier.Managed) return Rail.Rgb;
    return Rail.Lightning;
  }

  // High speed sensitivity → Lightning > Statechain > Fedimint
  if (pref.speedSensitivity === "high") {
    return Rail.Lightning;
  }

  // High cost sensitivity → Lightning (cheapest floor) > RGB > Fedimint
  if (pref.costSensitivity === "high") {
    return Rail.Lightning;
  }

  // Default rail by tier
  switch (tier) {
    case Tier.Strict:
    case Tier.Managed:
      return Rail.Sbtc;
    case Tier.Expedient:
      return Rail.Lightning;
    default:
      return null;
  }
}

// ── Pipeline Interfaces ──

export interface TrustTierHeaders {
  "x-conxian-tee-proof"?: string;
  "x-conxian-zk-proof"?: string;
  "x-conxian-enclave-attestation"?: string;
  "x-conxian-light-proof"?: string;
  /** Bearer token for the M2M authentication stage (see `authenticate`). */
  authorization?: string;
}

export interface TrustTierPipelineRequest {
  headers: TrustTierHeaders;
  amountSat: bigint;
  preferredRail?: SettlementRail;
  preference?: RailPreference;
}

/** Options for the authentication stage that precedes tier authorization. */
export interface AuthenticateOptions {
  /** M2M token authority that issues/verifies machine credentials. */
  authority: MachineTokenAuthority;
  /** Audience the token must be addressed to (e.g. the market API origin). */
  audience: string;
  /** Scopes the operation requires. */
  requiredScopes?: string[];
  /** When set, the token's bound agent identity must equal this value. */
  requiredAgent?: string;
  /** Header carrying the bearer token. Defaults to `authorization`. */
  header?: string;
}

export type AuthenticateResult =
  | { authenticated: true; clientId: string; agent?: string; scopes: string[] }
  | { authenticated: false; reason: "missing_token" | VerifyFailure };

export interface SlaTemplate {
  tier: TrustTier;
  guarantees: {
    uptime: string;
    latencyP95: string;
    proofType: string;
    disputeResolutionWindow: string;
  };
  penalties: {
    breachRefundPct: number;
    penaltyPct: number;
    consecutiveBreachAction: string;
  };
  monitoring: {
    heartbeatIntervalSec: number;
    proofValidationFrequency: string;
  };
  autoBountyEnabled: boolean;
  supportSla: string;
}

export interface PipelineWireHeaders {
  "x-conxian-tier": string;
  "x-conxian-rail": string;
  "x-conxian-sla-tier": string;
  "x-conxian-p0-degraded": string;
}

export interface TrustTierPipelineResult {
  detectedTier: TrustTier;
  effectiveTier: TrustTier;
  isDegradedForP0: boolean;
  slaTemplate: SlaTemplate;
  selectedRail: SettlementRail | null;
  availableRails: SettlementRail[];
  wireHeaders: PipelineWireHeaders;
}

// ── Tier Lifecycle & Upgrade/Downgrade Interfaces (KB Section 6) ──

export interface TierUpgradeRequest {
  currentTier: TrustTier;
  targetTier: TrustTier;
  reputationScore: number;
  headers?: TrustTierHeaders;
  auditPassed?: boolean;
}

export type TierTransitionStatus =
  | "APPROVED"
  | "REJECTED"
  | "INSUFFICIENT_REPUTATION"
  | "MISSING_ATTESTATION"
  | "NO_CHANGE";

export interface TierUpgradeResult {
  status: TierTransitionStatus;
  previousTier: TrustTier;
  newTier: TrustTier;
  reputationScore: number;
  requiredReputation: number;
  reason: string;
  requiredActions: string[];
}

export interface TierDowngradeRequest {
  currentTier: TrustTier;
  consecutiveBreaches: number;
  hasActiveP0Gap?: boolean;
  manualTrigger?: boolean;
}

export interface TierDowngradeResult {
  previousTier: TrustTier;
  newTier: TrustTier;
  downgraded: boolean;
  reason: string;
  recoveryRequirements: string[];
}

// ── SLA Template Definitions per KB Specs ──

export const SLA_TEMPLATES: Record<TrustTier, SlaTemplate> = {
  [Tier.Strict]: {
    tier: Tier.Strict,
    guarantees: {
      uptime: "99.99%",
      latencyP95: "100ms",
      proofType: "ZK + TEE attestation",
      disputeResolutionWindow: "1 hour",
    },
    penalties: {
      breachRefundPct: 100,
      penaltyPct: 50,
      consecutiveBreachAction: "Contract termination + full refund",
    },
    monitoring: {
      heartbeatIntervalSec: 10,
      proofValidationFrequency: "every_transaction",
    },
    autoBountyEnabled: true,
    supportSla: "15 min",
  },
  [Tier.Managed]: {
    tier: Tier.Managed,
    guarantees: {
      uptime: "99.9%",
      latencyP95: "500ms",
      proofType: "Enclave attestation",
      disputeResolutionWindow: "4 hours",
    },
    penalties: {
      breachRefundPct: 100,
      penaltyPct: 0,
      consecutiveBreachAction: "Temporary suspension",
    },
    monitoring: {
      heartbeatIntervalSec: 30,
      proofValidationFrequency: "batch_5m",
    },
    autoBountyEnabled: true,
    supportSla: "1 hour",
  },
  [Tier.Expedient]: {
    tier: Tier.Expedient,
    guarantees: {
      uptime: "99%",
      latencyP95: "2s",
      proofType: "Light client verification",
      disputeResolutionWindow: "24 hours",
    },
    penalties: {
      breachRefundPct: 50,
      penaltyPct: 0,
      consecutiveBreachAction: "Tier downgrade to ObserverOnly",
    },
    monitoring: {
      heartbeatIntervalSec: 60,
      proofValidationFrequency: "batch_hourly",
    },
    autoBountyEnabled: false,
    supportSla: "24 hours",
  },
  [Tier.ObserverOnly]: {
    tier: Tier.ObserverOnly,
    guarantees: {
      uptime: "0%",
      latencyP95: "N/A",
      proofType: "None",
      disputeResolutionWindow: "None",
    },
    penalties: {
      breachRefundPct: 0,
      penaltyPct: 0,
      consecutiveBreachAction: "None",
    },
    monitoring: {
      heartbeatIntervalSec: 300,
      proofValidationFrequency: "none",
    },
    autoBountyEnabled: false,
    supportSla: "Best effort",
  },
};

// ── Rail Routing Matrix per KB Specs ──

export const RAIL_ROUTING_MATRIX: Record<TrustTier, SettlementRail[]> = {
  [Tier.Strict]: [
    Rail.Statechain,
    Rail.Sbtc,
    Rail.Rgb,
    Rail.Babylon,
    Rail.Lightning,
    Rail.Fedimint,
    Rail.AlexStacks,
    Rail.EvmErc8183,
  ],
  [Tier.Managed]: [
    Rail.Statechain,
    Rail.Sbtc,
    Rail.Rgb,
    Rail.Babylon,
    Rail.Lightning,
    Rail.Fedimint,
    Rail.AlexStacks,
    Rail.EvmErc8183,
  ],
  [Tier.Expedient]: [
    Rail.Lightning,
    Rail.Fedimint,
    Rail.AlexStacks,
    Rail.EvmErc8183,
  ],
  [Tier.ObserverOnly]: [],
};

// ── TrustTier Lifecycle Engine Implementation (KB Section 6) ──

export class TrustTierLifecycleEngine {
  constructor(private readonly flags: FeatureFlags = DEFAULT_FEATURE_FLAGS) {}

  /**
   * Return upgrade threshold rules for target tier per KB Section 6.1.
   */
  static getUpgradeRequirements(targetTier: TrustTier): {
    minReputation: number;
    requiredProofType: string;
    costDescription: string;
  } {
    switch (targetTier) {
      case Tier.Strict:
        return {
          minReputation: 90,
          requiredProofType: "TEE + ZK Attestation + Audit",
          costDescription: "Variable Audit Fee",
        };
      case Tier.Managed:
        return {
          minReputation: 70,
          requiredProofType: "Enclave Attestation",
          costDescription: "Enclave Provisioning",
        };
      case Tier.Expedient:
        return {
          minReputation: 40,
          requiredProofType: "Basic API Key / Light Proof",
          costDescription: "Free",
        };
      case Tier.ObserverOnly:
      default:
        return {
          minReputation: 0,
          requiredProofType: "None",
          costDescription: "Free",
        };
    }
  }

  /**
   * Evaluate whether a builder/client can upgrade to a target tier.
   */
  evaluateTierUpgrade(req: TierUpgradeRequest): TierUpgradeResult {
    const tierRank: Record<TrustTier, number> = {
      [Tier.ObserverOnly]: 0,
      [Tier.Expedient]: 1,
      [Tier.Managed]: 2,
      [Tier.Strict]: 3,
    };

    if (tierRank[req.currentTier] >= tierRank[req.targetTier]) {
      return {
        status: "NO_CHANGE",
        previousTier: req.currentTier,
        newTier: req.currentTier,
        reputationScore: req.reputationScore,
        requiredReputation: TrustTierLifecycleEngine.getUpgradeRequirements(req.targetTier).minReputation,
        reason: `Current tier (${req.currentTier}) is already equal to or higher than target tier (${req.targetTier}).`,
        requiredActions: [],
      };
    }

    const reqs = TrustTierLifecycleEngine.getUpgradeRequirements(req.targetTier);

    // 1. Reputation Check
    if (req.reputationScore < reqs.minReputation) {
      return {
        status: "INSUFFICIENT_REPUTATION",
        previousTier: req.currentTier,
        newTier: req.currentTier,
        reputationScore: req.reputationScore,
        requiredReputation: reqs.minReputation,
        reason: `Reputation score (${req.reputationScore}) is below required threshold (${reqs.minReputation}) for target tier ${req.targetTier}.`,
        requiredActions: [
          `Increase reputation score to at least ${reqs.minReputation} via successful job completions and SLA gap resolutions.`,
        ],
      };
    }

    // 2. Attestation Proof Check
    const headers = req.headers ?? {};
    if (req.targetTier === Tier.Strict) {
      const hasTee = Boolean(headers["x-conxian-tee-proof"]);
      const hasZk = Boolean(headers["x-conxian-zk-proof"]);
      const auditOk = req.auditPassed ?? true;

      if (!hasTee || !hasZk || !auditOk) {
        const missing: string[] = [];
        if (!hasTee) missing.push("x-conxian-tee-proof header");
        if (!hasZk) missing.push("x-conxian-zk-proof header");
        if (!auditOk) missing.push("Third-party TEE + ZK audit");

        return {
          status: "MISSING_ATTESTATION",
          previousTier: req.currentTier,
          newTier: req.currentTier,
          reputationScore: req.reputationScore,
          requiredReputation: reqs.minReputation,
          reason: `Missing required attestation proofs for Strict tier: ${missing.join(", ")}.`,
          requiredActions: missing.map((m) => `Provide ${m}`),
        };
      }
    } else if (req.targetTier === Tier.Managed) {
      const hasEnclave = Boolean(headers["x-conxian-enclave-attestation"]);
      if (!hasEnclave) {
        return {
          status: "MISSING_ATTESTATION",
          previousTier: req.currentTier,
          newTier: req.currentTier,
          reputationScore: req.reputationScore,
          requiredReputation: reqs.minReputation,
          reason: `Missing required x-conxian-enclave-attestation header for Managed tier.`,
          requiredActions: ["Deploy enclave SDK and provide x-conxian-enclave-attestation header."],
        };
      }
    }

    // 3. P0 Enclave Gap Degradation Circuit Breaker
    if (req.targetTier === Tier.Strict || req.targetTier === Tier.Managed) {
      if (!this.flags.attestationAvailable) {
        const degradedTier = degradeTierForP0Gaps(req.targetTier, this.flags);
        return {
          status: "APPROVED",
          previousTier: req.currentTier,
          newTier: degradedTier,
          reputationScore: req.reputationScore,
          requiredReputation: reqs.minReputation,
          reason: `Upgrade approved but degraded to ${degradedTier} due to active enclave P0 attestation gaps.`,
          requiredActions: ["Resolve upstream enclave SDK P0 attestation issues (#242, #241, #240)."],
        };
      }
    }

    return {
      status: "APPROVED",
      previousTier: req.currentTier,
      newTier: req.targetTier,
      reputationScore: req.reputationScore,
      requiredReputation: reqs.minReputation,
      reason: `Successfully upgraded to ${req.targetTier}.`,
      requiredActions: [],
    };
  }

  /**
   * Evaluate whether a builder/client should be downgraded based on SLA breaches or P0 gaps.
   */
  evaluateTierDowngrade(req: TierDowngradeRequest): TierDowngradeResult {
    let newTier = req.currentTier;
    let downgraded = false;
    const reasons: string[] = [];
    const recoveryRequirements: string[] = [];

    if (req.consecutiveBreaches >= 3) {
      newTier = Tier.ObserverOnly;
      downgraded = true;
      reasons.push(`${req.consecutiveBreaches} consecutive SLA breaches triggered downgrade to ObserverOnly.`);
      recoveryRequirements.push("Resolve open gap cards and restore reputation score above 40.");
    } else if (req.consecutiveBreaches >= 2) {
      if (req.currentTier === Tier.Strict) {
        newTier = Tier.Managed;
        downgraded = true;
        reasons.push(`${req.consecutiveBreaches} consecutive SLA breaches triggered downgrade from Strict to Managed.`);
      } else if (req.currentTier === Tier.Managed) {
        newTier = Tier.Expedient;
        downgraded = true;
        reasons.push(`${req.consecutiveBreaches} consecutive SLA breaches triggered downgrade from Managed to Expedient.`);
      } else if (req.currentTier === Tier.Expedient) {
        newTier = Tier.ObserverOnly;
        downgraded = true;
        reasons.push(`${req.consecutiveBreaches} consecutive SLA breaches triggered downgrade from Expedient to ObserverOnly.`);
      }
      recoveryRequirements.push("Maintain 0 SLA breaches for at least 5 consecutive job executions.");
    }

    if (req.hasActiveP0Gap && (newTier === Tier.Strict || newTier === Tier.Managed)) {
      const beforeP0 = newTier;
      newTier = degradeTierForP0Gaps(newTier, this.flags);
      if (newTier !== beforeP0) {
        downgraded = true;
        reasons.push(`Active P0 enclave attestation gap degraded tier from ${beforeP0} to ${newTier}.`);
        recoveryRequirements.push("Resolve upstream enclave SDK attestation gaps.");
      }
    }

    return {
      previousTier: req.currentTier,
      newTier,
      downgraded,
      reason: reasons.length > 0 ? reasons.join(" ") : "No downgrade required.",
      recoveryRequirements,
    };
  }
}

// ── Middleware Class Implementation ──

export class TrustTierMiddleware {
  readonly lifecycleEngine: TrustTierLifecycleEngine;

  constructor(private readonly flags: FeatureFlags = DEFAULT_FEATURE_FLAGS) {
    this.lifecycleEngine = new TrustTierLifecycleEngine(flags);
  }

  /**
   * Authentication stage (runs *before* tier authorization). Verifies the M2M
   * bearer token against the configured authority and returns the caller's
   * client identity. Fail-closed: any failure returns `authenticated: false`.
   *
   * This is deliberately separate from `executePipeline`: authentication
   * establishes *who* the caller is; the pipeline decides *what* they may do at
   * their trust tier. Callers should run `authenticate` first and refuse the
   * request before pricing/routing when it fails.
   */
  authenticate(headers: TrustTierHeaders, options: AuthenticateOptions): AuthenticateResult {
    const headerName = options.header ?? "authorization";
    const token = bearerFromHeader(headers[headerName as keyof TrustTierHeaders]);
    if (!token) return { authenticated: false, reason: "missing_token" };

    const result = options.authority.verify(token, {
      audience: options.audience,
      ...(options.requiredScopes !== undefined ? { requiredScopes: options.requiredScopes } : {}),
      ...(options.requiredAgent !== undefined ? { requiredAgent: options.requiredAgent } : {}),
    });
    if (!result.ok) return { authenticated: false, reason: result.reason };
    return {
      authenticated: true,
      clientId: result.claims.sub,
      ...(result.claims.agent !== undefined ? { agent: result.claims.agent } : {}),
      scopes: [...result.claims.scope],
    };
  }

  /**
   * Run the full routing and lifecycle pipeline (no take/pricing stage).
   */
  executePipeline(request: TrustTierPipelineRequest): TrustTierPipelineResult {
    // Stage 1: Tier Detection & P0 Degradation
    const detectedTier = detectTrustTierStatic(request.headers);
    const effectiveTier = degradeTierForP0Gaps(detectedTier, this.flags);
    const isDegradedForP0 = detectedTier !== effectiveTier;

    // Stage 2: Rail Routing Selection
    const availableRails = this.getAvailableRails(effectiveTier);
    let selectedRail: SettlementRail | null = null;

    if (request.preferredRail && availableRails.includes(request.preferredRail)) {
      selectedRail = request.preferredRail;
    } else {
      selectedRail = selectRail(effectiveTier, request.preference);
      if (selectedRail && !availableRails.includes(selectedRail)) {
        selectedRail = availableRails[0] ?? null;
      }
    }

    // Stage 3: SLA Template Resolution
    const slaTemplate = SLA_TEMPLATES[effectiveTier];

    // Stage 4: Wire Headers
    const wireHeaders: PipelineWireHeaders = {
      "x-conxian-tier": effectiveTier,
      "x-conxian-rail": selectedRail ?? "NONE",
      "x-conxian-sla-tier": slaTemplate.tier,
      "x-conxian-p0-degraded": isDegradedForP0 ? "true" : "false",
    };

    return {
      detectedTier,
      effectiveTier,
      isDegradedForP0,
      slaTemplate,
      selectedRail,
      availableRails,
      wireHeaders,
    };
  }

  /**
   * Evaluate tier upgrade request.
   */
  evaluateTierUpgrade(req: TierUpgradeRequest): TierUpgradeResult {
    return this.lifecycleEngine.evaluateTierUpgrade(req);
  }

  /**
   * Evaluate tier downgrade request.
   */
  evaluateTierDowngrade(req: TierDowngradeRequest): TierDowngradeResult {
    return this.lifecycleEngine.evaluateTierDowngrade(req);
  }

  /**
   * Get available settlement rails for a given tier, filtered by P0 feature flags.
   */
  getAvailableRails(tier: TrustTier): SettlementRail[] {
    const rails = RAIL_ROUTING_MATRIX[tier] ?? [];

    return rails.filter((rail) => {
      if (rail === Rail.Statechain && !this.flags.statechainAvailable) return false;
      return true;
    });
  }

  /**
   * Helper to format HTTP response headers for a pipeline result.
   */
  static formatWireHeaders(result: TrustTierPipelineResult): PipelineWireHeaders {
    return result.wireHeaders;
  }
}
