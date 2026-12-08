#!/usr/bin/env node
import { readFileSync } from "node:fs";

import { checkAction, exampleSpec, parseState, readBalance, readChain, readMids, validate, VERSION, type Action, type Spec } from "./index.js";

const HELP = `swarmium-spec ${VERSION}: check swarm specs and agent actions, read Elysium and Hyperliquid.

  swarmium-spec example                              Print an example spec.
  swarmium-spec validate <spec.json>                 Show the problems in a spec. Exit 1 if it is invalid.
  swarmium-spec check <spec.json> <action.json> [state.json]
                                                     Check one action. Exit 0 = allow, 2 = needs approval, 1 = block.
  swarmium-spec chain                                Latest block and gas price on Elysium.
  swarmium-spec balance <0x address>                 HYPE balance on Elysium.
  swarmium-spec mids [BTC ETH ...]                   Hyperliquid mid prices.

Set SWARMIUM_RPC to your own Elysium RPC URL. The public RPCs stay as fallback.
Read-only: nothing here signs or sends a transaction.`;

const json = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`Cannot read ${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const print = (x: unknown) => process.stdout.write(`${JSON.stringify(x, null, 2)}\n`);
const rpc = process.env.SWARMIUM_RPC || undefined;

async function main(args: string[]): Promise<number> {
  const [cmd, ...rest] = args;
  if (!cmd || cmd === "--help" || cmd === "-h") return process.stdout.write(`${HELP}\n`), 0;
  if (cmd === "--version" || cmd === "-v") return process.stdout.write(`${VERSION}\n`), 0;
  if (cmd === "example") return print(exampleSpec), 0;
  if (cmd === "validate" && rest[0]) {
    const e = validate(json(rest[0]));
    process.stdout.write(e.length ? `Invalid spec:\n${e.map((x) => `- ${x}`).join("\n")}\n` : "The spec is valid.\n");
    return e.length ? 1 : 0;
  }
  if (cmd === "check" && rest[1]) {
    const spec = json(rest[0]);
    const e = validate(spec);
    if (e.length) throw new Error(`Invalid spec: ${e.join(" ")}`);
    const d = checkAction(spec as Spec, parseState(rest[2] ? json(rest[2]) : {}), json(rest[1]) as Action);
    print(d);
    return d.verdict === "allow" ? 0 : d.verdict === "approve" ? 2 : 1;
  }
  if (cmd === "chain") return print(await readChain({ rpc })), 0;
  if (cmd === "balance" && rest[0]) return print(await readBalance(rest[0], { rpc })), 0;
  if (cmd === "mids") {
    const r = await readMids(rest);
    print(r);
    return r.missing.length ? 1 : 0;
  }
  process.stderr.write(`${HELP}\n`);
  return 1;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e: unknown) => {
    process.stderr.write(`swarmium-spec: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  },
);
