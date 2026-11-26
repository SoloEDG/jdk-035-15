import { cellKey, facingBetween, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { GuardPerception, Level } from "@/shared/world";
import { anchorEvidence, continuationsFrom, isMatCell, type DeductionContext } from "@/features/trail";
import type { Guard } from "./guards";
import { nextStep } from "../lib/path";

const sweep: readonly Direction[] = ["north", "east", "south", "west"];

/** 守卫抵达调查点后，依据足迹推理得到的处置。 */
export interface TrailVerdict {
  /** 唯一可续走时改去的格；多解或无路时为 null。 */
  readonly redirect: Cell | null;
  /** 推理时仍能成立的全部续段（含仅记忆支撑、现场已消退的段）。 */
  readonly continuations: ReturnType<typeof continuationsFrom>;
  /** true 表示交叉口存在多个合理解，守卫原地搜索并保留可查的交叉口。 */
  readonly ambiguous: boolean;
}

/**
 * 在调查点（应为软垫格）上做足迹推理。
 * 仅使用现场痕迹与该守卫自己的亲眼记忆，不引用真实脚步身份。
 */
export function reasonAtTrail(ctx: DeductionContext, cell: Cell): TrailVerdict {
  if (!isMatCell(ctx.level, cell)) return { redirect: null, continuations: [], ambiguous: false };
  const anchor = anchorEvidence(ctx, cell);
  if (!anchor) return { redirect: null, continuations: [], ambiguous: false };
  const continuations = continuationsFrom(ctx, anchor);
  if (continuations.length === 1) {
    return { redirect: continuations[0].target, continuations, ambiguous: false };
  }
  // 多解（或无路可走）：保留交叉口可查，守卫不凭猜测排除尚未观察到的路线。
  return { redirect: null, continuations, ambiguous: continuations.length > 1 };
}

function advanceOne(level: Level, guard: Guard, occupied: Set<string>, ctx: DeductionContext): Guard {
  if (guard.mode === "search") {
    const facing = sweep[(sweep.indexOf(guard.facing) + 1) % sweep.length];
    if (guard.searchLeft > 1) return { ...guard, facing, searchLeft: guard.searchLeft - 1 };
    return { ...guard, mode: "return", facing, target: null, searchLeft: 0 };
  }
  const patrolling = guard.mode === "patrol";
  const investigating = guard.mode === "investigate";
  const destination = (investigating ? guard.target : guard.route.points[guard.nextPoint]) ?? guard.cell;
  const cell = nextStep(level, guard.cell, destination, occupied);
  const facing = sameCell(guard.cell, cell) ? guard.facing : facingBetween(guard.cell, cell);
  if (!sameCell(cell, destination)) return { ...guard, cell, facing };

  if (investigating) {
    const verdict = reasonAtTrail(ctx, cell);
    // 唯一续段符合实际步距与方向：改去那里，继续追踪。
    if (verdict.redirect) {
      return { ...guard, cell, facing, mode: "investigate", target: verdict.redirect, searchLeft: 0 };
    }
    // 多解交叉口（或无足迹可追）：进入搜索，保留该交叉口作为可查点。
    return { ...guard, cell, facing, mode: "search", searchLeft: verdict.ambiguous ? 3 : 2 };
  }

  return { ...guard, cell, facing, mode: "patrol", nextPoint: (guard.nextPoint + 1) % guard.route.points.length,
    target: patrolling ? guard.target : null };
}

export function advanceGuards(level: Level, guards: readonly Guard[],
  resolveCtx: (guard: Guard) => DeductionContext): Guard[] {
  const occupied = new Set(guards.map((guard) => cellKey(guard.cell)));
  return guards.map((guard) => {
    occupied.delete(cellKey(guard.cell));
    const moved = advanceOne(level, guard, occupied, resolveCtx(guard));
    occupied.add(cellKey(moved.cell));
    return moved;
  });
}

export function respondToClues(guards: readonly Guard[], readings: readonly GuardPerception[]): Guard[] {
  return guards.map((guard) => {
    const clue = readings.find((reading) => reading.id === guard.route.id)?.clue;
    if (!clue || (guard.mode === "search" && sameCell(guard.cell, clue.cell))) return guard;
    return { ...guard, mode: "investigate", target: clue.cell, searchLeft: 0 };
  });
}
