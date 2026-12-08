// Tunder — estados, interfaz y unión de todo.
// Roles: "solo" (sin red), "anfitrion" (manda: reloj, fases, IA) e "invitado" (envía sus
// mensajes al personaje y dibuja el estado que recibe del anfitrión).
import { URL_FUNCION } from "./config.js";
import { crearClienteApi, explicarFalloRed } from "./api.js";
import {
  CARAS, crearCola, esperaParaEnviar, formatearReloj, generarCodigoSala, generarIdJugador,
  inicial, LONGITUD_MENSAJE, normalizarCodigoSala, rutaFoto, validarMensaje,
} from "./game.js";
import {
  AVATARES, cambiarConfig, conectados, crearSala, desconectarJugador, DURACION_PRESENTACION_MS, echarJugador, estaExpulsado,
  fallarPresentacion, iniciarChat, iniciarPresentacion, jugadoresParaDecidir, paraEnviar,
  pausar, ponerPersonaje, ponerResultado, puedeEmpezar, ranking, reanudar, recibirEstado, revancha,
  terminarChat, tiempoRestante, unirJugador, miObjetivo, marcadorSala, BONUS,
} from "./online.js";
import { alternarSilencio, estaSilenciado, sonar } from "./sonido.js";
import { VERSION } from "./version.js";

const $ = (id) => document.getElementById(id);
const api = crearClienteApi({ url: URL_FUNCION });

// ---------------------------------------------------------------------------
// Identidad. Nombre y avatar en localStorage; el id de jugador y la partida en
// sessionStorage (sobreviven a recargar la pestaña, y dos pestañas son dos jugadores).
// ---------------------------------------------------------------------------
const playerId = sessionStorage.getItem("pc_player_id") || generarIdJugador();
sessionStorage.setItem("pc_player_id", playerId);
let miAvatar = localStorage.getItem("pc_avatar") || AVATARES[Math.floor(Math.random() * AVATARES.length)];
$("nombre").value = localStorage.getItem("pc_nombre") || "";
$("version").textContent = `v${VERSION}`;

// --- Estado de las IA en la portada -----------------------------------------
const TEXTO_ESTADO_IA = { ok: "disponible", limitado: "con límite o saturada", caido: "no disponible", "sin-clave": "sin clave", desconocido: "sin comprobar" };

async function pintarEstadoIA() {
  const fila = $("ias-fila"), detalle = $("ias-detalle");
  let ias;
  try {
    ias = await api.estadoIA();
  } catch (e) {
    fila.innerHTML = '<span class="ia"><i class="punto caido"></i>servidor del juego</span>';
    detalle.textContent = `No se puede consultar el estado: ${explicarFalloRed(e)}`;
    return;
  }
  fila.innerHTML = "";
  detalle.innerHTML = "";
  for (const ia of ias) {
    const s = document.createElement("span");
    s.className = "ia";
    s.innerHTML = '<i class="punto"></i><span></span>';
    s.querySelector("i").classList.add(ia.estado);
    s.querySelector("span").textContent = ia.nombre;
    s.title = `${ia.nombre}: ${ia.detalle}`;
    fila.appendChild(s);
    const d = document.createElement("div");
    d.textContent = `${ia.nombre}: ${ia.estado === "ok" ? "disponible" : ia.detalle}` +
      (ia.hace_s != null ? ` · hace ${ia.hace_s < 60 ? `${ia.hace_s} s` : `${Math.round(ia.hace_s / 60)} min`}` : "");
    detalle.appendChild(d);
  }
  $("estado-ias").setAttribute("aria-label", "Estado de las IA: " + ias.map((i) => `${i.nombre} ${TEXTO_ESTADO_IA[i.estado] ?? i.estado}`).join(", "));
}
$("estado-ias").onclick = () => {
  const abierto = $("ias-detalle").hidden;
  $("ias-detalle").hidden = !abierto;
  $("estado-ias").setAttribute("aria-expanded", String(abierto));
};
pintarEstadoIA();
// Mientras se está en la portada, se refresca cada 2 minutos
setInterval(() => { if (document.querySelector("#p-inicio.activa") && !document.hidden) pintarEstadoIA(); }, 120_000);

// El nombre de ESTA pestaña va en sessionStorage; localStorage solo rellena el campo la próxima vez.
const yo = () => ({ player_id: playerId, nombre: sessionStorage.getItem("pc_nombre") || localStorage.getItem("pc_nombre") || "Anónimo", avatar: sessionStorage.getItem("pc_avatar") || miAvatar });

