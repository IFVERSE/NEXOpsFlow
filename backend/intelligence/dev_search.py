"""Run the isolated analysis service alongside Next.js or its browser tests."""
import argparse
import os
from pathlib import Path
import secrets
import socket
import subprocess
import threading
import time

import uvicorn


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--test", action="store_true")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    os.environ["NEXOPS_ANALYSIS_KEY"] = secrets.token_hex(32)
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        os.environ["NEXOPS_ANALYSIS_URL"] = f"http://127.0.0.1:{listener.getsockname()[1]}"
        service = uvicorn.Server(uvicorn.Config("search_service:app", log_level="warning"))
        thread = threading.Thread(target=service.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 15
            while not service.started:
                if not thread.is_alive() or time.monotonic() > deadline:
                    raise RuntimeError("Analysis service failed to start")
                time.sleep(0.1)
            command = (["scripts/test-browser.mjs", "search-analysis.spec.mjs", "account.spec.mjs",
                        "--reporter=line"] if args.test else ["node_modules/next/dist/bin/next", "dev"])
            return subprocess.call(["node", *command], cwd=root)
        finally:
            service.should_exit = True
            thread.join(timeout=5)


if __name__ == "__main__":
    raise SystemExit(main())
