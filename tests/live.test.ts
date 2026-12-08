// Live: reads the public Elysium RPCs and the Hyperliquid info API. Run with pnpm test:live.
import { describe, expect, it } from "vitest";

import { readBalance, readChain, readMids } from "../src/index.js";

describe("live", { timeout: 20000 }, () => {
  it("Elysium answers with chain 99901 and a block", async () => {
    const c = await readChain();
    expect(c.chainId).toBe(99901);
    expect(c.block).toBeGreaterThan(0);
  });

  it("balance of the zero address", async () => {
    expect(Number((await readBalance("0x0000000000000000000000000000000000000000")).hype)).toBeGreaterThanOrEqual(0);
  });

  it("Hyperliquid has BTC and ETH mids", async () => {
    const r = await readMids(["BTC", "ETH"]);
    expect(r.missing).toEqual([]);
    expect(r.mids.BTC).toBeGreaterThan(0);
  });
});