/** Pone la foto de perfil del personaje (o su inicial sobre degradado si no hay imagen). */
function ponerFoto(idImg, idReserva) {
  const s = estado?.sesion;
  const img = $(idImg);
  $(idReserva).textContent = inicial(s?.personaje?.nombre);
  if (!s) { img.classList.add("sin-foto"); return; }
  const ruta = rutaFoto(s.personaje.genero, s.session_id);
  if (img.dataset.ruta === ruta) return;
  img.dataset.ruta = ruta;
  img.classList.remove("sin-foto");
  img.onerror = () => img.classList.add("sin-foto");
  img.src = ruta;
}

// ---------------------------------------------------------------------------
// Estado de la partida
// ---------------------------------------------------------------------------
let rol = null;          // "solo" | "anfitrion" | "invitado"
let estado = null;       // estado de online.js (finChat en hora local)
let net = null;          // conexión Trystero
let peerAnfitrion = null;
const peers = new Map(); // peerId → player_id (solo anfitrión)
let temporizadorPresentacion = null;
let decidiendo = false;
let creando = false;
let esperaSala = null;

function guardar() {
  if (!estado) return sessionStorage.removeItem("pc_partida");
  sessionStorage.setItem("pc_partida", JSON.stringify({ rol, estado }));
}

/** Anfitrión/solo: aplica un nuevo estado, lo guarda y lo reparte. */
function aplicar(nuevo) {
  if (nuevo === estado) return;
  estado = nuevo;
  guardar();
  difundir();
  pintar();
}

function difundir(peerId) {
  if (rol === "anfitrion" && net && estado) net.enviar("estado", paraEnviar(estado, Date.now()), peerId);
}

// ---------------------------------------------------------------------------
// Inicio
// ---------------------------------------------------------------------------
function pintarAvatares() {
  const cont = $("avatares");
  cont.innerHTML = "";
  for (const a of AVATARES) {
    const b = document.createElement("button");
    b.textContent = a;
    b.className = a === miAvatar ? "sel" : "";
    b.onclick = () => { miAvatar = a; localStorage.setItem("pc_avatar", a); pintarAvatares(); };
    cont.appendChild(b);
  }
}
pintarAvatares();

function leerNombre() {
  const n = $("nombre").value.trim();
  if (!n) { $("error-inicio").textContent = "Pon tu nombre primero"; $("nombre").focus(); return null; }
  localStorage.setItem("pc_nombre", n);
  sessionStorage.setItem("pc_nombre", n);
  sessionStorage.setItem("pc_avatar", miAvatar);
  $("error-inicio").textContent = "";
  return n;
}

$("solo").onclick = () => {
  if (!leerNombre()) return;
  rol = "solo";
  aplicar(crearSala({ codigo: "SOLO", anfitrion: yo(), solo: true }));
};

$("crear-sala").onclick = () => {
  if (!leerNombre()) return;
  rol = "anfitrion";
  const codigo = generarCodigoSala();
  history.replaceState(null, "", `#${codigo}`);
  iniciarRedAnfitrion(codigo);
  aplicar(crearSala({ codigo, anfitrion: yo() }));
};

$("unirse").onclick = () => {
  if (!leerNombre()) return;
  const codigo = normalizarCodigoSala($("codigo").value);
  if (!codigo) { $("error-inicio").textContent = "El código son 5 letras"; return; }
  history.replaceState(null, "", `#${codigo}`);
  unirseComoInvitado(codigo);
};
$("codigo").addEventListener("keydown", (e) => { if (e.key === "Enter") $("unirse").click(); });

// ---------------------------------------------------------------------------
// Red: anfitrión
// ---------------------------------------------------------------------------
function iniciarRedAnfitrion(codigo) {
  net = conectar(codigo);
  if (!net) return;
  net.alEntrar((peer) => net.enviar("hola", yo(), peer));
  net.alFallarConexion(() => {
    $("aviso-sala").textContent = "Alguien ha encontrado la sala pero vuestras redes no le dejan conectar. Probad con wifi en lugar de datos (o al revés).";
  });
  net.on("hola", (datos, peer) => {
    if (!estado) return;
    const r = unirJugador(estado, datos);
    if (r.error) return net.enviar("rechazo", { motivo: r.error }, peer);
    peers.set(peer, datos.player_id);
    aplicar(r.estado);
    difundir(peer); // por si no hubo cambios, que reciba el estado igualmente
  });
  // Cualquier jugador puede pedir pausa o reanudar; el anfitrión lo aplica para todos
  net.on("pausa", (_, peer) => { const pid = peers.get(peer); if (pid && estado) aplicar(pausar(estado, pid, Date.now())); });
  net.on("reanudar", (_, peer) => { if (peers.has(peer) && estado) aplicar(reanudar(estado, Date.now())); });
  net.alSalir((peer) => {
    const pid = peers.get(peer);
    peers.delete(peer);
    if (pid && estado) aplicar(desconectarJugador(estado, pid));
  });
}

