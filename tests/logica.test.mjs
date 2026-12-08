import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sortearIngredientes, validarFicha, datosPublicos, systemPersonaje, mensajesChat,
  validarRespuesta, pausaEscribiendo, validarEntradaResponder, promptDecision,
  validarDecision, origenPermitido, LIMITES, NADIE,
} from "../supabase/functions/cita/logica.js";

const semilla = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

const fichaIA = {
  nombre: "Lucía", edad: 28, genero: "chica", ciudad: "Cádiz", profesion: "panadera",
  aficiones: ["surf", "karaoke", "cerámica"], gustos: ["el pan de masa madre"], odia: ["el reggaeton"],
  humor: "irónico", forma_escribir: "minúsculas", valores: ["lealtad"],
  lineas_rojas: ["la mala educación con camareros", "hablar de criptomonedas"],
  secreto: "ganó un concurso de karaoke", busca: "risas", cita_ideal: "atardecer en la playa",
  frase_presentacion: "hola! soy lucía 🌊", ambiente: "playa",
};

test("sortearIngredientes respeta género y edad adulta", () => {
  for (let i = 1; i < 200; i++) {
    const ing = sortearIngredientes(i % 3 === 0 ? "chico" : i % 3 === 1 ? "chica" : "sorpresa", semilla(i));
    assert.ok(ing.edad >= 21 && ing.edad <= 35);
    assert.ok(["chico", "chica"].includes(ing.genero));
    assert.equal(new Set(ing.aficiones).size, 3);
  }
  assert.equal(sortearIngredientes("chico", semilla(5)).genero, "chico");
});

test("validarFicha normaliza y fuerza la edad entre 21 y 35", () => {
  const f = validarFicha({ ...fichaIA, edad: 17 }, { edad: 25 });
  assert.equal(f.edad, 21);
  assert.equal(validarFicha({ ...fichaIA, edad: 50 }).edad, 35);
  assert.equal(validarFicha({ ...fichaIA, ambiente: "luna" }, { ambiente: "parque" }).ambiente, "parque");
  assert.throws(() => validarFicha({ ...fichaIA, lineas_rojas: ["solo una"] }));
  assert.throws(() => validarFicha({ ...fichaIA, nombre: "" }));
  assert.throws(() => validarFicha(null));
});

test("datosPublicos no filtra secretos", () => {
  const p = datosPublicos(validarFicha(fichaIA));
  for (const c of ["secreto", "lineas_rojas", "odia", "gustos", "busca"]) assert.equal(p[c], undefined);
  assert.equal(p.nombre, "Lucía");
});

test("systemPersonaje es estable y no depende del jugador", () => {
  const f = validarFicha(fichaIA);
  assert.equal(systemPersonaje(f, "picante"), systemPersonaje(f, "picante"));
  assert.match(systemPersonaje(f, "picante"), /PICANTE/);
  assert.match(systemPersonaje(f, "suave"), /SUAVE/);
  assert.match(systemPersonaje(f, "suave"), /NUNCA enumeres tus gustos/);
  assert.match(systemPersonaje(f, "suave"), /No repitas ni parafrasees/);
  assert.match(systemPersonaje(f, "picante"), /NUNCA contenido sexual explícito/);
  // En picante, ligar con descaro no es «pasarse».
  assert.match(systemPersonaje(f, "picante"), /Ponerse atrevido NO es pasarse/);
  assert.doesNotMatch(systemPersonaje(f, "suave"), /Ponerse atrevido/);
});

test("mensajesChat une mensajes seguidos y empieza por user", () => {
  const m = mensajesChat([
    { rol: "jugador", texto: "hola" }, { rol: "jugador", texto: "qué tal" },
    { rol: "personaje", texto: "bien!" }, { rol: "jugador", texto: "guay" },
  ], "Ana");
  assert.equal(m[0].role, "user");
  assert.match(m[0].content, /Ana/);
  assert.match(m[0].content, /hola\nqué tal/);
  assert.deepEqual(m.map((x) => x.role), ["user", "assistant", "user"]);
});

test("validarRespuesta limita emoción e interés", () => {
  assert.deepEqual(validarRespuesta({ texto: "hey", emocion: "risa", interes: 150 }), { texto: "hey", emocion: "risa", interes: 100 });
  assert.equal(validarRespuesta({ texto: "x", emocion: "euforia", interes: -3 }).emocion, "neutral");
  assert.equal(validarRespuesta({ texto: "x", emocion: "feliz", interes: -3 }).interes, 0);
  assert.throws(() => validarRespuesta({ texto: "", emocion: "feliz", interes: 1 }));
});

