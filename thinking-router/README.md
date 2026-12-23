# thinking-router

Spend decode tokens — the expensive, controllable part of laptop inference — in
proportion to how hard each turn is. Easy turns (a greeting, a one-line factual
question) get a low or zero thinking budget; anything that looks like real work
(code, "why/how/design", long prose) gets the full budget.

This is the **pi-code half of the plan's engine-level energy levers**. With a single
resident model you can't usefully route *between* models (a second one won't stay in
RAM), but you can route the *thinking level* on one model — same quality where it
matters, less wasted generation on trivia.

## How it works

- An `input` hook classifies the user's message with `routeLevel` (a pure, tested
  heuristic) and calls `pi.setThinkingLevel(...)` before the turn runs.
- Levels: `off` (trivial), `low` (short factual), `medium` (code / reasoning /
  longer asks). It never forces `high`/`xhigh` — those stay a deliberate user choice.
  On models without a `medium` tier (`thinkingLevelMap.medium === null`, such as Qwen4
  `off/low/high/xhigh`), coding/reasoning turns stay on `low` so pi doesn't clamp
  `medium` up to `high`.
- "continue", "go", "next" and the like keep the current level: they say nothing about
  how hard the ongoing work is.
- **Respects you:** once you set a level manually with `/thinking`, auto-routing
  backs off for the session, also when you do it before the first message. pi's
  `thinking_level_select` event does not say who made the change, so any change to a
  level other than the one the router last set counts as yours, except one that comes
  with a model switch.
- Only routes typed input (`interactive`/`rpc` sources); text injected by other
  extensions (`extension`) is left alone.

## Caveat

This is a coarse keyword heuristic, not a difficulty model — it will occasionally
under-think a tersely-worded hard question. That's why it tops out at `medium` and
never suppresses a level you set yourself.

## Test

```bash
node --experimental-strip-types thinking-router/test.mjs
```

30 assertions: the routing heuristic across trivial/factual/code/reasoning/long
inputs (including `medium: null` / Qwen4 models staying on `low`), and the hooks
including the manual-pin backoff, "continue", model switches, sync echo guard, and non-user-input guard.
