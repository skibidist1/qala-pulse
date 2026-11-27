import asyncio, pathlib
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(); p = await b.new_page(viewport={'width':1920,'height':1080})
        await p.goto(pathlib.Path('slides.html').resolve().as_uri(), wait_until='networkidle'); await p.evaluate('document.fonts.ready')
        await p.pdf(path='slides.pdf', width='1920px', height='1080px', print_background=True)
        for i in range(5):
            await p.evaluate(f'window.scrollTo(0, {i*1080})'); await p.screenshot(path=f'slide_{i+1}.png', clip={'x':0,'y':i*1080,'width':1920,'height':1080}, full_page=True)
        await b.close()
asyncio.run(main())
