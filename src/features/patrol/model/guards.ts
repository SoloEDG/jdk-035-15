import type { Cell, Direction } from "@/shared/grid";
import type { GuardMode, GuardRoute, Level } from "@/shared/world";
import { createMemory, type GuardMemory } from "@/features/trail";

export interface Guard {
  readonly route: GuardRoute;
  readonly cell: Cell;
  readonly facing: Direction;
  readonly mode: GuardMode;
  readonly nextPoint: number;
  readonly target: Cell | null;
  readonly searchLeft: number;
  /** 该守卫亲眼见过的软垫足迹记忆，独立于现场，不被玩家覆盖现场所擦除。 */
  readonly memory: GuardMemory;
}

export const modeLabels: Record<GuardMode, string> = {
  patrol: "巡逻", investigate: "调查", search: "搜索", return: "返回"
};

export function createGuards(level: Level): Guard[] {
  return level.routes.map((route) => ({
    route,
    cell: route.points[0],
    facing: route.facing,
    mode: "patrol",
    nextPoint: 1 % route.points.length,
    target: null,
    searchLeft: 0,
    memory: createMemory()
  }));
}
