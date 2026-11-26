import { strict as assert } from "node:assert";
import { cellKey, type Cell, type Direction } from "@/shared/grid";
import { archive } from "@/features/map/model/level";
import { isWalkable } from "@/features/map/lib/layout";
import { createMemory, evidenceAt, observeTrail } from "@/features/trail/model/memory";
import { createTrail, PRINT_LIFE, updateTrail, type TrailState } from "@/features/trail/model/prints";
import { continuationsFrom, anchorEvidence } from "@/features/trail/model/deduction";
import type { Footstep } from "@/shared/world";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log("  ✓", name);
}

const at = (x: number, y: number): Cell => ({ x, y });
const step = (x: number, y: number, facing: Direction, volume = 3): Footstep => ({ cell: at(x, y), volume, facing });
const seeAll = () => true;

// 取某格可追续段的目标格集合
function leadTargets(trail: TrailState, memory: ReturnType<typeof createMemory>, anchor: Cell) {
  const ctx = { level: archive, trail, memory };
  const ev = anchorEvidence(ctx, anchor)!;
  assert.ok(ev, "锚点必须存在足迹证据");
  return continuationsFrom(ctx, ev).map((c) => ({ key: cellKey(c.target), gait: c.gait, live: c.live }));
}

console.log("场景一：同格覆盖只改现场，不擦守卫亲眼记忆");
{
  const memory = createMemory();
  let trail = createTrail();
  // 第 1 回合：行走在 (9,9) 留下朝北的较新印
  trail = updateTrail(trail, [step(9, 9, "north")], "walk", 1, archive);
  const mem1 = observeTrail(memory, trail, archive, at(9, 8), "south", 1, seeAll);
  assert.equal(mem1[cellKey(at(9, 9))]?.facing, "north", "守卫记住朝北印");

  // 第 2 回合：玩家走回同格，覆盖成朝东的印
  trail = updateTrail(trail, [step(9, 9, "east")], "walk", 2, archive);
  const mem2 = observeTrail(mem1, trail, archive, at(9, 8), "south", 2, seeAll);
  assert.equal(trail[cellKey(at(9, 9))]?.facing, "east", "现场被新印覆盖为朝东");
  assert.equal(mem2[cellKey(at(9, 9))]?.facing, "east", "记忆更新为最新亲眼所见");

  // 第 3 回合：玩家再走回同格覆盖，现场朝南；守卫本回合不在视野（看不到），记忆须保留第 2 回合亲眼内容
  trail = updateTrail(trail, [step(9, 9, "south")], "walk", 3, archive);
  const mem3 = observeTrail(mem2, trail, archive, at(2, 2), "east", 3, () => false);
  assert.equal(trail[cellKey(at(9, 9))]?.facing, "south", "现场已改为朝南");
  assert.equal(mem3[cellKey(at(9, 9))]?.facing, "east", "未目击时记忆不被现场覆盖擦除");
  check("覆盖现场不影响守卫先前亲眼记录", () => {});
}

console.log("场景二：现场消退后仍可凭记忆续段（标记为非现场）");
{
  let trail = createTrail();
  const memory = createMemory();
  // 一串朝北行走足迹：(9,10) -> (9,9)，守卫看见两格
  trail = updateTrail(trail, [step(9, 10, "north"), step(9, 9, "north")], "walk", 1, archive);
  let mem = observeTrail(memory, trail, archive, at(9, 8), "south", 1, seeAll);
  assert.ok(evidenceAt(trail, mem, at(9, 10)), "现场 initially 存在");

  // 推进到超过寿命，让两格现场都消退（不再产生新足迹）
  for (let t = 2; t <= PRINT_LIFE + 2; t++) trail = updateTrail(trail, [], "walk", t, archive);
  assert.equal(trail[cellKey(at(9, 10))], undefined, "现场足迹已消退");
  const remembered = evidenceAt(trail, mem, at(9, 10));
  assert.ok(remembered, "记忆中的足迹仍可引用");

  const leads = leadTargets(trail, mem, at(9, 10));
  const northLead = leads.find((l) => l.key === cellKey(at(9, 9)));
  assert.ok(northLead, "消退后仍能从记忆推出朝北续段");
  assert.equal(northLead!.live, false, "该续段仅由记忆支撑，live=false");
  check("消退段保留为记忆支持的续段", () => {});
}

