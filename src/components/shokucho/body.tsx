import { useEffect, useState } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ACTIVITIES, fmt, metKcal, movingAverage, weightOn } from "@/lib/nutrition/calc";
import { compressImage, idbDel, idbGet, idbSet } from "@/lib/nutrition/photos";
import { useLedger } from "@/lib/nutrition/store";
import { Btn, Field, Shell, controlClass, tr } from "./ui";

export function BodyView({ date }: { date: string }) {
  const lang = useLedger((s) => s.profile.lang);
  const [part, setPart] = useState<"weight" | "move" | "photo" | "sleep">("weight");
  const labels = {
    weight: tr(lang, "体重", "Weight"),
    move: tr(lang, "運動", "Training"),
    photo: tr(lang, "写真", "Photos"),
    sleep: tr(lang, "睡眠", "Sleep"),
  };
  return (
    <Shell>
      <p className="text-xs text-muted">{date}</p>
      <h1 className="font-display text-3xl">{tr(lang, "体重・運動", "Body")}</h1>
      <div className="segmented mt-4">
        {(Object.keys(labels) as Array<keyof typeof labels>).map((id) => (
          <Btn key={id} aria-pressed={part === id} variant={part === id ? "primary" : "quiet"} onClick={() => setPart(id)}>
            {labels[id]}
          </Btn>
        ))}
      </div>
      <div className="mt-5">
        {part === "weight" ? <WeightPane date={date} /> : null}
        {part === "move" ? <MovePane date={date} /> : null}
        {part === "photo" ? <PhotoPane date={date} /> : null}
        {part === "sleep" ? <SleepPane date={date} /> : null}
      </div>
    </Shell>
  );
}

function WeightPane({ date }: { date: string }) {
  const profile = useLedger((s) => s.profile);
  const weights = useLedger((s) => s.weights);
  const measures = useLedger((s) => s.measures);
  const addWeight = useLedger((s) => s.addWeight);
  const removeWeight = useLedger((s) => s.removeWeight);
  const addMeasure = useLedger((s) => s.addMeasure);
  const lang = profile.lang;
  const existing = weights.find((w) => w.date === date);
  const [kg, setKg] = useState(existing?.kg ?? profile.weightKg);
  const [fat, setFat] = useState(existing?.fat ?? 0);
  const [muscle, setMuscle] = useState(existing?.muscle ?? 0);
  const measure = measures.find((m) => m.date === date);
  const [waist, setWaist] = useState(measure?.waist ?? 0);
  const [chest, setChest] = useState(measure?.chest ?? 0);
  const [hip, setHip] = useState(measure?.hip ?? 0);
  const [arm, setArm] = useState(measure?.arm ?? 0);
  const chart = movingAverage(weights);
  const latest = chart.at(-1);
  const bmi = profile.heightCm > 0 ? profile.weightKg / (profile.heightCm / 100) ** 2 : 0;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-line bg-surface p-4">
        <h2 className="text-sm font-medium">{tr(lang, "推移と移動平均", "Trend and moving average")}</h2>
        {latest ? (
          <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
            <p className="text-sm tabular-nums text-muted">
              <strong className="text-3xl font-bold text-ink">{fmt(latest.kg, 1)}</strong> kg
            </p>
            <p className="text-xs text-muted">{tr(lang, "最新", "Last entry")} · {latest.date}</p>
          </div>
        ) : null}
        {chart.length < 2 ? (
          <p className="mt-4 text-sm text-muted">{tr(lang, "2日以上記録するとグラフが表示されます", "The chart appears after two entries")}</p>
        ) : (
          <div className="mt-3 h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart}>
                <XAxis dataKey="date" tickFormatter={(value: string) => value.slice(5).replace("-", "/")} minTickGap={18} tick={{ fontSize: 11, fill: "var(--color-muted)" }} axisLine={false} tickLine={false} />
                <YAxis domain={["dataMin - 1", "dataMax + 1"]} tick={{ fontSize: 11, fill: "var(--color-muted)" }} axisLine={false} tickLine={false} width={36} />
                <Tooltip contentStyle={tipStyle} />
                <Line type="monotone" dataKey="kg" stroke="var(--color-energy)" strokeWidth={2.5} dot={false} name="kg" />
                <Line type="monotone" dataKey="ma" stroke="var(--color-baseline)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} name={tr(lang, "平均", "Average")} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        {chart.length >= 2 ? (
          <div className="flex flex-wrap gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5"><i className="w-5 border-t-2 border-energy" />{tr(lang, "体重", "Weight")}</span>
            <span className="flex items-center gap-1.5"><i className="w-5 border-t-2 border-dashed border-baseline" />{tr(lang, "移動平均", "Moving average")}</span>
          </div>
        ) : null}
      </div>
      <form
        className="rounded-xl border border-line bg-surface p-4"
        onSubmit={(e) => {
          e.preventDefault();
          addWeight({ date, kg, fat: fat || undefined, muscle: muscle || undefined });
        }}
      >
        <h2 className="text-sm font-medium">{tr(lang, "この日の体重", "Weight for this day")}</h2>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Field label="kg">
            <input className={controlClass} type="number" step="0.1" value={kg} onChange={(e) => setKg(Number(e.target.value))} />
          </Field>
          <Field label={tr(lang, "体脂肪%", "Fat %")}>
            <input className={controlClass} type="number" step="0.1" value={fat} onChange={(e) => setFat(Number(e.target.value))} />
          </Field>
          <Field label={tr(lang, "筋肉kg", "Muscle kg")}>
            <input className={controlClass} type="number" step="0.1" value={muscle} onChange={(e) => setMuscle(Number(e.target.value))} />
          </Field>
        </div>
        <p className="mt-2 text-xs text-muted">BMI {fmt(bmi, 1)}</p>
        <div className="mt-3 flex gap-2">
          <Btn type="submit" variant="primary">{tr(lang, "保存", "Save")}</Btn>
          {existing ? <Btn onClick={() => removeWeight(date)}>{tr(lang, "削除", "Remove")}</Btn> : null}
        </div>
      </form>
      <form
        className="rounded-xl border border-line bg-surface p-4 lg:col-span-2"
        onSubmit={(e) => {
          e.preventDefault();
          addMeasure({
            date,
            waist: waist || undefined,
            chest: chest || undefined,
            hip: hip || undefined,
            arm: arm || undefined,
          });
        }}
      >
        <h2 className="text-sm font-medium">{tr(lang, "サイズ（cm）", "Measurements, cm")}</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Field label={tr(lang, "ウエスト", "Waist")}>
            <input className={controlClass} type="number" step="0.1" value={waist} onChange={(e) => setWaist(Number(e.target.value))} />
          </Field>
          <Field label={tr(lang, "胸", "Chest")}>
            <input className={controlClass} type="number" step="0.1" value={chest} onChange={(e) => setChest(Number(e.target.value))} />
          </Field>
          <Field label={tr(lang, "ヒップ", "Hip")}>
            <input className={controlClass} type="number" step="0.1" value={hip} onChange={(e) => setHip(Number(e.target.value))} />
          </Field>
          <Field label={tr(lang, "腕", "Arm")}>
            <input className={controlClass} type="number" step="0.1" value={arm} onChange={(e) => setArm(Number(e.target.value))} />
          </Field>
        </div>
        <Btn className="mt-3" type="submit" variant="primary">{tr(lang, "保存", "Save")}</Btn>
      </form>
    </div>
  );
}