// ---------------------------------------------------------------------------
// Red: invitado
// ---------------------------------------------------------------------------
function unirseComoInvitado(codigo, estadoGuardado = null) {
  rol = "invitado";
  estado = estadoGuardado;
  net = conectar(codigo);
  if (!net) return;
  mostrar("p-sala");
  pintarSalaEsperando(codigo);
  net.alEntrar((peer) => net.enviar("hola", yo(), peer));
  net.on("estado", (datos, peer) => {
    clearInterval(esperaSala);
    peerAnfitrion = peer;
    avisoRed(null);
    const antes = estado;
    estado = recibirEstado(estado, datos, Date.now());
    if (estaExpulsado(estado, playerId)) {
      salir();
      $("error-inicio").textContent = "El anfitrión te ha echado de la sala.";
      return;
    }
    if (estado !== antes) { guardar(); pintar(); }
  });
  net.on("rechazo", ({ motivo } = {}) => {
    salir();
    $("error-inicio").textContent = motivo || "No has podido entrar en la sala";
  });
  net.alSalir((peer) => {
    if (peer === peerAnfitrion) avisoRed("El anfitrión se ha desconectado. Esperando a que vuelva…");
  });
  let falloConexion = false;
  net.alFallarConexion(() => { falloConexion = true; });
  const inicio = Date.now();
  clearInterval(esperaSala);
  esperaSala = setInterval(() => {
    if (estado && estado.codigo === codigo) { clearInterval(esperaSala); return; }
    const { conectados: rel, total } = net?.estadoRelés() ?? { conectados: 0, total: 0 };
    const seg = Math.round((Date.now() - inicio) / 1000);
    $("lista-jugadores").innerHTML = "";
    const li = document.createElement("li");
    li.textContent = falloConexion ? "La sala existe, intentando conectar por otra ruta…"
      : rel === 0 ? `Conectando con los servidores de emparejamiento… (${seg} s)`
        : `Buscando la sala ${codigo}… (${seg} s, ${rel}/${total} servidores)`;
    $("lista-jugadores").appendChild(li);
    if (seg >= 45) {
      clearInterval(esperaSala);
      salir();
      $("error-inicio").textContent = falloConexion
        ? `La sala ${codigo} existe, pero vuestros dispositivos no han podido conectarse (pasa con algunas redes móviles y routers). Probad con wifi en lugar de datos, o al revés.`
        : rel === 0
          ? "No se puede conectar con los servidores de emparejamiento. Revisa tu conexión a internet."
          : `No encuentro la sala ${codigo}. Revisa el código y que el anfitrión tenga la sala abierta en pantalla.`;
    }
  }, 1000);
}

function conectar(codigo) {
  // Importación dinámica: el modo solitario no necesita cargar Trystero.
  const cola = [];
  let real = null;
  const proxy = {
    enviar: (...a) => (real ? real.enviar(...a) : cola.push(["enviar", a])),
    on: (...a) => (real ? real.on(...a) : cola.push(["on", a])),
    alEntrar: (...a) => (real ? real.alEntrar(...a) : cola.push(["alEntrar", a])),
    alSalir: (...a) => (real ? real.alSalir(...a) : cola.push(["alSalir", a])),
    alFallarConexion: (...a) => (real ? real.alFallarConexion(...a) : cola.push(["alFallarConexion", a])),
    estadoRelés: () => real?.estadoRelés() ?? { conectados: 0, total: 0 },
    salir: () => { cerrado = true; real?.salir(); },
  };
  let cerrado = false;
  import("./net.js").then(({ conectarSala }) => conectarSala(codigo)).then((r) => {
    if (cerrado) return r.salir();
    real = r;
    for (const [m, a] of cola) real[m](...a);
  }).catch((e) => {
    console.error(e);
    $("error-inicio").textContent = "No se ha podido conectar. Revisa tu conexión.";
    salir();
  });
  return proxy;
}

function avisoRed(texto) {
  $("aviso-red").hidden = !texto;
  $("aviso-red").textContent = texto ?? "";
  $("aviso-sala").textContent = texto ?? (estado?.aviso ?? "");
}

