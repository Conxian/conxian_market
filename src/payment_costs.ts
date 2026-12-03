/**
 * Payment-processor cost model and the fully-loaded COGS floor.
 *
 * Processor rates are published Paystack South Africa prices (checked 2026-12):
 *   2.9% + R1.00 local card, R1.00 waived on transactions under R10,
 *   3.1% + R1.00 international card, 2% Instant EFT. Published rates exclude VAT,
 *   so VAT is added here because VAT on the fee is a real cost of taking payment.
 *
 * Operating-cost inputs (infrastructure, engineering) are supplied by the caller and
 * are deliberately NOT constants in this module: those amounts are restricted
 * commercial data and must not live in a public repository.
 *
 * This complements `fee_calculator.ts`, whose floor covers rail settlement cost only.
 */

/** Paystack South Africa rate card (published unit prices). */
export const PAYSTACK_ZA = {
  LOCAL_CARD_PCT: 0.029,
  INTERNATIONAL_CARD_PCT: 0.031,
  INSTANT_EFT_PCT: 0.02,
  /** Flat per-transaction fee, waived below `FIXED_FEE_WAIVER_ZAR`. */
  FIXED_FEE_ZAR: 1.0,
  FIXED_FEE_WAIVER_ZAR: 10.0,
  /** VAT applied to the processor's fee. */
  VAT_PCT: 0.15,
} as const;

export type PaymentChannel = "local_card" | "international_card" | "instant_eft";

function percentageFor(channel: PaymentChannel): number {
  switch (channel) {
    case "local_card":
      return PAYSTACK_ZA.LOCAL_CARD_PCT;
    case "international_card":
      return PAYSTACK_ZA.INTERNATIONAL_CARD_PCT;
    case "instant_eft":
      return PAYSTACK_ZA.INSTANT_EFT_PCT;
  }
}

/** Flat fee that applies at this amount, honouring the small-transaction waiver. */
function fixedFeeFor(amountZar: number, channel: PaymentChannel): number {
  if (channel === "instant_eft") return 0;
  return amountZar < PAYSTACK_ZA.FIXED_FEE_WAIVER_ZAR ? 0 : PAYSTACK_ZA.FIXED_FEE_ZAR;
}

/**
 * Processor fee in ZAR for one charge, including VAT on the fee.
 *
 * The fixed fee is waived below R10, which is what makes small tickets viable:
 * at R1.74 (USD 0.10) the fee is 2.9% and nothing else.
 */
export function paystackFeeZar(amountZar: number, channel: PaymentChannel = "local_card"): number {
  if (!(amountZar > 0)) return 0;
  const preVat = amountZar * percentageFor(channel) + fixedFeeFor(amountZar, channel);
  return preVat * (1 + PAYSTACK_ZA.VAT_PCT);
}

/** The same fee expressed in basis points of the amount. */
export function paystackFeeBps(amountZar: number, channel: PaymentChannel = "local_card"): number {
  if (!(amountZar > 0)) return 0;
  return (paystackFeeZar(amountZar, channel) / amountZar) * 10_000;
}

/**
 * The gross amount you must charge so that the net after fees equals `targetNetZar`.
 *
 * Solving `net = G - (G·p + F)(1 + v)` for `G` gives
 * `G = (net + F(1 + v)) / (1 - p(1 + v))`. The fixed fee depends on `G` through the
 * waiver, so the sub-R10 case is recomputed with the fee removed.
 */
export function paystackGrossUpZar(
  targetNetZar: number,
  channel: PaymentChannel = "local_card",
): number {
  if (!(targetNetZar > 0)) return 0;
  const p = percentageFor(channel);
  const v = PAYSTACK_ZA.VAT_PCT;
  const denominator = 1 - p * (1 + v);
  if (denominator <= 0) return Number.POSITIVE_INFINITY;

  const withFixed = (targetNetZar + PAYSTACK_ZA.FIXED_FEE_ZAR * (1 + v)) / denominator;
  if (withFixed >= PAYSTACK_ZA.FIXED_FEE_WAIVER_ZAR) return withFixed;

  // Below the waiver the fixed fee does not apply.
  const withoutFixed = targetNetZar / denominator;
  return withoutFixed < PAYSTACK_ZA.FIXED_FEE_WAIVER_ZAR ? withoutFixed : withFixed;
}