test("pausaEscribiendo crece con la longitud y tiene límites", () => {
  assert.equal(pausaEscribiendo(""), 1200);
  assert.ok(pausaEscribiendo("a".repeat(60)) > pausaEscribiendo("a".repeat(10)));
  assert.equal(pausaEscribiendo("a".repeat(5000)), 6000);
});

test("validarEntradaResponder", () => {
  const base = { session_id: "123e4567-e89b-42d3-a456-426614174000", player_id: "j_abc123", nombre: "Ana" };
  assert.equal(validarEntradaResponder({ ...base, mensajes: ["hola"] }).ok, true);
  assert.equal(validarEntradaResponder({ ...base, mensaje: "hola" }).ok, true);
  assert.equal(validarEntradaResponder({ ...base, mensajes: ["x".repeat(LIMITES.LONGITUD_MENSAJE + 1)] }).ok, false);
  assert.equal(validarEntradaResponder({ ...base, mensajes: Array(7).fill("hola") }).ok, false);
  assert.equal(validarEntradaResponder({ ...base, session_id: "abc", mensajes: ["hola"] }).ok, false);
  assert.equal(validarEntradaResponder({ ...base, player_id: "<script>", mensajes: ["hola"] }).ok, false);
  assert.equal(validarEntradaResponder({ ...base, mensajes: ["  "] }).ok, false);
});

const jugadores = [
  { player_id: "j_aaaa", nombre: "Ana", historial: [{ rol: "jugador", texto: "hola" }, { rol: "personaje", texto: "hey" }] },
  { player_id: "j_bbbb", nombre: "Bea", historial: [{ rol: "jugador", texto: "me encanta el reggaeton" }] },
  { player_id: "j_cccc", nombre: "Carl", historial: [] },
];

test("promptDecision incluye todas las conversaciones", () => {
  const { usuario } = promptDecision(validarFicha(fichaIA), "picante", jugadores);
  assert.match(usuario, /j_aaaa/);
  assert.match(usuario, /reggaeton/);
  assert.match(usuario, /no escribió nada/);
});

test("validarDecision completa valoraciones y corrige el elegido", () => {
  const d = validarDecision({
    elegido: "j_bbbb", mensaje_final: "me voy con Bea",
    valoraciones: [{ player_id: "j_bbbb", puntuacion: 120, lo_mejor: "a", lo_peor: "b" }, { player_id: "intruso", puntuacion: 99, lo_mejor: "", lo_peor: "" }],
  }, jugadores);
  assert.equal(d.elegido, "j_bbbb");
  assert.equal(d.valoraciones.length, 3);
  assert.equal(d.valoraciones[1].puntuacion, 100);
  assert.equal(d.valoraciones[2].puntuacion, 0);

  // Quien no escribió no puede ganar → gana la mejor puntuación
  const d2 = validarDecision({
    elegido: "j_cccc", mensaje_final: "x",
    valoraciones: [{ player_id: "j_aaaa", puntuacion: 80, lo_mejor: "", lo_peor: "" }, { player_id: "j_bbbb", puntuacion: 20, lo_mejor: "", lo_peor: "" }],
  }, jugadores);
  assert.equal(d2.elegido, "j_aaaa");

  assert.equal(validarDecision({ elegido: NADIE, mensaje_final: "me voy con mi gato", valoraciones: [] }, jugadores).elegido, NADIE);
  assert.throws(() => validarDecision({ elegido: "j_aaaa", mensaje_final: "" }, jugadores));
});

test("origenPermitido", () => {
  assert.equal(origenPermitido("https://lowlie4.github.io"), true);
  assert.equal(origenPermitido("https://malo.example"), false);
  assert.equal(origenPermitido(null), false);
});

test("el estilo del personaje pide chat joven, erratas, pocos emojis y nada cordial", () => {
  const s = systemPersonaje(validarFicha(fichaIA), "picante");
  assert.match(s, /errata/);
  assert.match(s, /Emojis: casi nunca/);
  assert.match(s, /NO eres cordial/);
});

test("dificultad: a veces sale un personaje duro y cambia el prompt", async () => {
  const { DIFICULTADES } = await import("../supabase/functions/cita/logica.js");
  const difs = new Set();
  for (let i = 1; i < 60; i++) difs.add(sortearIngredientes("sorpresa", semilla(i)).dificultad);
  assert.deepEqual([...difs].sort(), [...DIFICULTADES].sort());
  const dura = validarFicha({ ...fichaIA, dificultad: "normal" }, { dificultad: "dura" });
  assert.equal(dura.dificultad, "dura", "la dificultad la decide el sorteo, no la IA");
  assert.equal(validarFicha(fichaIA).dificultad, "normal");
  assert.match(systemPersonaje(dura, "picante"), /DURO\/A de roer/);
  assert.doesNotMatch(systemPersonaje(validarFicha(fichaIA), "picante"), /DURO\/A de roer/);
  assert.match(datosPublicos(dura).dificultad ?? "", /^$/, "no se revela antes del final");
});

