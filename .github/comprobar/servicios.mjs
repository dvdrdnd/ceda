// Comprueba que los servicios de los que depende Ceda responden de verdad.
const BASE = 'https://dvdrdnd.github.io/ceda';
const fallos = [];
const ok = m => console.log('  ✓ ' + m), mal = m => { fallos.push(m); console.log('  ✗ ' + m); };
async function get(u, init) { const r = await fetch(u, { redirect: 'follow', ...init }); return r; }

// 1. Bancos de todas las apps: JSON válido, preguntas suficientes e imágenes accesibles.
const sm = await (await get(BASE + '/sitemap.xml')).text();
const apps = [''].concat([...new Set([...sm.matchAll(/\/ceda\/([a-z-]+)\/app\/<\/loc>/g)].map(m => '/' + m[1]))]);
for (const cc of apps) {
  try {
    const b = await (await get(`${BASE}${cc}/app/banco.json`)).json();
    b.preguntas.length >= (b.examen?.preguntas || 1) ? ok(`banco ${cc || '/es'}: ${b.preguntas.length} preguntas`) : mal(`banco ${cc || '/es'} con pocas preguntas`);
    const imgs = [...new Set(b.preguntas.filter(p => p.imagen).map(p => p.imagen))];
    const rotas = [];
    await Promise.all(imgs.map(async i => { const r = await get(`${BASE}${cc}/app/${i}`); if (!r.ok) rotas.push(i); }));
    rotas.length ? mal(`banco ${cc || '/es'}: ${rotas.length} imágenes rotas (${rotas.slice(0, 3).join(', ')})`) : imgs.length && ok(`banco ${cc || '/es'}: ${imgs.length} imágenes accesibles`);
  } catch (e) { mal(`banco ${cc || '/es'}: ${e.message}`); }
}
// 2. Una muestra de páginas del sitemap.
const urls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const muestra = urls.filter((_, i) => i % Math.max(1, Math.floor(urls.length / 40)) === 0);
const caidas = [];
await Promise.all(muestra.map(async u => { const r = await get(u); if (!r.ok) caidas.push(`${r.status} ${u}`); }));
caidas.length ? mal(`${caidas.length} de ${muestra.length} páginas no responden: ${caidas.slice(0, 3).join(', ')}`) : ok(`${muestra.length} páginas del sitemap responden`);
// 3. Servicios externos.
const clase = await get('https://ceda-clase.pages.dev/').catch(e => ({ ok: false, status: e.message }));
clase.ok ? ok('Ceda en clase responde') : mal(`Ceda en clase no responde (${clase.status})`);
const cuentas = await get('https://cuentas-avisadero.pages.dev/cuentas.js').catch(e => ({ ok: false, status: e.message }));
cuentas.ok ? ok('servicio de cuentas responde') : mal(`servicio de cuentas no responde (${cuentas.status})`);
// Gumroad: una clave falsa debe dar una respuesta JSON de «no válida» (si no, la activación de Premium está rota).
try {
  const r = await get('https://api.gumroad.com/v2/licenses/verify', { method: 'POST', body: new URLSearchParams({ product_id: 'OKWZYzx_hyhLG6kNh6nSNA==', license_key: 'COMPROBACION-AUTOMATICA', increment_uses_count: 'false' }) });
  const j = await r.json();
  j.success === false ? ok('Gumroad responde a la comprobación de licencias') : mal('Gumroad respondió algo inesperado');
} catch (e) { mal('Gumroad no responde: ' + e.message); }
// Profesor de Telegram: el webhook existe y rechaza llamadas sin la clave secreta.
const bot = await get('https://ceda-clase.pages.dev/api/telegram', { method: 'POST', body: '{}' }).catch(e => ({ status: e.message }));
bot.status === 403 ? ok('el profesor de Telegram está en marcha y protegido') : mal(`el webhook de Telegram responde ${bot.status} (esperado 403)`);
// Las imágenes en PNG que usa Telegram existen.
const b0 = await (await get(BASE + '/app/banco.json')).json();
const conImg = b0.preguntas.filter(p => p.imagen).slice(0, 5);
const pngMal = [];
await Promise.all(conImg.map(async p => { const r = await get(`${BASE}/app/${p.imagen.replace(/\.svg$/, '.png')}`); if (!r.ok) pngMal.push(p.imagen); }));
pngMal.length ? mal('faltan PNG para Telegram: ' + pngMal.join(', ')) : ok('las imágenes PNG para Telegram existen');
// El producto Premium que usa la app debe seguir siendo el mismo.
const prem = await (await get(BASE + '/app/premium.js')).text();
prem.includes("OKWZYzx_hyhLG6kNh6nSNA==") ? ok('la app usa el producto Premium correcto') : mal('premium.js ya no tiene el producto de Gumroad de Ceda Premium');

if (process.env.SIMULAR_FALLO) mal('fallo simulado a propósito para probar el aviso');
if (fallos.length) { console.log(`\nFALLAN ${fallos.length}`); process.exit(1); }
console.log('\nOK: servicios en orden');
