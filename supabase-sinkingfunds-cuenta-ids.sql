-- Varias cuentas en una meta de ahorro.
-- Columna nueva, anulable: las metas que ya existen (solo cuenta_id) no se tocan
-- y siguen contando solo esa cuenta. text[] (no uuid[]) para coincidir con
-- sinking_funds.cuenta_id y accounts.id, que son text.
-- Idempotente (puedes ejecutarlo varias veces).

alter table public.sinking_funds
  add column if not exists cuenta_ids text[];

-- No hace falta tocar RLS: la columna nueva hereda las políticas de la tabla.
