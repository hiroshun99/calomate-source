export type Lang = "ja" | "en";
export type Sex = "female" | "male";
export type Activity = "sedentary" | "light" | "moderate" | "active" | "very";
export type Goal = "cut" | "maintain" | "bulk";
export type Diet = "standard" | "keto" | "vegan" | "lowcarb" | "highprotein";
export type LifeStage = "none" | "pregnant" | "lactating";
export type Condition = "diabetes" | "kidney" | "warfarin";
export type Allergen =
  | "gluten"
  | "dairy"
  | "egg"
  | "soy"
  | "peanut"
  | "tree-nut"
  | "shellfish"
  | "fish"
  | "sesame";
export type Meal = "breakfast" | "lunch" | "dinner" | "snack";
export type Category =
  | "staple"
  | "protein"
  | "veg"
  | "fruit"
  | "dairy"
  | "konbini"
  | "eatout"
  | "drink"
  | "seasoning"
  | "sea";
export type Region = "jp" | "sea" | "intl";
export type Origin = "table" | "chain" | "custom" | "off" | "ai";
export type RefBasis = "100g" | "serving";

export const MICRO_KEYS = [
  "fiber",
  "sugar",
  "saturatedFat",
  "sodium",
  "cholesterol",
  "potassium",
  "calcium",
  "iron",
  "magnesium",
  "zinc",
  "phosphorus",
  "vitaminA",
  "vitaminC",
  "vitaminD",
  "vitaminE",
  "vitaminK",
  "vitaminB1",
  "vitaminB2",
  "vitaminB6",
  "vitaminB12",
  "folate",
] as const;

export type MicroKey = (typeof MICRO_KEYS)[number];

export type Nutrients = {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
} & Partial<Record<MicroKey, number>>;

export type Food = {
  id: string;
  name: string;
  en: string;
  category: Category;
  region: Region;
  ref: RefBasis;
  portion: number;
  portionLabel: string;
  nutrients: Nutrients;
  allergens: Allergen[];
  tags: Array<"vegan" | "vegetarian">;
  aliases: string[];
  brand?: string;
  note?: string;
  origin: Origin;
};

export type LogSource =
  | "search"
  | "barcode"
  | "photo"
  | "text"
  | "voice"
  | "custom"
  | "recipe"
  | "template"
  | "copy"
  | "sample";

export type LogItem = {
  id: string;
  date: string;
  meal: Meal;
  name: string;
  amount: number;
  ref: RefBasis;
  per100: Nutrients;
  foodId?: string;
  source: LogSource;
};

export type Profile = {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: Activity;
  goal: Goal;
  diet: Diet;
  life: LifeStage;
  conditions: Condition[];
  allergies: Allergen[];
  hideCalories: boolean;
  hideMacros: boolean;
  addExercise: boolean;
  addSteps: boolean;
  macroMode: "auto" | "custom";
  customKcal: number;
  customProtein: number;
  customFat: number;
  customCarb: number;
  trainBonus: number;
  adaptiveOn: boolean;
  waterGoal: number;
  ifOn: boolean;
  ifStart: string;
  ifEnd: string;
  lang: Lang;
};

export type DayState = {
  training: boolean;
  waterMl: number;
  steps: number;
  sleepH: number;
};

export type WeightPoint = { date: string; kg: number; fat?: number; muscle?: number };
export type MeasurePoint = {
  date: string;
  waist?: number;
  chest?: number;
  hip?: number;
  arm?: number;
};
export type ExerciseItem = {
  id: string;
  date: string;
  name: string;
  minutes: number;
  kcal: number;
};
export type Routine = {
  id: string;
  name: string;
  items: { name: string; minutes: number; met: number }[];
};
export type RecipeItem = {
  name: string;
  amount: number;
  ref: RefBasis;
  per100: Nutrients;
};
export type Recipe = {
  id: string;
  name: string;
  servings: number;
  items: RecipeItem[];
};
export type MealTemplate = {
  id: string;
  name: string;
  items: Omit<LogItem, "id" | "date">[];
};
export type JournalEntry = { id: string; date: string; text: string };
export type PhotoMeta = { id: string; date: string; caption: string };

export const defaultProfile: Profile = {
  sex: "female",
  age: 30,
  heightCm: 162,
  weightKg: 56,
  activity: "light",
  goal: "maintain",
  diet: "standard",
  life: "none",
  conditions: [],
  allergies: [],
  hideCalories: false,
  hideMacros: false,
  addExercise: false,
  addSteps: false,
  macroMode: "auto",
  customKcal: 1800,
  customProtein: 90,
  customFat: 55,
  customCarb: 200,
  trainBonus: 200,
  adaptiveOn: true,
  waterGoal: 2000,
  ifOn: false,
  ifStart: "12:00",
  ifEnd: "20:00",
  lang: "ja",
};

export const emptyDay: DayState = {
  training: false,
  waterMl: 0,
  steps: 0,
  sleepH: 0,
};
