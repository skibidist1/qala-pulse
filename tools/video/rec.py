"""Record title cards and a scripted site walkthrough with CDP screencast (crisp frames), then turn each into an exact-length mp4."""
import asyncio, base64, json, pathlib, subprocess, sys, time
from playwright.async_api import async_playwright

D = pathlib.Path(__file__).parent
SITE = sys.argv[1] if len(sys.argv) > 1 else 'https://qala-pulse-mu.vercel.app'
W, H = 1920, 1080

CURSOR = """
(() => { if (window.__cur) return; const c = document.createElement('div'); window.__cur = c;
 c.style.cssText = 'position:fixed;left:0;top:0;width:34px;height:34px;z-index:99999;pointer-events:none;transition:transform .05s linear;';
 c.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34"><path d="M4 2l15 9-7 1.5L8.5 20z" fill="#1C2B2D" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
 const add = () => document.body && document.body.appendChild(c); add() || document.addEventListener('DOMContentLoaded', add);
 addEventListener('mousemove', e => { c.style.transform = `translate(${e.clientX-4}px, ${e.clientY-3}px)`; }, true);
 addEventListener('mousedown', e => { const r = document.createElement('div');
   r.style.cssText = `position:fixed;left:${e.clientX-30}px;top:${e.clientY-30}px;width:60px;height:60px;border-radius:50%;border:4px solid #F2B33D;z-index:99998;pointer-events:none;transition:all .5s ease-out;opacity:1`;
   document.body.appendChild(r); requestAnimationFrame(() => { r.style.transform = 'scale(1.8)'; r.style.opacity = '0'; }); setTimeout(() => r.remove(), 600); }, true);
})();
"""


class Rec:
    def __init__(self, page, name):
        self.page, self.name, self.frames = page, name, []

    async def start(self):
        self.cdp = await self.page.context.new_cdp_session(self.page)
        self.out = D / 'frames' / self.name
        self.out.mkdir(parents=True, exist_ok=True)
        async def on_frame(p):
            ts = time.monotonic()
            f = self.out / f'{len(self.frames):05d}.jpg'
            f.write_bytes(base64.b64decode(p['data']))
            self.frames.append((ts, f))
            try: await self.cdp.send('Page.screencastFrameAck', {'sessionId': p['sessionId']})
            except Exception: pass
        self.cdp.on('Page.screencastFrame', lambda p: asyncio.ensure_future(on_frame(p)))
        await self.cdp.send('Page.startScreencast', {'format': 'jpeg', 'quality': 92, 'maxWidth': W, 'maxHeight': H, 'everyNthFrame': 1})
        self.t0 = time.monotonic()

    async def stop(self, dur):
        await self.wait_until(dur)
        await self.cdp.send('Page.stopScreencast')
        await asyncio.sleep(0.2)
        # concat list with real frame durations, trimmed/padded to exactly `dur`
        fr = [(ts - self.t0, f) for ts, f in self.frames]
        fr = [(max(0, t), f) for t, f in fr]
        lines = []
        for i, (t, f) in enumerate(fr):
            if t >= dur: break
            nxt = fr[i + 1][0] if i + 1 < len(fr) else dur
            d = max(0.001, min(nxt, dur) - t)
            if i == 0 and t > 0: d += t
            lines += [f"file '{f}'", f'duration {d:.4f}']
        lines.append(f"file '{fr[min(len(fr) - 1, max(0, i))][1]}'")
        lst = D / f'{self.name}.txt'
        lst.write_text('\n'.join(lines) + '\n')
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', str(lst), '-vf', f'scale={W}:{H}:flags=lanczos,fps=30,format=yuv420p', '-t', f'{dur}', '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', str(D / f'{self.name}.mp4')], check=True)
        print(self.name, len(self.frames), 'frames ->', dur, 's')

    async def wait_until(self, t):
        d = t - (time.monotonic() - self.t0)
        if d > 0: await asyncio.sleep(d)


async def center(page, sel, nth=0):
    return await page.evaluate("""([s, n]) => { const e = document.querySelectorAll(s)[n]; if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }""", [sel, nth])


async def move(page, xy, steps=28):
    await page.mouse.move(xy[0], xy[1], steps=steps)


async def click(page, sel, nth=0, steps=28):
    xy = await center(page, sel, nth)
    if not xy: print('missing', sel); return
    await move(page, xy, steps); await asyncio.sleep(0.12)
    await page.mouse.down(); await asyncio.sleep(0.06); await page.mouse.up()


async def click_text(page, sel, text, steps=28):
    xy = await page.evaluate("""([s, t]) => { const e = [...document.querySelectorAll(s)].find(x => x.textContent.trim().startsWith(t)); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }""", [sel, text])
    if not xy: print('missing', sel, text); return
    await move(page, xy, steps); await asyncio.sleep(0.12)
    await page.mouse.down(); await asyncio.sleep(0.06); await page.mouse.up()


async def scroll_to(page, sel, offset=90, ms=1100):
    await page.evaluate("""([s, off, ms]) => new Promise(res => { const e = document.querySelector(s); const y0 = scrollY, y1 = Math.max(0, e.getBoundingClientRect().top + scrollY - off); const t0 = performance.now();
      const step = (now) => { const k = Math.min(1, (now - t0) / ms); const ease = k < .5 ? 2*k*k : 1 - Math.pow(-2*k + 2, 2) / 2; scrollTo(0, y0 + (y1 - y0) * ease); k < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); })""", [sel, offset, ms])


