export { createTrail, PRINT_LIFE, updateTrail, type Print, type TrailState } from "./model/prints";
export {
  createMemory,
  observeTrail,
  evidenceAt,
  anyEvidence,
  type GuardMemory,
  type Sighting
} from "./model/memory";
export {
  continuationsFrom,
  anchorEvidence,
  anchorIsLive,
  isMatCell,
  type Continuation,
  type DeductionContext
} from "./model/deduction";