function salir() {
  net?.salir();
  net = null;
  rol = null;
  estado = null;
  peerAnfitrion = null;
  peers.clear();
  clearTimeout(temporizadorPresentacion);
  clearInterval(esperaSala);
  decidiendo = creando = false;
  guardar();
  history.replaceState(null, "", location.pathname + location.search);
  mostrar("p-inicio");
}
$("salir-sala").onclick = () => { if (rol !== "anfitrion" || confirm("Si sales, la sala se cierra para todos. ¿Salir?")) salir(); };
$("salir-final").onclick = () => salir();

// --- Sonido ------------------------------------------------------------------
function pintarSonido() {
  for (const b of document.querySelectorAll(".boton-sonido")) {
    b.querySelector("use").setAttribute("href", estaSilenciado() ? "#i-mudo" : "#i-sonido");
    b.setAttribute("aria-label", estaSilenciado() ? "Activar sonido" : "Silenciar");
    b.title = b.getAttribute("aria-label");
  }
}
document.querySelectorAll(".boton-sonido").forEach((b) => (b.onclick = () => { alternarSilencio(); pintarSonido(); }));
pintarSonido();

// ---------------------------------------------------------------------------
// Sala de espera
// ---------------------------------------------------------------------------
document.querySelectorAll("#config .segmentos").forEach((grupo) => {
  grupo.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || rol === "invitado" || !estado) return;
    aplicar(cambiarConfig(estado, { [grupo.dataset.grupo]: grupo.dataset.grupo === "minutos" ? Number(b.dataset.valor) : b.dataset.valor }));
  });
});

$("copiar").onclick = async () => {
  const url = `${location.origin}${location.pathname}#${estado?.codigo ?? ""}`;
  try { await navigator.clipboard.writeText(url); $("copiar").textContent = "¡Copiado!"; }
  catch { prompt("Copia este enlace:", url); }
  setTimeout(() => ($("copiar").textContent = "Copiar enlace para invitar"), 2000);
};

$("empezar").onclick = () => empezarRonda();

/** Anfitrión: echa a un jugador de la sala. Se entera al recibir el estado (sale en «expulsados»). */
function echar(j) {
  if (rol !== "anfitrion" || !estado || !confirm(`¿Echar a ${j.nombre} de la sala? No podrá volver a entrar.`)) return;
  aplicar(echarJugador(estado, j.player_id));
  for (const [peer, pid] of peers) if (pid === j.player_id) peers.delete(peer);
}

function pintarSalaEsperando(codigo) {
  $("codigo-sala").textContent = codigo;
  $("bloque-codigo").hidden = false;
  $("titulo-sala").textContent = "Uniéndote…";
  $("lista-jugadores").innerHTML = "<li>Conectando con la sala…</li>";
  $("config").hidden = true;
  $("empezar").hidden = true;
  $("esperando").hidden = false;
}

let jugadoresVistos = 0;

function pintarSala() {
  const manda = rol !== "invitado";
  $("bloque-codigo").hidden = estado.solo;
  $("codigo-sala").textContent = estado.codigo;
  $("titulo-sala").textContent = estado.solo ? "Tu cita" : `Sala · ${conectados(estado).length}/6`;
  const ul = $("lista-jugadores");
  ul.closest(".tarjeta").hidden = estado.solo;
  ul.innerHTML = "";
  const marc = new Map(marcadorSala(estado).map((m) => [m.player_id, m]));
  const hayPuntos = Object.keys(estado.marcador ?? {}).length > 0;
  const lider = hayPuntos ? marcadorSala(estado)[0] : null;
  if (estado.jugadores.length > jugadoresVistos && jugadoresVistos > 0) sonar("entra");
  jugadoresVistos = estado.jugadores.length;
  for (const j of estado.jugadores) {
    const li = document.createElement("li");
    li.className = j.conectado ? "" : "off";
    li.innerHTML = `<span class="av"></span><span class="nom"></span><span class="etq"></span>`;
    li.querySelector(".av").textContent = j.avatar;
    li.querySelector(".nom").textContent = (lider?.player_id === j.player_id && lider.puntos > 0 ? "👑 " : "") + j.nombre + (j.player_id === playerId ? " (tú)" : "");
    if (hayPuntos) {
      const m = marc.get(j.player_id);
      const sp = document.createElement("span");
      sp.className = "marc";
      sp.textContent = `${m.puntos} pts` + (m.citas ? ` · 💘${m.citas}` : "");
      li.querySelector(".etq").before(sp);
    }
    li.querySelector(".etq").textContent = j.player_id === estado.anfitrion ? "anfitrión" : (j.conectado ? "" : "desconectado");
    if (rol === "anfitrion" && j.player_id !== estado.anfitrion) {
      const b = document.createElement("button");
      b.className = "echar";
      b.textContent = "Echar";
      b.setAttribute("aria-label", `Echar a ${j.nombre}`);
      b.onclick = () => echar(j);
      li.appendChild(b);
    }
    ul.appendChild(li);
  }
  $("config").hidden = false;
  for (const grupo of document.querySelectorAll("#config .segmentos")) {
    for (const b of grupo.querySelectorAll("button")) {
      b.classList.toggle("sel", String(estado.config[grupo.dataset.grupo]) === b.dataset.valor);
      b.disabled = !manda;
    }
  }
  const p = puedeEmpezar(estado);
  $("empezar").hidden = !manda;
  $("empezar").disabled = !p.ok;
  $("empezar").textContent = p.ok ? "Empezar" : p.motivo;
  $("esperando").hidden = manda;
  $("aviso-sala").textContent = estado.aviso ?? "";
}

