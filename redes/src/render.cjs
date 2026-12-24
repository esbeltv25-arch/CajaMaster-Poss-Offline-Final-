const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [f, w, h] of [['perfil', 1080, 1080], ['portada', 1640, 624]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.goto('file://' + __dirname + '/' + f + '.html'); await p.waitForTimeout(600);
    await p.screenshot({ path: __dirname + '/../' + f + '.png' });
  }
  await b.close();
})();
