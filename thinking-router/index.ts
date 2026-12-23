import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// thinking-router — spend decode tokens (the expensive part on a laptop) in
// proportion to how hard the turn is. Easy turns (short, no code, simple ask) get
// a low thinking budget; anything that looks like real work gets the full budget.
// One resident model, so this routes the *thinking level*, not the model. This is
// the pi-code half of the project's "engine-level" energy levers.

export type Level = "off" | "minimal" | "low" | "medium" | "high" | "xhigh";

export interface RouteModel {
  id?: string;
  thinkingLevelMap?: Record<string, string | null | undefined>;
}

const CODE_HINT = /```|\bfunction\b|\bclass\b|\bdef\b|\bimport\b|=>|;\s*$|\{[\s\S]*\}|\b(fix|debug|refactor|implement|build|optimi[sz]e)\b/i;
const HARD_HINT = /\b(why|how|explain|design|architect|plan|analy[sz]e|compare|trade-?off|review|prove|derive)\b/i;
const TRIVIAL_HINT = /^\s*(hi|hey|hello|thanks|thank you|ok|okay|yes|no|yep|nope|cool|nice|got it|stop)\b/i;
// A nudge to carry on says nothing about how hard the ongoing work is: keep the level.
const CONTINUE_HINT = /^\s*(go|next)\b|\b(continue|carry on|keep going|proceed|resume)\b/i;

/**
 * Models without a native "medium" tier (e.g. Qwen4: off/low/high/xhigh, where
 * thinkingLevelMap.medium is null) would otherwise have pi clamp "medium" UP to
 * "high". Keep the router's ceiling at "low" for them so "high" stays deliberate.
 */
function topAutoLevel(model?: RouteModel): Level {
  if (!model) return "medium";
  if (model.thinkingLevelMap?.medium === null) return "low";
  if (typeof model.id === "string" && /qwen4/i.test(model.id)) return "low";
  return "medium";
}

/** Decide a thinking level from the user's input text; undefined = keep the current one. Pure + exported for tests. */
export function routeLevel(text: string, model?: RouteModel): Level | undefined {
  const t = (text || "").trim();
  if (!t) return "low";
  const words = t.split(/\s+/).length;
  if (CONTINUE_HINT.test(t) && words <= 6 && !CODE_HINT.test(t) && !HARD_HINT.test(t)) return undefined;
  if (TRIVIAL_HINT.test(t) && words <= 6) return "off";
  const work = topAutoLevel(model);
  if (CODE_HINT.test(t) || HARD_HINT.test(t)) return work;
  if (words <= 12) return "low";       // short factual ask
  return work;                          // longer prose → probably non-trivial
}

export default function (pi: ExtensionAPI) {
  // Only auto-route until the user picks a level themselves, before or after the first message.
  // pi's thinking_level_select event (pi 1.8 to 1.11) carries only { level, previousLevel }, not
  // who changed it. Besides the user, two things fire it: our own setThinkingLevel (synchronously
  // or async; guarded by `routing` and `lastSet`) and a model switch (ctx.model is already the new
  // one). pi doesn't fire it at session start.
  let userPinned = false;
  let routing = false;
  let lastSet: string | undefined;
  let modelId: string | undefined;

  pi.on("session_start", async (_event, ctx?: any) => {
    modelId = ctx?.model?.id;
  });

  pi.on("thinking_level_select", async (event: any, ctx?: any) => {
    if (routing) return;
    const switched = ctx?.model?.id !== modelId;
    modelId = ctx?.model?.id;
    if (switched || event?.level === lastSet) return;
    userPinned = true;
  });

  pi.on("input", async (event, ctx?: any) => {
    if (userPinned) return; // respect an explicit /thinking choice
    // InputSource is "interactive" | "rpc" | "extension": route only what a person typed.
    if (event.source === "extension") return;
    try {
      modelId = ctx?.model?.id;
      const level = routeLevel(event.text, ctx?.model);
      if (level === undefined) return;
      // getThinkingLevel/setThinkingLevel live on the ExtensionAPI, not ctx.
      if (pi.getThinkingLevel?.() !== level) {
        routing = true;
        try {
          pi.setThinkingLevel?.(level);
          lastSet = pi.getThinkingLevel?.() ?? level;
        } finally {
          routing = false;
        }
      }
    } catch {}
    // return nothing → input proceeds unchanged
  });
}
