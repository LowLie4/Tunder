// Adaptadores de proveedores de IA con plan gratuito: Groq, OpenRouter y Gemini.
// Solo usan fetch, así que funcionan en Deno y se pueden probar en Node con un fetch falso.

export const MODELO_GROQ = "openai/gpt-oss-120b";
export const MODELO_GEMINI = "gemini-3.5-flash-lite";
// Reserva dentro de Groq: cada modelo tiene su propio cupo por minuto.
export const MODELO_GROQ_RESERVA = "openai/gpt-oss-20b";
// OpenRouter: «openrouter/free» elige un modelo gratis disponible. Se puede fijar uno con MODELO_OPENROUTER
// (p. ej. un modelo «:free» de rol o sin censura); si falla, se recurre igualmente a openrouter/free.
export const MODELO_OPENROUTER = "openrouter/free";

export class ErrorIA extends Error {
  constructor(mensaje, { proveedor, estado = 0, esperaMs = null } = {}) {
    super(mensaje);
    this.proveedor = proveedor;
    this.estado = estado; // código HTTP (0 = red / formato)
    this.esperaMs = esperaMs; // cuánto pide esperar el proveedor antes de reintentar (429)
  }
}

/** Milisegundos que pide esperar un 429: cabecera retry-after o «try again in 12.5s» / «in 1m3s» del cuerpo. */
export function leerEspera(cabeceras, cuerpo = "") {
  const ra = Number(cabeceras?.get?.("retry-after"));
  if (Number.isFinite(ra) && ra > 0) return Math.ceil(ra * 1000);
  const m = String(cuerpo).match(/try again in (?:(\d+)m)?(\d+(?:\.\d+)?)s/i);
  if (m) return Math.ceil(((Number(m[1] ?? 0) * 60) + Number(m[2])) * 1000);
  const ms = String(cuerpo).match(/try again in (\d+(?:\.\d+)?)ms/i);
  if (ms) return Math.ceil(Number(ms[1]));
  return null;
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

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
export async function llamarGroq({ clave, modelo = MODELO_GROQ, system, mensajes, esquema, nombre, temperatura = 0.9, maxTokens = 2048, razonamiento = null, fetchFn = fetch }) {
  const resp = await fetchFn("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${clave}` },
    body: JSON.stringify({
      model: modelo,
      messages: [{ role: "system", content: system }, ...mensajes],
      response_format: { type: "json_schema", json_schema: { name: nombre, strict: true, schema: esquema } },
      temperature: temperatura,
      max_completion_tokens: maxTokens,
      // Los modelos gpt-oss razonan antes de contestar; «low» gasta muchos menos tokens
      ...(razonamiento && /gpt-oss/.test(modelo) ? { reasoning_effort: razonamiento } : {}),
    }),
  });
  if (!resp.ok) {
    const cuerpo = await resp.text();
    throw new ErrorIA(`Groq ${resp.status}: ${cuerpo.slice(0, 300)}`, {
      proveedor: "groq", estado: resp.status, esperaMs: resp.status === 429 ? leerEspera(resp.headers, cuerpo) : null,
    });
  }
  const datos = await resp.json();
  const contenido = datos?.choices?.[0]?.message?.content;
  if (!contenido) throw new ErrorIA(`Groq sin contenido (${datos?.choices?.[0]?.finish_reason ?? "?"})`, { proveedor: "groq" });
  return { json: parsearJSON(contenido), proveedor: "groq", uso: datos.usage ?? null };
}

/**
 * OpenRouter: API compatible con OpenAI. No todos los modelos gratis respetan el esquema,
 * así que además se describe el JSON en el system (y el servidor lo valida siempre).
 */
