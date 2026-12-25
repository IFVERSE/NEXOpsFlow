"""Headless-browser rendering for JavaScript sites.

The browser is given NO network of its own (dead proxy). Every request it makes is intercepted and
served by the same SSRF-safe fetcher as the static crawler, so page scripts cannot reach private
addresses. Only GET is allowed, so rendering cannot submit or change anything."""
from __future__ import annotations
import asyncio, os
from .net import UA, fetch

class Renderer:
    def __init__(self, fetcher=fetch, concurrency: int = 2, max_requests: int = 80):
        self.fetcher, self.max_requests = fetcher, max_requests
        self.sem = asyncio.Semaphore(concurrency)
        self.pw = self.browser = None
        self.start_lock = asyncio.Lock()

    async def _start(self):
        async with self.start_lock:
            if not self.browser:
                from playwright.async_api import async_playwright      # optional dependency
                self.pw = await async_playwright().start()
                self.browser = await self.pw.chromium.launch(
                    executable_path=os.getenv("NEXOPS_TEST_CHROMIUM"), proxy={"server": "http://127.0.0.1:9", "bypass": "<-loopback>"},
                    args=["--force-webrtc-ip-handling-policy=disable_non_proxied_udp"])

    async def render(self, url: str) -> str:
        await self._start()
        async with self.sem:
            context = await self.browser.new_context(user_agent=UA, service_workers="block")
            count = 0

            async def handle(route):
                nonlocal count
                req = route.request
                count += 1
                if req.method != "GET" or count > self.max_requests or req.resource_type in ("image", "media", "font"):
                    return await route.abort()
                try:
                    r = await self.fetcher(req.url, max_bytes=4_000_000)
                    keep = ("content-type", "access-control-allow-origin")
                    await route.fulfill(status=r.status if r.status in range(200, 600) else 502, body=r.body,
                                        headers={k: v for k, v in r.headers.items() if k in keep})
                except Exception:
                    await route.abort()
            try:
                await context.route("**/*", handle)
                await context.route_web_socket("**/*", lambda ws: ws.close())
                page = await context.new_page()
                await page.goto(url, wait_until="domcontentloaded", timeout=15000)
                try:
                    await page.wait_for_load_state("networkidle", timeout=8000)
                except Exception:
                    pass                       # pages that poll forever: take what has rendered
                return await page.content()
            finally:
                await context.close()

    async def close(self):
        if self.browser:
            await self.browser.close()
            await self.pw.stop()
