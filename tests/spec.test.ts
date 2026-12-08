// Offline: network reads get a fake fetch.
import { afterEach, describe, expect, it, vi } from "vitest";

import { applyAction, assertSpec, checkAction, emptyState, exampleSpec, formatUnits, newRound, parseState, readBalance, readChain, readMids, validate, type Action, type Spec } from "../src/index.js";

const spec: Spec = structuredClone(exampleSpec);
const order = (o: Partial<Extract<Action, { kind: "order" }>> = {}): Action => ({ agent: "exec-1", kind: "order", market: "BTC", side: "buy", sizeUsd: 1000, approved: true, ...o });

afterEach(() => vi.unstubAllGlobals());

describe("validate", () => {
  it("the example spec is valid", () => expect(validate(exampleSpec)).toEqual([]));

  it("lists each problem with the words of the app", () => {
    expect(validate({ version: 0, name: " ", chainId: 99901, owner: null, agents: [], controls: { markets: [], maxPositionUsd: 0, dailyLossUsd: -1, approval: true, killSwitch: true } })).toEqual([
      "Give the swarm a name.",
      "Add one agent or more.",
      "Add one market or more.",
      "Set a max position size larger than 0.",
      "Set a daily loss limit larger than 0.",
    ]);
    expect(validate("nope")).toEqual(["The spec must be a JSON object."]);
  });

  it("catches duplicate agents, a bad owner and strings for numbers", () => {
    const s = structuredClone(exampleSpec) as any;
    s.agents.push({ name: "risk-1", role: "Risk" });
    s.owner = "0x123";
    s.controls.maxPositionUsd = "5000";
    expect(validate(s)).toEqual(["Set owner to an 0x address or to null.", "Give each agent a different name.", "Set a max position size larger than 0."]);
    expect(() => assertSpec(s)).toThrow(/^Invalid spec: /);
  });
});

describe("checkAction", () => {
  const s0 = emptyState();

  it("allows an order inside the limits", () => expect(checkAction(spec, s0, order())).toEqual({ verdict: "allow", reasons: [] }));

  it("asks for approval when the spec needs it", () => expect(checkAction(spec, s0, order({ approved: undefined })).verdict).toBe("approve"));

  it("blocks by role", () => {
    expect(checkAction(spec, s0, order({ agent: "scout-1" })).reasons).toEqual(["The Scout role cannot send orders."]);
    expect(checkAction(spec, s0, { agent: "exec-1", kind: "stop" }).reasons).toEqual(["The Executor role cannot stop the swarm."]);
    expect(checkAction(spec, s0, order({ agent: "ghost" })).reasons).toEqual(['There is no agent "ghost" in this spec.']);
  });

  it("blocks a market that is not in the spec, a bad side and a bad size", () => {
    expect(checkAction(spec, s0, order({ market: "doge", side: "long" as any, sizeUsd: Number.NaN })).reasons).toEqual(["DOGE is not a market in this spec.", 'Set side to "buy" or "sell".', "Set sizeUsd to a number larger than 0."]);
  });

  it("blocks an order over the max position, but lets an order that makes it smaller go", () => {
    const s = { ...s0, positions: { BTC: 4500 } };
    expect(checkAction(spec, s, order({ sizeUsd: 600 })).reasons[0]).toBe("This order makes the BTC position 5100 USD. The max position is 5000 USD.");
    expect(checkAction(spec, { ...s0, positions: { BTC: 6000 } }, order({ side: "sell", sizeUsd: 500 })).verdict).toBe("allow");
    expect(checkAction(spec, s, order({ side: "sell", sizeUsd: 9600 })).verdict).toBe("block"); // flips to -5100
  });

  it("blocks new risk after the daily loss limit, not a close", () => {
    const s = { ...s0, lossTodayUsd: 500, positions: { ETH: 1000 } };
    expect(checkAction(spec, s, order()).reasons).toEqual(["The daily loss limit of 500 USD is reached. Only orders that make a position smaller can go."]);
    expect(checkAction(spec, s, order({ market: "eth", side: "sell", sizeUsd: 1000 })).verdict).toBe("allow");
  });

  it("one agent per market per round", () => {
    const spec2 = { ...spec, agents: [...spec.agents, { name: "exec-2", role: "Executor" }] };
    const s = applyAction(s0, order());
    expect(checkAction(spec2, s, order({ agent: "exec-2" })).reasons).toEqual(["exec-1 already acted on BTC in this round."]);
    expect(checkAction(spec2, s, order({ sizeUsd: 100 })).verdict).toBe("allow");
    expect(checkAction(spec2, newRound(s), order({ agent: "exec-2" })).verdict).toBe("allow");
  });

  it("kill switch: Risk stops the swarm, then nothing else goes", () => {
    const stop: Action = { agent: "risk-1", kind: "stop", reason: "test" };
    expect(checkAction(spec, s0, stop).verdict).toBe("allow");
    const s = applyAction(s0, stop);
    expect(s.stopped).toBe(true);
    expect(checkAction(spec, s, order()).reasons).toEqual(["The swarm is stopped."]);
    expect(checkAction(spec, s, { agent: "scout-1", kind: "note", key: "k", value: 1 }).verdict).toBe("block");
    expect(checkAction({ ...spec, controls: { ...spec.controls, killSwitch: false } }, s0, stop).reasons).toEqual(["The kill switch is off in this spec."]);
  });

  it("never throws on junk from an agent", () => {
    for (const junk of [null, 42, {}, { agent: "exec-1" }, { agent: "exec-1", kind: "order" }, { agent: "plan-1", kind: "note" }]) {
      expect(checkAction(spec, s0, junk as any).verdict).toBe("block");
    }
  });
});

