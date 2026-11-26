import { cellKey, type Cell, type Direction } from "@/shared/grid";
import type { Level } from "@/shared/world";
import type { Print, TrailState } from "./prints";
import { terrainAt } from "@/features/map/lib/layout";

/**
 * 守卫亲眼见过的一枚足迹。
 * 只记录当时可观察到的鞋底朝向与大致新旧，以及观察时所在回合。
 * 即使现场旧印后来被玩家新印覆盖或自行消退，这条亲眼记录仍然保留，可被追溯。
 */
export interface Sighting {
  readonly cell: Cell;
  readonly facing: Direction;
  readonly wear: 1 | 2 | 3;
  readonly observedTurn: number;
}

/** 单个守卫的足迹记忆，按格索引；同格再次目击时更新为最新亲眼所见。 */
export type GuardMemory = Readonly<Record<string, Sighting>>;

export function createMemory(): GuardMemory {
  return {};
}

/**
 * 守卫在本回合观察其视野所及软垫格上的现场足迹，沉淀为记忆。
 * 玩家走回同格覆盖现场，只会更新该格“当前”的亲眼所见，
 * 不会擦掉守卫在更早回合已经见过并据此形成的续段判断（记忆条目持续保留）。
 */
export function observeTrail(memory: GuardMemory, trail: TrailState, level: Level,
  cell: Cell, facing: Direction, turn: number, canSeeCell: (target: Cell) => boolean): GuardMemory {
  const next: Record<string, Sighting> = { ...memory };
  for (const print of Object.values(trail)) {
    if (terrainAt(level, print.cell) !== "mat") continue;
    if (!canSeeCell(print.cell)) continue;
    next[cellKey(print.cell)] = {
      cell: print.cell,
      facing: print.facing,
      wear: print.wear,
      observedTurn: turn
    };
  }
  return next;
}

/** 取某格“可引用”的足迹：优先现场，现场消退后退回守卫记忆里亲眼见过的一条。 */
export function evidenceAt(trail: TrailState, memory: GuardMemory, cell: Cell): Print | Sighting | null {
  const key = cellKey(cell);
  const live = trail[key];
  if (live) return live;
  const remembered = memory[key];
  return remembered ?? null;
}

/** 守卫是否在某格有可用足迹：现场仍在，或记忆里亲眼见过（现场虽消退仍可追）。 */
export function anyEvidence(trail: TrailState, memory: GuardMemory, cell: Cell): boolean {
  const key = cellKey(cell);
  return key in trail || key in memory;
}
