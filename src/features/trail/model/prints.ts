import { cellKey, type Cell, type Direction } from "@/shared/grid";
import type { Footstep, Level, Stance } from "@/shared/world";
import { terrainAt } from "@/features/map/lib/layout";

/**
 * 软垫上的现场足迹。
 * 软垫只能保留两类可观察信息：
 * - facing：鞋底（鞋尖）朝向
 * - wear：大致新旧（1 较新 / 2 普通 / 3 较旧）
 * 不保留脚步“身份”，守卫无法据此判断是哪一次动作留下的。
 */
export interface Print {
  readonly cell: Cell;
  readonly facing: Direction;
  readonly wear: 1 | 2 | 3;
  readonly bornTurn: number;
}

/** 软垫足迹在消退前可被辨认的回合数。 */
export const PRINT_LIFE = 4;

/** 姿态只影响“大致新旧”，不暴露具体身份。 */
const wearByStance: Record<Stance, 1 | 2 | 3> = {
  crouch: 1,
  walk: 2,
  dash: 3
};

/** 现场痕迹：每个软垫格至多保留一枚最新足迹。 */
export type TrailState = Readonly<Record<string, Print>>;

export function createTrail(): TrailState {
  return {};
}

/**
 * 推进一回合：让旧印随时间消退，并写入本回合的新落脚。
 * 玩家走回同格会以新印覆盖该格旧印（同格只留最新一枚），
 * 但这里只处理“现场”，守卫此前亲眼见过的记录由 memory 模块另行保存，不会被擦掉。
 * 每枚足迹的鞋尖朝向取自该次落脚自身（逐格记录），而非整次命令的统一朝向。
 */
export function updateTrail(trail: TrailState, footsteps: readonly Footstep[],
  stance: Stance, turn: number, level: Level): TrailState {
  const next: Record<string, Print> = {};
  for (const print of Object.values(trail)) {
    if (turn - print.bornTurn < PRINT_LIFE) next[cellKey(print.cell)] = print;
  }
  for (const step of footsteps) {
    // 只有软垫会保留足迹；地砖、金属板等不留下可辨认鞋印。
    if (terrainAt(level, step.cell) !== "mat") continue;
    next[cellKey(step.cell)] = {
      cell: step.cell,
      facing: step.facing,
      wear: wearByStance[stance],
      bornTurn: turn
    };
  }
  return next;
}
