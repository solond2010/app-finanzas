-- Rentabilidad y vencimiento opcionales en posiciones de renta fija.
-- Solo se guardan y se muestran; no cambian el valor de la cartera.
-- Columnas nuevas, anulables: las posiciones que ya existen no se tocan.
-- Idempotente (puedes ejecutarlo varias veces).

alter table public.investments
  add column if not exists yield_rate numeric,     -- rentabilidad anual en % (p. ej. 3.5)
  add column if not exists maturity_date date;     -- fecha de vencimiento

-- No hace falta tocar RLS: las columnas nuevas heredan las políticas de la tabla.
