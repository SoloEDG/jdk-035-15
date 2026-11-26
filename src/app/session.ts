import { cellKey, sameCell } from "@/shared/grid";
import type { Command, GuardPerception, RunEvent } from "@/shared/world";
import { archive } from "@/features/map";
import { createActor, resolveCommand, stances, type Actor } from "@/features/player";
import { advanceGuards, createGuards, reasonAtTrail, respondToClues, type Guard, type TrailVerdict } from "@/features/patrol";
import { canSee } from "@/features/alert";
import { measure } from "@/features/alert";
import { createTrail, observeTrail, updateTrail, type TrailState } from "@/features/trail";
import { describeTurn, initialEvent, markObjective, type Objective } from "@/features/mission";

export interface Session {
  readonly turn: number;
  readonly actor: Actor;
  readonly guards: readonly Guard[];
  readonly readings: readonly GuardPerception[];
  readonly objective: Objective;
  readonly log: readonly RunEvent[];
  /** 软垫上的现场足迹（含朝向与大致新旧），会消退、会被同格新印覆盖。 */
  readonly trail: TrailState;
  /** 每个守卫当前所在/所查交叉口的推理结果，供地图同时标出现场与记忆支持的续段。 */
  readonly verdicts: Readonly<Record<string, TrailVerdict>>;
}

export function startSession(): Session {
  return {
    turn: 0,
    actor: createActor(archive.start),
    guards: createGuards(archive),
    readings: [],
    objective: { phase: "retrieve", securedAt: null },
    log: [initialEvent],
    trail: createTrail(),
    verdicts: {}
  };
}

export function applyCommand(session: Session, command: Command): Session {
  if (session.objective.phase === "escaped" || session.objective.phase === "caught") return session;
  const movement = resolveCommand(archive, session.actor, command, session.guards.map((guard) => guard.cell));
  if (!movement) return session;

  const turn = session.turn + 1;
  // 1) 现场足迹先随本回合落脚更新：同格新印覆盖旧印，过旧的印消退；朝向逐格取自每次落脚。
  const trail = updateTrail(session.trail, movement.footsteps, movement.actor.stance, turn, archive);

  const contactBefore = session.guards.some((guard) => sameCell(guard.cell, movement.actor.cell));
  // 2) 守卫依据现场足迹 + 各自的亲眼记忆推进（含交叉口足迹推理），每个守卫只能引用自己的记忆。
  const advanced = contactBefore
    ? session.guards
    : advanceGuards(archive, session.guards, (guard) => ({ level: archive, trail, memory: guard.memory }));

  const sensors = advanced.map((guard) => ({ id: guard.route.id, cell: guard.cell, facing: guard.facing }));
  const trace = movement.crossed.length ? movement.crossed : [movement.actor.cell];
  const readings = measure(archive, sensors, trace, movement.footsteps, session.readings, stances[movement.actor.stance].sightGain);

  // 3) 守卫观察视野所及的现场足迹并沉淀为记忆（覆盖现场不会擦掉更早的亲眼记录）。
  const observed = advanced.map((guard) => ({
    ...guard,
    memory: observeTrail(guard.memory, trail, archive, guard.cell, guard.facing, turn,
      (target) => canSee(archive, guard.cell, guard.facing, target))
  }));
  const guards = respondToClues(observed, readings);

  const caught = contactBefore || guards.some((guard) => sameCell(guard.cell, movement.actor.cell))
    || readings.some((reading) => reading.points >= 100);
  const objective = markObjective(archive, session.objective, trace, caught, turn);

  // 4) 计算各守卫当前交叉口的可追续段，地图据此同时呈现现场痕迹与记忆支持的续段。
  const verdicts: Record<string, TrailVerdict> = {};
  for (const guard of guards) {
    if (guard.mode !== "investigate" && guard.mode !== "search") continue;
    const anchor = guard.mode === "search" ? guard.cell : guard.target ?? guard.cell;
    verdicts[guard.route.id] = reasonAtTrail({ level: archive, trail, memory: guard.memory }, anchor);
  }

  const identified = guards.filter((guard, index) => guard.mode === "investigate" && observed[index].mode !== guard.mode)
    .map((guard) => guard.route.id);
  const trailNotes = buildTrailNotes(session.guards, guards, trail, turn);
  const log = describeTurn({ turn, before: session.objective, after: objective, observations: readings, identified });
  return {
    turn, actor: movement.actor, guards, readings, objective,
    log: [...session.log, ...log, ...trailNotes].slice(-24),
    trail, verdicts
  };
}

/** 对比推进前后，给出守卫追迹/在多解交叉口停下的可读记录。 */
function buildTrailNotes(before: readonly Guard[], after: readonly Guard[], trail: TrailState, turn: number): RunEvent[] {
  const notes: RunEvent[] = [];
  for (const guard of after) {
    const previous = before.find((candidate) => candidate.route.id === guard.route.id);
    if (!previous) continue;
    const wasInvestigating = previous.mode === "investigate";
    if (!wasInvestigating) continue;
    if (guard.mode === "search" && cellKey(guard.cell) in trail) {
      notes.push({ turn, tone: "alert", text: `守卫 ${guard.route.id} 在足迹交叉口发现多条可走续段，原地保留现场搜索` });
    } else if (guard.mode === "investigate" && guard.target && !sameCell(guard.target, previous.target ?? previous.cell)) {
      notes.push({ turn, tone: "alert", text: `守卫 ${guard.route.id} 据步距与鞋尖朝向锁定唯一续段，改向追踪` });
    }
  }
  return notes;
}
