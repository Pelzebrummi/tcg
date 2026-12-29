/** Condition scale of Cardmarket, best first. */
export const CONDITIONS = ['MT', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO'] as const;
export type Condition = (typeof CONDITIONS)[number];

export const CONDITION_NAMES: Record<Condition, string> = {
  MT: 'Mint',
  NM: 'Near Mint',
  EX: 'Excellent',
  GD: 'Good',
  LP: 'Light Played',
  PL: 'Played',
  PO: 'Poor',
};

export const isCondition = (value: unknown): value is Condition => CONDITIONS.includes(value as Condition);

/** Grading companies offered in the form. Any other name can be typed. */
export const GRADERS = ['PSA', 'BGS', 'CGC', 'SGC', 'PCA', 'AP', 'GSG', 'AOG'] as const;

/** Starting values in percent for the optional deduction per condition. There is no official source for them. */
export const DEFAULT_FACTORS: Record<Condition, number> = { MT: 100, NM: 100, EX: 85, GD: 65, LP: 50, PL: 35, PO: 20 };