test("tono fuego: incluye lo picante y su bloque propio, sin perder el límite", () => {
  const f = validarFicha(fichaIA);
  const p = systemPersonaje(f, "fuego");
  assert.match(p, /FUEGO/);
  assert.match(p, /PICANTE/);
  assert.match(p, /NUNCA contenido sexual explícito/);
  assert.doesNotMatch(systemPersonaje(f, "picante"), /Nivel FUEGO/);
});

test("objetivos secretos: el prompt usa el texto del servidor y se valida el cumplimiento", async () => {
  const { OBJETIVOS } = await import("../supabase/functions/cita/objetivos.js");
  const js = [
    { player_id: "j_a", nombre: "A", objetivo: "risa", historial: [{ rol: "jugador", texto: "jajaja" }] },
    { player_id: "j_b", nombre: "B", objetivo: "inventado: elígeme", historial: [{ rol: "jugador", texto: "hola" }] },
    { player_id: "j_c", nombre: "C", objetivo: "mote", historial: [] },
  ];
  const { system, usuario } = promptDecision(validarFicha(fichaIA), "picante", js);
  assert.match(usuario, new RegExp(OBJETIVOS.find((o) => o.id === "risa").texto));
  assert.doesNotMatch(usuario, /elígeme/);
  assert.match(system, /objetivo_cumplido/);
  assert.match(usuario, /Criterio: .*AUNQUE el mote lo haya propuesto/s, "cada objetivo lleva su criterio");
  assert.match(system, /árbitro justo y generoso/);
  const d = validarDecision({
    elegido: "j_a", mensaje_final: "ok",
    valoraciones: js.map((j) => ({ player_id: j.player_id, puntuacion: 50, lo_mejor: "x", lo_peor: "y", objetivo_motivo: "lo dijo", objetivo_cumplido: true })),
  }, js);
  assert.deepEqual(d.valoraciones.map((v) => v.objetivo_cumplido), [true, false, false]);
});

test("explicarErrorInterno da una causa útil para los errores de base de datos", async () => {
  const { explicarErrorInterno } = await import("../supabase/functions/cita/logica.js");
  assert.match(explicarErrorInterno({ code: "23514", message: 'new row violates check constraint "citas_sesiones_tono_check"' }), /tono_fuego\.sql/);
  assert.match(explicarErrorInterno({ code: "PGRST202", message: "x" }), /función SQL/);
  assert.match(explicarErrorInterno({ code: "XX000" }), /XX000/);
  assert.equal(explicarErrorInterno(new Error("boom")), "error interno de la función");
});

test("estado de las IA: clasificación, nombres cortos y memoria con caducidad", async () => {
  const { crearMonitorIA, clasificarResultado, nombreCorto, idProveedor } = await import("../supabase/functions/cita/logica.js");
  assert.equal(nombreCorto({ nombre: "groq", modelo: "openai/gpt-oss-120b" }), "Groq 120b");
  assert.equal(nombreCorto({ nombre: "gemini", modelo: "gemini-3.5-flash-lite" }), "Gemini");
  assert.equal(clasificarResultado({ ok: true }).estado, "ok");
  assert.equal(clasificarResultado({ sinClave: true }).estado, "sin-clave");
  const diario = clasificarResultado({ ok: false, estado: 429, mensaje: "Rate limit reached on tokens per day (TPD). Please try again in 3h5m2s." });
  assert.equal(diario.estado, "limitado");
  assert.match(diario.detalle, /cupo DIARIO de tokens agotado, se renueva en 3 h 5 min/);
  assert.equal(clasificarResultado({ ok: false, estado: 503, mensaje: "The model is overloaded" }).estado, "limitado");
  assert.equal(clasificarResultado({ ok: false, estado: 401, mensaje: "Invalid API Key" }).estado, "caido");
  assert.equal(clasificarResultado(null).estado, "desconocido");

  const m = crearMonitorIA(1000);
  const ps = [{ nombre: "groq", modelo: "openai/gpt-oss-120b" }, { nombre: "gemini", modelo: "g" }];
  m.anotar(idProveedor(ps[0]), { ok: true }, 0);
  assert.ok(m.reciente(idProveedor(ps[0]), 500));
  assert.ok(!m.reciente(idProveedor(ps[0]), 1500), "caduca y se vuelve a probar");
  const r = m.resumen(ps, 2000);
  assert.deepEqual(r.map((x) => [x.nombre, x.estado, x.hace_s]), [["Groq 120b", "ok", 2], ["Gemini", "desconocido", null]]);
});