// ---------------------------------------------------------------------------
// Flujo del anfitrión (también en solitario)
// ---------------------------------------------------------------------------
async function empezarRonda() {
  if (rol === "invitado" || creando) return;
  const e = iniciarPresentacion(estado);
  if (e === estado) return;
  aplicar(e);
  creando = true;
  try {
    const sesion = await api.crearPersonaje({ genero: estado.config.genero, tono: estado.config.tono });
    aplicar(ponerPersonaje(estado, sesion));
    programarChat();
  } catch (err) {
    const base = err.message || "No se ha podido crear el personaje. Prueba otra vez.";
    aplicar(fallarPresentacion(estado, `${base} (${explicarFalloRed(err)})`));
  } finally {
    creando = false;
  }
}

function programarChat(espera = DURACION_PRESENTACION_MS) {
  clearTimeout(temporizadorPresentacion);
  temporizadorPresentacion = setTimeout(() => aplicar(iniciarChat(estado, Date.now())), espera);
}

async function decidir() {
  if (rol === "invitado" || decidiendo || estado?.fase !== "pensando") return;
  decidiendo = true;
  let d;
  try {
    d = await api.decidir({ session_id: estado.sesion.session_id, jugadores: jugadoresParaDecidir(estado) });
  } catch (err) {
    d = { elegido: "nadie", mensaje_final: "uf se me ha muerto el movil justo ahora… otro dia", valoraciones: [], ficha: null, aviso: explicarFalloRed(err) };
  }
  decidiendo = false;
  aplicar(ponerResultado(estado, d));
}

$("revancha").onclick = () => { if (rol !== "invitado") aplicar(revancha(estado)); };

// Reloj común: lo mira todo el mundo; solo el anfitrión cambia de fase.
setInterval(() => {
  if (!estado) return;
  if (estado.fase === "chat") {
    tic();
    if (rol !== "invitado" && !estado.pausa && Date.now() >= estado.finChat) aplicar(terminarChat(estado));
  }
  if (estado.fase === "pensando") decidir();
}, 250);

// El anfitrión reenvía el estado de vez en cuando (corrige relojes y mensajes perdidos).
setInterval(() => difundir(), 5000);

// ---------------------------------------------------------------------------
// Pintar según la fase
// ---------------------------------------------------------------------------
function mostrar(id) {
  document.querySelectorAll(".pantalla").forEach((p) => p.classList.toggle("activa", p.id === id));
}

let faseVista = null;

function pintar() {
  if (!estado) { faseVista = null; jugadoresVistos = 0; return mostrar("p-inicio"); }
  if (estado.fase !== faseVista) {
    if (estado.fase === "chat" && faseVista) sonar("match");
    faseVista = estado.fase;
  }
  switch (estado.fase) {
    case "sala": pintarSala(); return mostrar("p-sala");
    case "presentacion": pintarPresentacion(); return mostrar("p-presentacion");
    case "chat": prepararChat(); pintarObjetivo(); pintarPausa(); return mostrar("p-chat");
    case "pensando":
      $("pensando-texto").textContent = `${estado.sesion?.personaje.nombre ?? "El personaje"} está pensando…`;
      ponerFoto("pensando-foto", "pensando-reserva");
      bloquearChat();
      return mostrar("p-pensando");
    case "revelacion": pintarFinal(); return mostrar("p-final");
  }
}

