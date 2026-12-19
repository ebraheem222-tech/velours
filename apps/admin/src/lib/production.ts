import type { LocalizedText } from "@velours/shared";

/** Kitchen task stages and task states, in the three languages. */
export const STAGE: Record<string, LocalizedText> = {
  BAKE: { en: "Bake", ar: "خَبز", he: "אפייה" },
  DECORATE: { en: "Decorate", ar: "تزيين", he: "קישוט" },
  PACK: { en: "Pack", ar: "تغليف", he: "אריזה" },
  DELIVER: { en: "Deliver", ar: "توصيل", he: "משלוח" },
};
export const TASK_STATUS: Record<string, LocalizedText> = {
  TODO: { en: "To do", ar: "للتنفيذ", he: "לביצוע" },
  DOING: { en: "In progress", ar: "قيد التنفيذ", he: "בעבודה" },
  DONE: { en: "Done", ar: "تم", he: "בוצע" },
};
