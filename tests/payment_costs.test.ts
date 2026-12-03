import { describe, expect, it } from "vitest";

import {
  OPS_BUCKET_BPS,
  PAYSTACK_ZA,
  crossoverTicketZar,
  fullyLoadedCogs,
  fullyLoadedFloorZar,
  opsBucketMargin,
  paystackFeeBps,
  paystackFeeZar,
  paystackGrossUpZar,
  type OperatingCostInputs,
} from "../src/payment_costs.js";

const R = (n: number) => Math.round(n * 100) / 100;

describe("paystackFeeZar", () => {
  it("charges 2.9% + R1 plus VAT above the waiver threshold", () => {
    // R1000: 29 + 1 = 30 pre-VAT, x1.15 = 34.5
    expect(R(paystackFeeZar(1000))).toBe(34.5);
  });

  it("waives the R1 fixed fee under R10", () => {
    // R5: 0.145 pre-VAT, x1.15 = 0.16675 -> no R1
    expect(R(paystackFeeZar(5))).toBe(0.17);
    // Just under R10 vs just over: the step is the waived R1 (+VAT).
    const under = paystackFeeZar(9.99);
    const over = paystackFeeZar(10.01);
    expect(over - under).toBeGreaterThan(PAYSTACK_ZA.FIXED_FEE_ZAR);
  });

  it("charges international cards more than local", () => {
    expect(paystackFeeZar(1000, "international_card")).toBeGreaterThan(
      paystackFeeZar(1000, "local_card"),
    );
  });

  it("charges Instant EFT with no fixed fee", () => {
    // R1000 at 2%, no fixed, x1.15 = 23
    expect(R(paystackFeeZar(1000, "instant_eft"))).toBe(23);
  });

  it("returns zero for non-positive amounts", () => {
    expect(paystackFeeZar(0)).toBe(0);
    expect(paystackFeeZar(-5)).toBe(0);
  });

  it("keeps micro-ticket fees far below the ticket itself", () => {
    // R1.74 is USD 0.10 at ~17.4 ZAR/USD. Under the waiver the fee is 2.9% + VAT only.
    const fee = paystackFeeZar(1.74);
    expect(fee).toBeLessThan(1.74);
    expect(paystackFeeBps(1.74)).toBeLessThan(400);
  });
});

describe("paystackGrossUpZar", () => {
  it("round-trips: gross minus fee equals the target net", () => {
    for (const target of [1, 10, 100, 1000, 100_000]) {
      const gross = paystackGrossUpZar(target);
      const net = gross - paystackFeeZar(gross);
      expect(R(net)).toBeCloseTo(target, 1);
    }
  });

  it("handles the sub-waiver case without charging a fixed fee", () => {
    const gross = paystackGrossUpZar(5);
    expect(gross).toBeLessThan(PAYSTACK_ZA.FIXED_FEE_WAIVER_ZAR);
    expect(R(gross - paystackFeeZar(gross))).toBeCloseTo(5, 1);
  });
});

describe("fullyLoadedCogs", () => {
  const inputs: OperatingCostInputs = {
    railCostSat: 8n, // Lightning
    zarPerBtc: 1_400_000,
    monthlyFixedZar: 40_000,
    monthlySettlements: 10_000,
  };

  it("sums rail, processing and amortised fixed cost", () => {
    const cogs = fullyLoadedCogs(100, inputs);
    expect(cogs.railZar).toBeCloseTo((8 / 1e8) * 1_400_000, 10);
    expect(cogs.processingZar).toBeCloseTo(paystackFeeZar(100), 10);
    expect(cogs.amortisedFixedZar).toBeCloseTo(4, 10);
    expect(cogs.totalZar).toBeCloseTo(
      cogs.railZar + cogs.processingZar + cogs.amortisedFixedZar,
      10,
    );
  });

  it("exceeds the rail cost alone, which is what the rail-only floor misses", () => {
    const cogs = fullyLoadedCogs(100, inputs);
    expect(cogs.totalZar).toBeGreaterThan(cogs.railZar);
  });

  it("is infinite when the fixed cost cannot be amortised", () => {
    expect(
      fullyLoadedCogs(100, { ...inputs, monthlySettlements: 0 }).totalZar,
    ).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("fullyLoadedFloorZar", () => {
  const inputs: OperatingCostInputs = {
    railCostSat: 8n,
    zarPerBtc: 1_400_000,
    monthlyFixedZar: 40_000,
    monthlySettlements: 10_000,
  };

  it("recovers COGS plus the requested margin after processing", () => {
    const marginBps = 2_500;
    const floor = fullyLoadedFloorZar(inputs, marginBps);
    const cogs = fullyLoadedCogs(floor, inputs);

    // Net after the processor must cover non-processing COGS with margin.
    const net = floor - cogs.processingZar;
    const nonProcessing = cogs.railZar + cogs.amortisedFixedZar;
    expect(net).toBeGreaterThanOrEqual(nonProcessing * (1 + marginBps / 10_000) - 0.01);
    // And the whole floor clears total COGS.
    expect(floor).toBeGreaterThan(cogs.totalZar);
  });

  it("rises as the fixed cost base rises", () => {
    const lean = fullyLoadedFloorZar({ ...inputs, monthlyFixedZar: 10_000 }, 2_500);
    const heavy = fullyLoadedFloorZar({ ...inputs, monthlyFixedZar: 80_000 }, 2_500);
    expect(heavy).toBeGreaterThan(lean);
  });
});

describe("opsBucketMargin", () => {
  it("measures margin on the operations bucket, not the full take", () => {
    const m = opsBucketMargin(1_000, 400);
    expect(m.opsZar).toBeCloseTo(500, 10); // 50% of take
    expect(m.marginZar).toBeCloseTo(100, 10);
    expect(m.marginBps).toBeCloseTo(2_000, 10);
    expect(m.profitable).toBe(true);
  });

  it("reports a loss when COGS exceeds the operations bucket even if take exceeds COGS", () => {
    // Take covers COGS, but the operations bucket does not.
    const m = opsBucketMargin(1_000, 600);
    expect(m.takeZar).toBeGreaterThan(m.cogsZar);
    expect(m.profitable).toBe(false);
  });

  it("defaults to the 50% operations bucket", () => {
    expect(OPS_BUCKET_BPS).toBe(5_000);
  });
});

describe("crossoverTicketZar", () => {
  it("matches the ticket where percentage take equals the flat floor", () => {
    const floor = 0.12;
    const ticket = crossoverTicketZar(floor, 10); // 0.10%
    expect(ticket).toBeCloseTo(120, 6);
    expect((ticket * 10) / 10_000).toBeCloseTo(floor, 10);
  });

  it("is infinite at a zero rate", () => {
    expect(crossoverTicketZar(1, 0)).toBe(Number.POSITIVE_INFINITY);
  });
});
