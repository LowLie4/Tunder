// Objetivos secretos: a cada jugador le toca uno al empezar el chat. Lo comparten el
// cliente (para enseñarlo) y la función (que solo acepta estos id y le pasa el texto a la IA,
// así nadie puede colar instrucciones por aquí). Deben poder juzgarse leyendo la conversación.
// `criterio` le dice a la IA cuándo cuenta como cumplido (generoso: basta con que pase).
export const OBJETIVOS = [
  { id: "secreto", texto: "Consigue que te cuente un secreto o algo que no le cuenta a cualquiera",
    criterio: "Cuenta si el personaje revela algo personal o íntimo que no diría a cualquiera (no hace falta que sea su «secreto» de la ficha)." },
  { id: "risa", texto: "Hazle reír de verdad al menos dos veces",
    criterio: "Cuenta si el personaje se ríe (jaja, xd, «me meo», etc.) por cosas del jugador en dos momentos distintos o más." },
  { id: "cita-ideal", texto: "Averigua cuál sería su cita ideal sin preguntárselo directamente",
    criterio: "Cuenta si el personaje acaba describiendo un plan o cita que le gustaría, aunque se lo hayan preguntado de forma indirecta." },
  { id: "plan", texto: "Consigue que acepte un plan concreto que propongas tú",
    criterio: "Cuenta si el jugador propone un plan concreto y el personaje dice que sí o se apunta, aunque sea medio en broma." },
  { id: "piropo", texto: "Consigue que te eche un piropo o te diga algo bonito",
    criterio: "Cuenta si el personaje dice algo halagador del jugador (que le gusta, que es gracioso/a, guapo/a, interesante…)." },
  { id: "mote", texto: "Consigue que te ponga un mote",
    criterio: "Cuenta si el personaje llama al jugador por un apodo o mote en algún mensaje, AUNQUE el mote lo haya propuesto el propio jugador." },
  { id: "pizza", texto: "Defiende con pasión que la pizza con piña es lo mejor del mundo… y que no te descarte",
    criterio: "Cuenta si el jugador defiende la pizza con piña en la conversación y el personaje sigue hablando con él/ella después." },
  { id: "palabra", texto: "Usa la palabra «ornitorrinco» en la conversación sin que quede forzado",
    criterio: "Cuenta si el jugador escribe «ornitorrinco» (o una variante) en un mensaje con algo de sentido o gracia." },
  { id: "famoso", texto: "Convéncele de que eres un poco famoso/a",
    criterio: "Cuenta si el personaje se lo cree o le sigue el rollo como si fuera verdad (pregunta por ello, se impresiona, pide algo)." },
  { id: "peor-cita", texto: "Consigue que te cuente su peor cita",
    criterio: "Cuenta si el personaje cuenta alguna cita o experiencia ligando que le fue mal." },
  { id: "odia", texto: "Descubre algo que odie y haz que te lo cuente con detalle",
    criterio: "Cuenta si el personaje explica algo que odia o le da rabia, con algo de detalle (no solo nombrarlo)." },
  { id: "opinion", texto: "Hazle cambiar de opinión sobre algo",
    criterio: "Cuenta si el personaje reconoce que el jugador tiene razón, cede o cambia de postura sobre algo, aunque sea en broma." },
  { id: "pregunta", texto: "Consigue que te haga tres preguntas sobre ti",
    criterio: "Cuenta si el personaje hace al menos tres preguntas al jugador sobre su vida, gustos o persona a lo largo del chat." },
  { id: "cancion", texto: "Consigue que te recomiende una canción",
    criterio: "Cuenta si el personaje nombra una canción, artista o disco que le gusta o que recomienda." },
  { id: "infancia", texto: "Consigue que te cuente algo de cuando era pequeño/a",
    criterio: "Cuenta si el personaje cuenta cualquier recuerdo o detalle de su infancia o adolescencia." },
  { id: "dramatico", texto: "Monta un drama exagerado por una tontería y consigue que te siga el rollo",
    criterio: "Cuenta si el jugador exagera dramáticamente algo trivial y el personaje le sigue la broma en vez de cortarle." },
];

export const buscarObjetivo = (id) => OBJETIVOS.find((o) => o.id === id) ?? null;
export const textoObjetivo = (id) => buscarObjetivo(id)?.texto ?? null;