const tipStyle = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-line)",
  borderRadius: 12,
  fontSize: 12,
};

function MovePane({ date }: { date: string }) {
  const profile = useLedger((s) => s.profile);
  const exercises = useLedger((s) => s.exercises);
  const routines = useLedger((s) => s.routines);
  const days = useLedger((s) => s.days);
  const addExercise = useLedger((s) => s.addExercise);
  const removeExercise = useLedger((s) => s.removeExercise);
  const saveRoutine = useLedger((s) => s.saveRoutine);
  const removeRoutine = useLedger((s) => s.removeRoutine);
  const patchDay = useLedger((s) => s.patchDay);
  const lang = profile.lang;
  const weights = useLedger((s) => s.weights);
  const kg = weightOn(weights, profile.weightKg, date);
  const [act, setAct] = useState(ACTIVITIES[0].id);
  const [minutes, setMinutes] = useState(30);
  const [routineName, setRoutineName] = useState("");
  const chosen = ACTIVITIES.find((a) => a.id === act) ?? ACTIVITIES[0];
  const kcal = metKcal(chosen.met, kg, minutes);
  const day = days[date];
  const todayMoves = exercises.filter((e) => e.date === date);
  return (
    <div className="flex flex-col gap-4">
      <form
        className="rounded-xl border border-line bg-surface p-4"
        onSubmit={(e) => {
          e.preventDefault();
          addExercise({ date, name: lang === "ja" ? chosen.ja : chosen.en, minutes, kcal });
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label={tr(lang, "種目", "Type")}>
            <select className={controlClass} value={act} onChange={(e) => setAct(e.target.value)}>
              {ACTIVITIES.map((a) => (
                <option key={a.id} value={a.id}>
                  {lang === "ja" ? a.ja : a.en}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tr(lang, "分", "Minutes")}>
            <input className={controlClass} type="number" min={1} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
          </Field>
        </div>
        <p className="mt-2 text-sm tabular-nums text-muted">{fmt(kcal, 0)} kcal</p>
        <Btn className="mt-3" type="submit" variant="primary">{tr(lang, "記録", "Log")}</Btn>
      </form>
      <ul className="text-sm">
        {todayMoves.map((e) => (
          <li key={e.id} className="flex items-center justify-between border-b border-line py-2">
            <span>{e.name} · {e.minutes}{tr(lang, "分", " min")}</span>
            <span className="flex items-center gap-3 tabular-nums text-muted">
              {profile.hideCalories ? "" : e.kcal}
              <button type="button" onClick={() => removeExercise(e.id)}>{tr(lang, "削除", "Remove")}</button>
            </span>
          </li>
        ))}
      </ul>
      <Field label={tr(lang, "歩数", "Steps")}>
        <input
          className={controlClass}
          type="number"
          value={day?.steps ?? 0}
          onChange={(e) => patchDay(date, { steps: Number(e.target.value) })}
        />
      </Field>
      <p className="text-xs text-faint">
        {tr(lang, "歩数は手入力です。設定で消費カロリーに加算できます。", "Steps are entered by hand. You can add them to calories in Settings.")}
      </p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!routineName.trim() || !todayMoves.length) return;
          saveRoutine({
            name: routineName.trim(),
            items: todayMoves.map((m) => ({
              name: m.name,
              minutes: m.minutes,
              met: m.minutes > 0 ? m.kcal / kg / (m.minutes / 60) : 6,
            })),
          });
          setRoutineName("");
        }}
      >
        <input className={controlClass} value={routineName} onChange={(e) => setRoutineName(e.target.value)} placeholder={tr(lang, "今日の運動をルーティンに", "Save today's session")} />
        <Btn type="submit">{tr(lang, "保存", "Save")}</Btn>
      </form>
      <ul className="flex flex-col gap-2">
        {routines.map((r) => (
          <li key={r.id} className="rounded-lg border border-line bg-surface p-3 text-sm">
            <p className="font-medium">{r.name}</p>
            <div className="mt-2 flex gap-2">
              <Btn
                variant="primary"
                onClick={() => {
                  for (const item of r.items) {
                    addExercise({
                      date,
                      name: item.name,
                      minutes: item.minutes,
                      kcal: metKcal(item.met || 6, kg, item.minutes),
                    });
                  }
                }}
              >
                {tr(lang, "今日の記録に追加", "Log today")}
              </Btn>
              <Btn onClick={() => removeRoutine(r.id)}>{tr(lang, "削除", "Delete")}</Btn>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PhotoPane({ date }: { date: string }) {
  const photos = useLedger((s) => s.photos);
  const addPhoto = useLedger((s) => s.addPhoto);
  const removePhoto = useLedger((s) => s.removePhoto);
  const lang = useLedger((s) => s.profile.lang);
  const [a, setA] = useState(photos[0]?.id ?? "");
  const [b, setB] = useState(photos[1]?.id ?? photos[0]?.id ?? "");
  return (
    <div>
      <p className="text-sm text-muted">
        {tr(lang, "同じ条件で撮ると比較しやすくなります。3D計測には対応していません。", "Use the same pose and distance. 3D measurement is not supported.")}
      </p>
      <input
        className={`${controlClass} mt-3`}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          void compressImage(file, 1024, 0.72).then(async (url) => {
            const id = crypto.randomUUID();
            await idbSet(id, url);
            addPhoto({ id, date, caption: date });
            setB(id);
            if (!a) setA(id);
          });
        }}
      />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <PhotoSlot id={a} ids={photos} onPick={setA} label={tr(lang, "前", "Before")} />
        <PhotoSlot id={b} ids={photos} onPick={setB} label={tr(lang, "後", "After")} />
      </div>
      <ul className="mt-4 text-sm">
        {photos.map((p) => (
          <li key={p.id} className="flex justify-between border-b border-line py-2">
            <span>{p.date}</span>
            <button
              type="button"
              onClick={() => {
                void idbDel(p.id);
                removePhoto(p.id);
              }}
            >
              {tr(lang, "削除", "Delete")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PhotoSlot({
  id,
  ids,
  onPick,
  label,
}: {
  id: string;
  ids: { id: string; date: string }[];
  onPick: (id: string) => void;
  label: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    void idbGet(id).then((v) => {
      if (live) setSrc(v);
    });
    return () => {
      live = false;
    };
  }, [id]);
  return (
    <div>
      <label className="text-xs text-muted">
        {label}
        <select className={`${controlClass} mt-1`} value={id} onChange={(e) => onPick(e.target.value)}>
          <option value="">—</option>
          {ids.map((p) => (
            <option key={p.id} value={p.id}>
              {p.date}
            </option>
          ))}
        </select>
      </label>
      {src ? <img src={src} alt={label} className="mt-2 aspect-[3/4] w-full rounded-lg object-cover" /> : <div className="mt-2 aspect-[3/4] rounded-lg bg-line" />}
    </div>
  );
}

function SleepPane({ date }: { date: string }) {
  const days = useLedger((s) => s.days);
  const patchDay = useLedger((s) => s.patchDay);
  const lang = useLedger((s) => s.profile.lang);
  const sleep = days[date]?.sleepH ?? 0;
  return (
    <Field label={tr(lang, "睡眠 時間", "Sleep, hours")}>
      <input
        className={controlClass}
        type="number"
        step="0.5"
        min={0}
        max={24}
        value={sleep}
        onChange={(e) => patchDay(date, { sleepH: Number(e.target.value) })}
      />
      <p className="mt-2 text-xs text-muted">{tr(lang, "睡眠時間の記録です。", "Sleep duration only.")}</p>
    </Field>
  );
}
