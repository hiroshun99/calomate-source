import assert from "node:assert/strict";
import test from "node:test";
import { mergeNutritionLabel, parseNutritionLabel } from "../src/lib/nutrition/label-ocr-parser.ts";

const text = (value) => value.split("\n").map((text) => ({ text }));
const visual = (...tokens) => ({
  text: tokens.map(([word])=>word).join(" "),
  words: tokens.map(([word,x,endX,confidence=95])=>({text:word,x,endX,confidence})),
});

test("Japanese single serving, fullwidth units and explicit zero", () => {
  const r = parseNutritionLabel(text(`栄養成分表示 １食（６０ｇ）当たり
熱量 238 kcal
たんぱく質 ７．３ ｇ
脂質 0 g
炭水化物 32.7 g
糖質 27 g
食物繊維 5 g`));
  assert.deepEqual(r.columns,[{basis:"serving",values:{kcal:238,protein:7.3,fat:0,carbs:32.7},convertedFromKj:false}]);
});

test("Malay and English two distinct columns, missing cell, ignore reference percentages", () => {
  const r = parseNutritionLabel([
    visual(["Maklumat Pemakanan",5,185]),
    visual(["Saiz hidangan: 225mL",5,190]),
    visual(["Per 100mL",215,294],["Per Serving 225mL",370,465]),
    visual(["Tenaga / Energy (kJ)",5,157],["264",243,268],["594",405,434]),
    visual(["Protein (g)",5,113],["1.9",243,267],["4.3",405,434]),
    visual(["Lemak / Fat (g)",5,145],["3.8",406,435]),
    visual(["Karbohidrat (g)",5,152],["10",245,267],["22.5",408,439],["12%",505,538]),
    visual(["Lemak Tepu (g)",5,152],["97",245,267],["88",408,439]),
  ]);
  assert.equal(r.columns.length,2);
  assert.deepEqual(r.columns[0],{basis:"ml",values:{kcal:63.1,protein:1.9,carbs:10},convertedFromKj:true});
  assert.deepEqual(r.columns[1],{basis:"serving",values:{kcal:142,protein:4.3,fat:3.8,carbs:22.5},convertedFromKj:true});
});

test("single column, prefer kcal and do not read similar nutrients or partial digits", () => {
  const r = parseNutritionLabel(text(`Nutrition Facts
Per 100 g
Energy 418 kJ / 100 kcal
Protein 8.O g
Fat 12. g
Total Carbohydrate 7,5 g
Total Sugars 2 g
Trans fat 33 g
Fat from saturated 3 g
Energy from fat 90 kcal`));
  assert.deepEqual(r.columns,[{basis:"g",values:{kcal:100,carbs:7.5},convertedFromKj:false}]);
});

test("uncertain digits, inequality and incompatible units are left blank", () => {
  const r = parseNutritionLabel([
    visual(["1食分あたり",10,104]),
    visual(["エネルギー",10,104],["50 kcal",201,253,67]),
    visual(["たんぱく質",10,104],["< 1 g",200,260]),
    visual(["脂質",10,90],["800 mg",200,270]),
    visual(["炭水化物",10,92],["12 g",205,251]),
  ]);
  assert.deepEqual(r.columns,[{basis:"serving",values:{carbs:12},convertedFromKj:false}]);
});

test("duplicate values, missing column positions and no basis never cause guessing", () => {
  const duplicate=parseNutritionLabel(text("100g 当たり\nEnergy 45 kcal\nProtein 0.1 g\nProtein 1.1 g"));
  assert.deepEqual(duplicate.columns[0].values,{kcal:45});
  assert.deepEqual(parseNutritionLabel(text("Energy 45 kcal\nProtein 1 g")).columns,[]);
  assert.deepEqual(parseNutritionLabel(text("100g / 1食分\nEnergy (kcal) 200 100\nFat (g) 10 5")).columns,[]);
  assert.deepEqual(parseNutritionLabel(text("Serving size 100g\nEnergy 200 kcal")).columns,[]);
  assert.deepEqual(parseNutritionLabel(text("100g 調理前, 100g 調理後\nEnergy (kcal) 200 100")).columns,[]);
  assert.deepEqual(parseNutritionLabel(text("Per 100g\nProtein -2 g\nFat < 1 g\nCarbs 5 mg\nEnergy 5 . 7 kcal")).columns,[]);
});

test("draft merging preserves prefilled zero and never crosses the basis", () => {
  const current={basis:"g",values:{kcal:"",protein:"",fat:"0",carbs:"19"}};
  const draft={basis:"g",values:{kcal:90,protein:4,fat:7},convertedFromKj:false};
  assert.deepEqual(mergeNutritionLabel(current,draft), {
    basis:"g",values:{kcal:"90",protein:"4",fat:"0",carbs:"19"},filled:["kcal","protein"],conflict:false,
  });
  assert.equal(mergeNutritionLabel(current,{...draft,basis:"ml"}).conflict,true);
  assert.equal(mergeNutritionLabel({basis:"",values:{kcal:"",protein:"",fat:"",carbs:""}},draft).basis,"g");
  assert.equal(mergeNutritionLabel({...current,basis:"",values:{...current.values,kcal:"88"}},draft).conflict,true);
});

test("obviously impossible quantities and decimal OCR slips need manual review", () => {
  assert.deepEqual(parseNutritionLabel(text("1食分 (60g) 当たり\nエネルギー 238 kcal\nたんぱく質 73 g\n炭水化物 32 g")).columns, []);
  assert.deepEqual(parseNutritionLabel(text("Per 100 mL\nEnergy 63 kcal\nProtein 1.9 g\nFat 17 g\nCarbohydrates 10 g")).columns, []);
  assert.deepEqual(parseNutritionLabel(text("Per 100g\nProtein 73 g\nFat 10 g\nCarbohydrates 28 g")).columns, []);
});
