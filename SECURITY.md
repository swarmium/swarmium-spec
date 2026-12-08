# Security

Report a vulnerability privately with GitHub: open the Security tab of this repo and click "Report a vulnerability". Do not open a public issue with the details.

Include what you found, how to reproduce it and what it affects. We reply within a few days.

In scope: an action that `checkAction` allows but the spec does not permit (for example an order over the max position, a market that is not in the spec or an order after a stop), input that crashes or hangs the library or the CLI, and data sent anywhere other than the RPCs and the Hyperliquid API it names.

swarmium-spec is read-only. It never asks for a private key, never signs and never sends a transaction. It needs no API keys, stores nothing and writes nothing to disk.
