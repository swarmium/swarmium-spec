import type { Spec } from "./spec.js";

export type Action =
  | { agent: string; kind: "note"; key: string; value: unknown }
  | { agent: string; kind: "order"; market: string; side: "buy" | "sell"; sizeUsd: number; approved?: boolean }
  | { agent: string; kind: "stop"; reason?: string };

/** One shared state for the whole swarm. Positions are signed USD notional per market (sell = negative). */
export type State = {
  positions: Record<string, number>;
  lossTodayUsd: number;
  stopped: boolean;
  /** Market → the agent that acted on it in this round. Reset with newRound. */
  claims: Record<string, string>;
  /** Shared notes: scouts and planners write here, other agents read. */
  notes: Record<string, unknown>;
};

export type Verdict = "allow" | "approve" | "block";
export type Decision = { verdict: Verdict; reasons: string[] };

export const emptyState = (): State => ({ positions: {}, lossTodayUsd: 0, stopped: false, claims: {}, notes: {} });

/** What each role can do. A role that is not in this list can only write notes. */
export const PERMISSIONS: Record<string, Action["kind"][]> = { Scout: ["note"], Planner: ["note"], Executor: ["order"], Risk: ["note", "stop"] };
const KINDS = ["note", "order", "stop"];
const VERB = { note: "write notes", order: "send orders", stop: "stop the swarm" } as const;

const allow = (): Decision => ({ verdict: "allow", reasons: [] });
const block = (...reasons: string[]): Decision => ({ verdict: "block", reasons });
const usd = (n: number) => `${Math.round(n * 100) / 100} USD`;

/**
 * Check one action against the spec and the shared state. It does not change the state: call applyAction after "allow".
 * Actions come from agents, so this checks the shape too and never throws on bad input.
 */
export function checkAction(spec: Spec, state: State, action: Action): Decision {
  const a = action as Record<string, unknown>;
  const agent = spec.agents.find((x) => x.name === a?.agent);
  if (!agent) return block(`There is no agent "${String(a?.agent)}" in this spec.`);
  if (!KINDS.includes(a.kind as string)) return block('Set kind to "note", "order" or "stop".');
  const kind = a.kind as Action["kind"];
  if (!(PERMISSIONS[agent.role] ?? ["note"]).includes(kind)) return block(`The ${agent.role} role cannot ${VERB[kind]}.`);

  if (kind === "stop") return spec.controls.killSwitch ? allow() : block("The kill switch is off in this spec.");
  if (state.stopped) return block("The swarm is stopped.");
  if (kind === "note") return typeof a.key === "string" && a.key.trim() ? allow() : block("Give the note a key.");

  const r: string[] = [];
  if (typeof a.market !== "string" || !a.market.trim()) return block("Give the order a market.");
  const m = a.market.trim().toUpperCase();
  const size = a.sizeUsd as number;
  if (!spec.controls.markets.some((x) => x.toUpperCase() === m)) r.push(`${m} is not a market in this spec.`);
  if (a.side !== "buy" && a.side !== "sell") r.push('Set side to "buy" or "sell".');
  if (typeof size !== "number" || !Number.isFinite(size) || size <= 0) r.push("Set sizeUsd to a number larger than 0.");
  if (r.length) return block(...r);

  const now = state.positions[m] ?? 0;
  const next = now + (a.side === "buy" ? size : -size);
  // An order that makes the position smaller can always go: the swarm must be able to close at a limit.
  if (Math.abs(next) >= Math.abs(now)) {
    if (Math.abs(next) > spec.controls.maxPositionUsd) r.push(`This order makes the ${m} position ${usd(Math.abs(next))}. The max position is ${usd(spec.controls.maxPositionUsd)}.`);
    if (state.lossTodayUsd >= spec.controls.dailyLossUsd) r.push(`The daily loss limit of ${usd(spec.controls.dailyLossUsd)} is reached. Only orders that make a position smaller can go.`);
  }
  const owner = state.claims[m];
  if (owner && owner !== agent.name) r.push(`${owner} already acted on ${m} in this round.`);
  if (r.length) return block(...r);
  if (spec.controls.approval && a.approved !== true) return { verdict: "approve", reasons: ["This spec needs your approval for each order."] };
  return allow();
}

/** The state after an allowed action. Returns a new object. */
export function applyAction(state: State, action: Action): State {
  const s: State = { ...state, positions: { ...state.positions }, claims: { ...state.claims }, notes: { ...state.notes } };
  if (action.kind === "note") s.notes[action.key] = action.value;
  if (action.kind === "stop") s.stopped = true;
  if (action.kind === "order") {
    const m = action.market.trim().toUpperCase();
    s.positions[m] = (s.positions[m] ?? 0) + (action.side === "buy" ? action.sizeUsd : -action.sizeUsd);
    s.claims[m] = action.agent;
  }
  return s;
}

/** Start a new round: each agent can act on each market again. */
export const newRound = (state: State): State => ({ ...state, claims: {} });

/** A state from JSON (a file or an agent). Missing fields get the empty value. Throws on a wrong type. */
export function parseState(x: unknown): State {
  const s = { ...emptyState(), ...(typeof x === "object" && x !== null ? x : {}) } as State;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (typeof s.positions !== "object" || s.positions === null || !Object.values(s.positions).every(num)) throw new Error("Set positions to an object of market → USD number.");
  if (!num(s.lossTodayUsd) || s.lossTodayUsd < 0) throw new Error("Set lossTodayUsd to a number of 0 or more.");
  if (typeof s.stopped !== "boolean") throw new Error("Set stopped to true or false.");
  return { ...s, positions: Object.fromEntries(Object.entries(s.positions).map(([k, v]) => [k.trim().toUpperCase(), v])) };
}
