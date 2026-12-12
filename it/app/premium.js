// Ceda Premium: suscripción vendida en Gumroad (comerciante registrado, gestiona IVA y cobro).
// Sin claves de licencia: para pagar hay que entrar con Google y la compra se activa sola en la cuenta
// (el servicio de cuentas comprueba en Gumroad las compras hechas con el correo verificado). Sin PRODUCTO, todo es gratis.
const PRODUCTO = 'OKWZYzx_hyhLG6kNh6nSNA==';   // product_id de Gumroad
const URL_COMPRA = 'https://7629286407497.gumroad.com/l/ceda-premium';
const GRATIS = {nuevas: 10, simulacros: 1}, PREMIUM = {nuevas: 30};
const Premium = (() => {
  const K = 'ceda-premium-v1';
  let p; try { p = JSON.parse(localStorage.getItem(K) || '{}'); } catch (e) { p = {}; }
  const guardarP = () => { try { localStorage.setItem(K, JSON.stringify(p)); } catch (e) {} };
  // cuentas.js se carga sin bloquear: mientras llega (o sin conexión) basta con que haya sesión guardada.
  const conectado = () => window.Cuentas ? Cuentas.conectado() : (() => { try { return !!localStorage.getItem('cuentas-token'); } catch (e) { return false; } })();
  const correo = () => { try { return ((window.Cuentas ? Cuentas.cuenta() : JSON.parse(localStorage.getItem('cuentas-cuenta'))) || {}).email || ''; } catch (e) { return ''; } };
  // Activo solo con la cuenta iniciada; sin conexión se mantiene 14 días desde la última comprobación.
  const activo = () => !PRODUCTO || (conectado() && p.valida === true && !p.clave && Date.now() - (p.comprobada || 0) < 14 * 86400000);
  async function consultar() {
    const ok = await Cuentas.premium(PRODUCTO);
    p = {valida: ok, comprobada: Date.now()}; guardarP();
    return ok;
  }
  function enlaceCompra() {
    let u = URL_COMPRA;
    try { const x = new URL(u); if (correo()) x.searchParams.set('email', correo()); u = x.toString(); } catch (e) {}
    return window.Cuentas && Cuentas.enlaceCompra ? Cuentas.enlaceCompra(u) : u;
  }
  return {
    activo,
    nuevasDia: () => activo() ? PREMIUM.nuevas : GRATIS.nuevas,
    puedeSimulacro: () => activo() || (estado.simHoy?.dia !== hoy() || estado.simHoy.n < GRATIS.simulacros),
    contarSimulacro() { if (estado.simHoy?.dia !== hoy()) estado.simHoy = {dia: hoy(), n: 0}; estado.simHoy.n++; guardar(); },
    // Revisa la compra como mucho una vez al día (o cada vez que la app vuelve tras ir a pagar).
    async comprobar(forzar) {
      if (!PRODUCTO || !window.Cuentas || !conectado()) return;
      if (!forzar && p.valida !== undefined && !p.clave && Date.now() - (p.comprobada || 0) < 86400000) return;
      try { await consultar(); } catch (e) {}
    },
    bloque() {
      if (!PRODUCTO) return '';
      if (activo()) return `<section class="bloque"><h2>Ceda Premium</h2><p class="nota">${T.p_activo}</p></section>`;
      const cab = `<section class="bloque" id="premium"><h2>Ceda Premium</h2><p>${T.p_que(GRATIS, PREMIUM)}</p>`;
      if (!conectado()) return `${cab}<p class="nota">${T.p_entra}</p>
        <button class="secundario" data-cuentas-entrar="google">${T.p_entrar_g}</button></section>`;
      return `${cab}<a class="secundario" id="comprar" href="${esc(enlaceCompra())}" target="_blank" rel="noopener">${T.p_comprar}</a>
        <p class="nota">${T.p_correo(esc(correo()))}</p>
        <button class="secundario" id="yapague" style="width:auto">${T.p_ya}</button>
        <p class="nota" id="pmsg" aria-live="polite"></p></section>`;
    },
    enlazar() {
      const b = $('#yapague'); if (b) b.onclick = async () => {
        $('#pmsg').textContent = T.p_comprobando;
        try { if (await consultar()) inicio(); else $('#pmsg').textContent = T.p_aun; }
        catch (e) { $('#pmsg').textContent = T.p_red; }
      };
      // Al volver de la pestaña de pago, se comprueba sola.
      const c = $('#comprar'); if (c) c.onclick = () => {
        const alVolver = () => { if (document.visibilityState !== 'visible') return; document.removeEventListener('visibilitychange', alVolver);
          consultar().then(ok => { if (ok) inicio(); }).catch(() => {}); };
        document.addEventListener('visibilitychange', alVolver);
      };
    }
  };
})();
