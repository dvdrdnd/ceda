// Prueba de extremo a extremo de Ceda con un navegador real (Playwright).
// Uso: node e2e.js <carpeta_web_generada>   (sirve la carpeta en /ceda, como GitHub Pages)
// También vale contra la web publicada: node e2e.js --url https://dvdrdnd.github.io/ceda
// Sale con código 1 si algo falla.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const args = process.argv.slice(2);
let BASE, servidor;
const errores = [];
const mal = m => { errores.push(m); console.log('  ✗ ' + m); };
const bien = m => console.log('  ✓ ' + m);

function servir(dir) {
  const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain' };
  servidor = http.createServer((req, res) => {
    let u = decodeURIComponent(req.url.split('?')[0]);
    if (!u.startsWith('/ceda')) { res.writeHead(404); return res.end(); }
    let f = path.join(dir, u.slice(5));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end('no'); }
    res.writeHead(200, { 'content-type': tipos[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => servidor.listen(0, () => r(`http://127.0.0.1:${servidor.address().port}/ceda`)));
}

async function pagina(navegador, { externos = false } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: 420, height: 900 } });
  const p = await ctx.newPage();
  p.errores = [];
  p.on('pageerror', e => p.errores.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|gumroad|cuentas-avisadero/i.test(m.text())) p.errores.push(m.text()); });
  // En local no salimos a internet: Gumroad y el servicio de cuentas se cortan, y la app debe funcionar igual.
  if (!externos) await p.route(/gumroad\.com|cuentas-avisadero|pages\.dev/, r => r.abort());
  return p;
}

