// Transporte P2P con Trystero (WebRTC, señalización por relés públicos de Nostr).
// Solo mueve mensajes; las reglas están en online.js y la orquestación en main.js.
import { joinRoom } from "../vendor/trystero.mjs";

const APP_ID = "primera-cita-lowlie4-v1";

/**
 * Entra en la sala `codigo`. Devuelve un objeto con:
 *  - enviar(tipo, datos, peerId?)  → a todos o a un par concreto
 *  - on(tipo, (datos, peerId) => …)
 *  - alEntrar(peerId => …), alSalir(peerId => …)
 *  - salir()
 */
export function conectarSala(codigo) {
  const sala = joinRoom({ appId: APP_ID }, `sala-${codigo}`);
  const canal = sala.makeAction("msg");
  const oyentes = new Map();

  canal.onMessage((m, ctx) => {
    if (!m || typeof m !== "object" || typeof m.t !== "string") return;
    for (const f of oyentes.get(m.t) ?? []) {
      try { f(m.d, ctx.peerId); } catch (e) { console.error("[net]", e); }
    }
  });

  return {
    enviar(tipo, datos, peerId) {
      return canal.send({ t: tipo, d: datos }, peerId ? { target: peerId } : undefined).catch((e) => console.warn("[net] envío", e));
    },
    on(tipo, f) {
      if (!oyentes.has(tipo)) oyentes.set(tipo, []);
      oyentes.get(tipo).push(f);
    },
    alEntrar: (f) => sala.onPeerJoin(({ peerId }) => f(peerId)),
    alSalir: (f) => sala.onPeerLeave(({ peerId }) => f(peerId)),
    salir: () => sala.leave().catch(() => {}),
  };
}
