// Read-only network reads: Elysium over JSON-RPC, Hyperliquid prices over its public info API. No keys, nothing signed or sent.

// Elysium mainnet, checked 2026-12-08 (eth_chainId 0x1863d on both public RPCs).
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  native: "HYPE",
  rpcs: ["https://rpc.elysium.kinetiq.xyz", "https://elysium.drpc.org"],
  explorer: "https://elysium.kinetiq.xyz/explorer",
} as const;
export const HYPERLIQUID_INFO = "https://api.hyperliquid.xyz/info";

/** rpc: your own Elysium RPC URL. It goes first, the public RPCs stay as fallback. */
export type ReadOptions = { rpc?: string; timeoutMs?: number };

type Reply = { id: number; result?: string; error?: { message: string } };

async function call(calls: [string, unknown[]][], o: ReadOptions = {}): Promise<string[]> {
  const urls = o.rpc ? [o.rpc, ...ELYSIUM.rpcs] : [...ELYSIUM.rpcs];
  let last = "RPC failed";
  for (const url of urls) {
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))),
        signal: AbortSignal.timeout(o.timeoutMs ?? 8000),
      });
      if (!r.ok) throw new Error(`RPC ${r.status}`);
      const out = (await r.json()) as Reply[];
      return calls.map((_, i) => {
        const x = Array.isArray(out) ? out.find((y) => y.id === i) : undefined;
        if (!x?.result) throw new Error(x?.error?.message ?? "RPC dropped a reply");
        return x.result;
      });
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`Cannot read Elysium: ${last}`);
}

/** 1234500000000000000n → "1.2345" (18 decimals, at most 6 shown). */
export function formatUnits(wei: bigint, decimals = 18, shown = 6): string {
  const neg = wei < 0n;
  const v = neg ? -wei : wei;
  const base = 10n ** BigInt(decimals);
  const frac = (v % base).toString().padStart(decimals, "0").slice(0, shown).replace(/0+$/, "");
  return `${neg ? "-" : ""}${v / base}${frac ? `.${frac}` : ""}`;
}

/** Chain id, latest block and gas price from Elysium. */
export async function readChain(o?: ReadOptions) {
  const [chainId, block, gas] = await call([["eth_chainId", []], ["eth_blockNumber", []], ["eth_gasPrice", []]], o);
  const wei = BigInt(gas);
  return { chainId: Number(chainId), block: Number(block), gasPriceWei: wei.toString(), gasPriceGwei: formatUnits(wei, 9, 3) };
}

/** HYPE balance of an address on Elysium. */
export async function readBalance(address: string, o?: ReadOptions) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error("Give an 0x address of 40 hex characters.");
  const [bal] = await call([["eth_getBalance", [address, "latest"]]], o);
  const wei = BigInt(bal);
  return { address, chainId: ELYSIUM.id, wei: wei.toString(), hype: formatUnits(wei) };
}

/** Mid prices of Hyperliquid perp markets, for example ["BTC", "ETH"]. No list = every market. */
export async function readMids(markets?: string[], o: Pick<ReadOptions, "timeoutMs"> = {}) {
  const r = await fetch(HYPERLIQUID_INFO, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "allMids" }),
    signal: AbortSignal.timeout(o.timeoutMs ?? 8000),
  });
  if (!r.ok) throw new Error(`Cannot read Hyperliquid prices: HTTP ${r.status}`);
  const all = (await r.json()) as Record<string, string>;
  const want = markets?.length ? [...new Set(markets.map((m) => m.trim().toUpperCase()))] : Object.keys(all).filter((k) => !k.startsWith("@"));
  const mids: Record<string, number> = {};
  const missing: string[] = [];
  for (const m of want) {
    const v = Number(all[m]);
    if (all[m] !== undefined && Number.isFinite(v)) mids[m] = v;
    else missing.push(m);
  }
  return { mids, missing };
}