export async function llamarOpenRouter({ clave, modelo = MODELO_OPENROUTER, system, mensajes, esquema, nombre, temperatura = 0.9, maxTokens = 2048, fetchFn = fetch }) {
  const modelos = modelo === MODELO_OPENROUTER ? [modelo] : [modelo, MODELO_OPENROUTER];
  const resp = await fetchFn("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json", Authorization: `Bearer ${clave}`,
      "HTTP-Referer": "https://lowlie4.github.io/Tunder/", "X-Title": "Tunder",
    },
    body: JSON.stringify({
      model: modelos[0],
      ...(modelos.length > 1 ? { models: modelos } : {}),
      messages: [
        { role: "system", content: `${system}\n\n## Formato\nResponde SOLO con un objeto JSON válido (sin texto alrededor ni bloques de código) que cumpla este esquema:\n${JSON.stringify(esquema)}` },
        ...mensajes,
      ],
      response_format: { type: "json_schema", json_schema: { name: nombre, strict: true, schema: esquema } },
      temperature: temperatura,
      max_tokens: maxTokens,
    }),
  });
  if (!resp.ok) {
    const cuerpo = await resp.text();
    throw new ErrorIA(`OpenRouter ${resp.status}: ${cuerpo.slice(0, 300)}`, {
      proveedor: "openrouter", estado: resp.status, esperaMs: resp.status === 429 ? leerEspera(resp.headers, cuerpo) : null,
    });
  }
  const datos = await resp.json();
  // OpenRouter a veces devuelve 200 con un error dentro
  if (datos?.error) throw new ErrorIA(`OpenRouter ${datos.error.code ?? "?"}: ${String(datos.error.message ?? "").slice(0, 300)}`, { proveedor: "openrouter", estado: Number(datos.error.code) || 0 });
  const contenido = datos?.choices?.[0]?.message?.content;
  if (!contenido) {
    const ch = datos?.choices?.[0];
    const motivo = ch?.finish_reason ?? ch?.native_finish_reason ?? (datos?.choices?.length ? "?" : "sin choices");
    throw new ErrorIA(`OpenRouter sin contenido (${motivo}${datos?.model ? `, ${datos.model}` : ""})`, { proveedor: "openrouter" });
  }
  return { json: parsearJSON(contenido), proveedor: "openrouter", uso: datos.usage ?? null, modelo: datos.model ?? modelos[0] };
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
  if (!resp.ok) {
    const cuerpo = await resp.text();
    throw new ErrorIA(`Gemini ${resp.status}: ${cuerpo.slice(0, 300)}`, {
      proveedor: "gemini", estado: resp.status, esperaMs: resp.status === 429 || resp.status === 503 ? leerEspera(resp.headers, cuerpo) : null,
    });
  }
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
export async function generarJSON({ proveedores, validar, fetchFn = fetch, registrar = () => {}, esperaMax = 0, esperar = dormir, ...peticion }) {
  const errores = [];
  const fallos = []; // { proveedor, modelo, estado, mensaje } para explicar el fallo al jugador
  // esperaMax: milisegundos que, en total, estamos dispuestos a esperar si un proveedor
  // dice «límite por minuto, prueba en X s» (solo merece la pena en la decisión final).
  let presupuesto = esperaMax;
  const vistos = new Set();
  for (const p of proveedores) {
    if (!p.clave || vistos.has(`${p.nombre}/${p.modelo}`)) continue;
    vistos.add(`${p.nombre}/${p.modelo}`);
    const llamar = { gemini: llamarGemini, openrouter: llamarOpenRouter }[p.nombre] ?? llamarGroq;
    for (let intento = 0; ; intento++) {
      try {
        const r = await llamar({ ...peticion, clave: p.clave, modelo: p.modelo, fetchFn });
        registrar({ proveedor: r.proveedor, modelo: p.modelo, uso: r.uso, intento });
        // `ia`: qué proveedor y modelo ha contestado de verdad (OpenRouter puede elegir otro)
        return { valor: validar(r.json), proveedor: r.proveedor, ia: `${r.proveedor}/${r.modelo ?? p.modelo ?? "?"}` };
      } catch (e) {
        registrar({ proveedor: p.nombre, modelo: p.modelo, error: e.message, intento });
        const espera = e.esperaMs ?? (e.estado === 429 || e.estado === 503 ? 3000 : null);
        if (espera != null && intento < 2 && espera + 500 <= presupuesto) {
          presupuesto -= espera + 500;
          await esperar(espera + 500);
          continue;
        }
        errores.push(`${p.nombre} ${p.modelo ?? ""}: ${e.message}`);
        fallos.push({ proveedor: p.nombre, modelo: p.modelo, estado: e.estado ?? 0, mensaje: String(e.message ?? "") });
        break;
      }
    }
  }
  const err = new ErrorIA(errores.length ? errores.join(" | ") : "no hay proveedores configurados", { proveedor: "todos" });
  err.fallos = fallos;
  throw err;
}
