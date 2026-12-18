// Tests thinking-router: the routing heuristic + the input/pin hooks.
// Run: node --experimental-strip-types thinking-router/test.mjs
import factory, { routeLevel } from "./index.ts";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}`); } };

console.log("routeLevel:");
ok("greeting → off", routeLevel("thanks!") === "off");
ok("ok/continue → off", routeLevel("ok continue") === "off");
ok("short factual → low", routeLevel("what port does it use") === "low");
ok("empty → low", routeLevel("") === "low");
ok("code request → medium", routeLevel("fix the bug in parser.ts") === "medium");
ok("code fence → medium", routeLevel("why does this fail\n```js\nx()\n```") === "medium");
ok("explain/why → medium", routeLevel("explain how the scheduler works") === "medium");
ok("long prose → medium", routeLevel("I was wondering if you could take a look at the whole pipeline and tell me what you think about it overall") === "medium");
ok("'hi there friend how are you doing today' (>6 words) not forced off", routeLevel("hi there friend how are you doing today") !== "off");

const qwen4 = { id: "qwen4-35b-a3b-obliterated", thinkingLevelMap: { off: "off", minimal: null, low: "low", medium: null, high: "high", xhigh: "xhigh" } };
const noMedium = { id: "custom-model", thinkingLevelMap: { medium: null } };
ok("qwen4 greeting → off", routeLevel("thanks!", qwen4) === "off");
ok("qwen4 code request → low (never clamped up to high)", routeLevel("fix the bug in parser.ts", qwen4) === "low");
ok("qwen4 explain/plan → low", routeLevel("plan how to test this C chess engine", qwen4) === "low");
ok("qwen4 long prose → low", routeLevel("I was wondering if you could take a look at the whole pipeline and tell me what you think about it overall", qwen4) === "low");
ok("qwen4 by id alone (no map) → low", routeLevel("implement move generation", { id: "qwen4-35b-a3b" }) === "low");
ok("generic medium:null model → low", routeLevel("design a scheduler", noMedium) === "low");

console.log("hooks:");
const hooks = {};
let lvl = "medium", pinnedCalls = 0;
const pi = {
  on: (e, h) => (hooks[e] = h),
  registerTool() {}, registerCommand() {},
  getThinkingLevel: () => lvl,
  setThinkingLevel: (l) => {
    const prev = lvl;
    lvl = l;
    pinnedCalls++;
    hooks.thinking_level_select?.({ type: "thinking_level_select", level: l, previousLevel: prev });
  },
};
factory(pi);
ok("registers input + thinking_level_select", !!hooks.input && !!hooks.thinking_level_select);

const run = async () => {
  // a select event before we ever routed (session start) is not a manual pin
  await hooks.thinking_level_select({ type: "thinking_level_select", level: "high", previousLevel: "medium" });
  lvl = "medium";
  await hooks.input({ type: "input", text: "thanks!", source: "interactive" });
  ok("trivial interactive input routes to off", lvl === "off");

  await hooks.input({ type: "input", text: "implement a retry loop in fetch.ts", source: "rpc" });
  ok("code rpc input routes to medium (sync echo did not pin)", lvl === "medium");

  // Qwen4 coding turn stays on low (never pushed to high)
  lvl = "high";
  await hooks.input({ type: "input", text: "debug the perft bug in moves.c", source: "interactive" }, { model: qwen4 });
  ok("qwen4 coding input routes to low", lvl === "low");

  // extension-injected input is ignored
  lvl = "high";
  await hooks.input({ type: "input", text: "ok", source: "extension" });
  ok("extension input is not routed", lvl === "high");

  // user pin via /thinking (a change to a level we did not set) disables auto-routing
  lvl = "xhigh";
  await hooks.thinking_level_select({ type: "thinking_level_select", level: "xhigh", previousLevel: "low" });
  await hooks.input({ type: "input", text: "thanks", source: "interactive" }, { model: qwen4 });
  ok("after a manual /thinking pin, auto-routing stops", lvl === "xhigh");

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
};
run();
