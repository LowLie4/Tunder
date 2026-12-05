// Primera Cita — versión de un jugador (fase 1): inicio, chat con reloj y revelación.
// El multijugador llega en la fase 2.
import { URL_FUNCION } from "./config.js";
import { crearClienteApi } from "./api.js";
import {
  CARAS, crearCola, esperaParaEnviar, formatearReloj, generarIdJugador, LONGITUD_MENSAJE,
  normalizarMinutos, validarMensaje,
} from "./game.js";
import { VERSION } from "./version.js";

const $ = (id) => document.getElementById(id);
const api = crearClienteApi({ url: URL_FUNCION });

// Identidad del jugador (sin inicio de sesión)
const playerId = localStorage.getItem("pc_player_id") || generarIdJugador();
localStorage.setItem("pc_player_id", playerId);
$("nombre").value = localStorage.getItem("pc_nombre") || "";
$("version").textContent = `v${VERSION}`;

const opciones = { genero: "sorpresa", tono: "picante", minutos: "5" };
let sesion = null;     // { session_id, personaje }
let finChat = 0;       // marca de tiempo del final
let reloj = null;
let ultimoEnvio = 0;
let terminado = false;
let cola = crearCola();

// --- Pantallas -------------------------------------------------------------
function mostrar(id) {
  document.querySelectorAll(".pantalla").forEach((p) => p.classList.toggle("activa", p.id === id));
}

// --- Inicio ----------------------------------------------------------------
document.querySelectorAll(".opciones").forEach((grupo) => {
  grupo.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    grupo.querySelectorAll("button").forEach((x) => x.classList.toggle("sel", x === b));
    opciones[grupo.dataset.grupo] = b.dataset.valor;
  });
});

$("empezar").onclick = async () => {
  const nombre = $("nombre").value.trim();
  if (!nombre) { $("error-inicio").textContent = "Pon tu nombre primero"; return; }
  localStorage.setItem("pc_nombre", nombre);
  $("error-inicio").textContent = "";
  $("empezar").disabled = true;
  $("empezar").textContent = "Buscando a alguien…";
  try {
    sesion = await api.crearPersonaje({ genero: opciones.genero, tono: opciones.tono });
    empezarChat();
  } catch (e) {
    $("error-inicio").textContent = e.message || "No se ha podido crear la cita. Prueba otra vez.";
  } finally {
    $("empezar").disabled = false;
    $("empezar").textContent = "Empezar la cita";
  }
};

// --- Chat ------------------------------------------------------------------
function burbuja(texto, clase) {
  const p = document.createElement("div");
  p.className = "m " + clase;
  p.textContent = texto;
  $("mensajes").appendChild(p);
  $("mensajes").scrollTop = $("mensajes").scrollHeight;
  return p;
}

function ponerCara(emocion) {
  const cara = $("cara");
  cara.textContent = CARAS[emocion] ?? CARAS.neutral;
  cara.classList.add("cambia");
  setTimeout(() => cara.classList.remove("cambia"), 300);
}

function empezarChat() {
  const p = sesion.personaje;
  terminado = false;
  cola = crearCola();
  $("mensajes").innerHTML = "";
  $("p-nombre").textContent = `${p.nombre}, ${p.edad}`;
  $("p-datos").textContent = `${p.profesion} · ${p.ciudad}`;
  ponerCara("neutral");
  mostrar("p-chat");
  burbuja(`Has hecho match con ${p.nombre}. Tienes ${opciones.minutos} minutos.`, "info");
  burbuja(p.frase_presentacion, "el");

  finChat = Date.now() + normalizarMinutos(opciones.minutos) * 60_000;
  clearInterval(reloj);
  reloj = setInterval(tic, 250);
  tic();
  $("texto").disabled = false;
  $("texto").focus();
}

function tic() {
  const queda = finChat - Date.now();
  $("reloj").textContent = formatearReloj(queda);
  $("reloj").classList.toggle("aviso", queda <= 60_000);
  if (queda <= 60_000 && !$("reloj").dataset.avisado) {
    $("reloj").dataset.avisado = "1";
    burbuja("¡Último minuto!", "info");
  }
  if (queda <= 0) terminar();
}

