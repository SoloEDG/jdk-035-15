<script setup lang="ts">
import { Cpu, Flag, Footprints, Radio } from "lucide-vue-next";
import { terrainRules } from "../model/terrain";
</script>

<template>
  <ul class="map-legend" aria-label="地图图例">
    <li><i class="legend-token player-token" />玩家</li>
    <li><i class="legend-token guard-token" />守卫</li>
    <li><i class="legend-token sight-token" />视野</li>
    <li><i class="legend-token metal" />{{ terrainRules.metal.label }}</li>
    <li><i class="legend-token mat" />{{ terrainRules.mat.label }}</li>
    <li><Footprints class="legend-print" /><span>现场足迹（朝向·新旧）</span></li>
    <li><i class="legend-token memory-token" />记忆足迹（现场已消退）</li>
    <li><i class="legend-token lead-token" />推理续段</li>
    <li><Cpu />档案核心</li>
    <li><Flag />撤离点</li>
    <li><Radio />调查点</li>
  </ul>
</template>
