// Ceda Premium: suscripción vendida en Gumroad (comerciante registrado, gestiona IVA y cobro).
// La licencia se comprueba con la API pública de Gumroad desde el navegador. Sin PRODUCTO, todo es gratis.
const PRODUCTO = 'OKWZYzx_hyhLG6kNh6nSNA==';   // product_id de Gumroad (se rellena al crear el producto)
const URL_COMPRA = 'https://7629286407497.gumroad.com/l/ceda-premium';
const GRATIS = {nuevas: 10, simulacros: 1}, PREMIUM = {nuevas: 30};
const Premium = (() => {
  const K = 'ceda-premium-v1';
  let p; try { p = JSON.parse(localStorage.getItem(K) || '{}'); } catch (e) { p = {}; }
  const guardarP = () => { try { localStorage.setItem(K, JSON.stringify(p)); } catch (e) {} };
  const activo = () => !PRODUCTO || (p.valida && Date.now() - p.comprobada < 14*86400000);
  async function verificar(clave, contar) {
    const r = await fetch('https://api.gumroad.com/v2/licenses/verify', {method: 'POST',
      body: new URLSearchParams({product_id: PRODUCTO, license_key: clave.trim(), increment_uses_count: contar ? 'true' : 'false'})});
    const j = await r.json().catch(() => ({}));
    const c = j.purchase || {};
    return !!(j.success && !c.refunded && !c.chargebacked && !c.subscription_ended_at && !c.subscription_failed_at);
  }
  return {
    activo,
    nuevasDia: () => activo() ? PREMIUM.nuevas : GRATIS.nuevas,
    puedeSimulacro: () => activo() || (estado.simHoy?.dia !== hoy() || estado.simHoy.n < GRATIS.simulacros),
    contarSimulacro() { if (estado.simHoy?.dia !== hoy()) estado.simHoy = {dia: hoy(), n: 0}; estado.simHoy.n++; guardar(); },
    // Revisa la licencia guardada como mucho una vez al día; sin conexión se mantiene 14 días.
    async comprobar() {
      if (!PRODUCTO || Date.now() - (p.comprobada || 0) < 86400000) return;
      // Con cuenta iniciada, el servicio de cuentas comprueba en Gumroad el correo verificado.
      if (!p.clave) { try { if (window.Cuentas && await Cuentas.premium(PRODUCTO)) { p.valida = true; p.comprobada = Date.now(); guardarP(); } } catch (e) {} return; }
      try { p.valida = await verificar(p.clave, false); p.comprobada = Date.now(); guardarP(); } catch (e) {}
    },
    bloque() {
      if (!PRODUCTO) return '';
      if (activo()) return `<section class="bloque"><h2>Ceda Premium</h2><p class="nota">${T.p_activo}</p></section>`;
      return `<section class="bloque" id="premium"><h2>Ceda Premium</h2><p>${T.p_que(GRATIS, PREMIUM)}</p>
        <a class="secundario" href="${URL_COMPRA}" target="_blank" rel="noopener">${T.p_comprar}</a>
        <details><summary>${T.p_tengo}</summary><label for="clave">${T.p_clave}</label>
        <div class="fila"><input id="clave" autocomplete="off" spellcheck="false"><button class="secundario" id="activar" style="width:auto;margin:0">${T.p_activar}</button></div>
        <p class="nota" id="pmsg" aria-live="polite"></p></details></section>`;
    },
    enlazar() {
      const b = $('#activar'); if (!b) return;
      b.onclick = async () => {
        const clave = $('#clave').value; if (!clave.trim()) return;
        $('#pmsg').textContent = T.p_comprobando;
        try {
          if (await verificar(clave, true)) { p = {clave, valida: true, comprobada: Date.now()}; guardarP(); inicio(); }
          else $('#pmsg').textContent = T.p_mala;
        } catch (e) { $('#pmsg').textContent = T.p_red; }
      };
    }
  };
})();
