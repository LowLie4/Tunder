import { test } from "node:test";
import assert from "node:assert/strict";
import { crearClienteApi, MENSAJE_SIN_CONEXION } from "../js/api.js";
import { validarMensaje, esperaParaEnviar, generarCodigoSala, normalizarCodigoSala, crearCola, generarIdJugador } from "../js/game.js";

const resp = (estado, cuerpo) => ({ ok: estado < 400, status: estado, json: async () => cuerpo });
const esperar = async () => {};

test("api reintenta en 5xx y acaba devolviendo la respuesta", async () => {
  let n = 0;
  const api = crearClienteApi({ url: "u", esperar, fetchFn: async () => (++n < 3 ? resp(503, {}) : resp(200, { texto: "hola" })) });
  assert.equal((await api.responder({ session_id: "s", player_id: "p", nombre: "n", mensajes: ["x"] })).texto, "hola");
  assert.equal(n, 3);
});

test("api.responder nunca lanza: devuelve un mensaje amable", async () => {
  const api = crearClienteApi({ url: "u", esperar, fetchFn: async () => { throw new TypeError("sin red"); } });
  const r = await api.responder({ session_id: "s", player_id: "p", nombre: "n", mensajes: ["x"] });
  assert.equal(r.texto, MENSAJE_SIN_CONEXION);
});

test("api no reintenta errores 4xx", async () => {
  let n = 0;
  const api = crearClienteApi({ url: "u", esperar, fetchFn: async () => { n++; return resp(400, { mensaje: "mal" }); } });
  await assert.rejects(api.crearPersonaje({ genero: "chica", tono: "picante" }), /mal/);
  assert.equal(n, 1);
});

test("validarMensaje y cadencia", () => {
  assert.equal(validarMensaje("  hola ").texto, "hola");
  assert.equal(validarMensaje("").ok, false);
  assert.equal(validarMensaje("x".repeat(301)).ok, false);
  assert.equal(esperaParaEnviar(0, 5000), 0);
  assert.equal(esperaParaEnviar(1000, 2000), 1000);
  assert.equal(esperaParaEnviar(1000, 4000), 0);
});

test("códigos de sala sin I, O, 0 ni 1", () => {
  for (let i = 0; i < 500; i++) {
    const c = generarCodigoSala();
    assert.match(c, /^[A-Z]{5}$/);
    assert.doesNotMatch(c, /[IO01]/);
  }
  assert.equal(normalizarCodigoSala(" abcde "), "ABCDE");
  assert.equal(normalizarCodigoSala("ABCDI"), null);
  assert.equal(normalizarCodigoSala("ABC"), null);
  assert.match(generarIdJugador(), /^j_[a-z0-9]{12}$/);
});

test("la cola acumula mensajes mientras el personaje escribe", () => {
  const c = crearCola();
  c.añadir("a");
  assert.deepEqual(c.tomarLote(), ["a"]);
  c.añadir("b"); c.añadir("c");
  assert.equal(c.tomarLote(), null); // ocupado
  c.terminar();
  assert.deepEqual(c.tomarLote(), ["b", "c"]);
});

test("reloj y minutos", async () => {
  const { formatearReloj, normalizarMinutos } = await import("../js/game.js");
  assert.equal(formatearReloj(300000), "5:00");
  assert.equal(formatearReloj(61001), "1:02");
  assert.equal(formatearReloj(-5), "0:00");
  assert.equal(normalizarMinutos(1), 3);
  assert.equal(normalizarMinutos(20), 10);
  assert.equal(normalizarMinutos("x"), 5);
});

test("foto de perfil estable por sesión y género", async () => {
  const { rutaFoto, inicial } = await import("../js/game.js");
  assert.equal(rutaFoto("chica", "abc"), rutaFoto("chica", "abc"));
  assert.match(rutaFoto("chico", "x"), /^assets\/fotos\/chico-[1-5]\.webp$/);
  assert.match(rutaFoto("otro", "x"), /^assets\/fotos\/chica-[1-5]\.webp$/);
  const usadas = new Set(Array.from({ length: 200 }, (_, i) => rutaFoto("chica", "sesion-" + i)));
  assert.equal(usadas.size, 5);
  assert.equal(inicial(" nerea"), "N");
  assert.equal(inicial(""), "?");
});

test("los fallos llevan una explicación corta para enseñarla en pequeño", async () => {
  const sinRed = crearClienteApi({ url: "u", esperar, fetchFn: async () => { throw new TypeError("sin red"); } });
  const r = await sinRed.responder({ session_id: "s", player_id: "p", nombre: "n", mensajes: ["x"] });
  assert.match(r.aviso, /sin conexión con el servidor/);
  const caido = crearClienteApi({ url: "u", esperar, fetchFn: async () => resp(500, { mensaje: "Algo ha fallado. Inténtalo de nuevo." }) });
  assert.match((await caido.responder({ session_id: "s", player_id: "p", nombre: "n", mensajes: ["x"] })).aviso, /servidor del juego \(500: Algo ha fallado/);
  // Si la IA falla al crear el personaje, no se reintenta y llega la explicación del servidor
  let n = 0;
  const ia = crearClienteApi({ url: "u", esperar, fetchFn: async () => { n++; return resp(502, { error: "ia", mensaje: "No se ha podido crear", aviso: "la IA está fallando: Groq: x" }); } });
  await assert.rejects(ia.crearPersonaje({ genero: "chica", tono: "picante" }), (e) => e.aviso === "la IA está fallando: Groq: x");
  assert.equal(n, 1);
});
