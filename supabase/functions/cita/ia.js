// Adaptadores de proveedores de IA con plan gratuito: Groq (principal) y Gemini (reserva).
// Solo usan fetch, así que funcionan en Deno y se pueden probar en Node con un fetch falso.

export const MODELO_GROQ = "openai/gpt-oss-120b";
export const MODELO_GEMINI = "gemini-3.5-flash-lite";

export class ErrorIA extends Error {
  constructor(mensaje, { proveedor, estado = 0 } = {}) {
    super(mensaje);
    this.proveedor = proveedor;
    this.estado = estado; // código HTTP (0 = red / formato)
  }
}

/** Extrae el JSON aunque venga envuelto en ```json ... ``` o con texto alrededor. */
export function parsearJSON(texto) {
  if (typeof texto !== "string") throw new Error("respuesta sin texto");
  const limpio = texto.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(limpio);
  } catch {
    const i = limpio.indexOf("{");
    const j = limpio.lastIndexOf("}");
    if (i >= 0 && j > i) return JSON.parse(limpio.slice(i, j + 1));
    throw new Error("JSON no válido");
  }
}

/**
 * Groq: API compatible con OpenAI. Salida estructurada con response_format json_schema.
 * mensajes: [{ role: "user"|"assistant", content }]
 */
export async function llamarGroq({ clave, modelo = MODELO_GROQ, system, mensajes, esquema, nombre, temperatura = 0.9, maxTokens = 2048, fetchFn = fetch }) {
  const resp = await fetchFn("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${clave}` },
    body: JSON.stringify({
      model: modelo,
      messages: [{ role: "system", content: system }, ...mensajes],
      response_format: { type: "json_schema", json_schema: { name: nombre, strict: true, schema: esquema } },
      temperature: temperatura,
      max_completion_tokens: maxTokens,
    }),
  });
  if (!resp.ok) throw new ErrorIA(`Groq ${resp.status}: ${(await resp.text()).slice(0, 300)}`, { proveedor: "groq", estado: resp.status });
  const datos = await resp.json();
  const contenido = datos?.choices?.[0]?.message?.content;
  if (!contenido) throw new ErrorIA("Groq sin contenido", { proveedor: "groq" });
  return { json: parsearJSON(contenido), proveedor: "groq", uso: datos.usage ?? null };
}

/**
 * Gemini: generateContent con systemInstruction y responseJsonSchema.
 * Gemini usa los roles "user" y "model" y exige que empiece por "user".
 */
export async function llamarGemini({ clave, modelo = MODELO_GEMINI, system, mensajes, esquema, temperatura = 0.9, maxTokens = 2048, fetchFn = fetch }) {
  const contents = [];
  for (const m of mensajes) {
    const role = m.role === "assistant" ? "model" : "user";
    const ultimo = contents[contents.length - 1];
    if (ultimo && ultimo.role === role) ultimo.parts[0].text += "\n" + m.content;
    else contents.push({ role, parts: [{ text: m.content }] });
  }
  if (!contents.length || contents[0].role !== "user") contents.unshift({ role: "user", parts: [{ text: "(empieza)" }] });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`;
  const resp = await fetchFn(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": clave },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: esquema,
        temperature: temperatura,
        maxOutputTokens: maxTokens,
      },
    }),
  });
  if (!resp.ok) throw new ErrorIA(`Gemini ${resp.status}: ${(await resp.text()).slice(0, 300)}`, { proveedor: "gemini", estado: resp.status });
  const datos = await resp.json();
  const texto = datos?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
  if (!texto) throw new ErrorIA(`Gemini sin contenido (${datos?.candidates?.[0]?.finishReason ?? datos?.promptFeedback?.blockReason ?? "?"})`, { proveedor: "gemini" });
  return { json: parsearJSON(texto), proveedor: "gemini", uso: datos.usageMetadata ?? null };
}

/**
 * Prueba los proveedores en orden. Si uno falla (error HTTP, red, JSON roto o
 * validación), pasa al siguiente. `validar` recibe el JSON y devuelve el valor final o lanza.
 * proveedores: [{ nombre: "groq"|"gemini", clave, modelo }]
 */
export async function generarJSON({ proveedores, validar, fetchFn = fetch, registrar = () => {}, ...peticion }) {
  const errores = [];
  const fallos = []; // { proveedor, estado, mensaje } para explicar el fallo al jugador
  for (const p of proveedores) {
    if (!p.clave) continue;
    const llamar = p.nombre === "gemini" ? llamarGemini : llamarGroq;
    try {
      const r = await llamar({ ...peticion, clave: p.clave, modelo: p.modelo, fetchFn });
      registrar({ proveedor: r.proveedor, uso: r.uso });
      return { valor: validar(r.json), proveedor: r.proveedor };
    } catch (e) {
      errores.push(`${p.nombre}: ${e.message}`);
      fallos.push({ proveedor: p.nombre, estado: e.estado ?? 0, mensaje: String(e.message ?? "") });
      registrar({ proveedor: p.nombre, error: e.message });
    }
  }
  const err = new ErrorIA(errores.length ? errores.join(" | ") : "no hay proveedores configurados", { proveedor: "todos" });
  err.fallos = fallos;
  throw err;
}
