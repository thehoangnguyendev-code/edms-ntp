/**
 * Who teaches a topic of the initial training (SOP.0003 5.1): HR (company rules, safety), QA (general principles of GMP) or the related department (the job itself).
 * The unit is set on a row of the Training Matrix; the sessions of an initial class are made one for each unit.
 */
export type TrainingUnit = "HR" | "QA" | "RELATED";

export const TRAINING_UNITS: TrainingUnit[] = ["HR", "QA", "RELATED"];

export const TRAINING_UNIT_LABEL: Record<TrainingUnit, string> = {
  HR: "HR (company rules, safety)",
  QA: "QA (general principles of GMP)",
  RELATED: "Related department (the job)",
};

/** The next unit when the person presses the button of a row: none, HR, QA, related department, and none again. */
export const nextTrainingUnit = (unit?: TrainingUnit | null): TrainingUnit | null => {
  if (!unit) return "HR";
  const index = TRAINING_UNITS.indexOf(unit);
  return index >= TRAINING_UNITS.length - 1 ? null : TRAINING_UNITS[index + 1];
};