describe("state", () => {
  it("applyAction returns a new object and tracks signed positions", () => {
    const s0 = emptyState();
    const s = applyAction(applyAction(s0, order()), order({ side: "sell", sizeUsd: 1500 }));
    expect(s.positions.BTC).toBe(-500);
    expect(s0.positions).toEqual({});
    expect(applyAction(s0, { agent: "scout-1", kind: "note", key: "mids", value: { BTC: 1 } }).notes.mids).toEqual({ BTC: 1 });
  });

  it("parseState fills gaps, uppercases markets and rejects wrong types", () => {
    expect(parseState({ positions: { btc: 10 } }).positions).toEqual({ BTC: 10 });
    expect(parseState(undefined)).toEqual(emptyState());
    expect(() => parseState({ lossTodayUsd: "5" })).toThrow(/lossTodayUsd/);
    expect(() => parseState({ positions: { BTC: "1" } })).toThrow(/positions/);
  });
});

describe("reads (fake fetch)", () => {
  it("formatUnits", () => {
    expect(formatUnits(1234500000000000000n)).toBe("1.2345");
    expect(formatUnits(0n)).toBe("0");
    expect(formatUnits(500000000n, 9, 3)).toBe("0.5");
  });

  it("readChain falls back to the next RPC", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      if (urls.length === 1) return new Response("down", { status: 503 });
      return Response.json([{ id: 0, result: "0x1863d" }, { id: 1, result: "0x10" }, { id: 2, result: "0x1dcd6500" }]);
    });
    expect(await readChain({ rpc: "https://my.rpc" })).toEqual({ chainId: 99901, block: 16, gasPriceWei: "500000000", gasPriceGwei: "0.5" });
    expect(urls).toEqual(["https://my.rpc", "https://rpc.elysium.kinetiq.xyz"]);
  });

  it("readChain says which read failed when every RPC fails", async () => {
    vi.stubGlobal("fetch", async () => Response.json([{ id: 0, error: { message: "boom" } }]));
    await expect(readChain()).rejects.toThrow("Cannot read Elysium: boom");
  });

  it("readBalance checks the address first", async () => {
    await expect(readBalance("0x12")).rejects.toThrow(/0x address/);
    vi.stubGlobal("fetch", async () => Response.json([{ id: 0, result: "0xde0b6b3a7640000" }]));
    expect((await readBalance("0x" + "ab".repeat(20))).hype).toBe("1");
  });

  it("readMids keeps the asked markets and lists the missing ones", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ BTC: "100.5", ETH: "20", "@1": "3" }));
    expect(await readMids(["btc", "XYZ"])).toEqual({ mids: { BTC: 100.5 }, missing: ["XYZ"] });
    expect(Object.keys((await readMids()).mids)).toEqual(["BTC", "ETH"]);
  });
});
