import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { DEFAULT_FEATURE_FLAGS, SettlementRail, TrustTier } from "../src/core_types";
import { GatewayClient } from "../src/gateway_client";
import { RAIL_CAPABILITIES, SettlementOrchestrator } from "../src/settlement";
import { GatewayVerifier } from "../src/verification";

interface CapturedRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

const dlcResult = {
  contractId: "dlc-1",
  outcome: "up",
  cetTxid: "tx",
  cetSighash: "sh",
  adaptedNonce: "02".repeat(33),
  adaptorScalar: "33".repeat(32),
  completedSignature: null,
  broadcastReady: false,
};

describe("settlement", () => {
  it("RAIL_CAPABILITIES exposes 8 settlement rails with metadata", () => {
    expect(RAIL_CAPABILITIES.length).toBe(8);
    const sbtc = RAIL_CAPABILITIES.find((r) => r.rail === SettlementRail.Sbtc);
    expect(sbtc).toBeDefined();
    expect(sbtc?.ready).toBe(true);
  });

  describe("SettlementOrchestrator", () => {
    let server: Server;
    let baseUrl: string;
    let requests: CapturedRequest[] = [];
    const flagsOn = { ...DEFAULT_FEATURE_FLAGS, attestationAvailable: true };

    beforeAll(async () => {
      server = createServer(async (req, res) => {
        let body = "";
        for await (const chunk of req) body += chunk;
        requests.push({
          method: req.method ?? "",
          url: req.url ?? "",
          headers: req.headers,
          body,
        });

        const send = (status: number, payload: unknown) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(payload));
        };

        if (req.method === "POST" && req.url === "/v1/attestation/verify") {
          const cert = JSON.parse(body || "{}") as {
            teeProof?: string;
            zkProof?: string;
            enclaveAttestation?: string;
            lightProof?: string;
          };
          if (cert.teeProof && cert.zkProof) {
            send(200, { valid: true, tier: TrustTier.Strict });
          } else if (cert.enclaveAttestation) {
            send(200, { valid: true, tier: TrustTier.Managed });
          } else if (cert.lightProof) {
            send(200, { valid: true, tier: TrustTier.Expedient });
          } else {
            send(200, { valid: false, tier: TrustTier.ObserverOnly });
          }
          return;
        }

        if (req.method === "POST" && req.url === "/v1/settlement/job-card") {
          const card = JSON.parse(body) as {
            id: string;
            rail: string;
            tier: string;
            bountySat: string;
            builderId: string;
          };
          send(200, {
            success: true,
            settlementId: card.id,
            fee: {
              settlementId: card.id,
              rail: card.rail,
              tier: card.tier,
              amountSat: card.bountySat,
              feeSat: "175",
              feeBps: 175,
              timestamp: 1000,
              builderId: card.builderId,
            },
            rail: card.rail,
          });
          return;
        }

        if (req.method === "POST" && req.url === "/v1/dlc/cet") {
          send(200, dlcResult);
          return;
        }

        res.statusCode = 404;
        res.end("not found");
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const addr = server.address();
      if (!addr || typeof addr === "string") throw new Error("no server port");
      baseUrl = `http://127.0.0.1:${addr.port}`;
    });

    beforeEach(() => {
      requests = [];
    });

    afterAll(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    it("isRailAvailable checks tier permissions correctly", () => {
      const gateway = new GatewayClient({ baseUrl });
      const verifier = new GatewayVerifier(gateway, DEFAULT_FEATURE_FLAGS);
      const orchestrator = new SettlementOrchestrator(gateway, verifier, DEFAULT_FEATURE_FLAGS);

      expect(orchestrator.isRailAvailable(TrustTier.ObserverOnly, SettlementRail.Sbtc)).toBe(false);
      expect(orchestrator.isRailAvailable(TrustTier.Expedient, SettlementRail.Lightning)).toBe(true);
      expect(orchestrator.isRailAvailable(TrustTier.Managed, SettlementRail.Statechain)).toBe(false);
    });

    it("verifies a TEE+ZK proof through the real GatewayVerifier over HTTP", async () => {
      const gateway = new GatewayClient({ baseUrl });
      const verifier = new GatewayVerifier(gateway, flagsOn);
      const orchestrator = new SettlementOrchestrator(gateway, verifier, flagsOn);

      const res = await orchestrator.verifyNonCustodialSettlementProof("settle-proof-1", {
        tee_proof: "0xtee_proof_bytes",
        zk_proof: "0xzk_proof_bytes",
      });

      expect(res.settlementId).toBe("settle-proof-1");
      expect(res.verified).toBe(true);
      expect(res.proofType).toBe("ZK");
      expect(res.isZeroCustodyConfirmed).toBe(true);
      expect(requests.some((r) => r.url === "/v1/attestation/verify")).toBe(true);
    });

    it("rejects a bare tee_proof (the old mock masked this)", async () => {
      const gateway = new GatewayClient({ baseUrl });
      const verifier = new GatewayVerifier(gateway, flagsOn);
      const orchestrator = new SettlementOrchestrator(gateway, verifier, flagsOn);

      // detectTier requires BOTH tee_proof and zk_proof for Strict -> ObserverOnly -> not verified.
      const res = await orchestrator.verifyNonCustodialSettlementProof("settle-proof-2", {
        tee_proof: "0xtee_proof_bytes",
      });

      expect(res.verified).toBe(false);
      expect(res.proofType).toBe("TEE");
    });

    it("honors the attestationAvailable gate (default off -> not verified)", async () => {
      const gateway = new GatewayClient({ baseUrl });
      const verifier = new GatewayVerifier(gateway, DEFAULT_FEATURE_FLAGS);
      const orchestrator = new SettlementOrchestrator(gateway, verifier, DEFAULT_FEATURE_FLAGS);

      const res = await orchestrator.verifyNonCustodialSettlementProof("settle-proof-3", {
        tee_proof: "0xtee_proof_bytes",
        zk_proof: "0xzk_proof_bytes",
      });

      expect(res.verified).toBe(false);
    });

    it("execute handles rail unavailable error", async () => {
      const gateway = new GatewayClient({ baseUrl });
      const verifier = new GatewayVerifier(gateway, DEFAULT_FEATURE_FLAGS);
      const orchestrator = new SettlementOrchestrator(gateway, verifier, DEFAULT_FEATURE_FLAGS);

      const res = await orchestrator.execute({
        id: "req-1",
        amountSat: 10_000n,
        rail: SettlementRail.Statechain, // Not available in Expedient
        tier: TrustTier.Expedient,
        builderId: "builder-1",
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain("not available at tier");
    });

    it("execute calls gateway settleJobCard on valid request", async () => {
      const gateway = new GatewayClient({ baseUrl });
      const verifier = new GatewayVerifier(gateway, flagsOn);
      const orchestrator = new SettlementOrchestrator(gateway, verifier, flagsOn);

      const res = await orchestrator.execute({
        id: "req-1",
        amountSat: 10_000n,
        rail: SettlementRail.Lightning,
        tier: TrustTier.Expedient,
        builderId: "builder-1",
        attestation: { tee_proof: "tee-proof", zk_proof: "zk-proof" },
      });

      expect(res.success).toBe(true);
      expect(res.fee.amountSat).toBe(10_000n);
      expect(res.fee.feeSat).toBe(175n);
      const settlementRequest = requests.find((r) => r.url === "/v1/settlement/job-card");
      expect(settlementRequest).toBeDefined();
      const card = JSON.parse(settlementRequest?.body ?? "{}") as {
        tier: string;
        rail: string;
        bountySat: string;
      };
      // The requested Expedient tier is advisory; the verified proof wins.
      expect(card.tier).toBe(TrustTier.Strict);
      expect(card.rail).toBe(SettlementRail.Lightning);
      expect(card.bountySat).toBe("10000");
    });

    it("does not trust a requested tier without verified attestation", async () => {
      const gateway = new GatewayClient({ baseUrl });
      const verifier = new GatewayVerifier(gateway, flagsOn);
      const orchestrator = new SettlementOrchestrator(gateway, verifier, flagsOn);

      const res = await orchestrator.execute({
        id: "forged-tier",
        amountSat: 10_000n,
        rail: SettlementRail.Lightning,
        tier: TrustTier.Expedient,
        builderId: "builder-1",
        attestation: { tee_proof: "tee-only" },
      });

      expect(res.success).toBe(false);
      expect(requests.some((r) => r.url === "/v1/settlement/job-card")).toBe(false);
    });

    it("does not execute a feature-gated rail", async () => {
      const gateway = new GatewayClient({ baseUrl });
      const verifier = new GatewayVerifier(gateway, flagsOn);
      const orchestrator = new SettlementOrchestrator(gateway, verifier, flagsOn);

      const res = await orchestrator.execute({
        id: "gated-rail",
        amountSat: 10_000n,
        rail: SettlementRail.Statechain,
        tier: TrustTier.Managed,
        builderId: "builder-1",
        attestation: { enclave_attestation: "enclave-proof" },
      });

      expect(res.success).toBe(false);
      expect(requests.some((r) => r.url === "/v1/settlement/job-card")).toBe(false);
    });
  });

  describe("DLC CET path", () => {
    let server: Server;
    let baseUrl: string;
    let requests: CapturedRequest[] = [];

    beforeAll(async () => {
      server = createServer(async (req, res) => {
        let body = "";
        for await (const chunk of req) body += chunk;
        requests.push({
          method: req.method ?? "",
          url: req.url ?? "",
          headers: req.headers,
          body,
        });
        if (req.method === "POST" && req.url === "/v1/dlc/cet") {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(dlcResult));
          return;
        }
        res.statusCode = 404;
        res.end("not found");
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const addr = server.address();
      if (!addr || typeof addr === "string") throw new Error("no server port");
      baseUrl = `http://127.0.0.1:${addr.port}`;
    });

    beforeEach(() => {
      requests = [];
    });

    afterAll(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    it("createDlcCet fails closed when the gateway does not advertise DLC support", async () => {
      const gateway = new GatewayClient({ baseUrl });
      const verifier = new GatewayVerifier(gateway, DEFAULT_FEATURE_FLAGS);
      const orchestrator = new SettlementOrchestrator(gateway, verifier, {
        ...DEFAULT_FEATURE_FLAGS,
        dlcCetAvailable: false,
      });

      await expect(
        orchestrator.createDlcCet({
          contractId: "dlc-1",
          outcome: "up",
          oracleNonce: "02".repeat(33),
          signerSecret: "11".repeat(32),
          signerNonce: "22".repeat(32),
          spec: {
            partyAPubkey: "a",
            partyBPubkey: "b",
            partyAPayoutAddress: "bc1qa",
            partyBPayoutAddress: "bc1qb",
            totalCollateralSats: 100_000,
            oraclePubkey: "02".repeat(33),
            eventId: "evt",
            refundLocktime: 1,
            fundingInputs: [],
            outcomes: [{ outcome: "up", partyAPayoutSats: 1, partyBPayoutSats: 1 }],
          },
        }),
      ).rejects.toThrow(/does not advertise DLC support/);
      expect(requests.some((r) => r.url === "/v1/dlc/cet")).toBe(false);
    });

    it("createDlcCet delegates to the gateway when DLC support is enabled", async () => {
      const gateway = new GatewayClient({ baseUrl });
      const verifier = new GatewayVerifier(gateway, DEFAULT_FEATURE_FLAGS);
      const orchestrator = new SettlementOrchestrator(gateway, verifier, {
        ...DEFAULT_FEATURE_FLAGS,
        dlcCetAvailable: true,
      });

      const res = await orchestrator.createDlcCet({
        contractId: "dlc-1",
        outcome: "up",
        oracleNonce: "02".repeat(33),
        signerSecret: "11".repeat(32),
        signerNonce: "22".repeat(32),
        spec: {
          partyAPubkey: "a",
          partyBPubkey: "b",
          partyAPayoutAddress: "bc1qa",
          partyBPayoutAddress: "bc1qb",
          totalCollateralSats: 100_000,
          oraclePubkey: "02".repeat(33),
          eventId: "evt",
          refundLocktime: 1,
          fundingInputs: [],
          outcomes: [{ outcome: "up", partyAPayoutSats: 1, partyBPayoutSats: 1 }],
        },
      });

      expect(res).toEqual(dlcResult);
      const dlcRequest = requests.find((r) => r.url === "/v1/dlc/cet");
      expect(dlcRequest).toBeDefined();
      const body = JSON.parse(dlcRequest?.body ?? "{}") as {
        contract_id: string;
        oracle_nonce: string;
        spec: { total_collateral_sats: number };
      };
      expect(body.contract_id).toBe("dlc-1");
      expect(body.oracle_nonce).toBe("02".repeat(33));
      expect(body.spec.total_collateral_sats).toBe(100_000);
    });
  });
});
