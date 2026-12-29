# Desktop Pet Bridge — single-owner Gateway

Install this folder as a trusted local OpenClaw plugin on the Gateway, not Windows.
Enable desktop-pet-bridge and permit before_prompt_build context injection if allowed by your policy. Reload only with operator approval.
Admin Control UI clients exchange ephemeral reactions via desktopPet.exchange.
Windows and Android poll by session and installation ID. target=current prefers a recently focused client (not guaranteed to be the sender), all broadcasts, windows or android select a platform. Entries expire after 20 seconds; ACK means receipt, not display. Update clients first: legacy polls without session keys cannot receive expressions. Not for shared Gateways. No direct desktop listener.
Use pet_express with action wave and bubble hello from an admitted session to smoke test.
The right-click menu controls display, quiet hour and opt-in counters. Counts go to
the active Control UI session, expire after ten minutes or are consumed on prompt
build. Injected context may appear in model traces. No raw mouse data or credentials.
