import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { FOODS } from "./foods";
import type {
  DayState,
  ExerciseItem,
  Food,
  JournalEntry,
  LogItem,
  Meal,
  MealTemplate,
  MeasurePoint,
  PhotoMeta,
  Profile,
  Recipe,
  Routine,
  WeightPoint,
} from "./types";
import { defaultProfile, emptyDay } from "./types";

type Data = {
  onboarded: boolean;
  profile: Profile;
  logs: LogItem[];
  days: Record<string, DayState>;
  weights: WeightPoint[];
  measures: MeasurePoint[];
  exercises: ExerciseItem[];
  routines: Routine[];
  recipes: Recipe[];
  templates: MealTemplate[];
  customs: Food[];
  journal: JournalEntry[];
  photos: PhotoMeta[];
  flash: string | null;
};

type Actions = {
  setFlash: (flash: string | null) => void;
  setProfile: (patch: Partial<Profile>) => void;
  finishOnboarding: (profile: Profile) => void;
  addLogs: (items: Omit<LogItem, "id">[]) => void;
  removeLog: (id: string) => void;
  updateLog: (id: string, patch: Partial<LogItem>) => void;
  patchDay: (date: string, patch: Partial<DayState>) => void;
  addWeight: (point: WeightPoint) => void;
  removeWeight: (date: string) => void;
  addMeasure: (point: MeasurePoint) => void;
  addExercise: (item: Omit<ExerciseItem, "id">) => void;
  removeExercise: (id: string) => void;
  saveRoutine: (routine: Omit<Routine, "id">) => void;
  removeRoutine: (id: string) => void;
  saveRecipe: (recipe: Omit<Recipe, "id">) => string;
  updateRecipe: (id: string, recipe: Omit<Recipe, "id">) => void;
  removeRecipe: (id: string) => void;
  saveTemplate: (name: string, date: string) => boolean;
  removeTemplate: (id: string) => void;
  applyTemplate: (id: string, date: string) => number;
  copyDate: (from: string, to: string, meal?: Meal) => number;
  addCustoms: (foods: Food[]) => void;
  addJournal: (date: string, text: string) => void;
  removeJournal: (id: string) => void;
  addPhoto: (meta: PhotoMeta) => void;
  removePhoto: (id: string) => void;
  loadSample: (date: string) => boolean;
  resetAll: () => void;
};

function blank(): Data {
  return {
    onboarded: false,
    profile: { ...defaultProfile, conditions: [], allergies: [] },
    logs: [],
    days: {},
    weights: [],
    measures: [],
    exercises: [],
    routines: [],
    recipes: [],
    templates: [],
    customs: [],
    journal: [],
    photos: [],
    flash: null,
  };
}

export type LedgerSnapshot = Omit<Data, "flash">;

export function ledgerSnapshot(s: Data): LedgerSnapshot {
  return {
    onboarded: s.onboarded,
    profile: s.profile,
    logs: s.logs,
    days: s.days,
    weights: s.weights,
    measures: s.measures,
    exercises: s.exercises,
    routines: s.routines,
    recipes: s.recipes,
    templates: s.templates,
    customs: s.customs,
    journal: s.journal,
    photos: s.photos,
  };
}

export function emptySnapshot(): LedgerSnapshot {
  return ledgerSnapshot(blank());
}

function memoryStorage() {
  const mem = new Map<string, string>();
  return {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
  };
}

