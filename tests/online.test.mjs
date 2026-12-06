import { test } from "node:test";
import assert from "node:assert/strict";
import {
  crearSala, unirJugador, desconectarJugador, cambiarConfig, puedeEmpezar, iniciarPresentacion,
  ponerPersonaje, iniciarChat, terminarChat, ponerResultado, revancha, paraEnviar, recibirEstado,
  fallarPresentacion, ranking, jugadoresParaDecidir, MAX_JUGADORES,
} from "../js/online.js";

const anfi = { player_id: "j_host", nombre: "Ana", avatar: "🦊" };
const sala = () => crearSala({ codigo: "ABCDE", anfitrion: anfi, config: { minutos: 5 } });
const sesion = { session_id: "s1", personaje: { nombre: "Nerea" } };

test("unirse, reconectar y nombres únicos", () => {
  let e = sala();
  e = unirJugador(e, { player_id: "j_b", nombre: "ana", avatar: "🐼" }).estado;
  assert.equal(e.jugadores.length, 2);
  assert.equal(e.jugadores[1].nombre, "ana (2)");
  e = desconectarJugador(e, "j_b");
  assert.equal(e.jugadores[1].conectado, false);
  e = unirJugador(e, { player_id: "j_b", nombre: "Bea" }).estado;
  assert.equal(e.jugadores.length, 2, "reconectar no duplica");
  assert.equal(e.jugadores[1].conectado, true);
  assert.equal(e.jugadores[1].nombre, "Bea");
});

test("sala llena y partida en curso", () => {
  let e = sala();
  for (let i = 1; i < MAX_JUGADORES; i++) e = unirJugador(e, { player_id: "j_" + i, nombre: "J" + i }).estado;
  assert.match(unirJugador(e, { player_id: "j_x", nombre: "X" }).error, /llena/);

  let f = unirJugador(sala(), { player_id: "j_b", nombre: "Bea" }).estado;
  f = iniciarPresentacion(f);
  assert.match(unirJugador(f, { player_id: "j_c", nombre: "Carl" }).error, /empezado/);
  // Pero quien ya estaba puede volver
  f = desconectarJugador(f, "j_b");
  assert.equal(unirJugador(f, { player_id: "j_b", nombre: "otro" }).error, undefined);
  assert.equal(unirJugador(f, { player_id: "j_b", nombre: "otro" }).estado.jugadores[1].nombre, "Bea");
});

test("mínimo de 2 jugadores salvo en solitario", () => {
  assert.equal(puedeEmpezar(sala()).ok, false);
  assert.equal(puedeEmpezar(crearSala({ codigo: "SOLOO", anfitrion: anfi, solo: true })).ok, true);
  const e = unirJugador(sala(), { player_id: "j_b", nombre: "Bea" }).estado;
  assert.equal(puedeEmpezar(e).ok, true);
  assert.equal(puedeEmpezar(desconectarJugador(e, "j_b")).ok, false);
});

test("config solo cambia en la sala y se normaliza", () => {
  let e = cambiarConfig(sala(), { minutos: 30, tono: "suave", genero: "x" });
  assert.deepEqual(e.config, { genero: "sorpresa", tono: "suave", minutos: 10 });
  e = iniciarPresentacion(unirJugador(e, { player_id: "j_b", nombre: "B" }).estado);
  assert.equal(cambiarConfig(e, { minutos: 3 }).config.minutos, 10);
});

test("ciclo completo de fases y revancha", () => {
  let e = unirJugador(sala(), { player_id: "j_b", nombre: "Bea" }).estado;
  e = iniciarPresentacion(e);
  assert.equal(e.fase, "presentacion");
  assert.equal(iniciarChat(e, 0).fase, "presentacion", "sin personaje no hay chat");
  e = iniciarChat(ponerPersonaje(e, sesion), 1000);
  assert.equal(e.fase, "chat");
  assert.equal(e.finChat, 1000 + 5 * 60_000);
  assert.equal(ponerResultado(e, {}).fase, "chat", "no se salta fases");
  e = terminarChat(e);
  e = ponerResultado(e, { elegido: "j_b", mensaje_final: "x", valoraciones: [{ player_id: "j_host", puntuacion: 10 }, { player_id: "j_b", puntuacion: 90 }] });
  assert.equal(e.fase, "revelacion");
  assert.deepEqual(ranking(e).map((r) => [r.nombre, r.elegido]), [["Bea", true], ["Ana", false]]);
  assert.deepEqual(jugadoresParaDecidir(e).map((j) => j.player_id), ["j_host", "j_b"]);
  const v = e.version;
  e = revancha(e);
  assert.equal(e.fase, "sala");
  assert.equal(e.ronda, 2);
  assert.equal(e.sesion, null);
  assert.ok(e.version > v);
});

