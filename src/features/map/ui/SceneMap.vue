<script setup lang="ts">
import { computed } from "vue";
import { ChevronUp, Cpu, Flag, Footprints, Radio, ScanLine } from "lucide-vue-next";
import { cellKey, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { GuardMode, Level } from "@/shared/world";
import type { GuardMemory, TrailState } from "@/features/trail";
import type { TrailVerdict } from "@/features/patrol";

const props = defineProps<{
  level: Level;
  player: { cell: Cell; facing: Direction };
  guards: readonly { id: string; cell: Cell; facing: Direction; mode: GuardMode; target: Cell | null }[];
  visibility: Set<string>;
  secured: boolean;
  trail: TrailState;
  guardMemories: Readonly<Record<string, GuardMemory>>;
  verdicts: Readonly<Record<string, TrailVerdict>>;
}>();

const facingAngle: Record<Direction, number> = { north: 0, east: 90, south: 180, west: 270 };

interface Mark {
  facing: Direction;
  wear: 1 | 2 | 3;
  live: boolean;
}

interface LeadMark {
  guardId: string;
  gait: "walk" | "dash";
  live: boolean;
}

const cells = computed(() => {
  // 记忆残影：现场已消退、但某守卫亲眼见过的格（仅靠记忆支撑的续段）。
  const memoryMarks = new Map<string, Mark>();
  for (const memory of Object.values(props.guardMemories)) {
    for (const sighting of Object.values(memory)) {
      const key = cellKey(sighting.cell);
      if (key in props.trail || memoryMarks.has(key)) continue;
      memoryMarks.set(key, { facing: sighting.facing, wear: sighting.wear, live: false });
    }
  }

  // 交叉口推理出的可追续段目标格（含现场已消退、仅记忆支持的段）。
  const leads = new Map<string, LeadMark[]>();
  for (const [guardId, verdict] of Object.entries(props.verdicts)) {
    for (const continuation of verdict.continuations) {
      const key = cellKey(continuation.target);
      const list = leads.get(key) ?? [];
      list.push({ guardId, gait: continuation.gait, live: continuation.live });
      leads.set(key, list);
    }
  }

  return props.level.tiles.map((tile, i) => {
    const cell = { x: i % props.level.columns, y: Math.floor(i / props.level.columns) };
    const key = cellKey(cell);
    const print = props.trail[key];
    const mark: Mark | null = print
      ? { facing: print.facing, wear: print.wear, live: true }
      : memoryMarks.get(key) ?? null;
    return {
      key, tile, guard: props.guards.find((guard) => sameCell(guard.cell, cell)),
      signal: props.guards.some((guard) => guard.target && sameCell(guard.target, cell)),
      visible: props.visibility.has(key),
      player: sameCell(props.player.cell, cell),
      objective: !props.secured && sameCell(props.level.objective, cell),
      exit: sameCell(props.level.exit, cell),
      mark,
      leads: leads.get(key) ?? []
    };
  });
});
</script>

<template>
  <div class="map-frame">
    <div class="map-ruler map-ruler-x" aria-hidden="true">
      <span v-for="column in level.columns" :key="column">{{ String(column).padStart(2, '0') }}</span>
    </div>
    <div class="map-ruler map-ruler-y" aria-hidden="true">
      <span v-for="row in level.rows" :key="row">{{ String.fromCharCode(64 + row) }}</span>
    </div>
    <div class="map-grid" :style="{ '--columns': level.columns }" role="img" :aria-label="`行动地图，玩家位于 ${String.fromCharCode(65 + player.cell.y)}${player.cell.x + 1}`">
      <div v-for="cell in cells" :key="cell.key" class="tile" :class="[cell.tile, { 'in-sight': cell.visible }]"
        :data-cell="cell.key" :data-terrain="cell.tile" :data-visible="cell.visible || undefined">
        <i v-if="cell.tile === 'shelf'" class="shelf-lines" aria-hidden="true" />
        <!-- 现场足迹 / 记忆残影：只显示鞋尖朝向与大致新旧 -->
        <div v-if="cell.mark" class="print" :class="['wear-' + cell.mark.wear, { remembered: !cell.mark.live }]"
          :style="{ '--facing': `${facingAngle[cell.mark.facing]}deg` }"
          :title="cell.mark.live ? `现场足迹 · 新旧 ${cell.mark.wear}` : '现场已消退 · 守卫记忆中的足迹'">
          <ChevronUp class="print-arrow" aria-hidden="true" />
        </div>
        <!-- 交叉口推理出的可追续段：虚线箭头，记忆支持的段用空心样式 -->
        <div v-for="(lead, index) in cell.leads" :key="`${lead.guardId}-${index}`" class="lead"
          :class="[lead.gait, { faded: !lead.live }]" :data-guard="lead.guardId"
          :title="`守卫 ${lead.guardId} 的${lead.gait === 'dash' ? '疾跑' : '行走'}续段${lead.live ? '' : '（仅记忆支撑）'}`">
          <Footprints class="lead-icon" aria-hidden="true" />
        </div>
        <ScanLine v-if="cell.exit" class="tile-icon exit-marker" :class="{ ready: secured }" />
        <Flag v-if="cell.exit" class="tile-icon exit-flag" :class="{ ready: secured }" />
        <Cpu v-if="cell.objective" class="tile-icon objective-marker" />
        <Radio v-if="cell.signal" class="tile-icon clue-marker" />
        <div v-if="cell.guard" class="unit guard" :class="cell.guard.mode" :data-guard="cell.guard.id"
          :style="{ '--facing': `${facingAngle[cell.guard.facing]}deg` }">
          <ChevronUp class="indicator" aria-hidden="true" /><span>{{ cell.guard.id }}</span>
        </div>
        <div v-if="cell.player" class="unit player" :style="{ '--facing': `${facingAngle[player.facing]}deg` }" data-player>
          <ChevronUp class="indicator" aria-hidden="true" /><span />
        </div>
      </div>
    </div>
  </div>
</template>
