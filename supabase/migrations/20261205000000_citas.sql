-- Primera Cita: tablas de sesiones, mensajes y uso diario.
-- Solo la Edge Function (con la service role key) accede a ellas: RLS activado y sin políticas.

create extension if not exists pgcrypto;

-- Una partida = una sesión con su personaje secreto
create table if not exists public.citas_sesiones (
  id              uuid primary key default gen_random_uuid(),
  ficha           jsonb not null,
  tono            text not null default 'picante' check (tono in ('suave', 'picante')),
  transcripciones jsonb not null default '{}'::jsonb,  -- copia final de todos los chats
  decision        jsonb,
  estado          text not null default 'chat' check (estado in ('chat', 'decidiendo', 'terminada')),
  llamadas        integer not null default 0,           -- llamadas a la IA en esta partida
  creada_en       timestamptz not null default now(),
  caduca_en       timestamptz not null default now() + interval '24 hours'
);

-- Mensajes de cada chat (solo se añaden; así no hay carreras entre jugadores)
create table if not exists public.citas_mensajes (
  id          bigint generated always as identity primary key,
  session_id  uuid not null references public.citas_sesiones (id) on delete cascade,
  player_id   text not null,
  nombre      text,
  rol         text not null check (rol in ('jugador', 'personaje')),
  texto       text not null,
  emocion     text,
  interes     integer,
  creado_en   timestamptz not null default now()
);
create index if not exists citas_mensajes_jugador_idx on public.citas_mensajes (session_id, player_id, id);

-- Contador global de llamadas por día (tope de cupo gratuito)
create table if not exists public.citas_uso (
  dia       date primary key,
  llamadas  integer not null default 0
);

alter table public.citas_sesiones enable row level security;
alter table public.citas_mensajes enable row level security;
alter table public.citas_uso      enable row level security;

-- Reserva atómica de una llamada a la IA. Devuelve 'ok', 'dia' (tope diario) o 'sesion' (tope de la partida).
create or replace function public.citas_reservar_llamada(p_session uuid, p_max_sesion integer, p_max_dia integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dia integer;
  v_ses integer;
begin
  insert into citas_uso (dia, llamadas) values (current_date, 1)
  on conflict (dia) do update set llamadas = citas_uso.llamadas + 1
    where citas_uso.llamadas < p_max_dia
  returning llamadas into v_dia;
  if v_dia is null then
    return 'dia';
  end if;

  if p_session is not null then
    update citas_sesiones set llamadas = llamadas + 1
      where id = p_session and llamadas < p_max_sesion
      returning llamadas into v_ses;
    if v_ses is null then
      update citas_uso set llamadas = llamadas - 1 where dia = current_date;
      return 'sesion';
    end if;
  end if;
  return 'ok';
end;
$$;

-- Borra sesiones caducadas (y sus mensajes) y contadores viejos
create or replace function public.citas_limpiar()
returns void
language sql
security definer
set search_path = public
as $$
  delete from citas_sesiones where caduca_en < now();
  delete from citas_uso where dia < current_date - 30;
$$;

revoke execute on function public.citas_reservar_llamada(uuid, integer, integer) from public, anon, authenticated;
revoke execute on function public.citas_limpiar() from public, anon, authenticated;

-- Limpieza automática cada hora (requiere la extensión pg_cron, disponible en Supabase).
create extension if not exists pg_cron;
select cron.schedule('citas-limpieza', '17 * * * *', $$select public.citas_limpiar()$$);