test("si falla la creación del personaje se vuelve a la sala con aviso", () => {
  let e = iniciarPresentacion(unirJugador(sala(), { player_id: "j_b", nombre: "Bea" }).estado);
  e = fallarPresentacion(e, "no hay cupo");
  assert.equal(e.fase, "sala");
  assert.equal(e.aviso, "no hay cupo");
});

test("envío con tiempo restante y recepción que ignora estados viejos", () => {
  let e = iniciarChat(ponerPersonaje(iniciarPresentacion(unirJugador(sala(), { player_id: "j_b", nombre: "Bea" }).estado), sesion), 0);
  const enviado = paraEnviar(e, 60_000); // en el anfitrión quedan 4 min
  assert.equal(enviado.finChat, undefined);
  assert.equal(enviado.restanteMs, 4 * 60_000);
  // El invitado tiene otro reloj
  const local = recibirEstado(null, enviado, 5_000_000);
  assert.equal(local.finChat, 5_000_000 + 4 * 60_000);
  // Un estado más viejo no lo pisa
  const viejo = { ...enviado, version: enviado.version - 1, fase: "presentacion" };
  assert.equal(recibirEstado(local, viejo, 0), local);
  // Basura no rompe nada
  assert.equal(recibirEstado(local, { fase: "nada" }, 0), local);
  // Una ronda nueva siempre gana aunque la versión sea menor
  const nueva = { ...enviado, ronda: 2, version: 1, fase: "sala", restanteMs: null };
  assert.equal(recibirEstado(local, nueva, 0).fase, "sala");
});

test("TURN público y detección de fallos de conexión", async () => {
  const { TURN_PUBLICO, esFalloConexion } = await import("../js/online.js");
  assert.ok(TURN_PUBLICO[0].urls.every((u) => /^turns?:/.test(u)));
  assert.equal(esFalloConexion({ error: { message: "connection failed after exchanging SDP" } }), true);
  assert.equal(esFalloConexion(new Error("ICE failed")), true);
  assert.equal(esFalloConexion("otra cosa"), false);
  assert.equal(esFalloConexion(null), false);
});

test("pausa: cualquiera pausa, el reloj se congela y se reanuda donde estaba", async () => {
  const { pausar, reanudar, tiempoRestante } = await import("../js/online.js");
  let e = iniciarChat(ponerPersonaje(iniciarPresentacion(unirJugador(sala(), { player_id: "j_b", nombre: "Bea" }).estado), sesion), 0);
  assert.equal(pausar(e, "intruso", 1000), e, "solo jugadores de la sala");
  e = pausar(e, "j_b", 60_000);                     // quedan 4 min
  assert.deepEqual(e.pausa, { por: "Bea", restanteMs: 240_000 });
  assert.equal(tiempoRestante(e, 999_999), 240_000, "congelado");
  assert.equal(pausar(e, "j_host", 70_000), e, "no se pausa dos veces");
  // El invitado recibe el tiempo congelado
  const enviado = paraEnviar(e, 500_000);
  assert.equal(enviado.restanteMs, 240_000);
  assert.equal(recibirEstado(null, enviado, 0).pausa.por, "Bea");
  // Reanudar diez minutos después: siguen quedando 4 min
  e = reanudar(e, 660_000);
  assert.equal(e.pausa, null);
  assert.equal(e.finChat, 660_000 + 240_000);
  assert.equal(reanudar(e, 0), e);
  // Terminar en pausa limpia la pausa
  e = terminarChat(pausar(e, "j_host", 700_000));
  assert.equal(e.pausa, null);
  assert.equal(pausar(e, "j_host", 0), e, "fuera del chat no hay pausa");
});