/** Operating-cost inputs supplied by the caller; the amounts are restricted data. */
export interface OperatingCostInputs {
  /** Rail settlement cost in satoshis for this rail. */
  railCostSat: bigint;
  /** BTC price in ZAR. */
  zarPerBtc: number;
  /** Total monthly fixed operating cost to recover, in ZAR. */
  monthlyFixedZar: number;
  /** Settlements per month over which the fixed cost is amortised. */
  monthlySettlements: number;
}

export interface CogsBreakdown {
  railZar: number;
  processingZar: number;
  amortisedFixedZar: number;
  totalZar: number;
}

function amortisedFixedZar(inputs: OperatingCostInputs): number {
  if (!(inputs.monthlySettlements > 0)) return Number.POSITIVE_INFINITY;
  return inputs.monthlyFixedZar / inputs.monthlySettlements;
}

function railZar(inputs: OperatingCostInputs): number {
  if (!(inputs.zarPerBtc > 0)) return Number.POSITIVE_INFINITY;
  return (Number(inputs.railCostSat) / 1e8) * inputs.zarPerBtc;
}

/**
 * Fully-loaded COGS for one settlement: rail cost + processor fee + amortised fixed cost.
 *
 * This is the figure the rail-only floor in `fee_calculator.ts` does not account for.
 */
export function fullyLoadedCogs(
  grossZar: number,
  inputs: OperatingCostInputs,
  channel: PaymentChannel = "local_card",
): CogsBreakdown {
  const rail = railZar(inputs);
  const processing = paystackFeeZar(grossZar, channel);
  const fixed = amortisedFixedZar(inputs);
  return {
    railZar: rail,
    processingZar: processing,
    amortisedFixedZar: fixed,
    totalZar: rail + processing + fixed,
  };
}

/**
 * The floor fee that recovers fully-loaded COGS plus `marginBps`.
 *
 * Non-processing COGS must first be covered with margin; the processor fee is then
 * grossed up on top, so the floor is self-financing at any ticket size.
 */
export function fullyLoadedFloorZar(
  inputs: OperatingCostInputs,
  marginBps: number,
  channel: PaymentChannel = "local_card",
): number {
  const nonProcessingCogs = railZar(inputs) + amortisedFixedZar(inputs);
  if (!Number.isFinite(nonProcessingCogs)) return Number.POSITIVE_INFINITY;
  const targetNet = nonProcessingCogs * (1 + marginBps / 10_000);
  return paystackGrossUpZar(targetNet, channel);
}

/** Share of the platform take that funds operating cost (operations bucket). */
export const OPS_BUCKET_BPS = 5_000;

export interface OpsBucketMargin {
  takeZar: number;
  opsZar: number;
  cogsZar: number;
  marginZar: number;
  /** Margin as basis points of the operations bucket, not of the take. */
  marginBps: number;
  profitable: boolean;
}

/**
 * Margin measured on the operations bucket.
 *
 * Only `opsBps` of the take funds production, so measuring margin against the full
 * take overstates the margin available to run the business.
 */
export function opsBucketMargin(
  takeZar: number,
  cogsZar: number,
  opsBps: number = OPS_BUCKET_BPS,
): OpsBucketMargin {
  const opsZar = (takeZar * opsBps) / 10_000;
  const marginZar = opsZar - cogsZar;
  return {
    takeZar,
    opsZar,
    cogsZar,
    marginZar,
    marginBps: opsZar > 0 ? (marginZar / opsZar) * 10_000 : 0,
    profitable: marginZar > 0,
  };
}

/**
 * Ticket size at which the percentage take equals the flat floor.
 *
 * Below this the flat floor applies, so the effective rate exceeds the advertised
 * tier rate. Publishing this avoids a rate surprise at the top tier.
 */
export function crossoverTicketZar(floorZar: number, rateBps: number): number {
  if (!(rateBps > 0)) return Number.POSITIVE_INFINITY;
  return (floorZar * 10_000) / rateBps;
}
