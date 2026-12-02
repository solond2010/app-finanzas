-- Vuelta atrás de supabase-sinkingfunds-cuenta-ids.sql
-- Ejecutar SOLO después de haber vuelto atrás el despliegue de la app,
-- y preferiblemente restaurando antes desde la copia de la tabla.
-- Quita la columna añadida; no toca cuenta_id ni el resto de la fila.

alter table public.sinking_funds
  drop column if exists cuenta_ids;
