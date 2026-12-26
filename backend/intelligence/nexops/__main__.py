"""CLI.  python -m nexops serve | audit <url> [--csv gsc.csv] [--pages 50]"""
from __future__ import annotations
import argparse, asyncio, getpass, json, logging, os
from .seo import crawler, diagnostics, fixes, keywords

def main() -> None:
    ap = argparse.ArgumentParser(prog="nexops")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("worker", help="process queued work (run several for throughput)")
    sub.add_parser("migrate", help="create Postgres tables using DATABASE_ADMIN_URL")
    migrate_sqlite = sub.add_parser("migrate-sqlite", help="import a legacy SQLite history database into Supabase Postgres")
    migrate_sqlite.add_argument("--source", required=True, help="Path to the legacy nexops.db file")
    migrate_sqlite.add_argument("--dry-run", action="store_true", help="Count source records without writing")
    migrate_operations = sub.add_parser("migrate-operations-sqlite", help="import local Request Centre history into Supabase")
    migrate_operations.add_argument("--source", required=True, help="Path to .nexops/operations.sqlite3")
    migrate_operations.add_argument("--organization-id", required=True, help="Destination Supabase organization UUID")
    migrate_operations.add_argument("--user-id", required=True, help="Supabase Auth UUID that will own the imported requests")
    migrate_operations.add_argument("--dry-run", action="store_true", help="Validate and count without writing")
    mem = sub.add_parser("member", help="give a signed-in user a role in an organisation")
    mem.add_argument("org"); mem.add_argument("user_id"); mem.add_argument("role", choices=["requester", "approver", "admin"])
    seed = sub.add_parser("seed-admin", help="create or reset the super admin of the admin panel")
    seed.add_argument("email")
    s = sub.add_parser("serve")
    s.add_argument("--port", type=int, default=8000)
    a = sub.add_parser("audit", help="one-off audit; only crawl sites you may crawl")
    a.add_argument("url")
    a.add_argument("--csv")
    a.add_argument("--pages", type=int, default=50)
    args = ap.parse_args()
    if args.cmd == "serve":
        import uvicorn
        uvicorn.run("nexops.api:app", host="127.0.0.1", port=args.port)
        return
    if args.cmd == "migrate":
        from .store import Store
        Store.migrate(os.environ["DATABASE_ADMIN_URL"])
        return print("schema ready")
    if args.cmd == "migrate-sqlite":
        from .migrate_sqlite import migrate_sqlite_to_postgres
        target = os.getenv("DATABASE_ADMIN_URL")
        if not target:
            raise SystemExit("Set DATABASE_ADMIN_URL to the Supabase Postgres admin connection string.")
        result = migrate_sqlite_to_postgres(args.source, target, args.dry_run)
        return print(json.dumps(result, indent=2))
    if args.cmd == "migrate-operations-sqlite":
        from .migrate_operations import import_local_requests
        target = os.getenv("DATABASE_ADMIN_URL")
        if not target:
            raise SystemExit("Set DATABASE_ADMIN_URL to the Supabase Postgres admin connection string.")
        result = import_local_requests(args.source, target, args.organization_id, args.user_id, args.dry_run)
        return print(json.dumps(result, indent=2))
    if args.cmd == "seed-admin":
        from .admin import Admins
        from .engine import Engine
        password = getpass.getpass("New password (12+ characters): ")
        if password != getpass.getpass("Repeat it: "):
            raise SystemExit("passwords do not match")
        try:
            Admins(Engine().store).seed(args.email, password, replace=True)
        except ValueError as e:
            raise SystemExit(str(e))
        return print("super admin ready; sign in at /admin (you will be asked to change the password)")
    if args.cmd in ("worker", "member"):
        from . import worker
        from .engine import Engine
        engine = Engine()
        if args.cmd == "member":
            engine.store.add_member(args.org, args.user_id, args.role)
            return print("saved")
        logging.basicConfig(level=logging.INFO)
        return asyncio.run(worker.serve(engine))
    crawl = asyncio.run(crawler.crawl(args.url, max_pages=args.pages))
    found = diagnostics.diagnose(crawl)
    out = {"pages": len(crawl["pages"]), "findings": found, "proposed_changes": fixes.propose(found, crawl)}
    if args.csv:
        with open(args.csv, encoding="utf-8-sig") as f:
            out["keywords"] = keywords.analyse(keywords.parse_csv(f.read()))
    print(json.dumps(out, indent=2))

if __name__ == "__main__":
    main()
