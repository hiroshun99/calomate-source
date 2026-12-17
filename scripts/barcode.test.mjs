import assert from "node:assert/strict";
import test from "node:test";
import { normalizeBarcode, parseOpenFoodFacts, lookupPackagedFood } from "../src/lib/nutrition/barcode.ts";

const jp = "4902105103340";
const my = "9555022303307";
const n = { "energy-kcal_100g": "439", proteins_100g: 7.9, fat_100g: 19.6, carbohydrates_100g: 57.8 };
const product = { code: my, product_name: "Sample curry", brands: "Sample brand", quantity: "72 g", nutriments: n };
const body = (p) => ({ code: p.code, status: "success", product: p });
const fetchJson = (p, status = 200) => async () => Response.json(p, {status});

test("GTIN formats, leading zeroes, Japanese keyboard and check digit", () => {
  assert.equal(normalizeBarcode(" ４９０２-１０５１０３３４０ "),jp);
  assert.equal(normalizeBarcode("49698626"),"49698626");
  assert.equal(normalizeBarcode(my),my);
  assert.equal(normalizeBarcode("012000001536"),"0012000001536");
  for (const invalid of ["00000000","49698625","4902105103341","abc"+jp,12345678,"123456789","0004902105103340"]) {
    assert.equal(normalizeBarcode(invalid), null);
  }
});

test("product parsing requires same GTIN and never treats missing values as zero", () => {
  const result = parseOpenFoodFacts(body(product),my);
  assert.equal(result.kind,"found");
  assert.equal(result.product.basis,"g");
  assert.deepEqual(result.product.nutrients,{kcal:439,protein:7.9,fat:19.6,carbs:57.8});
  for(const value of [null, undefined,"",false,"NaN","0x20",-1]) {
    assert.equal(parseOpenFoodFacts(body({...product,nutriments:{...n,proteins_100g:value}}),my).kind,"incomplete");
  }
  assert.equal(parseOpenFoodFacts(body({...product,nutriments:{...n,proteins_100g:0}}),my).product.nutrients.protein,0);
  assert.equal(parseOpenFoodFacts(body({...product,nutriments:{...n,proteins_100g:101}}),my).kind,"incomplete");
  assert.equal(parseOpenFoodFacts(body({...product,no_nutrition_data:"on"}),my).kind,"incomplete");
  assert.equal(parseOpenFoodFacts(body(product),jp).kind,"unavailable");
});

test("volume, mass, kJ conversion and unknown basis are distinguished", ()=>{
  const drinks = {...product,quantity:"330 mL",nutriments:{...n,"energy-kcal_100g":null,"energy-kj_100g":167.36,fat_100g:0}};
  const result = parseOpenFoodFacts(body(drinks),my);
  assert.equal(result.product.basis,"ml");
  assert.equal(result.product.nutrients.kcal,40);
  assert.equal(parseOpenFoodFacts(body({...product,quantity:"1 pack"}),my).product.basis,null);
  assert.equal(parseOpenFoodFacts(body({...product,quantity:"500g (500mL)"}),my).product.basis,null);
});

test("only a checked code is sent; distinguish 404/rate limit/server/offline from invalid", async ()=>{
  assert.equal((await lookupPackagedFood("not-a-code",() => { throw Error("must not call"); })).kind,"invalid");
  assert.equal((await lookupPackagedFood(jp,fetchJson({},404))).kind,"missing");
  assert.equal((await lookupPackagedFood(jp,fetchJson({},429))).kind,"rateLimited");
  assert.equal((await lookupPackagedFood(jp,fetchJson({},503))).kind,"unavailable");
  assert.equal((await lookupPackagedFood(jp,async ()=>{throw Error("offline")})).kind,"unavailable");
  const got = await lookupPackagedFood(my,async (url, init)=>{
    assert.equal(url.origin,"https://world.openfoodfacts.org");
    assert.equal(url.pathname,"/api/v3/product/"+my+".json");
    assert.deepEqual([...url.searchParams.keys()],["fields"]);
    assert.equal(init.redirect,"error");
    assert.match(init.headers["User-Agent"],/^Calomate\/\d/);
    assert.ok(init.signal instanceof AbortSignal);
    return Response.json(body(product));
  });
  assert.equal(got.kind,"found");
});