(async () => {
  const enLinea = args[0] === '--url';
  BASE = enLinea ? args[1].replace(/\/$/, '') : await servir(path.resolve(args[0]));
  console.log('Probando', BASE);
  const nav = await chromium.launch();
  try {
    // 1. Repaso en la app de España con preguntas con imagen.
    {
      const p = await pagina(nav, { externos: enLinea });
      const banco = await (await fetch(BASE + '/app/banco.json')).json();
      const conImg = banco.preguntas.filter(q => q.imagen && q.por_que_no);
      if (!conImg.length) mal('el banco de España no tiene preguntas con imagen');
      // Se sirve a la app un banco solo con esas preguntas para que la primera tenga imagen seguro.
      await p.route('**/app/banco.json', r => r.fulfill({ json: { ...banco, preguntas: conImg } }));
      await p.goto(BASE + '/app/');
      await p.waitForSelector('.opcion', { timeout: 15000 });
      const img = p.locator('.figura img').first();
      await img.waitFor({ timeout: 5000 }).catch(() => {});
      if (await img.count()) {
        const ok = await img.evaluate(i => i.complete && i.naturalWidth > 0);
        ok ? bien('la pregunta muestra su imagen') : mal('la imagen de la pregunta no carga');
        (await img.getAttribute('alt')) ? bien('la imagen tiene texto alternativo') : mal('imagen sin texto alternativo');
      } else mal('la pregunta con imagen no muestra la figura');
      // Responde mal a propósito para ver la explicación de las falsas.
      const correcta = await p.evaluate(() => sesion.cola[sesion.i].correcta);
      const botones = p.locator('.opcion');
      const n = await botones.count();
      for (let k = 0; k < n; k++) {
        if (+(await botones.nth(k).getAttribute('data-o')) !== correcta) { await botones.nth(k).click(); break; }
      }
      await p.waitForSelector('#resultado .veredicto');
      (await p.locator('.opcion.ok').count()) === 1 ? bien('marca la respuesta correcta en verde') : mal('no marca la correcta');
      (await p.locator('.porque li').count()) >= 1 ? bien('explica por qué son falsas las otras opciones') : mal('no aparece «Por qué no son las otras»');
      (await p.locator('.porque li.elegida').count()) === 1 ? bien('resalta la opción que eligió el alumno') : mal('no resalta la opción elegida');
      // Reporte de error: en local se simula el servidor; en línea se comprueba que la API responde (sin enviar nada).
      if (!enLinea) {
        let recibido = null;
        await p.route('**/api/ceda/reporte', async r => { recibido = JSON.parse(r.request().postData()); await r.fulfill({ json: { ok: true }, headers: { 'Access-Control-Allow-Origin': '*' } }); });
        await p.click('.reporte summary');
        await p.selectOption('#rep-m', 'confusa');
        await p.fill('#rep-x', 'prueba automática');
        await p.click('#form-rep button');
        await p.waitForFunction(() => document.querySelector('#rep-ok').textContent.length > 0);
        recibido && recibido.motivo === 'confusa' && recibido.id ? bien('el aviso de error llega al servidor con la pregunta y el motivo') : mal('el aviso de error no se envía bien');
      }
      await p.click('#sig');
      await p.waitForSelector('.opcion');
      bien('pasa a la siguiente pregunta');
      const cola = await p.evaluate(() => JSON.parse(localStorage.getItem('ceda-envio-v1') || '[]').length);
      cola >= 1 ? bien('apunta la respuesta para la estadística anónima') : mal('no apunta la respuesta para la estadística');
      const guardado = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ceda-es-B-v1')).tarjetas).length);
      guardado >= 1 ? bien('guarda el progreso en el dispositivo') : mal('no guarda el progreso');
      if (p.errores.length) mal('errores de JavaScript en la app: ' + p.errores.join(' | '));
      await p.close();
    }
    // 2. Simulacro completo con el banco real.
    {
      const p = await pagina(nav, { externos: enLinea });
      await p.goto(BASE + '/app/');
      await p.waitForSelector('#simulacro', { timeout: 15000 });
      await p.click('#simulacro');
      await p.waitForSelector('.ex-op');
      const total = await p.locator('.ex-num').count();
      total === 30 ? bien('el simulacro tiene 30 preguntas') : mal(`el simulacro tiene ${total} preguntas`);
      for (let i = 0; i < 5; i++) { await p.locator('.ex-op').first().click(); await p.click('#sig'); }
      await p.click('#finalizar');
      await p.waitForSelector('.ex-expl');
      (await p.locator('.ex-cab .txt-ok, .ex-cab .txt-mal').count()) ? bien('corrige el simulacro y da el resultado') : mal('no muestra el resultado del simulacro');
      // Vuelve a la portada: semáforo «¿Estoy listo?» y plan diario con fecha de examen.
      await p.click('#salir');
      await p.waitForSelector('.listo');
      (await p.locator('.listo .criterios li').count()) === 3 ? bien('muestra el semáforo «¿Estoy listo?» con 3 condiciones') : mal('el semáforo no tiene sus 3 condiciones');
      const f = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
      await p.fill('#fecha', f); await p.dispatchEvent('#fecha', 'change');
      await p.waitForFunction(() => /\d+ días|\d+ days/.test(document.querySelector('.listo').textContent));
      bien('con fecha de examen da un plan diario');
      if (p.errores.length) mal('errores de JavaScript en el simulacro: ' + p.errores.join(' | '));
      await p.close();
    }
    // 3. Todas las apps de países cargan su banco y muestran una pregunta.
    {
      const sm = await (await fetch(BASE + '/sitemap.xml')).text();
      const apps = [...new Set([...sm.matchAll(/<loc>[^<]*?\/ceda(\/[a-z-]+)?\/app\/<\/loc>/g)].map(m => m[1] || ''))];
      for (const cc of apps) {
        const p = await pagina(nav, { externos: enLinea });
        await p.goto(`${BASE}${cc}/app/`);
        const ok = await p.waitForSelector('.opcion, #simulacro', { timeout: 15000 }).then(() => true).catch(() => false);
        ok && !p.errores.length ? bien(`app ${cc || '/es'} funciona`) : mal(`app ${cc || '/es'} no carga: ${p.errores.join(' | ')}`);
        await p.close();
      }
    }
    // 4. Página de una pregunta con imagen (para buscadores).
    {
      const p = await pagina(nav, { externos: enLinea });
      await p.goto(BASE + '/es/permiso-b/prioridad/');
      const enlaces = await p.locator('a[href*="/es/pregunta/"]').evaluateAll(as => as.map(a => a.href));
      let vista = false;
      for (const u of enlaces) {
        await p.goto(u);
        if (await p.locator('.figura img').count()) {
          const ok = await p.locator('.figura img').evaluate(i => i.complete && i.naturalWidth > 0);
          ok ? bien('la página de la pregunta muestra la imagen') : mal('imagen rota en ' + u);
          const ld = await p.locator('script[type="application/ld+json"]').allTextContents();
          ld.some(t => t.includes('"image"')) ? bien('el JSON-LD de la pregunta incluye la imagen') : mal('el JSON-LD no tiene image');
          vista = true; break;
        }
      }
      if (!vista) mal('ninguna página de preguntas de prioridad muestra imagen');
      await p.close();
    }
  } catch (e) { mal('la prueba se interrumpió: ' + e.message); }
  await nav.close(); if (servidor) servidor.close();
  if (errores.length) { console.log(`\nFALLAN ${errores.length} comprobaciones`); process.exit(1); }
  console.log('\nOK: la app y la web funcionan');
})();