export const useLedger = create<Data & Actions>()(
  persist(
    (set, get) => ({
      ...blank(),
      setFlash: (flash) => set({ flash }),
      setProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),
      finishOnboarding: (profile) => set({ profile, onboarded: true }),
      addLogs: (items) =>
        set((s) => ({
          logs: [...s.logs, ...items.map((item) => ({ ...item, id: crypto.randomUUID() }))],
        })),
      removeLog: (id) => set((s) => ({ logs: s.logs.filter((l) => l.id !== id) })),
      updateLog: (id, patch) =>
        set((s) => ({
          logs: s.logs.map((l) => (l.id === id ? { ...l, ...patch } : l)),
        })),
      patchDay: (date, patch) =>
        set((s) => ({
          days: { ...s.days, [date]: { ...emptyDay, ...s.days[date], ...patch } },
        })),
      addWeight: (point) =>
        set((s) => ({
          weights: [...s.weights.filter((w) => w.date !== point.date), point].sort((a, b) =>
            a.date.localeCompare(b.date),
          ),
          profile: { ...s.profile, weightKg: point.kg },
        })),
      removeWeight: (date) => set((s) => ({ weights: s.weights.filter((w) => w.date !== date) })),
      addMeasure: (point) =>
        set((s) => ({
          measures: [...s.measures.filter((w) => w.date !== point.date), point].sort((a, b) =>
            a.date.localeCompare(b.date),
          ),
        })),
      addExercise: (item) =>
        set((s) => ({ exercises: [...s.exercises, { ...item, id: crypto.randomUUID() }] })),
      removeExercise: (id) => set((s) => ({ exercises: s.exercises.filter((e) => e.id !== id) })),
      saveRoutine: (routine) =>
        set((s) => ({ routines: [...s.routines, { ...routine, id: crypto.randomUUID() }] })),
      removeRoutine: (id) => set((s) => ({ routines: s.routines.filter((r) => r.id !== id) })),
      saveRecipe: (recipe) => {
        const id = crypto.randomUUID();
        set((s) => ({ recipes: [...s.recipes, { ...recipe, id }] }));
        return id;
      },
      updateRecipe: (id, recipe) =>
        set((s) => ({
          recipes: s.recipes.map((r) => (r.id === id ? { ...recipe, id } : r)),
        })),
      removeRecipe: (id) => set((s) => ({ recipes: s.recipes.filter((r) => r.id !== id) })),
      saveTemplate: (name, date) => {
        const items = get()
          .logs.filter((l) => l.date === date)
          .map(({ id: _id, date: _date, ...rest }) => rest);
        if (!items.length) return false;
        set((s) => ({
          templates: [...s.templates, { id: crypto.randomUUID(), name, items }],
        }));
        return true;
      },
      removeTemplate: (id) => set((s) => ({ templates: s.templates.filter((t) => t.id !== id) })),
      applyTemplate: (id, date) => {
        const template = get().templates.find((t) => t.id === id);
        if (!template) return 0;
        const made = template.items.map((item) => ({
          ...item,
          id: crypto.randomUUID(),
          date,
          source: "template" as const,
        }));
        set((s) => ({ logs: [...s.logs, ...made] }));
        return made.length;
      },
      copyDate: (from, to, meal) => {
        const made = get()
          .logs.filter((l) => l.date === from && (!meal || l.meal === meal))
          .map((l) => ({ ...l, id: crypto.randomUUID(), date: to, source: "copy" as const }));
        if (!made.length) return 0;
        set((s) => ({ logs: [...s.logs, ...made] }));
        return made.length;
      },
      addCustoms: (foods) => set((s) => ({ customs: [...foods, ...s.customs].slice(0, 500) })),
      addJournal: (date, text) =>
        set((s) => ({
          journal: [{ id: crypto.randomUUID(), date, text }, ...s.journal].slice(0, 200),
        })),
      removeJournal: (id) => set((s) => ({ journal: s.journal.filter((j) => j.id !== id) })),
      addPhoto: (meta) => set((s) => ({ photos: [...s.photos, meta] })),
      removePhoto: (id) => set((s) => ({ photos: s.photos.filter((p) => p.id !== id) })),
      loadSample: (date) => {
        if (get().logs.some((l) => l.date === date)) return false;
        const pick = (id: string, amount: number, meal: Meal): Omit<LogItem, "id"> | null => {
          const found = FOODS.find((f) => f.id === id);
          if (!found) return null;
          return {
            date,
            meal,
            name: found.name,
            amount,
            ref: found.ref,
            per100: found.nutrients,
            foodId: found.id,
            source: "sample",
          };
        };
        const items = [
          pick("rice", 150, "breakfast"),
          pick("egg", 100, "breakfast"),
          pick("natto", 40, "breakfast"),
          pick("miso-soup", 150, "breakfast"),
          pick("chicken-breast", 120, "lunch"),
          pick("rice", 200, "lunch"),
          pick("broccoli", 80, "lunch"),
          pick("yogurt", 100, "snack"),
          pick("salmon", 80, "dinner"),
          pick("rice", 150, "dinner"),
          pick("spinach", 80, "dinner"),
        ].filter((item): item is Omit<LogItem, "id"> => item !== null);
        set((s) => ({
          logs: [...s.logs, ...items.map((item) => ({ ...item, id: crypto.randomUUID() }))],
          days: {
            ...s.days,
            [date]: { ...emptyDay, ...s.days[date], waterMl: 1200, steps: 6400 },
          },
        }));
        return true;
      },
      resetAll: () => set(blank()),
    }),
    {
      name: "shokucho-v1",
      skipHydration: true,
      storage: createJSONStorage(() => (typeof window === "undefined" ? memoryStorage() : localStorage)),
      partialize: (s) => ({
        onboarded: s.onboarded,
        profile: s.profile,
        logs: s.logs,
        days: s.days,
        weights: s.weights,
        measures: s.measures,
        exercises: s.exercises,
        routines: s.routines,
        recipes: s.recipes,
        templates: s.templates,
        customs: s.customs,
        journal: s.journal,
        photos: s.photos,
      }),
    },
  ),
);