function pintarPresentacion() {
  const p = estado.sesion?.personaje;
  $("pres-cargando").hidden = !!p;
  $("pres-datos").hidden = !p;
  if (!p) return;
  $("pres-nombre").textContent = `${p.nombre}, ${p.edad}`;
  $("pres-trabajo").textContent = p.profesion;
  $("pres-info").textContent = p.ciudad;
  ponerFoto("pres-foto", "pres-reserva");
  $("pres-frase").textContent = p.frase_presentacion;
  $("pres-cuenta").textContent = estado.solo ? "Empieza el chat…" : "Todos tenéis el mismo match. En nada empieza el chat…";
}

// ---------------------------------------------------------------------------
// Chat (cada jugador habla SOLO con el personaje; se guarda para reconectar)
// ---------------------------------------------------------------------------
let chatDe = null;        // session_id del chat que hay pintado
let historial = [];       // [{ rol: "yo"|"el"|"info", texto }]
let cola = crearCola();
let ultimoEnvio = 0;
let avisoUltimoMinuto = false;
let ultimoTic = null;

const claveChat = () => `pc_chat_${estado.sesion.session_id}`;

function prepararChat() {
  const sid = estado.sesion.session_id;
  if (chatDe === sid) return;
  chatDe = sid;
  cola = crearCola();
  avisoUltimoMinuto = false;
  const p = estado.sesion.personaje;
  $("p-nombre").textContent = `${p.nombre}, ${p.edad}`;
  $("p-datos").textContent = `${p.profesion} · ${p.ciudad}`;
  ponerFoto("chat-foto", "chat-reserva");
  ponerEstado(false);
  $("mensajes").innerHTML = "";
  const guardado = JSON.parse(sessionStorage.getItem(claveChat()) || "null");
  historial = guardado ?? [
    { rol: "info", texto: `Has hecho match con ${p.nombre}. Tienes ${estado.config.minutos} minutos.` },
    { rol: "el", texto: p.frase_presentacion },
  ];
  for (const m of historial) burbuja(m.texto, m.rol, m.aviso);
  if (guardado) burbuja("Has vuelto a la cita", "info");
  ponerCara(historial.findLast?.((m) => m.emocion)?.emocion ?? "neutral");
  $("texto").disabled = false;
  $("enviar").disabled = false;
  $("terminar").hidden = rol === "invitado";
  $("terminar").textContent = estado.solo ? "Terminar ya" : "Terminar para todos";
  tic();
  setTimeout(() => $("texto").focus(), 50);
}

function bloquearChat() {
  $("texto").disabled = true;
  $("enviar").disabled = true;
}

function guardarChat(m) {
  historial.push(m);
  if (estado?.sesion) sessionStorage.setItem(claveChat(), JSON.stringify(historial));
}

function burbuja(texto, clase, aviso = null) {
  const d = document.createElement("div");
  d.className = "m " + clase;
  d.textContent = texto;
  if (aviso) {
    const s = document.createElement("small");
    s.className = "aviso-ia";
    s.textContent = `(${aviso})`;
    d.appendChild(s);
  }
  $("mensajes").appendChild(d);
  $("mensajes").scrollTop = $("mensajes").scrollHeight;
  return d;
}

function ponerEstado(escribiendo) {
  $("p-estado").textContent = escribiendo ? "escribiendo…" : "en línea";
  $("p-estado").classList.toggle("escribe", escribiendo);
}

function ponerCara(emocion) {
  const cara = $("cara");
  cara.textContent = CARAS[emocion] ?? CARAS.neutral;
  cara.classList.add("cambia");
  setTimeout(() => cara.classList.remove("cambia"), 300);
}

function tic() {
  if (!estado?.finChat && !estado?.pausa) return;
  const queda = tiempoRestante(estado, Date.now());
  $("reloj-txt").textContent = formatearReloj(queda);
  $("reloj").classList.toggle("aviso", queda <= 60_000);
  if (queda <= 60_000 && queda > 0 && !avisoUltimoMinuto) {
    avisoUltimoMinuto = true;
    burbuja("¡Último minuto!", "info");
    sonar("aviso");
  }
  // Cuenta atrás de los últimos 10 s (una vez por segundo)
  const seg = Math.ceil(queda / 1000);
  if (!estado.pausa && seg <= 10 && seg > 0 && seg !== ultimoTic) { ultimoTic = seg; sonar("tic"); }
  if (queda <= 0) bloquearChat();
}

// --- Objetivo secreto --------------------------------------------------------
function pintarObjetivo() {
  const t = miObjetivo(estado, playerId);
  $("objetivo").hidden = !t;
  $("objetivo-txt").textContent = t ?? "";
}
$("objetivo").onclick = () => {
  const plegado = $("objetivo").classList.toggle("plegado");
  $("objetivo").setAttribute("aria-expanded", String(!plegado));
};