async def cards(browser, scene, dur, photos):
    ctx = await browser.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1)
    page = await ctx.new_page()
    await page.add_init_script(f'window.PHOTOS = {json.dumps(photos)};')
    await page.goto((D / 'cards.html').as_uri() + f'?s={scene}&hold=1')
    await page.evaluate("document.fonts.ready")
    # restart animations from zero now that fonts are in
    await page.evaluate("document.getAnimations().forEach(a => { a.currentTime = 0; })")
    r = Rec(page, scene); await r.start(); await r.stop(dur)
    await ctx.close()


async def site(browser, T):
    ctx = await browser.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, locale='ru-RU')
    page = await ctx.new_page()
    await page.add_init_script(CURSOR)
    await page.add_init_script("document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.zoom = '1.25'; });")
    await page.goto(SITE + '/?city=zhetisu&q=0&lang=ru', wait_until='networkidle')
    await page.wait_for_selector('#map .reg')
    await page.mouse.move(1500, 700)
    await asyncio.sleep(1.0)
    r = Rec(page, 'site'); await r.start()
    # --- map: winter -> summer -> winter -> summer
    m = T['map']
    await r.wait_until(m + 2.6); await click_text(page, '#seasons button', 'Июл')
    await r.wait_until(m + 5.6); await click_text(page, '#seasons button', 'Янв')
    await r.wait_until(m + 7.6); await click_text(page, '#seasons button', 'Июл')
    await r.wait_until(m + 9.2); await click(page, '#map .town:not(.dim) text', 0)  # warm-up hover
    # --- card: Astana
    c = T['card']
    await r.wait_until(c + 0.2)
    xy = await page.evaluate("""() => { const g = [...document.querySelectorAll('#map .town')].find(x => x.textContent.startsWith('Астана')); const r = g.querySelector('circle').getBoundingClientRect(); return [r.x + r.width/2, r.y + r.height/2]; }""")
    await move(page, xy); await asyncio.sleep(0.1); await page.mouse.down(); await page.mouse.up()
    await r.wait_until(c + 3.2); await scroll_to(page, '#detail .sights', 110, 1400)
    await move(page, (await center(page, '#detail .sight', 0)), 30)
    await r.wait_until(c + 6.0); await move(page, (await center(page, '#detail .sight', 1)), 30)
    await r.wait_until(c + 7.6); await move(page, (await center(page, '#detail .sight', 2)), 30)
    await r.wait_until(c + 9.2); await scroll_to(page, '#detail .tripbox', 260, 1200)
    await move(page, (await center(page, '#detail .total b')), 30)
    # --- alternatives: Almaty city
    a = T['alt']
    await r.wait_until(a + 0.1); await scroll_to(page, '#map', 120, 900)
    xy = await page.evaluate("""() => { const g = [...document.querySelectorAll('#map .town')].find(x => x.textContent.startsWith('Алматы')); const r = g.querySelector('circle').getBoundingClientRect(); return [r.x + r.width/2, r.y + r.height/2]; }""")
    await move(page, xy); await asyncio.sleep(0.1); await page.mouse.down(); await page.mouse.up()
    await r.wait_until(a + 2.6); await scroll_to(page, '#detail .alts', 380, 1300)
    await move(page, (await center(page, '#detail .alts li', 0)), 30)
    await r.wait_until(a + 6.0); await move(page, (await center(page, '#detail .alts .save', 0)), 25)
    # --- plan
    p = T['plan']
    await r.wait_until(p + 0.1); await scroll_to(page, '.plan', 120, 1100)
    await click(page, '#pWhen'); await page.select_option('#pWhen', '2')
    await r.wait_until(p + 2.2); await click(page, '#pWhat'); await page.select_option('#pWhat', 'lakes')
    await r.wait_until(p + 3.8)
    b = await page.evaluate("() => { const r = document.getElementById('pBudget').getBoundingClientRect(); return [r.x, r.y + r.height/2, r.width]; }")
    await move(page, (b[0] + b[2] * 0.5, b[1]))
    await page.mouse.down(); await page.mouse.move(b[0] + b[2] * 0.2, b[1], steps=18); await page.mouse.up()
    await r.wait_until(p + 5.4); await move(page, (await center(page, '#planOut li', 0)), 25)
    # --- languages
    l = T['lang']
    await r.wait_until(l + 0.1); await scroll_to(page, 'body', 0, 900)
    await r.wait_until(l + 1.0); await click_text(page, '#langs button', 'Қаз')
    await r.wait_until(l + 2.6); await click_text(page, '#langs button', 'Eng')
    await r.wait_until(l + 4.2); await click_text(page, '#langs button', '中文')
    await r.stop(T['end'])
    await ctx.close()


async def main():
    T = json.loads((D / 'timing.json').read_text())
    photos = json.loads((D / 'photos.json').read_text())
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        which = sys.argv[2].split(',') if len(sys.argv) > 2 else ['intro', 'how', 'end', 'site']
        if 'intro' in which: await cards(browser, 'intro', T['durs']['intro'], photos)
        if 'how' in which: await cards(browser, 'how', T['durs']['how'], photos)
        if 'end' in which: await cards(browser, 'end', T['durs']['end'], photos)
        if 'site' in which: await site(browser, T['site'])
        await browser.close()

asyncio.run(main())
