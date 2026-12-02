-- Vuelta atrás de supabase-investments-yield-maturity.sql
-- Ejecutar SOLO después de haber vuelto atrás el despliegue de la app,
-- y preferiblemente restaurando antes desde la copia de la tabla.
-- Quita las columnas añadidas; no toca el resto de la fila.

alter table public.investments
  drop column if exists yield_rate,
  drop column if exists maturity_date;