// --- Pausa -----------------------------------------------------------------
let pausaVista = false;

function pintarPausa() {
  const p = estado?.fase === "chat" ? estado.pausa : null;
  if (Boolean(p) !== pausaVista) { sonar(p ? "pausa" : "reanudar"); pausaVista = Boolean(p); }
  $("capa-pausa").hidden = !p;
  if (!p) return;
  $("pausa-quien").textContent = p.por === yo().nombre ? "Has pausado la partida" : `${p.por} ha pausado la partida`;
  $("texto").blur();
}

function pedir(accion) {
  if (estado?.fase !== "chat") return;
  if (rol === "invitado") return net?.enviar(accion, {}, peerAnfitrion);
  aplicar(accion === "pausa" ? pausar(estado, playerId, Date.now()) : reanudar(estado, Date.now()));
}
$("pausar").onclick = () => pedir("pausa");
$("reanudar").onclick = () => pedir("reanudar");

async function procesarCola() {
  if (estado?.fase !== "chat") return;
  const lote = cola.tomarLote();
  if (!lote) return;
  const sid = estado.sesion.session_id;
  const escribiendo = burbuja("", "el escribiendo");
  escribiendo.innerHTML = "<span></span><span></span><span></span>";
  escribiendo.style.display = "none";
  const t = setTimeout(() => { escribiendo.style.display = ""; ponerEstado(true); $("mensajes").scrollTop = 1e9; }, 700);

  const r = await api.responder({ session_id: sid, player_id: playerId, nombre: yo().nombre, mensajes: lote });
  await new Promise((ok) => setTimeout(ok, r.pausa_ms ?? 1000));
  clearTimeout(t);
  escribiendo.remove();
  ponerEstado(false);
  cola.terminar();
  // Si mientras tanto se acabó la ronda, no pintamos nada
  if (estado?.sesion?.session_id !== sid) return;
  if (estado.fase === "chat" || r.texto) {
    burbuja(r.texto, "el", r.aviso);
    sonar("mensaje");
    guardarChat({ rol: "el", texto: r.texto, emocion: r.emocion, ...(r.aviso ? { aviso: r.aviso } : {}), ...(r.ia ? { ia: r.ia } : {}) });
    if (r.ia) console.info("[Tunder] ha contestado:", r.ia);
    ponerCara(r.emocion);
  }
  procesarCola();
}

function enviar() {
  if (estado?.fase !== "chat" || estado.pausa || Date.now() >= estado.finChat) return;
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
  sonar("enviar");
  guardarChat({ rol: "yo", texto: v.texto });
  cola.añadir(v.texto);
  procesarCola();
}

function actualizarContador() {
  $("contador").textContent = `${$("texto").value.length}/${LONGITUD_MENSAJE}`;
}

$("enviar").onclick = enviar;
$("texto").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); enviar(); } });
$("texto").addEventListener("input", actualizarContador);
$("terminar").onclick = () => {
  if (rol === "invitado") return;
  if (confirm(estado.solo ? "¿Terminar ya la cita?" : "¿Terminar el chat para todos?")) aplicar(terminarChat(estado));
};

// ---------------------------------------------------------------------------
// Revelación
// ---------------------------------------------------------------------------
let finalSonado = null;

