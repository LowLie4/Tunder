import { test } from "node:test";
import assert from "node:assert/strict";
import { parsearJSON, llamarGroq, llamarGemini, generarJSON } from "../supabase/functions/cita/ia.js";

const respuesta = (estado, cuerpo) => ({ ok: estado < 400, status: estado, json: async () => cuerpo, text: async () => JSON.stringify(cuerpo) });

test("parsearJSON tolera bloques de código y texto alrededor", () => {
  assert.deepEqual(parsearJSON('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parsearJSON('Aquí va: {"a":2} fin'), { a: 2 });
  assert.throws(() => parsearJSON("nada"));
});

test("llamarGroq envía json_schema estricto y lee el contenido", async () => {
  let enviado;
  const fetchFn = async (url, op) => { enviado = { url, ...op, body: JSON.parse(op.body) }; return respuesta(200, { choices: [{ message: { content: '{"x":1}' } }] }); };
  const r = await llamarGroq({ clave: "k", system: "S", mensajes: [{ role: "user", content: "hola" }], esquema: { type: "object" }, nombre: "n", fetchFn });
  assert.deepEqual(r.json, { x: 1 });
  assert.match(enviado.url, /api\.groq\.com/);
  assert.equal(enviado.headers.Authorization, "Bearer k");
  assert.equal(enviado.body.response_format.json_schema.strict, true);
  assert.equal(enviado.body.messages[0].role, "system");
});

test("llamarGemini convierte roles y usa systemInstruction", async () => {
  let enviado;
  const fetchFn = async (url, op) => { enviado = { url, ...op, body: JSON.parse(op.body) }; return respuesta(200, { candidates: [{ content: { parts: [{ text: '{"y":2}' }] } }] }); };
  const r = await llamarGemini({ clave: "g", system: "S", mensajes: [{ role: "assistant", content: "a" }, { role: "user", content: "b" }, { role: "user", content: "c" }], esquema: {}, fetchFn });
  assert.deepEqual(r.json, { y: 2 });
  assert.equal(enviado.headers["x-goog-api-key"], "g");
  assert.equal(enviado.body.systemInstruction.parts[0].text, "S");
  assert.deepEqual(enviado.body.contents.map((c) => c.role), ["user", "model", "user"]);
  assert.equal(enviado.body.contents[2].parts[0].text, "b\nc");
});

test("generarJSON salta al siguiente proveedor si uno falla o no valida", async () => {
  const fetchFn = async (url) => url.includes("groq")
    ? respuesta(429, { error: "rate" })
    : respuesta(200, { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] });
  const r = await generarJSON({
    proveedores: [{ nombre: "groq", clave: "a" }, { nombre: "gemini", clave: "b" }],
    validar: (j) => j, system: "", mensajes: [{ role: "user", content: "x" }], esquema: {}, fetchFn,
  });
  assert.equal(r.proveedor, "gemini");

  const fetchMalo = async () => respuesta(200, { choices: [{ message: { content: '{"mal":1}' } }] });
  await assert.rejects(generarJSON({
    proveedores: [{ nombre: "groq", clave: "a" }, { nombre: "gemini", clave: "" }],
    validar: () => { throw new Error("no vale"); }, system: "", mensajes: [], esquema: {}, fetchFn: fetchMalo,
  }), /no vale/);
});

test("explicarFalloIA traduce los fallos de cada proveedor sin texto crudo", async () => {
  const { explicarFalloIA } = await import("../supabase/functions/cita/logica.js");
  const fetchFn = async (url) => url.includes("groq")
    ? { ok: false, status: 429, text: async () => "Rate limit reached for model sk-SECRETO" }
    : { ok: false, status: 404, text: async () => "models/x is not found" };
  const e = await generarJSON({
    proveedores: [{ nombre: "groq", clave: "a", modelo: "m" }, { nombre: "gemini", clave: "b", modelo: "m" }],
    validar: (x) => x, fetchFn, system: "s", mensajes: [{ role: "user", content: "hola" }], esquema: {}, nombre: "x",
  }).catch((err) => err);
  const t = explicarFalloIA(e);
  assert.match(t, /^la IA está fallando: Groq: límite gratuito agotado.*429.* · Gemini: modelo no disponible \(404\)$/);
  assert.doesNotMatch(t, /SECRETO/);
  assert.match(explicarFalloIA(new Error("no hay proveedores configurados")), /no hay claves/);
  assert.match(explicarFalloIA({ fallos: [{ proveedor: "groq", estado: 401, mensaje: "Invalid API Key" }] }), /clave no válida/);
  assert.match(explicarFalloIA({ fallos: [{ proveedor: "gemini", estado: 0, mensaje: "Gemini sin contenido (SAFETY)" }] }), /filtro de contenido/);
});

test("leerEspera entiende retry-after y el «try again in» de Groq", async () => {
  const { leerEspera } = await import("../supabase/functions/cita/ia.js");
  assert.equal(leerEspera({ get: () => "7" }), 7000);
  assert.equal(leerEspera(null, "Please try again in 12.5s. Visit…"), 12500);
  assert.equal(leerEspera(null, "Please try again in 1m3.2s"), 63200);
  assert.equal(leerEspera(null, "Please try again in 450ms"), 450);
  assert.equal(leerEspera(null, "nada"), null);
});

test("generarJSON espera y reintenta un 429 si hay presupuesto, y luego prueba el modelo de reserva", async () => {
  const esperas = [];
  const esperar = async (ms) => { esperas.push(ms); };
  const cuerpos = [];
  let n = 0;
  const ok = { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"ok":1}' } }] }) };
  const limite = { ok: false, status: 429, headers: { get: () => null }, text: async () => "Rate limit reached on tokens per minute (TPM). Please try again in 4s." };
  // Con presupuesto: espera 4 s (+0,5) y a la segunda va
  const fetchFn = async (url, op) => { cuerpos.push(JSON.parse(op.body)); return ++n === 1 ? limite : ok; };
  const r = await generarJSON({
    proveedores: [{ nombre: "groq", clave: "a", modelo: "openai/gpt-oss-120b" }],
    validar: (j) => j, system: "", mensajes: [], esquema: {}, fetchFn, esperar, esperaMax: 45_000, razonamiento: "low",
  });
  assert.deepEqual(r.valor, { ok: 1 });
  assert.deepEqual(esperas, [4500]);
  assert.equal(cuerpos[0].reasoning_effort, "low");
  assert.equal(cuerpos[0].model, "openai/gpt-oss-120b");

  // Sin presupuesto (chat): no espera y pasa al modelo de reserva de Groq
  esperas.length = 0; cuerpos.length = 0;
  const fetch2 = async (url, op) => { const b = JSON.parse(op.body); cuerpos.push(b); return b.model.includes("120b") ? limite : ok; };
  const r2 = await generarJSON({
    proveedores: [{ nombre: "groq", clave: "a", modelo: "openai/gpt-oss-120b" }, { nombre: "groq", clave: "a", modelo: "openai/gpt-oss-20b" }],
    validar: (j) => j, system: "", mensajes: [], esquema: {}, fetchFn: fetch2, esperar,
  });
  assert.deepEqual(r2.valor, { ok: 1 });
  assert.deepEqual(esperas, []);
  assert.deepEqual(cuerpos.map((c) => c.model), ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  assert.equal(cuerpos[0].reasoning_effort, undefined);
});

test("generarJSON informa de qué proveedor y modelo contestó", async () => {
  const fetchFn = async (url) => url.includes("groq")
    ? respuesta(429, {})
    : respuesta(200, { candidates: [{ content: { parts: [{ text: '{"ok":1}' }] } }] });
  const r = await generarJSON({
    proveedores: [{ nombre: "groq", clave: "a", modelo: "openai/gpt-oss-120b" }, { nombre: "gemini", clave: "b", modelo: "gemini-x" }],
    validar: (j) => j, system: "", mensajes: [], esquema: {}, fetchFn,
  });
  assert.equal(r.ia, "gemini/gemini-x");
});

test("explicarFalloIA distingue cupo diario, por minuto y modelo saturado", async () => {
  const { explicarFalloIA } = await import("../supabase/functions/cita/logica.js");
  const ex = (proveedor, estado, mensaje) => explicarFalloIA({ fallos: [{ proveedor, estado, mensaje }] });
  assert.match(ex("groq", 429, 'Groq 429: {"error":{"message":"Rate limit reached for model `openai/gpt-oss-120b` on tokens per day (TPD): Limit 200000, Used 199800, Requested 2400. Please try again in 1h2m5.3s."}}'),
    /Groq: cupo DIARIO de tokens agotado, se renueva en 1 h 2 min \(429\)/);
  assert.match(ex("groq", 429, "Rate limit reached on tokens per minute (TPM): Limit 8000. Please try again in 12.5s."), /límite de tokens por minuto, se renueva en 13 s/);
  assert.match(ex("groq", 429, "Rate limit reached on requests per day (RPD). Please try again in 7m30s."), /cupo DIARIO de peticiones agotado, se renueva en 7 min/);
  assert.match(ex("gemini", 503, 'Gemini 503: {"error":{"code":503,"message":"The model is overloaded. Please try again later.","status":"UNAVAILABLE"}}'), /modelo saturado ahora mismo/);
  assert.match(ex("gemini", 0, "Gemini sin contenido (MAX_TOKENS)"), /respuesta vacía \(max_tokens\)/);
  assert.doesNotMatch(ex("groq", 429, "Limit 200000, Used 199800"), /199800/);
});

test("sondearProveedor: cualquier 200 es disponible; si no, devuelve estado y mensaje", async () => {
  const { sondearProveedor } = await import("../supabase/functions/cita/ia.js");
  let cuerpo;
  const ok = await sondearProveedor({ nombre: "groq", clave: "k", modelo: "openai/gpt-oss-120b" }, async (url, op) => { cuerpo = JSON.parse(op.body); return respuesta(200, {}); });
  assert.deepEqual(ok, { ok: true });
  assert.equal(cuerpo.max_completion_tokens, 16, "prueba mínima");
  assert.equal(cuerpo.reasoning_effort, "low");
  const lim = await sondearProveedor({ nombre: "gemini", clave: "k", modelo: "g" }, async () => respuesta(503, { error: { message: "overloaded" } }));
  assert.equal(lim.ok, false);
  assert.equal(lim.estado, 503);
  const red = await sondearProveedor({ nombre: "groq", clave: "k", modelo: "m" }, async () => { throw new TypeError("fetch failed"); });
  assert.deepEqual([red.ok, red.estado], [false, 0]);
});
