/* =====================================================================
   PIZZARIA NOVO MILÊNIO — HORÁRIO DOS PEDIDOS PELO SITE (Etapa 13)

   Regra (js/config.js → pedidosPeloSite):
   - Pedidos liberados das 17:50 até 00:59:59 (hora de São Paulo).
   - Da 01:00 às 17:49:59: "Loja fechada". O cardápio, a busca e as
     informações continuam acessíveis; só a ENTRADA no pedido é bloqueada.

   Como bloqueia (não é só visual):
   1. Os botões de pedido ficam visíveis, mas desativados
      (botões: disabled; links: aria-disabled + fora da ordem do Tab).
   2. Um filtro de clique/envio na fase de captura impede qualquer
      clique, Enter ou envio de formulário nesses pontos.
   3. As funções de entrada (abrir montagem, abrir carrinho, enviar pelo
      WhatsApp) também consultam NM_HORARIO.aberto() antes de agir.

   A troca de estado é automática (sem recarregar a página): o tempo até a
   próxima virada é recalculado, e o estado é conferido de novo quando a
   aba volta a ficar visível. Evento disparado: "nm:horario".
   ===================================================================== */
(function (raiz) {
  "use strict";

  var CFG = raiz.NM_CONFIG.pedidosPeloSite;

  function segundos(hhmm) { var p = hhmm.split(":"); return Number(p[0]) * 3600 + Number(p[1]) * 60; }
  var ABRE = segundos(CFG.abre);   // 17:50 → 64200
  var FECHA = segundos(CFG.fecha); // 01:00 → 3600

  /* Segundos desde a meia-noite em São Paulo para um instante (Date). */
  var formato = null;
  try {
    formato = new Intl.DateTimeFormat("en-GB", { timeZone: CFG.fusoHorario, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  } catch (e) { formato = null; }
  function segundosEmSaoPaulo(data) {
    if (formato && formato.formatToParts) {
      var h = 0, m = 0, s = 0;
      formato.formatToParts(data).forEach(function (p) {
        if (p.type === "hour") h = Number(p.value) % 24;
        else if (p.type === "minute") m = Number(p.value);
        else if (p.type === "second") s = Number(p.value);
      });
      return h * 3600 + m * 60 + s;
    }
    // Reserva (navegador sem fuso horário): São Paulo = UTC-3 (sem horário de verão desde 2019)
    var utc = Math.floor(data.getTime() / 1000) - 3 * 3600;
    return ((utc % 86400) + 86400) % 86400;
  }

  /** true = pedidos liberados. Janela que atravessa a meia-noite (17:50 → 01:00). */
  function aberto(data) {
    var t = segundosEmSaoPaulo(data || new Date());
    return ABRE > FECHA ? (t >= ABRE || t < FECHA) : (t >= ABRE && t < FECHA);
  }

  /* ---------- Pontos de entrada do pedido ---------- */
  // Links que levam ao pedido: trocam o texto por "Loja fechada"
  var LINKS = "[data-cta-pedido], .hero-montar";
  // Botões que também trocam o texto (barra do celular)
  var ROTULAR = LINKS + ", .barra [data-abrir-carrinho]";
  // Botões que entram no pedido (desativados enquanto fechado)
  var BOTOES = "[data-abrir-carrinho], [data-escolher], [data-adicionar-produto], [data-toast-carrinho], .pd-continuar";
  // Botões internos do fluxo: o próprio módulo controla o "disabled" (montagem, carrinho)
  var INTERNOS = ".mt-adicionar, .cr-avancar";
  var TODOS = LINKS + ", " + BOTOES + ", " + INTERNOS;
  var ROTULO = "Loja fechada";

  var estado = null;
  var doc = raiz.document;

  function aplicar() {
    if (!doc) return;
    var fechado = estado === false;
    doc.documentElement.classList.toggle("loja-fechada", fechado);

    Array.prototype.forEach.call(doc.querySelectorAll(ROTULAR), function (a) {
      var ehLink = a.tagName === "A";
      if (fechado) {
        if (!a.hasAttribute("data-rotulo-original")) {
          a.setAttribute("data-rotulo-original", a.innerHTML);
          a.setAttribute("data-tabindex-original", a.getAttribute("tabindex") || "");
          a.innerHTML = ROTULO;
        }
        if (ehLink) { a.setAttribute("aria-disabled", "true"); a.setAttribute("tabindex", "-1"); }
        a.setAttribute("title", CFG.avisoFechado);
      } else if (a.hasAttribute("data-rotulo-original")) {
        a.innerHTML = a.getAttribute("data-rotulo-original");
        var tab = a.getAttribute("data-tabindex-original");
        if (tab) a.setAttribute("tabindex", tab); else a.removeAttribute("tabindex");
        a.removeAttribute("data-rotulo-original");
        a.removeAttribute("data-tabindex-original");
        a.removeAttribute("aria-disabled");
        a.removeAttribute("title");
      }
    });

    Array.prototype.forEach.call(doc.querySelectorAll(BOTOES), function (b) {
      if (fechado) {
        if (!b.hasAttribute("data-fechado")) { b.setAttribute("data-fechado", ""); b.disabled = true; b.setAttribute("title", CFG.avisoFechado); }
      } else if (b.hasAttribute("data-fechado")) {
        b.removeAttribute("data-fechado"); b.disabled = false; b.removeAttribute("title");
      }
    });

    Array.prototype.forEach.call(doc.querySelectorAll("[data-aviso-fechado]"), function (p) {
      p.hidden = !fechado;
      var txt = p.querySelector("[data-aviso-texto]");
      if (txt) txt.textContent = CFG.avisoFechado;
      var hora = p.querySelector("[data-aviso-hora]");
      if (hora) hora.textContent = CFG.abre;
    });
  }

  function verificar() {
    var agora = aberto();
    if (agora === estado) return;
    estado = agora;
    aplicar();
    if (doc && typeof CustomEvent === "function") doc.dispatchEvent(new CustomEvent("nm:horario", { detail: { aberto: agora } }));
  }

  /* Agenda a próxima conferência para a virada (no máximo a cada 60 s). */
  var timer = null;
  function agendar() {
    clearTimeout(timer);
    var t = segundosEmSaoPaulo(new Date());
    var alvo = estado ? FECHA : ABRE;
    var falta = (alvo - t + 86400) % 86400 || 86400;
    var ms = Math.min(falta * 1000 - (Date.now() % 1000), 60000);
    timer = setTimeout(function () { verificar(); agendar(); }, Math.max(ms, 200));
  }

  raiz.NM_HORARIO = {
    // Sempre calculado na hora da chamada; se virou, atualiza a tela também
    aberto: function () { var a = aberto(); if (estado !== null && a !== estado) verificar(); return a; },
    abertoEm: aberto,                 // regra pura, para testes: abertoEm(new Date(...))
    segundosEmSaoPaulo: segundosEmSaoPaulo,
    aviso: CFG.avisoFechado,
    verificar: verificar
  };

  if (!doc) return;

  // Bloqueio real: clique (inclui Enter/Espaço em botões e links) e envio do formulário
  function barrar(e) {
    var ab = aberto();
    if (estado !== null && ab !== estado) verificar();
    if (ab) return;
    var alvo = e.target && e.target.closest && e.target.closest(TODOS);
    if (e.type === "submit") alvo = e.target && e.target.id === "pd-form" ? e.target : null;
    if (!alvo) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  raiz.addEventListener("click", barrar, true);
  raiz.addEventListener("submit", barrar, true);

  // Botões criados depois (lista do cardápio, aviso "Ver carrinho") recebem o mesmo estado
  if (typeof MutationObserver === "function") {
    var pendente = false;
    new MutationObserver(function () {
      if (pendente || estado !== false) return;
      pendente = true;
      setTimeout(function () { pendente = false; aplicar(); }, 0);
    }).observe(doc.documentElement, { childList: true, subtree: true });
  }

  doc.addEventListener("visibilitychange", function () { if (!doc.hidden) { verificar(); agendar(); } });
  raiz.addEventListener("focus", function () { verificar(); agendar(); });

  function iniciar() { verificar(); aplicar(); agendar(); }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})(typeof window !== "undefined" ? window : globalThis);
