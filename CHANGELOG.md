# Changelog

## v0.1.0

- Swarm spec v0: `validate`, `assertSpec`, `exampleSpec`. Same rules and words as the spec builder in the app.
- Controls: `checkAction` (roles, markets, max position, daily loss limit, one agent per market per round, approval, kill switch), `applyAction`, `newRound`, `parseState`.
- Reads: `readChain`, `readBalance` (Elysium, own RPC first, public RPCs as fallback), `readMids` (Hyperliquid).
- CLI: `example`, `validate`, `check`, `chain`, `balance`, `mids`.
