import { addCell, cellKey, directions, type Cell, type Direction } from "@/shared/grid";
import type { Level } from "@/shared/world";
import { isWalkable, terrainAt } from "@/features/map/lib/layout";
import { evidenceAt, type GuardMemory } from "./memory";
import type { Print, TrailState } from "./prints";

/**
 * 守卫在交叉口可追的一条“仍可能连续走通”的续段。
 * 全部由可观察证据（现场足迹或亲眼记忆）推出，不读取真实脚步身份。
 */
export interface Continuation {
  readonly target: Cell;
  readonly facing: Direction;
  readonly wear: 1 | 2 | 3;
  /** 该续段与锚点之间符合的步距：walk=相邻一格，dash=相隔两格（两次落脚，半轮）。 */
  readonly gait: "walk" | "dash";
  /** 证据是否仍在现场；false 表示现场已消退，仅靠守卫记忆支撑。 */
  readonly live: boolean;
}

export interface DeductionContext {
  readonly level: Level;
  readonly trail: TrailState;
  readonly memory: GuardMemory;
}

type Evidence = Print | { cell: Cell; facing: Direction; wear: 1 | 2 | 3 };

/** 该枚足迹的新旧是否允许按指定姿态解读。 */
function wearAllowsGait(wear: 1 | 2 | 3, gait: "walk" | "dash"): boolean {
  // 较旧的印可解读为疾跑落点；较新/普通的印不像是疾跑那种重落脚，只作行走续段。
  if (gait === "dash") return wear === 3;
  return true;
}

/**
 * 从锚点足迹出发，枚举所有“步距对得上、鞋尖不倒接、且仍有证据”的续段。
 *
 * 关键约束：
 * - 交叉口允许转向，因此不要求候选鞋尖与锚点同向；
 * - 但候选鞋尖绝不能朝向锚点（即不能等于“候选 -> 锚点”的反向），
 *   于是疾跑那两次相隔半轮的落脚无法被倒接成另一次动作；
 * - 相邻一格只可能是行走；相隔两格才可能是疾跑，且中间格必须可通行；
 * - 候选格必须存在现场足迹或守卫亲眼记忆：守卫不会凭空排除它尚未观察到的路线，也不会选一条没见过的路。
 */
export function continuationsFrom(ctx: DeductionContext, anchor: Evidence): Continuation[] {
  const { level, trail, memory } = ctx;
  const found: Continuation[] = [];
  const seen = new Set<string>();
  const opposite: Record<Direction, Direction> = { north: "south", east: "west", south: "north", west: "east" };

  const consider = (distance: 1 | 2, direction: Direction) => {
    const offset = directions[direction];
    const target = distance === 1
      ? addCell(anchor.cell, offset)
      : addCell(addCell(anchor.cell, offset), offset);
    if (!isWalkable(level, target)) return;
    if (distance === 2 && !isWalkable(level, addCell(anchor.cell, offset))) return;
    const evidence = evidenceAt(trail, memory, target);
    if (!evidence) return;
    // 鞋尖朝向锚点即倒接，排除；转向（鞋尖朝其余方向）在交叉口是允许的。
    if (evidence.facing === opposite[direction]) return;
    const gait: "walk" | "dash" = distance === 1 ? "walk" : "dash";
    if (!wearAllowsGait(evidence.wear, gait)) return;
    const key = cellKey(target);
    if (seen.has(key)) return;
    seen.add(key);
    found.push({
      target,
      facing: evidence.facing,
      wear: evidence.wear,
      gait,
      live: key in trail
    });
  };

  // 四个方向都查：守卫不得用上帝视角替自己排除尚未观察到的方向。
  for (const direction of Object.keys(directions) as Direction[]) {
    consider(1, direction); // 行走步距
    consider(2, direction); // 疾跑步距（两次落脚相隔半轮）
  }
  return found;
}

/** 锚点本身是否还有现场足迹（否则它只是记忆里的交叉口）。 */
export function anchorIsLive(trail: TrailState, cell: Cell): boolean {
  return cellKey(cell) in trail;
}

/** 取交叉口用于展示/推理的锚点证据：现场优先，缺失时退回记忆。 */
export function anchorEvidence(ctx: DeductionContext, cell: Cell): Evidence | null {
  return evidenceAt(ctx.trail, ctx.memory, cell);
}

export function isMatCell(level: Level, cell: Cell): boolean {
  return terrainAt(level, cell) === "mat";
}
