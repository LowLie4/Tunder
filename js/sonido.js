// Sonidos sintetizados con Web Audio (sin archivos de audio). Se pueden silenciar;
// la preferencia se guarda en localStorage. El navegador solo deja sonar tras un toque.
let ctx = null;
let silencio = localStorage.getItem("pc_silencio") === "1";

function contexto() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

// Desbloqueo en el primer gesto del usuario
for (const ev of ["pointerdown", "keydown"]) {
  addEventListener(ev, () => { if (!silencio) contexto(); }, { once: true, capture: true });
}

/** Una nota: frecuencia (Hz), inicio (s desde ahora), duración (s), tipo de onda y volumen. */
function nota(c, f, t0, dur, tipo = "sine", vol = 0.18, fFin = null) {
  const o = c.createOscillator();
  const g = c.createGain();
  const t = c.currentTime + t0;
  o.type = tipo;
  o.frequency.setValueAtTime(f, t);
  if (fFin) o.frequency.exponentialRampToValueAtTime(fFin, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const SONIDOS = {
  // Llega un mensaje del personaje: «tu-tuín»
  mensaje: (c) => { nota(c, 880, 0, 0.09, "sine", 0.14); nota(c, 1320, 0.08, 0.14, "sine", 0.12); },
  // Envías: «pop» corto
  enviar: (c) => nota(c, 520, 0, 0.08, "triangle", 0.1, 760),
  // Entra alguien en la sala
  entra: (c) => { nota(c, 660, 0, 0.1, "triangle", 0.12); nota(c, 990, 0.09, 0.16, "triangle", 0.12); },
  // Match / empieza la cita: arpegio
  match: (c) => [523, 659, 784, 1047].forEach((f, i) => nota(c, f, i * 0.08, 0.22, "sine", 0.14)),
  // Último minuto
  aviso: (c) => { nota(c, 740, 0, 0.12, "square", 0.06); nota(c, 740, 0.18, 0.12, "square", 0.06); },
  // Cuenta atrás final
  tic: (c) => nota(c, 1200, 0, 0.04, "square", 0.04),
  // Pausa / reanudar
  pausa: (c) => nota(c, 600, 0, 0.18, "sine", 0.12, 300),
  reanudar: (c) => nota(c, 300, 0, 0.18, "sine", 0.12, 600),
  // Revelación
  gana: (c) => [523, 659, 784, 1047, 1319].forEach((f, i) => nota(c, f, i * 0.11, i === 4 ? 0.6 : 0.2, "triangle", 0.15)),
  pierde: (c) => [392, 370, 349, 262].forEach((f, i) => nota(c, f, i * 0.2, i === 3 ? 0.55 : 0.22, "sawtooth", 0.05)),
};

export function sonar(nombre) {
  if (silencio) return;
  try {
    const c = contexto();
    if (c && SONIDOS[nombre]) SONIDOS[nombre](c);
  } catch { /* sin sonido, no pasa nada */ }
}

export const estaSilenciado = () => silencio;

export function alternarSilencio() {
  silencio = !silencio;
  localStorage.setItem("pc_silencio", silencio ? "1" : "0");
  if (!silencio) sonar("enviar");
  return silencio;
}
