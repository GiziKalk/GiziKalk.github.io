import { DEFAULT_CUP_ML } from '../nutrition/units';
import type { ActivityLevel, AiConfig, NutritionGoal, PersonalProfile, Prefs, TargetKey, WeightEntry } from '../../types/app';
import { isDateKey } from '../../utils/date';

const KEY = 'gizikalk.prefs.v1';
export const TARGET_KEYS: readonly TargetKey[] = ['energyKcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];
const ACTIVITIES: readonly ActivityLevel[] = ['sedentary', 'light', 'moderate', 'active', 'very_active'];
const GOALS: readonly NutritionGoal[] = ['maintain', 'balanced', 'muscle', 'deficit_mild', 'gain'];

export const DEFAULT_PREFS: Prefs = { targets: {}, cupMl: DEFAULT_CUP_ML, recentSearches: [], customMeals: [] };

const fin = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;

export function isMinorProfile(profile?: PersonalProfile): boolean {
  return typeof profile?.age === 'number' && profile.age < 18;
}

export function sanitizePrefs(raw: unknown): Prefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const targets: Prefs['targets'] = {};
  const t = (r.targets && typeof r.targets === 'object' ? r.targets : {}) as Record<string, unknown>;
  for (const k of TARGET_KEYS) {
    const v = t[k];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e6) targets[k] = v;
  }
  const cup = typeof r.cupMl === 'number' && Number.isFinite(r.cupMl) && r.cupMl >= 50 && r.cupMl <= 1000 ? r.cupMl : DEFAULT_CUP_ML;
  const recent = Array.isArray(r.recentSearches) ? r.recentSearches.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, 8) : [];
  const meals = Array.isArray(r.customMeals)
    ? r.customMeals
        .filter((m): m is { id: string; label: string } => !!m && typeof (m as { id?: unknown }).id === 'string' && typeof (m as { label?: unknown }).label === 'string')
        .map((m) => ({ id: m.id.slice(0, 40), label: m.label.trim().slice(0, 30) }))
        .filter((m) => m.label !== '')
        .slice(0, 12)
    : [];

  let profile: PersonalProfile | undefined;
  if (r.profile && typeof r.profile === 'object') {
    const p = r.profile as Record<string, unknown>;
    const age = fin(p.age, 1, 120);
    const rawGoal = GOALS.includes(p.goal as NutritionGoal) ? (p.goal as NutritionGoal) : undefined;
    // Safety: never allow calorie-deficit goal for users under 18.
    const goal = age !== undefined && age < 18 && rawGoal === 'deficit_mild' ? 'balanced' : rawGoal;
    const nextP: PersonalProfile = {
      displayName: typeof p.displayName === 'string' && p.displayName.trim() ? p.displayName.trim().slice(0, 40) : undefined,
      age,
      heightCm: fin(p.heightCm, 40, 260),
      weightKg: fin(p.weightKg, 5, 400),
      activityLevel: ACTIVITIES.includes(p.activityLevel as ActivityLevel) ? (p.activityLevel as ActivityLevel) : undefined,
      goal,
      dietaryPrefs: Array.isArray(p.dietaryPrefs)
        ? p.dietaryPrefs.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim().slice(0, 30)).slice(0, 10)
        : undefined,
    };
    if (Object.values(nextP).some((v) => v !== undefined && (!Array.isArray(v) || v.length > 0))) profile = nextP;
  }

  const weightHistory: WeightEntry[] | undefined = Array.isArray(r.weightHistory)
    ? r.weightHistory
        .filter((w): w is WeightEntry => !!w && typeof w === 'object' && isDateKey((w as WeightEntry).date) && fin((w as WeightEntry).weightKg, 5, 400) !== undefined)
        .slice(-90)
    : undefined;

  const waterTargetMl = fin(r.waterTargetMl, 250, 10000);
  let waterLog: Record<string, number> | undefined;
  if (r.waterLog && typeof r.waterLog === 'object' && !Array.isArray(r.waterLog)) {
    const entries = Object.entries(r.waterLog as Record<string, unknown>)
      .filter(([d, ml]) => isDateKey(d) && fin(ml, 0, 20000) !== undefined)
      .slice(-90);
    if (entries.length) waterLog = Object.fromEntries(entries) as Record<string, number>;
  }

  let aiConfig: AiConfig | undefined;
  if (r.aiConfig && typeof r.aiConfig === 'object') {
    const a = r.aiConfig as Record<string, unknown>;
    const proxyUrl = typeof a.proxyUrl === 'string' && /^https?:\/\/.+/.test(a.proxyUrl.trim()) ? a.proxyUrl.trim().slice(0, 300) : undefined;
    const consentGiven = a.consentGiven === true ? true : undefined;
    if (proxyUrl || consentGiven) aiConfig = { proxyUrl, consentGiven };
  }

  return {
    targets, cupMl: cup, recentSearches: recent, customMeals: meals,
    ...(profile ? { profile } : {}),
    ...(weightHistory?.length ? { weightHistory } : {}),
    ...(waterTargetMl !== undefined ? { waterTargetMl } : {}),
    ...(waterLog ? { waterLog } : {}),
    ...(aiConfig ? { aiConfig } : {}),
  };
}

function read(): Prefs {
  try {
    const s = localStorage.getItem(KEY);
    return s ? sanitizePrefs(JSON.parse(s)) : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

let current: Prefs = read();
const listeners = new Set<() => void>();

export const prefsStore = {
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  getSnapshot: () => current,
  set(next: Prefs) {
    current = sanitizePrefs(next);
    try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* storage full or blocked: keep in memory */ }
    for (const l of listeners) l();
  },
  update(patch: Partial<Prefs>) { prefsStore.set({ ...current, ...patch }); },
  reset() { prefsStore.set(DEFAULT_PREFS); },
};

/** Drafts keep an unfinished calculation across page changes and reloads. */
export function loadDraft<T>(name: string): T | undefined {
  try {
    const s = localStorage.getItem(`gizikalk.draft.${name}`);
    return s ? (JSON.parse(s, (_k, v) => (v === null ? undefined : v)) as T) : undefined;
  } catch { return undefined; }
}
export function saveDraft(name: string, value: unknown): void {
  try {
    const s = JSON.stringify(value);
    if (s.length < 900_000) localStorage.setItem(`gizikalk.draft.${name}`, s);
  } catch { /* ignore */ }
}
export function clearDrafts(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('gizikalk.draft.')) localStorage.removeItem(k);
  } catch { /* ignore */ }
}