console.log("场景三：交叉口多解——守卫不得排除未观察方向，保留全部合理解");
{
  let trail = createTrail();
  // 软垫块内的交叉口：锚点 (9,10) 朝东；东支 (10,10) 与北支 (9,9) 各有一枚行走印
  trail = updateTrail(trail, [step(9, 10, "east")], "walk", 1, archive);
  trail = updateTrail(trail, [step(10, 10, "east")], "walk", 2, archive);
  trail = updateTrail(trail, [step(9, 9, "north")], "walk", 2, archive);
  // 守卫在 (8,10) 朝东看，可观察到锚点 (9,10)；北侧 (9,9) 需在视野内，故同时给全视野
  const memory = observeTrail(createMemory(), trail, archive, at(8, 10), "east", 2, seeAll);

  const leads = leadTargets(trail, memory, at(9, 10)).map((l) => l.key).sort();
  assert.deepEqual(leads, [cellKey(at(9, 9)), cellKey(at(10, 10))].sort(),
    "两个方向都符合，应得两条续段而非替守卫排除其一");
  check("多解交叉口保留所有可走续段", () => {});
}

console.log("场景四：疾跑两次落脚相隔半轮，不能倒接成另一次动作");
{
  let trail = createTrail();
  // 疾跑朝东：两落脚印 (8,10) 与 (10,10)，中间跨过 (9,10) 不停留；两端均为软垫、wear=3、鞋尖朝东
  trail = updateTrail(trail, [step(8, 10, "east"), step(10, 10, "east")], "dash", 1, archive);
  // 守卫在北侧 (9,9) 朝南看，可观察两端软垫印
  const memory = observeTrail(createMemory(), trail, archive, at(9, 9), "south", 1, seeAll);
  assert.equal(trail[cellKey(at(9, 10))], undefined, "疾跑跨过的中间格不留足迹");

  // 从西端 (8,10) 向东，应能以疾跑步距接到 (10,10)
  const forward = leadTargets(trail, memory, at(8, 10));
  const dashLead = forward.find((l) => l.key === cellKey(at(10, 10)) && l.gait === "dash");
  assert.ok(dashLead, "顺向可按疾跑步距（隔两格）接通");

  // 反向：从东端 (10,10) 想倒接回 (8,10)，但 (8,10) 鞋尖朝东、与向西行进方向相反，必须被排除
  const backward = leadTargets(trail, memory, at(10, 10));
  assert.equal(backward.find((l) => l.key === cellKey(at(8, 10))), undefined,
    "鞋尖朝向背离，倒接被排除，不能拼成另一次动作");
  check("疾跑落点不可倒接", () => {});
}

console.log("场景五：唯一续段符合步距与方向时才改去那里");
{
  let trail = createTrail();
  // 锚点 (8,10) 朝东；只在东侧 (9,10) 放一枚匹配行走印，其余方向无证据
  trail = updateTrail(trail, [step(8, 10, "east")], "walk", 1, archive);
  trail = updateTrail(trail, [step(9, 10, "east")], "walk", 2, archive);
  // 守卫在 (7,10) 朝东看，可观察锚点 (8,10) 与续段 (9,10)
  const memory = observeTrail(createMemory(), trail, archive, at(7, 10), "east", 2, seeAll);

  const leads = leadTargets(trail, memory, at(8, 10));
  assert.equal(leads.length, 1, "仅有一条合理解");
  assert.equal(leads[0].key, cellKey(at(9, 10)));
  assert.equal(leads[0].gait, "walk");
  check("唯一续段被锁定", () => {});
}

console.log("场景六：守卫不引用真实脚步身份，只按可见证据推理（无证据即不生成续段）");
{
  let trail = createTrail();
  // 仅锚点有印，相邻/两格外都没有任何足迹（即便地图上可走）
  trail = updateTrail(trail, [step(10, 9, "east")], "walk", 1, archive);
  const memory = observeTrail(createMemory(), trail, archive, at(9, 9), "east", 1, seeAll);
  const leads = leadTargets(trail, memory, at(10, 9));
  // 东侧 (11,9) 可走但无印，不能因为玩家“真实走过”就替守卫选它
  assert.equal(isWalkable(archive, at(11, 9)), true, "东侧确实可通行");
  assert.equal(leads.length, 0, "无可见证据时不凭空生成路线");
  check("无证据不替守卫排除/补全未观察路线", () => {});
}

console.log(`\n全部 ${passed} 组断言通过`);
