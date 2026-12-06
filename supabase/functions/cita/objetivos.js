// Objetivos secretos: a cada jugador le toca uno al empezar el chat. Lo comparten el
// cliente (para enseñarlo) y la función (que solo acepta estos id y le pasa el texto a la IA,
// así nadie puede colar instrucciones por aquí). Deben poder juzgarse leyendo la conversación.
export const OBJETIVOS = [
  { id: "secreto", texto: "Consigue que te cuente un secreto o algo que no le cuenta a cualquiera" },
  { id: "risa", texto: "Hazle reír de verdad al menos dos veces" },
  { id: "cita-ideal", texto: "Averigua cuál sería su cita ideal sin preguntárselo directamente" },
  { id: "plan", texto: "Consigue que acepte un plan concreto que propongas tú" },
  { id: "piropo", texto: "Consigue que te eche un piropo o te diga algo bonito" },
  { id: "mote", texto: "Consigue que te ponga un mote" },
  { id: "pizza", texto: "Defiende con pasión que la pizza con piña es lo mejor del mundo… y que no te descarte" },
  { id: "palabra", texto: "Usa la palabra «ornitorrinco» en la conversación sin que quede forzado" },
  { id: "famoso", texto: "Convéncele de que eres un poco famoso/a" },
  { id: "peor-cita", texto: "Consigue que te cuente su peor cita" },
  { id: "odia", texto: "Descubre algo que odie y haz que te lo cuente con detalle" },
  { id: "opinion", texto: "Hazle cambiar de opinión sobre algo" },
  { id: "pregunta", texto: "Consigue que te haga tres preguntas sobre ti" },
  { id: "cancion", texto: "Consigue que te recomiende una canción" },
  { id: "infancia", texto: "Consigue que te cuente algo de cuando era pequeño/a" },
  { id: "dramatico", texto: "Monta un drama exagerado por una tontería y consigue que te siga el rollo" },
];

export const textoObjetivo = (id) => OBJETIVOS.find((o) => o.id === id)?.texto ?? null;
