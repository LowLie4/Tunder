// Edge Function "cita": proxy seguro entre el juego y la IA.
// Acciones (POST JSON con campo "accion"): crear-personaje, responder, decidir.
// Las claves de la IA solo existen aquí, como secretos de Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";
import { generarJSON, MODELO_GEMINI, MODELO_GROQ, MODELO_GROQ_RESERVA, sondearProveedor } from "./ia.js";
import {
  AVISOS_LIMITE, crearMonitorIA, datosPublicos, idProveedor, ESQUEMA_DECISION, explicarErrorInterno, explicarFalloIA, ESQUEMA_FICHA, ESQUEMA_RESPUESTA, esIdJugador, esUuid,
  GENEROS, LIMITES, MENSAJE_CANSANCIO, MENSAJE_LENTO, mensajeAmable, mensajesChat,
  ORIGENES_POR_DEFECTO, origenPermitido, pausaEscribiendo, promptCrearFicha, promptDecision,
  sortearIngredientes, systemPersonaje, TONOS, validarDecision, validarEntradaResponder,
  validarFicha, validarRespuesta,
} from "./logica.js";
import { textoObjetivo } from "./objetivos.js";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

// Orden: Groq (2 modelos, cada uno con su cupo) → Gemini. Los que no tienen clave se saltan.
const PROVEEDORES = [
  { nombre: "groq", clave: env("GROQ_API_KEY"), modelo: env("MODELO_GROQ") || MODELO_GROQ },
  // Mismo Groq, otro modelo: tiene su propio cupo por minuto
  { nombre: "groq", clave: env("GROQ_API_KEY"), modelo: env("MODELO_GROQ_RESERVA") || MODELO_GROQ_RESERVA },
  { nombre: "gemini", clave: env("GEMINI_API_KEY"), modelo: env("MODELO_GEMINI") || MODELO_GEMINI },
];
const ORIGENES = env("ORIGENES_PERMITIDOS") ? env("ORIGENES_PERMITIDOS").split(",").map((s) => s.trim()) : ORIGENES_POR_DEFECTO;
const LIMITE_DIARIO = Number(env("LIMITE_DIARIO")) || 1200;

// Estado de cada IA: lo alimentan las partidas reales y las pruebas de «estado-ia»
const monitor = crearMonitorIA();
const registrar = (info: Record<string, unknown>) => {
  console.log("[ia]", JSON.stringify(info));
  if (info?.proveedor && "modelo" in info) {
    const id = idProveedor({ nombre: info.proveedor, modelo: info.modelo });
    monitor.anotar(id, info.error ? { ok: false, estado: info.estado, mensaje: info.error } : { ok: true });
  }
};

// ---------------------------------------------------------------------------
// Estado de las IA para la portada. Prueba cada IA como mucho una vez cada 2 min.
const pruebasEnCurso = new Map<string, Promise<void>>();
async function estadoIA() {
  await Promise.all(PROVEEDORES.map((p) => {
    const id = idProveedor(p);
    if (!p.clave) { monitor.anotar(id, { sinClave: true }); return; }
    if (monitor.reciente(id)) return;
    if (!pruebasEnCurso.has(id)) {
      pruebasEnCurso.set(id, sondearProveedor(p).then((r) => monitor.anotar(id, r)).finally(() => pruebasEnCurso.delete(id)));
    }
    return pruebasEnCurso.get(id);
  }));
  return { estado: 200, cuerpo: { ias: monitor.resumen(PROVEEDORES) } };
}

// ---------------------------------------------------------------------------
function cabeceras(origen: string | null) {
  const h: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
    "Vary": "Origin",
  };
  if (origen && origenPermitido(origen, ORIGENES)) h["Access-Control-Allow-Origin"] = origen;
  return h;
}

const json = (datos: unknown, estado: number, origen: string | null) =>
  new Response(JSON.stringify(datos), { status: estado, headers: cabeceras(origen) });

/** Reserva una llamada a la IA (tope diario global y tope por partida). */
async function reservar(sessionId: string | null): Promise<"ok" | "dia" | "sesion"> {
  const { data, error } = await db.rpc("citas_reservar_llamada", {
    p_session: sessionId, p_max_sesion: LIMITES.LLAMADAS_POR_SESION, p_max_dia: LIMITE_DIARIO,
  });
  if (error) throw error;
  return data;
}

async function cargarSesion(id: string) {
  const { data, error } = await db.from("citas_sesiones").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data || new Date(data.caduca_en).getTime() < Date.now()) return null;
  return data;
}

