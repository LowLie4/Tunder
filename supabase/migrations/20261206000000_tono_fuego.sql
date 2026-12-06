-- Añade el tono «fuego» (el más subido) a las sesiones.
alter table public.citas_sesiones drop constraint if exists citas_sesiones_tono_check;
alter table public.citas_sesiones add constraint citas_sesiones_tono_check
  check (tono in ('suave', 'picante', 'fuego'));