test("el anfitrión echa a un jugador en la sala y no puede volver", async () => {
  const { echarJugador, estaExpulsado } = await import("../js/online.js");
  let e = crearSala({ codigo: "ABCDE", anfitrion: { player_id: "j_host", nombre: "Host", avatar: "🦊" } });
  e = unirJugador(e, { player_id: "j_bea", nombre: "Bea", avatar: "🐼" }).estado;
  e = unirJugador(e, { player_id: "j_cris", nombre: "Cris", avatar: "🐸" }).estado;
  const v = e.version;
  e = echarJugador(e, "j_bea");
  assert.deepEqual(e.jugadores.map((j) => j.player_id), ["j_host", "j_cris"]);
  assert.ok(e.version > v);
  assert.ok(estaExpulsado(e, "j_bea"));
  assert.match(unirJugador(e, { player_id: "j_bea", nombre: "Bea" }).error, /echado/);
  assert.equal(echarJugador(e, "j_host"), e, "el anfitrión no se echa a sí mismo");
  assert.equal(echarJugador(e, "j_nadie"), e);
  // Libera hueco: con 6 echado uno, entra otro
  for (const n of ["d", "f", "g", "h"]) e = unirJugador(e, { player_id: "j_" + n, nombre: n }).estado;
  assert.equal(e.jugadores.length, 6);
  e = echarJugador(e, "j_d");
  assert.ok(!unirJugador(e, { player_id: "j_nuevo", nombre: "Nuevo" }).error);
  // Fuera de la sala no se puede echar
  e = iniciarPresentacion(e);
  assert.equal(echarJugador(e, "j_cris"), e);
  // Los expulsados viajan en el estado que reciben los invitados
  assert.ok(estaExpulsado(recibirEstado(null, paraEnviar(e, 0), 0), "j_bea"));
});

test("objetivos secretos distintos al empezar el chat y se limpian en la revancha", async () => {
  const { miObjetivo } = await import("../js/online.js");
  let e = sala();
  e = unirJugador(e, { player_id: "j_bea", nombre: "Bea" }).estado;
  e = unirJugador(e, { player_id: "j_cris", nombre: "Cris" }).estado;
  e = iniciarChat(ponerPersonaje(iniciarPresentacion(e), sesion), 0);
  const ids = Object.values(e.objetivos);
  assert.equal(ids.length, 3);
  assert.equal(new Set(ids).size, 3, "no se repiten");
  assert.ok(miObjetivo(e, "j_bea"));
  assert.deepEqual(jugadoresParaDecidir(e).map((j) => j.objetivo), ids);
  e = revancha(ponerResultado(terminarChat(e), { elegido: "nadie", mensaje_final: "x", valoraciones: [] }));
  assert.deepEqual(e.objetivos, {});
});

test("marcador acumulado entre rondas con bonus por cita y por objetivo", async () => {
  const { marcadorSala, BONUS } = await import("../js/online.js");
  let e = unirJugador(sala(), { player_id: "j_bea", nombre: "Bea" }).estado;
  const ronda = (est, resultado) => ponerResultado(terminarChat(iniciarChat(ponerPersonaje(iniciarPresentacion(est), sesion), 0)), resultado);
  e = ronda(e, { elegido: "j_bea", mensaje_final: "x", valoraciones: [
    { player_id: "j_host", puntuacion: 40, objetivo_cumplido: true },
    { player_id: "j_bea", puntuacion: 70, objetivo_cumplido: false },
  ] });
  assert.deepEqual(e.marcador.j_bea, { puntos: 70 + BONUS.ELEGIDO, citas: 1 });
  assert.deepEqual(e.marcador.j_host, { puntos: 40 + BONUS.OBJETIVO, citas: 0 });
  const r = ranking(e).find((v) => v.player_id === "j_host");
  assert.equal(r.puntos_ronda, 40 + BONUS.OBJETIVO);
  e = ronda(revancha(e), { elegido: "nadie", mensaje_final: "x", valoraciones: [{ player_id: "j_host", puntuacion: 90, objetivo_cumplido: false }] });
  assert.deepEqual(e.marcador.j_host, { puntos: 160, citas: 0 });
  assert.deepEqual(marcadorSala(e).map((j) => j.player_id), ["j_host", "j_bea"]);
  // El marcador viaja a los invitados
  assert.deepEqual(recibirEstado(null, paraEnviar(e, 0), 0).marcador, e.marcador);
});

test("config acepta el tono fuego", () => {
  assert.equal(cambiarConfig(sala(), { tono: "fuego" }).config.tono, "fuego");
});
