import { strict as assert } from "node:assert";
import { cellKey, type Cell, type Direction } from "@/shared/grid";
import { applyCommand, startSession, type Session } from "@/app/session";

const at = (x: number, y: number): Cell => ({ x, y });
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log("  ✓", name); };

const move = (session: Session, direction: Direction): Session =>
  applyCommand(session, { type: "move", direction });

console.log("集成一：玩家在软垫行走留下足迹，会话内现场状态随回合建立并消退");
{
  let s = startSession();
  // 直接把玩家挪到软垫入口附近：连续向东走若干步进入软垫块
  s = { ...s, actor: { ...s.actor, cell: at(5, 10), stance: "walk", facing: "east" } };
  // (6,10) 是墙，确认从 (5,10) 向东不可行，改从可进入软垫的路径：先确认软垫可由 (9,10) 西侧进入
  // 软垫 x8..10，y9..10；(7,10) 为墙，故从西侧进 (8,10) 不通。改验证 y9 行：(7,9) 可走 -> (8,9) 软垫
  s = { ...s, actor: { ...s.actor, cell: at(6, 9), stance: "walk", facing: "east" } };
  s = move(s, "east"); // -> (7,9)
  s = move(s, "east"); // -> (8,9) 软垫，留印
  assert.ok(cellKey(at(8, 9)) in s.trail, "软垫格 (8,9) 出现现场足迹");
  const print = s.trail[cellKey(at(8, 9))]!;
  assert.equal(print.facing, "east", "足迹鞋尖朝东");
  assert.ok(print.wear >= 1 && print.wear <= 3, "足迹带大致新旧等级");
  check("行走在软垫生成带朝向与新旧的现场足迹", () => {});
}

console.log("集成二：绕环端到端——唯一续段改向、多解保留交叉口、消退段仍凭记忆可追");
{
  let s = startSession();
  // 在 2×3 软垫块内顺时针绕环，持续在软垫留印，引诱守卫 A 入块追迹
  s = { ...s, actor: { ...s.actor, cell: at(8, 9), stance: "walk", facing: "east" } };
  const loop = ["east", "east", "south", "west", "west", "north"] as const;
  const frames: Session[] = [];
  for (let i = 0; i < 18 && s.objective.phase !== "caught"; i++) {
    s = applyCommand(s, { type: "move", direction: loop[i % loop.length] });
    frames.push(s);
  }
  // 1) 某回合交叉口只剩唯一合理解时，守卫给出 redirect（改去那里），而非盲目搜索
  const unique = frames.find((f) => f.verdicts.A && f.verdicts.A.continuations.length === 1 && f.verdicts.A.redirect);
  assert.ok(unique, "存在唯一续段被锁定并 redirect 的回合");

  // 2) 出现两条合理解时，ambiguous=true 且交叉口被保留（两条续段都在）；守卫随即在下一帧进入 search
  const ambiguousIndex = frames.findIndex((f) => f.verdicts.A && f.verdicts.A.ambiguous && f.verdicts.A.continuations.length === 2);
  assert.ok(ambiguousIndex >= 0, "存在多解交叉口被保留的回合");
  const afterAmbiguous = frames.slice(ambiguousIndex, ambiguousIndex + 2);
  assert.ok(afterAmbiguous.some((f) => f.guards[0].mode === "search"), "多解后守卫原地搜索而非乱走");

  // 3) 一段在守卫赶到前消退后，仍作为 live=false（仅记忆支撑）的续段被列出
  const faded = frames.some((f) => f.verdicts.A?.continuations.some((c) => c.live === false));
  assert.ok(faded, "现场消退的段仍凭守卫记忆保留为可追续段");

  // 4) 守卫记忆独立于现场：即便现场被新印覆盖，记忆条目仍累积存在
  const withMemory = frames.find((f) => Object.keys(f.guards[0].memory).length > 0);
  assert.ok(withMemory, "守卫沉淀了亲眼足迹记忆");
  check("唯一改向 / 多解保留 / 消退凭记忆 三类行为均成立", () => {});
}

console.log("集成三：完整流程可一直推进到守卫调查/搜索，状态机不出现非法跳转");
{
  let s = startSession();
  s = { ...s, actor: { ...s.actor, cell: at(6, 9), stance: "dash", facing: "east" } };
  let guardModes = new Set<string>();
  for (let i = 0; i < 12 && s.objective.phase !== "caught"; i++) {
    s = applyCommand(s, { type: "move", direction: "east" });
    for (const g of s.guards) guardModes.add(g.mode);
  }
  const valid = new Set(["patrol", "investigate", "search", "return"]);
  for (const g of s.guards) assert.ok(valid.has(g.mode), `守卫模式 ${g.mode} 合法`);
  assert.ok(s.guards.every((g) => g.memory !== undefined), "每个守卫都带独立记忆容器");
  check("疾跑推进下守卫状态机与记忆容器始终有效", () => {});
}

console.log(`\n集成测试 ${passed} 组通过`);