// ---------------------------------------------------------------------------
async function crearPersonaje(b: Record<string, unknown>) {
  const genero = GENEROS.includes(b.genero as string) ? (b.genero as string) : "sorpresa";
  const tono = TONOS.includes(b.tono as string) ? (b.tono as string) : "picante";
  if ((await reservar(null)) !== "ok") return { estado: 429, cuerpo: { error: "limite_diario", mensaje: "Hoy ya se han jugado demasiadas citas. ¡Volved mañana!" } };

  const ing = sortearIngredientes(genero);
  const { system, usuario } = promptCrearFicha(ing, tono);
  let ficha;
  try {
    ({ valor: ficha } = await generarJSON({
      proveedores: PROVEEDORES, system, mensajes: [{ role: "user", content: usuario }],
      esquema: ESQUEMA_FICHA, nombre: "ficha", temperatura: 1, maxTokens: 4096, razonamiento: "low", esperaMax: 8_000,
      validar: (f: unknown) => validarFicha(f, ing), registrar,
    }));
  } catch (e) {
    registrar({ fallo: "crear-personaje", error: String(e) });
    // 502 con error "ia": el cliente no reintenta (aquí ya se probaron todos los proveedores)
    return { estado: 502, cuerpo: { error: "ia", mensaje: "No se ha podido crear el personaje. Prueba otra vez.", aviso: explicarFalloIA(e) } };
  }
  const { data, error } = await db.from("citas_sesiones").insert({ ficha, tono, llamadas: 1 }).select("id").single();
  if (error) throw error;
  return { estado: 200, cuerpo: { session_id: data.id, personaje: datosPublicos(ficha) } };
}

// ---------------------------------------------------------------------------
async function responder(b: Record<string, unknown>) {
  const v = validarEntradaResponder(b);
  if (!v.ok) return { estado: 400, cuerpo: { error: "entrada", mensaje: v.error } };
  const { session_id, player_id, nombre, mensajes } = v.datos;

  const sesion = await cargarSesion(session_id);
  if (!sesion) return { estado: 404, cuerpo: { error: "sesion", mensaje: "Esta cita ya no existe o ha caducado." } };
  if (sesion.estado !== "chat") return { estado: 409, cuerpo: { error: "fase", mensaje: "Se acabó el tiempo de chat." } };

  // Límite de mensajes por jugador y minuto
  const haceUnMinuto = new Date(Date.now() - 60_000).toISOString();
  const { count: recientes } = await db.from("citas_mensajes").select("id", { count: "exact", head: true })
    .eq("session_id", session_id).eq("player_id", player_id).eq("rol", "jugador").gte("creado_en", haceUnMinuto);
  if ((recientes ?? 0) + mensajes.length > LIMITES.MENSAJES_POR_MINUTO) {
    return { estado: 200, cuerpo: { texto: MENSAJE_LENTO, emocion: "sorpresa", pausa_ms: 1200, limitado: true, aviso: AVISOS_LIMITE.POR_MINUTO } };
  }

  // Límite de respuestas por jugador
  const { count: respuestas } = await db.from("citas_mensajes").select("id", { count: "exact", head: true })
    .eq("session_id", session_id).eq("player_id", player_id).eq("rol", "personaje");
  if ((respuestas ?? 0) >= LIMITES.RESPUESTAS_POR_JUGADOR) {
    return { estado: 200, cuerpo: { texto: MENSAJE_CANSANCIO, emocion: "neutral", pausa_ms: 1500, limitado: true, aviso: AVISOS_LIMITE.POR_JUGADOR } };
  }

  // Guardamos los mensajes del jugador (aunque luego falle la IA, quedan en su historial)
  const { error: errIns } = await db.from("citas_mensajes").insert(
    mensajes.map((texto) => ({ session_id, player_id, nombre, rol: "jugador", texto })),
  );
  if (errIns) throw errIns;

  const reserva = await reservar(session_id);
  if (reserva !== "ok") return { estado: 200, cuerpo: { texto: MENSAJE_CANSANCIO, emocion: "neutral", pausa_ms: 1500, limitado: true, aviso: AVISOS_LIMITE.DIARIO } };

  // Solo el historial de ESTE jugador
  const { data: historial, error: errHist } = await db.from("citas_mensajes").select("rol, texto")
    .eq("session_id", session_id).eq("player_id", player_id).order("id", { ascending: true }).limit(200);
  if (errHist) throw errHist;

  let respuesta;
  let ia = "";
  try {
    ({ valor: respuesta, ia } = await generarJSON({
      proveedores: PROVEEDORES, system: systemPersonaje(sesion.ficha, sesion.tono),
      // Solo los últimos mensajes: el cupo de Groq va por tokens y el historial entero se reenvía cada vez
      mensajes: mensajesChat((historial ?? []).slice(-LIMITES.HISTORIAL_CHAT), nombre), esquema: ESQUEMA_RESPUESTA, nombre: "respuesta",
      temperatura: 0.9, maxTokens: 1024, validar: validarRespuesta, registrar,
      // Razonar poco (gpt-oss) ahorra muchos tokens; y si Gemini está saturado, un reintento corto
      razonamiento: "low", esperaMax: 5_000,
    }));
  } catch (e) {
    registrar({ fallo: "responder", error: String(e) });
    const texto = mensajeAmable();
    return { estado: 200, cuerpo: { texto, emocion: "neutral", pausa_ms: pausaEscribiendo(texto), fallo_ia: true, aviso: explicarFalloIA(e) } };
  }

  await db.from("citas_mensajes").insert({
    session_id, player_id, nombre, rol: "personaje", texto: respuesta.texto,
    emocion: respuesta.emocion, interes: respuesta.interes,
  });
  // El interés no se devuelve: solo se intuye por la emoción del avatar.
  return { estado: 200, cuerpo: { texto: respuesta.texto, emocion: respuesta.emocion, pausa_ms: pausaEscribiendo(respuesta.texto), ia } };
}

