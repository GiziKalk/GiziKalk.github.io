export const MACRO_COLORS = { protein: '#173f35', carbs: '#8faf9b', fat: '#c4993c' } as const;
export interface DayPoint { label: string; kcal: number | null; protein: number | null; carbs: number | null; fat: number | null }