function pintarFinal() {
  const r = estado.resultado;
  const elegido = estado.jugadores.find((j) => j.player_id === r.elegido);
  const gano = r.elegido === playerId;
  $("veredicto").textContent =
    gano ? "¡Es una cita!"
      : r.elegido === "nadie" ? "No se va con nadie"
        : `Se va con ${elegido?.nombre ?? "otra persona"}`;
  $("final-cabecera").classList.toggle("gana", gano);
  $("final-avatar").textContent = r.elegido === "nadie" ? "🫠" : (elegido?.avatar ?? "💔");
  ponerFoto("final-foto", "final-reserva");
  $("mensaje-final").textContent = r.mensaje_final;
  if (r.aviso) {
    const s = document.createElement("small");
    s.className = "aviso-ia";
    s.textContent = `(${r.aviso})`;
    $("mensaje-final").appendChild(s);
  }
  if (finalSonado !== estado.sesion?.session_id) {
    finalSonado = estado.sesion?.session_id;
    sonar(gano ? "gana" : "pierde");
  }

  const ol = $("ranking");
  ol.innerHTML = "";
  for (const v of ranking(estado)) {
    const li = document.createElement("li");
    li.className = v.player_id === playerId ? "yo" : "";
    li.innerHTML = `<div class="fila1"><span class="av"></span><span class="nom"></span><span class="pts"></span></div>
      <div class="barra-pts"><i style="width:0"></i></div>
      <div class="det"><b>Lo mejor:</b> <span class="mej"></span></div>
      <div class="det"><b>Lo peor:</b> <span class="peo"></span></div>
      <div class="obj" hidden></div>`;
    li.querySelector(".av").textContent = v.avatar;
    li.querySelector(".nom").textContent = v.nombre + (v.elegido ? " 💘" : "");
    li.querySelector(".pts").textContent = v.puntuacion;
    const suma = document.createElement("span");
    suma.className = "suma";
    suma.textContent = `+${v.puntos_ronda} pts`;
    li.querySelector(".pts").after(suma);
    if (v.objetivo) {
      const o = li.querySelector(".obj");
      o.hidden = false;
      o.classList.add(v.objetivo_cumplido ? "si" : "no");
      o.textContent = `🎯 ${v.objetivo} ${v.objetivo_cumplido ? `✅ +${BONUS.OBJETIVO}` : "❌"}`;
      if (v.objetivo_motivo && v.objetivo_motivo !== "sin objetivo") {
        const m = document.createElement("div");
        m.className = "motivo";
        m.textContent = v.objetivo_motivo;
        o.appendChild(m);
      }
    }
    requestAnimationFrame(() => requestAnimationFrame(() => (li.querySelector(".barra-pts i").style.width = `${v.puntuacion}%`)));
    li.querySelector(".mej").textContent = v.lo_mejor;
    li.querySelector(".peo").textContent = v.lo_peor;
    ol.appendChild(li);
  }

  const f = r.ficha ?? {};
  const filas = [
    ["Nombre", f.nombre ? `${f.nombre}, ${f.edad}` : "—"], ["Profesión", f.profesion ? `${f.profesion} en ${f.ciudad}` : "—"],
    ["Aficiones", f.aficiones], ["Le gusta", f.gustos], ["Odia", f.odia], ["Humor", f.humor],
    ["Forma de escribir", f.forma_escribir], ["Valores", f.valores], ["Líneas rojas", f.lineas_rojas],
    ["Secreto", f.secreto], ["Dificultad", f.dificultad === "dura" ? "Hueso duro de roer 🧊" : f.dificultad ? "Normal" : undefined], ["Busca", f.busca], ["Cita ideal", f.cita_ideal],
  ];
  // Qué IA ha contestado en TU chat (y cuál decidió), para comparar modelos
  const usos = {};
  for (const m of JSON.parse(sessionStorage.getItem(`pc_chat_${estado.sesion?.session_id}`) || "[]")) {
    if (m.ia) usos[m.ia] = (usos[m.ia] ?? 0) + 1;
  }
  const resumen = Object.entries(usos).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} (${n})`).join(", ");
  filas.push(["IA en tu chat", resumen || "—"], ["IA que decidió", r.ia || "—"]);
  const dl = $("ficha");
  dl.innerHTML = "";
  for (const [k, v] of filas) {
    const dt = document.createElement("dt"); dt.textContent = k;
    const dd = document.createElement("dd"); dd.textContent = Array.isArray(v) ? v.join(", ") : (v ?? "—");
    dl.append(dt, dd);
  }
  $("revancha").hidden = rol === "invitado";
  $("esperando-revancha").hidden = rol !== "invitado";
}

// ---------------------------------------------------------------------------
// Arranque: recuperar la partida si se recargó la pestaña, o entrar por enlace
// ---------------------------------------------------------------------------
(function arrancar() {
  const codigoUrl = normalizarCodigoSala(location.hash.slice(1));
  const guardada = JSON.parse(sessionStorage.getItem("pc_partida") || "null");
  if (guardada?.estado && (guardada.rol === "solo" || guardada.estado.codigo === codigoUrl)) {
    rol = guardada.rol;
    if (rol === "invitado") return unirseComoInvitado(guardada.estado.codigo, guardada.estado);
    if (rol === "anfitrion") iniciarRedAnfitrion(guardada.estado.codigo);
    estado = guardada.estado;
    // Retomar lo que estuviera a medias
    if (estado.fase === "presentacion") {
      if (estado.sesion) programarChat(1500);
      else estado = fallarPresentacion(estado, "Se recargó la página mientras se creaba el personaje. Vuelve a empezar.");
    }
    aplicar({ ...estado, version: estado.version + 1 });
    return;
  }
  if (codigoUrl) $("codigo").value = codigoUrl;
  mostrar("p-inicio");
})();
