"""Click entry point. Only explicit audit commands perform network I/O."""
import asyncio
import html
import json
import math
import os
import sys
import tempfile
from importlib.metadata import version
from pathlib import Path

import click
import httpx
import yaml
from pydantic import TypeAdapter, ValidationError

from . import adapter
from .config import Levels, load

PATH = click.Path(path_type=Path)
COMMANDS = {
    "config": {"validate": None},
    "audit": {"run": None, "report": None, "compare": None},
    "validate": {"sitemap": "sitemap", "robots": "robots", "metadata": "metadata",
                 "structured-data": "structured_data"},
    "check": {"indexability": "indexability", "links": "internal_links", "performance": "performance"},
    "ci": {"run": None},
}


def options(func):
    for name, kind in (("config", PATH), ("target", str), ("staging-target", str), ("routes", str),
                       ("output", PATH), ("format", click.Choice(["table", "json", "html"])),
                       ("fail-on", str), ("baseline", PATH), ("timeout", click.FloatRange(0.01, 3600))):
        func = click.option("--" + name, type=kind, multiple=name in ("routes", "fail-on"))(func)
    for name in ("verbose", "quiet", "no-cache"):
        func = click.option("--" + name, is_flag=True)(func)
    return func


@click.group()
@options
@click.pass_context
def root(ctx, **opts):
    """Read-only SEO checks. Place flags before the command or after the subcommand."""
    ctx.obj = opts


def read_report(path, trusted=False):
    data = json.loads(path.read_text(encoding="utf-8"))
    if (data["schema"] != 1 or data["complete"] is not True or data["exit_code"] not in (0, 1)
            or (trusted and (data["exit_code"] != 0 or not data["checked"]))
            or not isinstance(data["checked"], list) or not isinstance(data["findings"], list)
            or not isinstance(data["target"], str) or not isinstance(data["groups"], list)
            or not isinstance(data["routes"], list)):
        raise ValueError
    for f in data["findings"]:
        if f["severity"] not in adapter.diagnostics.SEVERITY or not isinstance(f["urls"], list):
            raise ValueError
    return data


def write(path, text):
    path.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False, mode="w", encoding="utf-8") as tmp:
        tmp.write(text + "\n")
    os.replace(tmp.name, path)


def emit(report, out, fmt, quiet):
    raw = json.dumps(report, sort_keys=True, ensure_ascii=True, indent=2, allow_nan=False)
    if fmt == "html":
        display = '<!doctype html><meta charset="utf-8"><title>SEO report</title><pre>' + html.escape(raw) + "</pre>"
    elif fmt == "table":
        lines = [f"{k:18} {v}" for k, v in report.items() if k not in ("findings", "checked", "metrics", "diff", "blocked")]
        if "checked" in report:
            lines.append(f"Checked            {len(report['checked'])}")
            lines.extend(f"{f['severity']:10} {f['code']:30} {len(f['urls'])}" for f in report["findings"])
        if "diff" in report:
            lines.extend(f"{k:18} {len(v)}" for k, v in report["diff"].items())
        display = "\n".join(lines)
    else:
        display = raw
    write(out / "report.json", raw)
    if fmt != "json":
        write(out / ("report.html" if fmt == "html" else "report.txt"), display)
    if not quiet:
        click.echo(display)


