/**
 * Monetary settlement wire contracts.
 *
 * These schemas validate the wire shape at runtime, closing the
 * "trust caller-supplied payload" gap on the settlement boundary.
 */

import { z } from "zod";
import { SettlementRail } from "./core_types.js";

export const SettlementResultSchema = z.object({
  success: z.boolean(),
  settlementId: z.string(),
  txId: z.string().optional(),
  rail: z.nativeEnum(SettlementRail),
  error: z.string().optional(),
});

export const M2MSettlementResponseSchema = z.object({
  txId: z.string(),
});

/** Runtime-validated settlement result. */
export type ValidatedSettlementResult = z.output<typeof SettlementResultSchema>;
