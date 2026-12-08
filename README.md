# swarmium-spec

The swarm spec and the controls for AI agent swarms on Elysium. A library and a CLI.

- **Spec:** one JSON file that names the agents, their roles and the limits of the swarm. The Swarmium app writes the same file in its spec builder.
- **Controls:** `checkAction` checks each agent action against the spec and the shared state of the swarm. The answer is `allow`, `approve` (needs your approval) or `block`, with the reasons.
- **Reads:** latest block, gas price and HYPE balance on Elysium (chain 99901), and Hyperliquid mid prices.

Read-only. It never asks for a private key, never signs and never sends a transaction. It needs no API keys.

## Install

```sh
npm install https://dapp.swarmium.io/sdk/swarmium-spec-0.1.0.tgz   # library and CLI, Node 20 or later
npx swarmium-spec --help
```

## The spec

```json
{
  "version": 0,
  "name": "basis-desk",
  "chainId": 99901,
  "owner": null,
  "agents": [
    { "name": "scout-1", "role": "Scout" },
    { "name": "plan-1", "role": "Planner" },
    { "name": "exec-1", "role": "Executor" },
    { "name": "risk-1", "role": "Risk" }
  ],
  "controls": { "markets": ["BTC", "ETH"], "maxPositionUsd": 5000, "dailyLossUsd": 500, "approval": true, "killSwitch": true }
}
```

Example values, not a recommendation. Version 0 can change before v1.

## The rules

| Role | Can do |
|---|---|
| Scout | Write notes to the shared state |
| Planner | Write notes to the shared state |
| Executor | Send orders |
| Risk | Write notes, stop the swarm |

A role that is not in this list can only write notes.

An order is blocked when:

- the market is not in `controls.markets`;
- the position after the order is larger than `maxPositionUsd`;
- the loss today is at `dailyLossUsd` or more;
- another agent already acted on that market in this round;
- the swarm is stopped.

An order that makes a position smaller is never blocked by the position or loss limits, so the swarm can always close. When `approval` is true, an order that passes the rules gets `approve`, not `allow`. Only a Risk agent can stop the swarm, and only when `killSwitch` is true.

## Library

```ts
import { applyAction, assertSpec, checkAction, emptyState, readMids } from "swarmium-spec";

const spec = assertSpec(JSON.parse(text)); // throws with each problem
let state = emptyState();

const action = { agent: "exec-1", kind: "order", market: "BTC", side: "buy", sizeUsd: 1000 } as const;
const d = checkAction(spec, state, action); // { verdict: "approve", reasons: ["This spec needs your approval for each order."] }
if (d.verdict === "allow") state = applyAction(state, action);

const { mids } = await readMids(spec.controls.markets); // { BTC: 47518.5, ETH: 1449.65 }
```

`checkAction` never throws on bad input from an agent. It returns `block` with the reason.

## CLI

```sh
swarmium-spec example > spec.json
swarmium-spec validate spec.json
swarmium-spec check spec.json examples/order.json examples/state.json   # exit 0 allow, 2 approve, 1 block
swarmium-spec chain
swarmium-spec balance 0x...
swarmium-spec mids BTC ETH HYPE
```

Set `SWARMIUM_RPC` to your own Elysium RPC URL. The public RPCs stay as fallback.

## Status

This package is the rule set. The Swarmium coordination runtime, execution layer and controls engine are in progress. See swarmium-runner for a dry run of a swarm with these rules.

## Develop

```sh
pnpm install
pnpm typecheck && pnpm test   # offline
pnpm test:live                # reads Elysium and Hyperliquid
pnpm build
```

## License

Apache-2.0
