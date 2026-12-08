// Swarm spec v0: the file the Swarmium app writes in its spec builder. The format can change before v1.
export const ROLES = ["Scout", "Planner", "Executor", "Risk"] as const;
export type Role = (typeof ROLES)[number];

export type Agent = { name: string; role: string };
export type Controls = { markets: string[]; maxPositionUsd: number; dailyLossUsd: number; approval: boolean; killSwitch: boolean };
export type Spec = { version: 0; name: string; chainId: number; owner: string | null; agents: Agent[]; controls: Controls };

/** Example spec. Example values, not a recommendation. */
export const exampleSpec: Spec = {
  version: 0,
  name: "basis-desk",
  chainId: 99901,
  owner: null,
  agents: [
    { name: "scout-1", role: "Scout" },
    { name: "plan-1", role: "Planner" },
    { name: "exec-1", role: "Executor" },
    { name: "risk-1", role: "Risk" },
  ],
  controls: { markets: ["BTC", "ETH"], maxPositionUsd: 5000, dailyLossUsd: 500, approval: true, killSwitch: true },
};

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";
const isPositive = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x > 0;

/** Problems that make a spec invalid. Empty array = valid. The words match the app. */
export function validate(x: unknown): string[] {
  if (!isObj(x)) return ["The spec must be a JSON object."];
  const e: string[] = [];
  if (x.version !== 0) e.push("Set version to 0.");
  if (!isText(x.name)) e.push("Give the swarm a name.");
  if (!Number.isInteger(x.chainId) || (x.chainId as number) <= 0) e.push("Set chainId to a chain id, for example 99901 for Elysium.");
  if (x.owner !== null && !(typeof x.owner === "string" && /^0x[0-9a-fA-F]{40}$/.test(x.owner))) e.push("Set owner to an 0x address or to null.");

  const agents = Array.isArray(x.agents) ? x.agents : [];
  if (!agents.length) e.push("Add one agent or more.");
  if (agents.some((a) => !isObj(a) || !isText(a.name))) e.push("Give each agent a name.");
  const names = agents.map((a) => (isObj(a) && typeof a.name === "string" ? a.name.trim() : ""));
  if (new Set(names).size !== names.length) e.push("Give each agent a different name.");
  if (agents.some((a) => !isObj(a) || !isText(a.role))) e.push("Give each agent a role.");

  const c = isObj(x.controls) ? x.controls : {};
  const markets = Array.isArray(c.markets) ? c.markets : [];
  if (!markets.length || markets.some((m) => !isText(m))) e.push("Add one market or more.");
  if (!isPositive(c.maxPositionUsd)) e.push("Set a max position size larger than 0.");
  if (!isPositive(c.dailyLossUsd)) e.push("Set a daily loss limit larger than 0.");
  if (typeof c.approval !== "boolean") e.push("Set approval to true or false.");
  if (typeof c.killSwitch !== "boolean") e.push("Set killSwitch to true or false.");
  return e;
}

/** The spec, or an error that lists each problem. */
export function assertSpec(x: unknown): Spec {
  const e = validate(x);
  if (e.length) throw new Error(`Invalid spec: ${e.join(" ")}`);
  return x as Spec;
}
