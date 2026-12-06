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