def run(command, group, opts):
    if command == "version":
        return {"version": version("nexops-seo")}, 0
    cfg = load(opts["config"] or Path("nexops-seo.yaml"), opts["target"], opts["staging_target"])
    if (opts["verbose"] and opts["quiet"]) or not math.isfinite(opts["timeout"] or 120):
        raise ValueError
    if opts["fail_on"]:
        cfg.ci.fail_on = TypeAdapter(list[Levels]).validate_python(
            [s.strip() for arg in opts["fail_on"] for s in arg.split(",")])
    routes = sorted({s.strip() for arg in opts["routes"] for s in arg.split(",")})
    for route in routes:
        if not route.startswith("/") or route.startswith("//") or "#" in route:
            raise ValueError
        cfg.project.check(cfg.project.production_url.rstrip("/") + route)
    if len(routes) > cfg.seo.max_pages:
        raise ValueError
    if command in ("config validate", "doctor"):
        return {"configuration": "valid", "engine": "imported", "mode": "offline",
                "version": version("nexops-seo")}, 0
    if command == "audit compare" and not opts["baseline"]:
        raise ValueError
    baseline = read_report(opts["baseline"], True) if opts["baseline"] else None
    if command in ("audit report", "audit compare"):
        report = read_report(opts["source"])
        if command == "audit report":
            return report, report["exit_code"]
        report.pop("diff", None)
    else:
        groups = [group] if group else [k for k, v in cfg.seo.audit.model_dump().items() if v]
        if opts["verbose"]:
            click.echo("Running " + ", ".join(groups), err=True)
        try:
            report = asyncio.run(asyncio.wait_for(adapter.execute(cfg, groups, routes, opts["no_cache"]),
                                                  opts["timeout"] or 120))
        except (TimeoutError, httpx.TimeoutException):
            raise adapter.Failure(6, "Timed out") from None
        except PermissionError:
            raise adapter.Failure(4, "Access denied") from None
        except (httpx.HTTPError, OSError):
            raise adapter.Failure(5, "Network request failed") from None
        except adapter.Failure:
            raise
        except Exception:
            raise adapter.Failure(3, "Engine execution failed") from None
    return report, adapter.gate(report, cfg, baseline)


def register(parent, name, group=None):
    command = name if parent is root else parent.name + " " + name

    @click.pass_context
    def callback(ctx, **flags):
        opts = {**ctx.obj, **{k: v for k, v in flags.items() if v not in (None, False, ())}}
        out = opts["output"] or Path(".nexops/seo") / command.replace(" ", "-")
        fmt = opts["format"] or "table"
        try:
            for key in ("config", "baseline", "source"):
                if opts.get(key) and opts[key].resolve() in {(out / ("report."+ext)).resolve() for ext in ("json","html","txt")}:
                    raise ValueError
            report, code = run(command, group, opts)
        except adapter.Failure as exc:
            report, code = {"error": str(exc), "complete": False}, exc.code
        except ValidationError as exc:
            report, code = {"error": "Invalid configuration", "validation_errors": exc.error_count()}, 2
        except (ValueError, KeyError, TypeError, OSError, yaml.YAMLError, AttributeError, RecursionError):
            report, code = {"error": "Invalid configuration, scope or artifact"}, 2
        except Exception:
            report, code = {"error": "Engine execution failed", "complete": False}, 3
        report["exit_code"] = code
        if code == 2:
            if not opts["quiet"]:
                click.echo(json.dumps(report) if fmt == "json" else report["error"], err=True)
        elif command in ("version", "config validate", "doctor") and not opts["output"]:
            if not opts["quiet"]:
                if fmt == "json":
                    click.echo(json.dumps(report))
                elif fmt == "html":
                    click.echo("<pre>" + html.escape(json.dumps(report)) + "</pre>")
                else:
                    click.echo("\n".join(f"{k:18} {v}" for k, v in report.items()))
        else:
            try:
                emit(report, out, fmt, opts["quiet"])
            except OSError:
                click.echo("Cannot write report", err=True)
                ctx.exit(2)
        ctx.exit(code)

    if command in ("audit report", "audit compare"):
        callback = click.option("--input", "source", required=True, type=PATH)(callback)
    parent.command(name)(options(callback))


for section, entries in COMMANDS.items():
    parent = click.Group(section)
    root.add_command(parent)
    for name, group in entries.items():
        register(parent, name, group)
for name in ("version", "doctor"):
    register(root, name)


def main():
    try:
        code = root.main(standalone_mode=False, prog_name="nexops-seo")
    except click.ClickException:
        click.echo("Invalid arguments. See nexops-seo --help.", err=True)
        code = 2
    except (KeyboardInterrupt, click.Abort):
        code = 6
    sys.exit(code or 0)


if __name__ == "__main__":
    main()