async function procesarCola() {
  if (terminado) return;
  const lote = cola.tomarLote();
  if (!lote) return;
  const escribiendo = burbuja("", "el escribiendo");
  escribiendo.innerHTML = "<span></span><span></span><span></span>";
  escribiendo.style.display = "none";
  // Pequeño retraso antes de que aparezca "escribiendo…", como en una app real
  const mostrarTimer = setTimeout(() => { escribiendo.style.display = ""; $("mensajes").scrollTop = 1e9; }, 700);

  const r = await api.responder({
    session_id: sesion.session_id, player_id: playerId, nombre: localStorage.getItem("pc_nombre"), mensajes: lote,
  });
  await new Promise((ok) => setTimeout(ok, r.pausa_ms ?? 1000));
  clearTimeout(mostrarTimer);
  escribiendo.remove();
  if (!terminado) {
    burbuja(r.texto, "el");
    ponerCara(r.emocion);
  }
  cola.terminar();
  if (r.fin) return terminar();
  procesarCola();
}

function enviar() {
  if (terminado) return;
  const v = validarMensaje($("texto").value);
  if (!v.ok) return;
  const espera = esperaParaEnviar(ultimoEnvio, Date.now());
  if (espera) {
    $("contador").textContent = `Espera ${Math.ceil(espera / 1000)} s…`;
    return;
  }
  ultimoEnvio = Date.now();
  $("texto").value = "";
  actualizarContador();
  burbuja(v.texto, "yo");
  cola.añadir(v.texto);
  procesarCola();
}

function actualizarContador() {
  $("contador").textContent = `${$("texto").value.length}/${LONGITUD_MENSAJE}`;
}

$("enviar").onclick = enviar;
$("texto").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); enviar(); } });
$("texto").addEventListener("input", actualizarContador);
$("terminar").onclick = () => { if (confirm("¿Terminar ya la cita?")) terminar(); };

// --- Final -----------------------------------------------------------------
async function terminar() {
  if (terminado) return;
  terminado = true;
  clearInterval(reloj);
  delete $("reloj").dataset.avisado;
  $("texto").disabled = true;
  $("pensando-texto").textContent = `${sesion.personaje.nombre} está pensando…`;
  mostrar("p-pensando");

  let d;
  try {
    d = await api.decidir({ session_id: sesion.session_id, jugadores: [{ player_id: playerId, nombre: localStorage.getItem("pc_nombre") }] });
  } catch (e) {
    $("pensando-texto").textContent = "No se ha podido saber la respuesta. Inténtalo con otra cita.";
    setTimeout(() => mostrar("p-inicio"), 3000);
    return;
  }
  mostrarFinal(d);
}

function mostrarFinal(d) {
  const yo = d.valoraciones.find((v) => v.player_id === playerId) ?? {};
  $("veredicto").textContent = d.elegido === playerId ? "¡Tienes una cita! 💘"
    : d.elegido === "nadie" ? "No se va con nadie 🫠" : "Te ha dado calabazas 💔";
  $("mensaje-final").textContent = d.mensaje_final;
  $("puntuacion").textContent = `${yo.puntuacion ?? 0}/100`;
  $("lo-mejor").textContent = yo.lo_mejor ?? "—";
  $("lo-peor").textContent = yo.lo_peor ?? "—";

  const f = d.ficha ?? {};
  const filas = [
    ["Nombre", `${f.nombre}, ${f.edad}`], ["Profesión", `${f.profesion} en ${f.ciudad}`],
    ["Aficiones", f.aficiones], ["Le gusta", f.gustos], ["Odia", f.odia], ["Humor", f.humor],
    ["Valores", f.valores], ["Líneas rojas", f.lineas_rojas], ["Secreto", f.secreto],
    ["Busca", f.busca], ["Cita ideal", f.cita_ideal],
  ];
  const dl = $("ficha");
  dl.innerHTML = "";
  for (const [k, v] of filas) {
    const dt = document.createElement("dt"); dt.textContent = k;
    const dd = document.createElement("dd"); dd.textContent = Array.isArray(v) ? v.join(", ") : (v ?? "—");
    dl.append(dt, dd);
  }
  mostrar("p-final");
}

$("otra").onclick = () => mostrar("p-inicio");
