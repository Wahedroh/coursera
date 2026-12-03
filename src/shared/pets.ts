import type { Stage } from './evolution'

/** คู่หู (สัตว์วิเศษที่แสดงคู่กับตัวละคร) และร่างของสัตว์ทุกตัวที่มี */
export type PetState = {
  companion: { characterId: string; bond: number; stage: Stage; nextAt: number | null; seenStage: Stage } | null
  /** ร่างของสัตว์ทุกตัวที่มี (ร่างสูงสุดที่เคยถึง) */
  stages: Record<string, Stage>
  /** จำนวนครั้งที่รับรางวัลล้มบอส (ทุกเทอม) */
  bossWins: number
  /** บัญชีทดสอบของครู — หน้าเว็บให้สลับดูทุกร่างได้ */
  isTest: boolean
}