// ---------------------------------------------------------------------------
async function decidir(b: Record<string, unknown>) {
  const session_id = b.session_id as string;
  if (!esUuid(session_id)) return { estado: 400, cuerpo: { error: "entrada", mensaje: "session_id no válido" } };
  const lista = Array.isArray(b.jugadores) ? b.jugadores.slice(0, LIMITES.MAX_JUGADORES) : [];
  const jugadoresIn = lista
    .filter((j: { player_id?: unknown }) => esIdJugador(j?.player_id))
    .map((j: { player_id: string; nombre?: unknown; objetivo?: unknown }) => ({
      player_id: j.player_id, nombre: String(j.nombre ?? "").slice(0, LIMITES.LONGITUD_NOMBRE) || "Alguien",
      // Solo id de la lista conocida: el texto lo pone el servidor
      objetivo: textoObjetivo(j.objetivo) ? j.objetivo as string : null,
    }));
  if (!jugadoresIn.length) return { estado: 400, cuerpo: { error: "entrada", mensaje: "faltan jugadores" } };

  const sesion = await cargarSesion(session_id);
  if (!sesion) return { estado: 404, cuerpo: { error: "sesion", mensaje: "Esta cita ya no existe o ha caducado." } };
  // Idempotente: si ya se decidió, devolvemos lo mismo.
  if (sesion.decision) return { estado: 200, cuerpo: { ...sesion.decision, ficha: sesion.ficha } };

  await db.from("citas_sesiones").update({ estado: "decidiendo" }).eq("id", session_id);

  const { data: filas, error } = await db.from("citas_mensajes").select("player_id, rol, texto")
    .eq("session_id", session_id).order("id", { ascending: true }).limit(2000);
  if (error) throw error;
  const jugadores = jugadoresIn.map((j: { player_id: string; nombre: string }) => ({
    ...j, historial: (filas ?? []).filter((f) => f.player_id === j.player_id).map((f) => ({ rol: f.rol, texto: f.texto })),
  }));

  const { system, usuario } = promptDecision(sesion.ficha, sesion.tono, jugadores);
  let decision;
  let aviso: string | undefined;
  let ia = "";
  try {
    await reservar(session_id); // la decisión se hace aunque se haya llegado al tope
    ({ valor: decision, ia } = await generarJSON({
      proveedores: PROVEEDORES, system, mensajes: [{ role: "user", content: usuario }],
      esquema: ESQUEMA_DECISION, nombre: "decision", temperatura: 0.7, maxTokens: 4096,
      // La decisión puede esperar: si Groq dice «límite por minuto», esperamos y reintentamos
      razonamiento: "low", esperaMax: 45_000,
      validar: (d: unknown) => validarDecision(d, jugadores), registrar,
    }));
  } catch (e) {
    registrar({ fallo: "decidir", error: String(e) });
    aviso = explicarFalloIA(e);
    // Reserva sin IA: gana quien más escribió (y no falla nunca la revelación).
    const activos = jugadores.filter((j) => j.historial.some((m) => m.rol === "jugador"));
    const mejor = activos.sort((a, b) => b.historial.length - a.historial.length)[0];
    decision = validarDecision({
      elegido: mejor ? mejor.player_id : "nadie",
      mensaje_final: "Uf, se me ha muerto el móvil justo ahora… pero me quedo con quien más me ha dado conversación.",
      valoraciones: [],
    }, jugadores);
  }

  const transcripciones = Object.fromEntries(jugadores.map((j) => [j.player_id, { nombre: j.nombre, historial: j.historial }]));
  await db.from("citas_sesiones").update({ estado: "terminada", decision, transcripciones }).eq("id", session_id);
  return { estado: 200, cuerpo: { ...decision, ficha: sesion.ficha, ...(aviso ? { aviso } : {}), ...(ia ? { ia } : {}) } };
}

// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  const origen = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras(origen) });
  if (!origenPermitido(origen, ORIGENES)) return json({ error: "origen", mensaje: "Origen no permitido" }, 403, origen);
  if (req.method !== "POST") return json({ error: "metodo" }, 405, origen);

  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = await req.json();
  } catch {
    return json({ error: "entrada", mensaje: "JSON no válido" }, 400, origen);
  }

  try {
    const acciones: Record<string, (b: Record<string, unknown>) => Promise<{ estado: number; cuerpo: unknown }>> = {
      "crear-personaje": crearPersonaje, responder, decidir, "estado-ia": estadoIA,
    };
    const accion = acciones[cuerpo.accion as string];
    if (!accion) return json({ error: "accion", mensaje: "Acción desconocida" }, 400, origen);
    const r = await accion(cuerpo);
    return json(r.cuerpo, r.estado, origen);
  } catch (e) {
    console.error("[cita] error", e);
    return json({ error: "interno", mensaje: "Algo ha fallado. Inténtalo de nuevo.", aviso: explicarErrorInterno(e) }, 500, origen);
  }
});
