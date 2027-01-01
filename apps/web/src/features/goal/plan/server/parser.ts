import { expandStages } from "./normalize";
import type { PlanDay } from "./types";
import { PlanResponseSchema } from "./validators";

export function parsePlanFromTextResult(
  text: string,
  window: { startDate: string; totalDays: number },
  stages: number,
): PlanDay[] | null {
  // 途中で切れた JSON から一部の配列だけを救済すると、不完全な計画が残る。
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = PlanResponseSchema.safeParse(payload);
  if (!parsed.success || parsed.data.plan.length !== stages) return null;
  return expandStages(parsed.data.plan, window);
}
