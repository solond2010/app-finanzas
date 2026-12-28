#!/usr/bin/env python3
"""Genera una restauración de Garra por lotes a partir de backup.json (ver supabase/RESTORE.md).
Uso:
  python3 supabase/restore-from-backup.py backup.json --target-project rtownuughpkrlgkvnerf --output-dir /ruta/privada [--create-schema]
Añadir --execute para ejecutarla directamente con psql usando GARRA_RESTORE_DB_URL.
"""
import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse

TEST_PROJECT = "rtownuughpkrlgkvnerf"
PRODUCTION_PROJECT = "owehvuzuqmewcnyxkzbf"
DEFAULT_LIMIT = 900_000
MAX_LIMIT = 1_400_000
IDENT = r'(?:"(?:[^"]|"")+"|[A-Za-z_][A-Za-z0-9_$]*)'
REFERENCE = re.compile(r'\bREFERENCES\s+(' + IDENT + r'(?:\s*\.\s*' + IDENT + r')?)', re.I)

# La copia no guarda los permisos de las funciones. Se aplican los de las migraciones.
FUNCTION_GRANTS = {
    "founder_count": ["anon", "authenticated", "service_role"],
    "is_garra_admin": ["authenticated", "service_role"],
    "submit_demo_feedback": ["anon", "authenticated", "service_role"],
    "respond_to_feedback": ["authenticated", "service_role"],
    "import_mcp_from_token": ["service_role"],
    "grant_first_fifty_if_eligible": ["service_role"],
    "wealth_goals_limit": ["service_role"],
    "feedback_rate_limit": ["service_role"],
    "app_errors_guard": ["service_role"],
}


def fail(message):
    raise SystemExit(message)


def q(name):
    return '"' + name.replace('"', '""') + '"'


def literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def dumps(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def size(value):
    return len(value.encode("utf-8"))


def end(sql):
    sql = sql.strip()
    return sql if sql.endswith(";") else sql + ";"


def unquote_ident(value):
    value = value.strip()
    if value.startswith('"') and value.endswith('"'):
        return value[1:-1].replace('""', '"')
    return value.lower()


def dependencies(table):
    result = set()
    for match in REFERENCE.finditer(table["create_sql"]):
        parts = [unquote_ident(p) for p in re.findall(IDENT, match.group(1))]
        if len(parts) == 1:
            result.add(parts[0])
        elif parts[0] == "public":
            result.add(parts[1])
        elif parts != ["auth", "users"]:
            fail("Referencia a un esquema no incluido en la copia: " + ".".join(parts))
    return result


def order_tables(tables):
    by_name = {t["name"]: t for t in tables}
    if len(by_name) != len(tables):
        fail("La copia contiene tablas duplicadas.")
    deps = {name: dependencies(t) for name, t in by_name.items()}
    for name, required in deps.items():
        missing = required - set(by_name)
        if missing:
            fail("Faltan tablas necesarias para " + name + ": " + ", ".join(sorted(missing)))
    ordered, done, visiting = [], set(), set()

    def visit(name):
        if name in done:
            return
        if name in visiting:
            fail("Dependencia circular entre tablas; no se ha generado la restauración: " + name)
        visiting.add(name)
        for dep in sorted(deps[name]):
            if dep != name:
                visit(dep)
        visiting.remove(name)
        done.add(name)
        ordered.append(by_name[name])

    for t in tables:
        visit(t["name"])
    return ordered


def function_info(sql):
    m = re.match(r'\s*CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.(' + IDENT + r')\s*\(', sql, re.I)
    if not m:
        fail("No se reconoce una definición de función de la copia.")
    start = m.end()
    depth, i = 1, start
    while i < len(sql) and depth:
        if sql[i] == "(":
            depth += 1
        elif sql[i] == ")":
            depth -= 1
        i += 1
    args = sql[start:i - 1]
    types = []
    depth, current = 0, ""
    for ch in args + ",":
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            arg = re.split(r'\s+DEFAULT\s+|\s*=\s*', current.strip(), maxsplit=1, flags=re.I)[0]
            if arg:
                arg = re.sub(r'^(?:IN|OUT|INOUT|VARIADIC)\s+', '', arg, flags=re.I)
                pieces = arg.split(None, 1)
                types.append(pieces[1] if len(pieces) == 2 else pieces[0])
            current = ""
        else:
            current += ch
    name = unquote_ident(m.group(1))
    return name, "public." + q(name) + "(" + ", ".join(types) + ")"


def order_functions(functions):
    by_name = {}
    for f in functions:
        by_name.setdefault(function_info(f)[0], []).append(f)
    result, done, visiting = [], set(), set()

    def visit(name):
        if name in done or name in visiting:
            return
        visiting.add(name)
        for f in by_name[name]:
            for other in by_name:
                if other != name and re.search(r'\b' + re.escape(other) + r'\s*\(', f):
                    visit(other)
        visiting.remove(name)
        done.add(name)
        result.extend(by_name[name])

    for name in by_name:
        visit(name)
    return result


def foreign_keys(table):
    pattern = re.compile(
        r'FOREIGN KEY\s*\(([^)]+)\)\s*REFERENCES\s+(' + IDENT + r'(?:\s*\.\s*' + IDENT + r')?)\s*\(([^)]+)\)',
        re.I)
    result = []
    for m in pattern.finditer(table["create_sql"]):
        cols = [unquote_ident(c) for c in m.group(1).split(",")]
        refs = [unquote_ident(c) for c in m.group(3).split(",")]
        parts = [unquote_ident(p) for p in re.findall(IDENT, m.group(2))]
        schema, name = ("public", parts[0]) if len(parts) == 1 else parts
        result.append((cols, schema, name, refs))
    return result


def relation(schema, name):
    return q(schema) + "." + q(name)


def count_query(b):
    parts = []
    for t in b["tables"]:
        parts.append("select " + literal(t["name"]) + " as item, count(*)::bigint as actual from public." + q(t["name"]))
    parts.append("select 'auth_users', count(*) from auth.users")
    parts.append("select 'functions', count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f'")
    return "\nunion all\n".join(parts) + ";"


def preflight(b, target, create_schema):
    names = ", ".join(literal(t["name"]) for t in b["tables"])
    existing = ""
    if create_schema:
        existing = f"""
do $check$ begin
  if exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
             where n.nspname='public' and c.relname in ({names})) then
    raise exception 'Ya existen tablas del backup en el destino; no se crea el esquema desde cero.';
  end if;
end $check$;"""
    else:
        existing = f"""
do $check$ begin
  if exists (select 1 from unnest(array[{names}]::text[]) as x(name)
             where to_regclass(format('public.%I', x.name)) is null) then
    raise exception 'Faltan tablas en el destino; revisar el esquema antes de restaurar.';
  end if;
end $check$;"""
    return f"""-- Comprobación previa de solo lectura. Destino declarado: {target}
-- Antes de ejecutarla, comprobar que el conector o el editor apunta exactamente a ese proyecto.
SELECT 1 AS connection_ok;
SELECT {literal(target)} AS expected_project, current_database() AS database, current_user AS db_user;
{existing.strip()}
"""


class Writer:
    def __init__(self, limit, target):
        self.limit = limit
        self.target = target
        self.files = []
        self.current = []
        self.kind = None

    def wrap(self, statements, kind):
        body = "\n".join(statements)
        replica = "set local session_replication_role = replica;\n" if kind == "data" else ""
        return (f"-- Destino: {self.target}\nbegin;\nset local search_path = public, extensions;\n"
                + replica + body + "\ncommit;\n")

    def flush(self):
        if self.current:
            content = self.wrap(self.current, self.kind)
            if size(content) > self.limit:
                fail("Un lote supera el tamaño máximo.")
            self.files.append((self.kind, content))
        self.current = []

    def start(self, kind):
        self.flush()
        self.kind = kind

    def add(self, statement):
        if size(self.wrap([statement], self.kind)) > self.limit:
            fail("Una sentencia supera el tamaño máximo de un lote.")
        if self.current and size(self.wrap(self.current + [statement], self.kind)) > self.limit:
            self.flush()
        self.current.append(statement)

    def rows(self, rows, render):
        chunk = []
        overhead = size(self.wrap([render([])], self.kind))
        used = overhead
        for row in rows:
            encoded = dumps(row)
            addition = size(encoded) + 1
            if overhead + addition > self.limit:
                fail("Una fila supera el tamaño máximo de un lote.")
            if chunk and used + addition > self.limit:
                self.add(render(chunk))
                chunk, used = [], overhead
            # Si el lote actual está casi lleno, cerrarlo y aprovechar el siguiente.
            if not chunk and self.current:
                remaining = self.limit - size(self.wrap(self.current, self.kind))
                if remaining < overhead + addition:
                    self.flush()
            if chunk and self.current:
                combined = size(self.wrap(self.current + [render(chunk + [encoded])], self.kind))
                if combined > self.limit:
                    self.add(render(chunk))
                    self.flush()
                    chunk, used = [], overhead
            chunk.append(encoded)
            used += addition
        if chunk:
            self.add(render(chunk))


def build(b, target, create_schema, limit):
    serialized = dumps(b)
    if "$garra$" in serialized:
        fail("La copia contiene el delimitador reservado $garra$.")
    tables = order_tables(b["tables"])
    for t in tables:
        if len(t["rows"]) != t["row_count"]:
            fail("El número de filas no coincide en la tabla " + t["name"])

    w = Writer(limit, target)
    if create_schema:
        w.start("schema")
        for t in tables:
            name = "public." + q(t["name"])
            create = t["create_sql"]
            create, changed = re.subn(r'^\s*create\s+table\s+if\s+not\s+exists\s+', "create table ", create, count=1, flags=re.I)
            if not changed:
                fail("No se reconoce la definición de la tabla " + t["name"])
            # Crear y proteger la tabla en el mismo lote.
            block = [
                end(create),
                f"alter table {name} {'enable' if t['rls'] else 'disable'} row level security;",
                f"revoke all on table {name} from public, anon, authenticated;",
            ]
            w.add("\n".join(block))

        for f in order_functions(b["functions"]):
            fname, signature = function_info(f)
            grants = FUNCTION_GRANTS.get(fname, ["service_role"])
            block = [
                end(f),
                f"revoke all on function {signature} from public, anon, authenticated;",
                f"grant execute on function {signature} to {', '.join(grants)};",
            ]
            w.add("\n".join(block))

        for t in tables:
            for index in t["indexes"]:
                w.add(end(index))
        for t in tables:
            for policy in t["policies"]:
                w.add(end(policy))

    w.start("data")
    names = ", ".join("public." + q(t["name"]) for t in tables)
    name_literals = ", ".join(literal(t["name"]) for t in tables)
    w.add(f"""do $check$ begin
  if exists (
    select 1 from pg_constraint co
    join pg_class src on src.oid=co.conrelid
    join pg_namespace sn on sn.oid=src.relnamespace
    join pg_class dst on dst.oid=co.confrelid
    join pg_namespace dn on dn.oid=dst.relnamespace
    where co.contype='f' and dn.nspname='public' and dst.relname in ({name_literals})
      and (sn.nspname <> 'public' or src.relname not in ({name_literals}))
  ) then
    raise exception 'Hay tablas externas que dependen de las tablas a restaurar; no se vacía nada.';
  end if;
end $check$;
truncate {names};""")

    # No hace falta incluir los correos reales en el SQL de restauración.
    users = [{"id": u["id"], "created_at": u["created_at"]} for u in b["auth_users"]]

    def render_users(chunk):
        return f"""insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
select '00000000-0000-0000-0000-000000000000', (u->>'id')::uuid, 'authenticated', 'authenticated', 'restore+' || left(u->>'id', 8) || '@example.invalid', (u->>'created_at')::timestamptz, now(), '{{}}'::jsonb, '{{"restore_placeholder":true}}'::jsonb
from json_array_elements($garra$[{','.join(chunk)}]$garra$::json) u
on conflict (id) do nothing;"""

    if users:
        w.rows(users, render_users)

    for t in tables:
        if not t["rows"]:
            continue
        columns = list(t["rows"][0].keys())
        for row in t["rows"]:
            if set(row) != set(columns):
                fail("Las filas tienen columnas distintas en la tabla " + t["name"])
        name = "public." + q(t["name"])
        cols = ", ".join(q(c) for c in columns)

        def render(chunk, name=name, cols=cols):
            return (f"insert into {name} ({cols}) overriding system value "
                    f"select {cols} from json_populate_recordset(null::{name}, $garra$[{','.join(chunk)}]$garra$::json);")
        w.rows(t["rows"], render)

    w.start("finish")
    if create_schema:
        # Esta copia no guarda las propiedades de identidad. app_errors.id la usa según las migraciones.
        errors = next((t for t in tables if t["name"] == "app_errors"), None)
        if errors and re.search(r'\(\s*id bigint not null\s*,', errors["create_sql"], re.I):
            w.add("alter table public.app_errors alter column id add generated always as identity;")

    w.add(f"""do $seq$ declare r record; seq text; maximum bigint; begin
  for r in
    select n.nspname, c.relname, a.attname,
           pg_get_serial_sequence(format('%I.%I', n.nspname, c.relname), a.attname) as sequence
    from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    join pg_attribute a on a.attrelid=c.oid
    where n.nspname='public' and c.relkind in ('r','p')
      and c.relname in ({name_literals}) and a.attnum>0 and not a.attisdropped
  loop
    seq := r.sequence;
    if seq is not null then
      execute format('select max(%I) from %I.%I', r.attname, r.nspname, r.relname) into maximum;
      perform setval(seq::regclass, coalesce(maximum, 0) + 1, false);
    end if;
  end loop;
end $seq$;""")

    checks = []
    for t in tables:
        checks.append(f"""if (select count(*) from public.{q(t['name'])}) <> {len(t['rows'])} then
    raise exception {literal('Recuento incorrecto en ' + t['name'])};
  end if;""")
        for cols, schema, ref, refs in foreign_keys(t):
            present = " and ".join(f"s.{q(c)} is not null" for c in cols)
            match = " and ".join(f"d.{q(r)} = s.{q(c)}" for c, r in zip(cols, refs))
            checks.append(f"""if exists (select 1 from public.{q(t['name'])} s where {present}
      and not exists (select 1 from {relation(schema, ref)} d where {match})) then
    raise exception {literal('Relación incorrecta en ' + t['name'] + ' -> ' + schema + '.' + ref)};
  end if;""")
    if users:
        ids = dumps([u["id"] for u in users])
        checks.append(f"""if (select count(*) from auth.users where id in
      (select value::uuid from json_array_elements_text($garra${ids}$garra$::json))) <> {len(users)} then
    raise exception 'Faltan usuarios de la copia';
  end if;""")
    w.add("do $verify$ begin\n  " + "\n  ".join(checks) + "\nend $verify$;")

    if create_schema:
        for t in tables:
            for trigger in t["triggers"]:
                w.add(end(trigger))
        allowed = {"SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN"}
        for t in tables:
            for g in t["grants"]:
                if g["grantee"] not in ("anon", "authenticated") or g["privilege"] not in allowed:
                    fail("Permiso no reconocido en la tabla " + t["name"])
                w.add(f"grant {g['privilege']} on table public.{q(t['name'])} to {q(g['grantee'])};")
    w.flush()
    return w.files


def connection_project(url):
    p = urlparse(url)
    if p.scheme not in ("postgres", "postgresql"):
        fail("GARRA_RESTORE_DB_URL debe ser una URL de PostgreSQL.")
    host = (p.hostname or "").lower()
    user = unquote(p.username or "")
    candidates = set()
    m = re.fullmatch(r"db\.([a-z0-9]+)\.supabase\.co", host)
    if m:
        candidates.add(m.group(1))
    if host.endswith(".pooler.supabase.com"):
        m = re.fullmatch(r"[^.]+\.([a-z0-9]+)", user)
        if m:
            candidates.add(m.group(1))
    if len(candidates) != 1:
        fail("No se puede verificar el proyecto de la conexión directa.")
    return candidates.pop()


def run_psql(url, sql, label):
    # La URL no aparece en los argumentos del proceso ni en los mensajes.
    p = urlparse(url)
    env = os.environ.copy()
    env.update({
        "PGHOST": p.hostname or "",
        "PGPORT": str(p.port or 5432),
        "PGUSER": unquote(p.username or ""),
        "PGPASSWORD": unquote(p.password or ""),
        "PGDATABASE": unquote(p.path.lstrip("/")) or "postgres",
        "PGSSLMODE": "require",
        "PGCONNECT_TIMEOUT": "15",
    })
    result = subprocess.run(
        ["psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=sqlstate"],
        input=sql, text=True, capture_output=True, env=env)
    if result.returncode:
        codes = re.findall(r'\b[0-9A-Z]{5}\b', result.stderr)
        detail = (" (código " + codes[0] + ")") if codes else ""
        fail("Falló " + label + detail + ". Se detiene la restauración; no se muestran datos de las filas.")
    return result.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("backup")
    parser.add_argument("--target-project", required=True, help="ID exacto del proyecto de destino")
    parser.add_argument("--output-dir", required=True, help="Directorio nuevo y privado, fuera del repositorio")
    parser.add_argument("--create-schema", action="store_true", help="Crear también el esquema desde cero")
    parser.add_argument("--max-bytes", type=int, default=DEFAULT_LIMIT)
    parser.add_argument("--execute", action="store_true", help="Ejecutar con psql tras comprobar la conexión")
    parser.add_argument("--allow-production", action="store_true", help="Permitir producción solo con autorización expresa")
    args = parser.parse_args()

    target = args.target_project
    if target != TEST_PROJECT:
        if not (target == PRODUCTION_PROJECT and args.allow_production):
            fail("Destino no permitido. Por defecto solo se restaura en el proyecto de pruebas " + TEST_PROJECT + ".")
    if not 10_000 <= args.max_bytes <= MAX_LIMIT:
        fail(f"--max-bytes debe estar entre 10000 y {MAX_LIMIT}.")

    backup = Path(args.backup)
    with backup.open(encoding="utf-8") as f:
        b = json.load(f)
    manifest_path = backup.parent / "manifest.json"
    if manifest_path.exists():
        with manifest_path.open(encoding="utf-8") as f:
            manifest = json.load(f)
        counts = {t["name"]: len(t["rows"]) for t in b["tables"]}
        if (counts != manifest["counts"] or len(b["auth_users"]) != manifest["auth_users"]
                or len(b["functions"]) != manifest["functions"]
                or b.get("taken_at") != manifest.get("taken_at")):
            fail("La copia no coincide con manifest.json.")

    url = None
    if args.execute:
        url = os.environ.get("GARRA_RESTORE_DB_URL")
        if not url:
            fail("Falta GARRA_RESTORE_DB_URL.")
        if connection_project(url) != target:
            fail("La conexión no corresponde al proyecto de destino indicado.")

    output = Path(args.output_dir).resolve()
    repo = Path(__file__).resolve().parent.parent
    if output == repo or repo in output.parents:
        fail("El directorio de salida debe estar fuera del repositorio: contiene datos personales.")
    if output.exists():
        fail("El directorio de salida ya existe; usa uno nuevo para no mezclar lotes.")

    check = preflight(b, target, args.create_schema)
    files = build(b, target, args.create_schema, args.max_bytes)

    # Con ejecución directa, comprobar conexión y destino antes de generar o modificar nada.
    if args.execute:
        run_psql(url, "SELECT 1;", "la lectura inicial")
        run_psql(url, check, "la comprobación del destino")

    os.umask(0o077)
    output.mkdir(parents=True, mode=0o700)
    all_files = [("000-preflight.sql", check)]
    for i, (kind, content) in enumerate(files, 1):
        all_files.append((f"{i:03d}-{kind}.sql", content))
    verify_name = f"{len(files)+1:03d}-verify.sql"
    all_files.append((verify_name, count_query(b) + "\n"))
    for name, content in all_files:
        path = output / name
        with path.open("x", encoding="utf-8") as f:
            f.write(content)
        os.chmod(path, 0o600)
    index = {
        "target_project": target,
        "taken_at": b.get("taken_at"),
        "create_schema": args.create_schema,
        "files": [{"name": name, "bytes": size(content)} for name, content in all_files],
    }
    with (output / "index.json").open("x", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, indent=2)

    if args.execute:
        for name, content in all_files[1:-1]:
            run_psql(url, content, name)
            print("Completado:", name)
        print(run_psql(url, all_files[-1][1], verify_name))
    else:
        print(f"Generados {len(all_files)} archivos en {output}. Destino: {target}.")
        print("Ejecutar primero 000-preflight.sql y después los demás en orden, deteniéndose ante cualquier error.")


if __name__ == "__main__":
    main()
