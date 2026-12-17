/*!
 * Saberes Medios · reproductor de audio, reproductor de video y lector PDF
 * comunes para todos los sitios de la Editorial Saberes Internacionales
 * (web, ZAPHIENS, RAISI, revista y catálogo de libros).
 *
 * Se sirve desde un solo lugar: https://saberesinternacionales.org/medios/saberes-medios.js
 * Cada sitio solo agrega:  <script src="https://saberesinternacionales.org/medios/saberes-medios.js" defer></script>
 *
 * Qué hace al cargar:
 *  - Cambia cada <audio controls> y <video controls> nativo por el reproductor
 *    común. El elemento original se conserva dentro (sus eventos y su src
 *    siguen funcionando). Los reproductores con interfaz propia (sin el
 *    atributo controls) no se tocan. Para excluir uno: data-sm-no.
 *  - Los enlaces a archivos .pdf (o con data-saberes-pdf) se abren en el
 *    lector común (/leer/documento/ de la web), con miniaturas, índice,
 *    búsqueda, modo lectura, notas, citar y descargar.
 *  - Elementos propios: <saberes-audio src titulo autor portada>,
 *    <saberes-video src titulo poster>, <saberes-pdf src titulo>.
 *  - API: SaberesMedios.abrirPdf({url, titulo, autores, anio, fuente, doi, pagina}).
 *
 * Opciones en la etiqueta <script>: data-auto="no" (no mejorar los nativos),
 * data-pdf="no" (no abrir los enlaces .pdf en el lector).
 *
 * Todo el estilo vive en Shadow DOM: no hereda ni altera el CSS del sitio.
 * Versión 2026-12-16.
 */
(() => {
  'use strict';
  if (window.SaberesMedios) return;

  const VERSION = '20261216';
  const yo = document.currentScript;
  const BASE = new URL('./', (yo && yo.src) || 'https://saberesinternacionales.org/medios/');
  const ORIGEN_WEB = /saberesinternacionales\.org$/.test(BASE.hostname) || /^(localhost|127\.0\.0\.1)$/.test(BASE.hostname)
    ? BASE.origin : 'https://saberesinternacionales.org';
  const LECTOR = ORIGEN_WEB + '/leer/documento/';
  const CFG = {
    auto: (yo && yo.dataset.auto) || 'controles',
    pdf: (yo && yo.dataset.pdf) || 'enlaces'
  };

  /* ── Utilidades ──────────────────────────────────────────── */
  const guardar = (k, v) => { try { localStorage.setItem('sm:' + k, JSON.stringify(v)); } catch (e) { /* modo privado */ } };
  const leer = (k, d) => { try { const v = localStorage.getItem('sm:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (t) => {
    if (!isFinite(t) || t < 0) t = 0;
    t = Math.floor(t);
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  };
  const nombreArchivo = (src) => {
    try {
      const p = new URL(src, location.href).pathname.split('/').pop() || '';
      return decodeURIComponent(p).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim();
    } catch (e) { return ''; }
  };
  const fuenteDe = (m) => m.currentSrc || m.src || (m.querySelector('source') || {}).src || '';
  const VELOCIDADES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5];
  const velTxt = (v) => (v === 1 ? 'Normal' : String(v).replace('.', ',') + '×');

  const I = {
    play: '<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor" stroke="none"/>',
    pausa: '<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
    atras: '<path d="M11.5 5.5 6 10l5.5 4.5"/><path d="M6.5 10H14a5 5 0 0 1 0 10h-2"/>',
    adelante: '<path d="M12.5 5.5 18 10l-5.5 4.5"/><path d="M17.5 10H10a5 5 0 0 0 0 10h2"/>',
    anterior: '<path d="M7 5v14"/><path d="M18 5.8v12.4a.8.8 0 0 1-1.25.66L9 13.1a1.3 1.3 0 0 1 0-2.2l7.75-5.76A.8.8 0 0 1 18 5.8z" fill="currentColor"/>',
    siguiente: '<path d="M17 5v14"/><path d="M6 5.8v12.4a.8.8 0 0 0 1.25.66L15 13.1a1.3 1.3 0 0 0 0-2.2L7.25 5.14A.8.8 0 0 0 6 5.8z" fill="currentColor"/>',
    vol: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    mudo: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
    mas: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
    ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6 1.7 1.7 0 0 0 10 3.05V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/>',
    descarga: '<path d="M12 4v10m-4-4 4 4 4-4"/><path d="M4 18v1.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V18"/>',
    lista: '<path d="M4 6h11M4 12h11M4 18h7"/><path d="M17 14.5v6l4.5-3z" fill="currentColor"/>',
    cerrar: '<path d="m6 6 12 12M18 6 6 18"/>',
    expandir: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    reducir: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
    pip: '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11.5" width="7" height="5.5" rx="1" fill="currentColor"/>',
    cc: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M10.5 10.2a2.3 2.3 0 1 0 0 3.6M17 10.2a2.3 2.3 0 1 0 0 3.6"/>',
    repetir: '<path d="M17 3.5 20 6.5l-3 3"/><path d="M4 11.5v-1a4 4 0 0 1 4-4h12M7 20.5 4 17.5l3-3"/><path d="M20 12.5v1a4 4 0 0 1-4 4H4"/>',
    reloj: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/>',
    enlace: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
    nota: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5" fill="currentColor"/><circle cx="17.5" cy="16" r="2.5" fill="currentColor"/>',
    teatro: '<rect x="2.5" y="6" width="19" height="12" rx="2"/>',
    arriba: '<path d="m6 15 6-6 6 6"/>',
    hecho: '<path d="m5 12.5 4.5 4.5L19 7.5"/>'
  };
  const ico = (k, c = '') => `<svg class="ico ${c}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${I[k]}</svg>`;

  /* ── Estilo común (Shadow DOM) ───────────────────────────── */
  const CSS = `
:host { --m1:#07142e; --m2:#0b1d45; --m3:#13306f; --m4:#1d4fb8; --acc:#2457d6; --luz:#7fb2ff; --hielo:#dce8ff;
  --tx:#f1f5ff; --tx2:rgba(225,235,255,.72); --linea:rgba(160,190,255,.18);
  --sombra:0 22px 48px -22px rgba(4,12,32,.75), 0 2px 6px rgba(4,12,32,.25);
  --fuente: "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  font-family: var(--fuente); color: var(--tx); -webkit-tap-highlight-color: transparent; }
*, *::before, *::after { box-sizing: border-box; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
.ico { width: 20px; height: 20px; display: block; flex: none; }
.bt { display: inline-grid; place-items: center; width: 38px; height: 38px; border-radius: 12px; color: var(--tx); transition: background .18s, color .18s, transform .12s; position: relative; }
.bt:hover { background: rgba(127,178,255,.14); }
.bt:active { transform: scale(.94); }
.bt:focus-visible, .onda:focus-visible, .barra-t:focus-visible, button:focus-visible { outline: 2px solid var(--luz); outline-offset: 2px; }
.bt.activo { color: var(--luz); background: rgba(127,178,255,.16); }
.bt .eti { position: absolute; right: 2px; bottom: 2px; font-size: 9px; font-weight: 700; line-height: 1; }
.vel { width: auto; min-width: 44px; padding: 0 10px; font-size: 13px; font-weight: 700; letter-spacing: .02em; font-variant-numeric: tabular-nums; }
.play { width: 54px; height: 54px; border-radius: 50%; color: #fff;
  background: radial-gradient(120% 120% at 30% 20%, #4d86ff 0%, #2457d6 45%, #163c9e 100%);
  box-shadow: 0 10px 22px -8px rgba(36,87,214,.85), inset 0 1px 0 rgba(255,255,255,.35), inset 0 -2px 0 rgba(0,0,0,.18); }
.play:hover { background: radial-gradient(120% 120% at 30% 20%, #6597ff 0%, #2f63e6 45%, #1a45b0 100%); }
.play .ico { width: 24px; height: 24px; }
.tiempo { font-size: 12.5px; font-variant-numeric: tabular-nums; color: var(--tx2); white-space: nowrap; }
.tiempo b { color: var(--tx); font-weight: 600; }
.vol { display: flex; align-items: center; gap: 2px; }
input[type=range] { -webkit-appearance: none; appearance: none; width: 84px; height: 4px; border-radius: 4px; cursor: pointer;
  background: linear-gradient(90deg, var(--luz) var(--p,100%), rgba(255,255,255,.2) var(--p,100%)); }
input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.4); }
input[type=range]::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: #fff; }
.menu { position: absolute; z-index: 20; min-width: 236px; max-height: min(360px, 70vh); overflow: auto; padding: 6px; border-radius: 14px;
  background: linear-gradient(160deg, #102758, #0a1a3a); border: 1px solid var(--linea); box-shadow: var(--sombra); color: var(--tx); }
.menu[hidden] { display: none; }
.menu h4 { margin: 8px 10px 4px; font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: var(--luz); font-weight: 700; }
.menu button, .menu a { display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px; border-radius: 9px; text-align: left; font-size: 13.5px; color: var(--tx); text-decoration: none; }
.menu button:hover, .menu a:hover { background: rgba(127,178,255,.13); }
.menu .marca { margin-left: auto; color: var(--luz); }
.menu .fila { display: flex; flex-wrap: wrap; gap: 4px; padding: 2px 6px 6px; }
.menu .fila button { width: auto; padding: 6px 10px; border: 1px solid var(--linea); border-radius: 999px; font-size: 12.5px; }
.menu .fila button.activo { background: var(--acc); border-color: var(--acc); color: #fff; }
.menu hr { border: 0; border-top: 1px solid var(--linea); margin: 6px 4px; }
.aviso { position: absolute; left: 50%; top: 14px; transform: translateX(-50%); z-index: 30; padding: 7px 14px; border-radius: 999px; font-size: 12.5px;
  background: #0a1a3a; border: 1px solid var(--linea); box-shadow: var(--sombra); opacity: 0; pointer-events: none; transition: opacity .2s; white-space: nowrap; }
.aviso.ver { opacity: 1; }
.oculto { display: none !important; }

/* ── Audio ── */
.au { position: relative; display: grid; grid-template-columns: auto 1fr; gap: 12px 16px; align-items: center; padding: 16px 18px 12px; border-radius: 20px;
  background: linear-gradient(140deg, var(--m2) 0%, var(--m3) 58%, #1a46a8 100%); box-shadow: var(--sombra), inset 0 1px 0 rgba(255,255,255,.07); overflow: visible; isolation: isolate; }
.au::before { content: ""; position: absolute; inset: 0; border-radius: inherit; z-index: -1; pointer-events: none;
  background: radial-gradient(80% 120% at 100% 0%, rgba(127,178,255,.22), transparent 60%), repeating-linear-gradient(115deg, rgba(255,255,255,.025) 0 2px, transparent 2px 9px); }
.portada { width: 76px; height: 76px; border-radius: 14px; overflow: hidden; position: relative; flex: none;
  background: linear-gradient(135deg, #2457d6, #0b1d45); box-shadow: 0 12px 24px -10px rgba(0,0,0,.6), inset 0 0 0 1px rgba(255,255,255,.12);
  transform: perspective(500px) rotateY(-9deg) rotateX(3deg); transition: transform .5s cubic-bezier(.2,.8,.2,1); }
.au:hover .portada { transform: perspective(500px) rotateY(0) rotateX(0); }
.portada img { width: 100%; height: 100%; object-fit: cover; display: block; }
.portada .ico { width: 34px; height: 34px; position: absolute; inset: 0; margin: auto; color: rgba(255,255,255,.88); }
.portada .ecu { position: absolute; left: 0; right: 0; bottom: 8px; display: flex; justify-content: center; gap: 3px; height: 16px; align-items: flex-end; opacity: 0; transition: opacity .3s; }
.portada .ecu i { width: 3px; border-radius: 2px; background: #fff; height: 30%; animation: ecu 1s ease-in-out infinite; }
.portada .ecu i:nth-child(2) { animation-delay: -.3s } .portada .ecu i:nth-child(3) { animation-delay: -.6s } .portada .ecu i:nth-child(4) { animation-delay: -.15s }
.sonando .portada .ecu { opacity: 1; }
.sonando .portada .ico { opacity: .25; }
@keyframes ecu { 0%,100% { height: 25% } 50% { height: 100% } }
.cab { min-width: 0; }
.ante { font-size: 10.5px; letter-spacing: .18em; text-transform: uppercase; color: var(--luz); font-weight: 700; margin: 0 0 3px; }
.tit { margin: 0; font-size: 16px; font-weight: 650; line-height: 1.25; color: #fff; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.aut { margin: 3px 0 0; font-size: 13px; color: var(--tx2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.onda { grid-column: 1 / -1; position: relative; height: 56px; cursor: pointer; touch-action: none; border-radius: 8px; }
.onda canvas { width: 100%; height: 100%; display: block; }
.onda .punta { position: absolute; top: -26px; transform: translateX(-50%); padding: 3px 7px; border-radius: 6px; font-size: 11px; background: #fff; color: var(--m2); font-weight: 700; pointer-events: none; opacity: 0; transition: opacity .15s; white-space: nowrap; }
.onda:hover .punta, .onda.arrastra .punta { opacity: 1; }
.controles { grid-column: 1 / -1; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.controles .centro { display: flex; align-items: center; gap: 6px; }
.controles .der { margin-left: auto; display: flex; align-items: center; gap: 2px; position: relative; }
.continuar { grid-column: 1 / -1; display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 12px; background: rgba(127,178,255,.12); font-size: 13px; }
.continuar button { margin-left: auto; padding: 5px 12px; border-radius: 999px; background: var(--acc); color: #fff; font-weight: 600; font-size: 12.5px; }
.continuar .bt { width: 28px; height: 28px; margin: 0; padding: 0; background: none; }
.capitulos { grid-column: 1 / -1; display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: thin; }
.capitulos button { flex: none; padding: 5px 11px; border-radius: 999px; border: 1px solid var(--linea); font-size: 12px; color: var(--tx2); }
.capitulos button.actual { background: rgba(127,178,255,.18); color: #fff; border-color: rgba(127,178,255,.45); }
.au .menu { right: 0; bottom: 46px; }
.au .menu.abajo { bottom: auto; top: 46px; }
:host([compacto]) .au { grid-template-columns: auto 1fr; padding: 12px 12px 10px; gap: 10px 12px; }
:host([compacto]) .portada { width: 54px; height: 54px; border-radius: 12px; }
:host([compacto]) .vol input, :host([compacto]) .solo-ancho { display: none; }
:host([compacto]) .onda { height: 44px; }

/* ── Minirreproductor fijo ── */
.mini { position: fixed; left: 50%; bottom: max(14px, env(safe-area-inset-bottom)); z-index: 2147483000; width: min(720px, calc(100vw - 20px));
  transform: translate(-50%, calc(100% + 40px)); transition: transform .45s cubic-bezier(.2,.85,.25,1); display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 12px;
  padding: 10px 12px; border-radius: 18px; background: linear-gradient(120deg, #0a1a3a 0%, #13306f 70%, #1a46a8 100%); box-shadow: 0 26px 60px -20px rgba(3,10,28,.85), 0 0 0 1px rgba(127,178,255,.18); }
.mini.ver { transform: translate(-50%, 0); }
.mini .portada { width: 46px; height: 46px; border-radius: 11px; transform: none; }
.mini .portada .ico { width: 22px; height: 22px; }
.mini .tit { font-size: 14px; -webkit-line-clamp: 1; }
.mini .aut { font-size: 12px; }
.mini .acc { display: flex; align-items: center; gap: 2px; position: relative; }
.mini .play { width: 44px; height: 44px; }
.mini .play .ico { width: 20px; height: 20px; }
.mini .prog { position: absolute; left: 14px; right: 14px; top: 0; height: 3px; border-radius: 3px; background: rgba(255,255,255,.12); overflow: hidden; cursor: pointer; }
.mini .prog span { display: block; height: 100%; width: 0; background: linear-gradient(90deg, var(--luz), #fff); }
.mini .menu { right: 0; bottom: 54px; }
.cola { position: absolute; right: 0; bottom: calc(100% + 10px); width: min(380px, calc(100vw - 20px)); max-height: 50vh; overflow: auto; padding: 8px; border-radius: 16px;
  background: linear-gradient(160deg, #102758, #0a1a3a); border: 1px solid var(--linea); box-shadow: var(--sombra); }
.cola[hidden] { display: none; }
.cola h4 { margin: 6px 8px 8px; font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: var(--luz); }
.cola button { display: grid; grid-template-columns: 22px 1fr auto; gap: 10px; align-items: center; width: 100%; padding: 8px; border-radius: 10px; text-align: left; font-size: 13px; }
.cola button:hover { background: rgba(127,178,255,.12); }
.cola button.actual { background: rgba(36,87,214,.35); }
.cola .n { color: var(--tx2); font-size: 12px; text-align: center; font-variant-numeric: tabular-nums; }
.cola small { color: var(--tx2); font-variant-numeric: tabular-nums; }
@media (max-width: 560px) { .mini .solo-ancho { display: none; } .mini { gap: 8px; padding: 9px; } }

/* ── Video ── */
.vi { position: relative; width: 100%; height: 100%; line-height: 0; border-radius: inherit; overflow: hidden; background: #000; outline: none; isolation: isolate; }
::slotted(video) { display: block; width: 100%; max-width: 100%; }
.vi.flota { position: fixed; right: 18px; bottom: 18px; width: min(380px, 70vw); height: auto; z-index: 2147482999; border-radius: 16px;
  box-shadow: 0 30px 60px -18px rgba(3,10,28,.85), 0 0 0 1px rgba(127,178,255,.25); animation: entra .35s cubic-bezier(.2,.85,.25,1); }
.vi.flota.sobre-mini { bottom: 104px; }
@keyframes entra { from { transform: translateY(30px) scale(.96); opacity: 0 } to { transform: none; opacity: 1 } }
.vi .cerrar-flota { position: absolute; top: 8px; right: 8px; z-index: 12; width: 32px; height: 32px; border-radius: 50%; background: rgba(7,20,46,.85); display: none; place-items: center; }
.vi.flota .cerrar-flota { display: grid; }
.velo { position: absolute; inset: 0; z-index: 2; cursor: pointer; }
.gran { position: absolute; left: 50%; top: 50%; z-index: 6; width: 76px; height: 76px; margin: -38px 0 0 -38px; border-radius: 50%; display: grid; place-items: center; color: #fff;
  background: radial-gradient(120% 120% at 30% 20%, #4d86ff 0%, #2457d6 50%, #163c9e 100%); box-shadow: 0 18px 40px -10px rgba(36,87,214,.9), inset 0 1px 0 rgba(255,255,255,.35);
  transition: transform .25s, opacity .25s; }
.gran .ico { width: 30px; height: 30px; margin-left: 4px; }
.gran:hover { transform: scale(1.06); }
.vi.en-marcha .gran { opacity: 0; transform: scale(.8); pointer-events: none; }
.destello { position: absolute; top: 50%; z-index: 5; width: 86px; height: 86px; margin-top: -43px; border-radius: 50%; display: grid; place-items: center; line-height: 1.1;
  background: rgba(7,20,46,.72); color: #fff; font-size: 13px; font-weight: 700; opacity: 0; transform: scale(.85); transition: opacity .25s, transform .25s; pointer-events: none; text-align: center; }
.destello.ver { opacity: 1; transform: scale(1); }
.destello.c { left: 50%; margin-left: -43px; } .destello.i { left: 12%; } .destello.d { right: 12%; }
.cuerpo { position: absolute; left: 0; right: 0; bottom: 0; z-index: 8; padding: 40px 14px 10px; line-height: normal;
  background: linear-gradient(180deg, transparent 0%, rgba(7,20,46,.55) 40%, rgba(7,20,46,.94) 100%); transition: opacity .3s, transform .3s; }
.vi.quieto .cuerpo { opacity: 0; transform: translateY(8px); pointer-events: none; }
.vi.quieto { cursor: none; }
.subt { position: absolute; left: 6%; right: 6%; bottom: 84px; z-index: 7; text-align: center; line-height: 1.35; pointer-events: none; transition: bottom .3s; }
.subt span { display: inline; padding: 3px 10px; border-radius: 6px; background: rgba(7,20,46,.82); color: #fff; font-size: clamp(14px, 2.2vw, 22px); font-weight: 500; box-decoration-break: clone; -webkit-box-decoration-break: clone; white-space: pre-line; }
.vi.quieto .subt, .vi:not(.en-marcha) .subt { bottom: 22px; }
:host([compacto]) .subt { bottom: 74px; }
.cabeza { position: absolute; left: 0; right: 0; top: 0; z-index: 8; padding: 12px 16px 30px; line-height: normal; font-size: 14.5px; font-weight: 600; color: #fff;
  background: linear-gradient(0deg, transparent, rgba(7,20,46,.8)); transition: opacity .3s; pointer-events: none; }
.vi.quieto .cabeza, .vi:not(.en-marcha) .cabeza:empty, .cabeza:empty { opacity: 0; }
.barra-t { position: relative; height: 18px; display: flex; align-items: center; cursor: pointer; touch-action: none; }
.barra-t .riel { position: relative; width: 100%; height: 4px; border-radius: 4px; background: rgba(255,255,255,.22); transition: height .15s; }
.barra-t:hover .riel, .barra-t.arrastra .riel { height: 7px; }
.riel .carga { position: absolute; inset: 0 auto 0 0; border-radius: inherit; background: rgba(255,255,255,.3); }
.riel .hecho { position: absolute; inset: 0 auto 0 0; border-radius: inherit; background: linear-gradient(90deg, #4d86ff, var(--luz)); }
.riel .bola { position: absolute; top: 50%; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 4px rgba(127,178,255,.35); transform: scale(0); transition: transform .15s; }
.barra-t:hover .bola, .barra-t.arrastra .bola { transform: scale(1); }
.riel .cap { position: absolute; top: 0; bottom: 0; width: 3px; background: rgba(7,20,46,.9); }
.vista { position: absolute; bottom: 26px; transform: translateX(-50%); display: none; flex-direction: column; align-items: center; gap: 4px; pointer-events: none; }
.barra-t:hover .vista, .barra-t.arrastra .vista { display: flex; }
.vista canvas { width: 168px; height: 94px; border-radius: 10px; background: #000; border: 2px solid #fff; box-shadow: var(--sombra); }
.vista canvas.no { display: none; }
.vista span { padding: 3px 8px; border-radius: 6px; background: #fff; color: var(--m2); font-size: 11.5px; font-weight: 700; }
.vista em { font-style: normal; font-size: 11.5px; color: #fff; text-shadow: 0 1px 3px #000; max-width: 200px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fila-c { display: flex; align-items: center; gap: 4px; margin-top: 4px; position: relative; }
.fila-c .der { margin-left: auto; display: flex; align-items: center; gap: 2px; }
.vi .menu { right: 8px; bottom: 54px; }
.vi .play { width: 42px; height: 42px; }
.vi .play .ico { width: 20px; height: 20px; }
:host([compacto]) .solo-ancho { display: none; }
:host([compacto]) .vol input { display: none; }
:host([mini]) .cuerpo { padding: 24px 8px 6px; }
:host([mini]) .fila-c > :not(.play):not(.der), :host([mini]) .der > :not(.pantalla) { display: none; }
:host([mini]) .gran { width: 56px; height: 56px; margin: -28px 0 0 -28px; }
:host(:fullscreen) .vi, :host(.teatro-fs) .vi { border-radius: 0; }

/* ── Lector PDF ── */
.capa { position: fixed; inset: 0; z-index: 2147483600; background: #07142e; display: flex; flex-direction: column; animation: sube .32s cubic-bezier(.2,.85,.25,1); }
@keyframes sube { from { opacity: 0; transform: translateY(18px) } to { opacity: 1; transform: none } }
.capa iframe, .incrustado iframe { flex: 1; width: 100%; height: 100%; border: 0; display: block; background: #0b1d45; }
.esperando { position: absolute; inset: 0; display: grid; place-items: center; align-content: center; gap: 14px; color: var(--tx2); font-size: 14px; pointer-events: none; transition: opacity .3s; }
.esperando.fuera { opacity: 0; }
.giro { width: 46px; height: 46px; border-radius: 50%; border: 3px solid rgba(127,178,255,.2); border-top-color: var(--luz); animation: gira .9s linear infinite; }
@keyframes gira { to { transform: rotate(360deg) } }
.incrustado { position: relative; display: flex; flex-direction: column; height: var(--alto, 80vh); min-height: 420px; border-radius: 18px; overflow: hidden; box-shadow: var(--sombra); background: #0b1d45; }
.barra-doc { display: flex; align-items: center; gap: 12px; padding: 10px 12px 10px 14px; background: linear-gradient(120deg, var(--m2), var(--m3) 70%, #1a46a8); color: #fff; }
.barra-doc strong { flex: 1; min-width: 0; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.doc-ico { flex: none; padding: 4px 7px; border-radius: 7px; font-size: 10.5px; font-weight: 800; letter-spacing: .08em; background: rgba(127,178,255,.2); color: var(--luz); }
.marco { position: relative; flex: 1; display: flex; min-height: 0; }
.incrustado .abrir { flex: none; display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 999px; font-size: 13px; font-weight: 600;
  background: linear-gradient(135deg, #2f63e6, #163c9e); color: #fff; box-shadow: 0 8px 20px -8px rgba(36,87,214,.9), inset 0 1px 0 rgba(255,255,255,.25); }
.incrustado .abrir .ico { width: 16px; height: 16px; }
@media (max-width: 520px) { .incrustado .abrir span { display: none; } .incrustado .abrir { padding: 8px; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
`;
  let hoja = null;
  function estilizar(raiz) {
    try {
      if (!hoja) { hoja = new CSSStyleSheet(); hoja.replaceSync(CSS); }
      raiz.adoptedStyleSheets = [hoja];
    } catch (e) {
      const s = document.createElement('style'); s.textContent = CSS; raiz.appendChild(s);
    }
  }

  /* ── Estado global: un solo medio suena a la vez ─────────── */
  const G = { audios: new Set(), videos: new Set(), actual: null, mini: null, vidFlota: null };
  function ordenados() {
    return [...G.audios].filter((x) => x.isConnected).sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }
  function alSonar(comp) {
    for (const o of [...G.audios, ...G.videos]) if (o !== comp && o.m && !o.m.paused) o.m.pause();
    G.actual = comp;
    sesionMedios(comp);
    if (G.mini) G.mini.revisar();
    if (comp.tipo === 'audio') minirreproductor().vincular(comp);
  }
  function sesionMedios(comp) {
    const ms = navigator.mediaSession;
    if (!ms || !window.MediaMetadata) return;
    try {
      ms.metadata = new MediaMetadata({
        title: comp.titulo || 'Sin título', artist: comp.autor || 'Saberes Internacionales', album: 'Saberes Internacionales',
        artwork: comp.portada ? [{ src: comp.portada, sizes: '512x512' }] : []
      });
      const m = comp.m;
      const h = {
        play: () => m.play(), pause: () => m.pause(),
        seekbackward: (d) => { m.currentTime = Math.max(0, m.currentTime - ((d && d.seekOffset) || 10)); },
        seekforward: (d) => { m.currentTime = Math.min(m.duration || 0, m.currentTime + ((d && d.seekOffset) || 10)); },
        seekto: (d) => { if (d && d.seekTime != null) m.currentTime = d.seekTime; },
        previoustrack: comp.tipo === 'audio' ? () => comp.vecino(-1) : null,
        nexttrack: comp.tipo === 'audio' ? () => comp.vecino(1) : null
      };
      for (const k in h) { try { ms.setActionHandler(k, h[k]); } catch (e) { /* acción no admitida */ } }
    } catch (e) { /* nada */ }
  }

  /* Ondas reales del audio (se calculan una vez y se recuerdan). */
  const OND = new Map();
  function picos(src, n) {
    if (OND.has(src)) return OND.get(src);
    const p = (async () => {
      const guardadas = leer('onda:' + src, null);
      if (guardadas && guardadas.length) return guardadas.split('').map((c) => (c.charCodeAt(0) - 48) / 74);
      const misma = new URL(src, location.href).origin === location.origin || /^blob:|^data:/.test(src);
      const r = await fetch(src, { credentials: misma ? 'include' : 'omit' });
      if (!r.ok) throw new Error('sin audio');
      const largo = +r.headers.get('content-length') || 0;
      if (largo > 30e6) throw new Error('muy grande');
      const buf = await r.arrayBuffer();
      const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const ctx = new Ctx(1, 2, 44100);
      const dec = await new Promise((ok, mal) => { const pr = ctx.decodeAudioData(buf, ok, mal); if (pr && pr.then) pr.then(ok, mal); });
      const ch = dec.getChannelData(0), paso = Math.floor(ch.length / n) || 1, out = [];
      let max = 0;
      for (let i = 0; i < n; i++) {
        let s = 0, c = 0;
        for (let j = i * paso, f = Math.min(ch.length, j + paso); j < f; j += 16) { s += ch[j] * ch[j]; c++; }
        const v = Math.sqrt(s / (c || 1)); out.push(v); if (v > max) max = v;
      }
      const norm = out.map((v) => Math.max(0.06, Math.min(1, Math.pow(v / (max || 1), 0.8))));
      if (!/^blob:|^data:/.test(src)) guardar('onda:' + src, norm.map((v) => String.fromCharCode(48 + Math.round(v * 74))).join(''));
      return norm;
    })();
    OND.set(src, p);
    p.catch(() => OND.delete(src));
    return p;
  }

  function avisar(raiz, txt) {
    let a = raiz.querySelector('.aviso');
    if (!a) return;
    a.textContent = txt; a.classList.add('ver');
    clearTimeout(a._t); a._t = setTimeout(() => a.classList.remove('ver'), 1600);
  }
  async function copiar(txt) {
    try { await navigator.clipboard.writeText(txt); return true; } catch (e) {
      const t = document.createElement('textarea'); t.value = txt; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (x) { /* nada */ } t.remove(); return ok;
    }
  }
  function descargar(src, nombre) {
    const a = document.createElement('a'); a.href = src; a.download = nombre || ''; a.rel = 'noopener'; a.target = '_blank';
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* Capítulos: atributo capitulos='[{"t":0,"titulo":"…"}]' o <track kind="chapters">. */
  function capitulosDe(host, m, listo) {
    let caps = [];
    try { const at = host.getAttribute('capitulos'); if (at) caps = JSON.parse(at).map((c) => ({ t: +c.t || 0, titulo: String(c.titulo || c.title || '') })); } catch (e) { /* formato inválido */ }
    if (caps.length) { listo(caps); return; }
    const tr = m.querySelector('track[kind="chapters"]');
    if (!tr || !tr.track) return;
    tr.track.mode = 'hidden';
    const tomar = () => { const c = tr.track.cues; if (c && c.length) listo([...c].map((q) => ({ t: q.startTime, titulo: q.text }))); };
    tr.addEventListener('load', tomar); tomar();
  }

  /* Recordar dónde se quedó (piezas de más de 3 minutos). */
  const POS = (src) => 'pos:' + src.split('#')[0];

  /* ═════════════ Reproductor de audio ═════════════ */
  class SAudio extends HTMLElement {
    connectedCallback() {
      if (this._listo) { G.audios.add(this); return; }
      this._listo = true;
      this.tipo = 'audio';
      let m = this.querySelector('audio');
      if (!m) {
        m = document.createElement('audio');
        m.preload = 'metadata';
        if (this.getAttribute('src')) m.src = this.getAttribute('src');
        this.appendChild(m);
      }
      m.removeAttribute('controls');
      this.m = m;
      this.titulo = this.getAttribute('titulo') || m.getAttribute('title') || m.dataset.titulo || nombreArchivo(fuenteDe(m)) || 'Audio';
      this.autor = this.getAttribute('autor') || m.dataset.autor || '';
      this.portada = this.getAttribute('portada') || m.dataset.portada || '';
      this.ante = this.getAttribute('ante') || m.dataset.ante || '';
      this.sinDescarga = this.hasAttribute('sin-descarga') || m.hasAttribute('data-sin-descarga') || (m.getAttribute('controlslist') || '').includes('nodownload');
      G.audios.add(this);
      if (!this.style.display) this.style.display = 'block';
      document.addEventListener('click', (e) => { if (!e.composedPath().includes(this)) this._menu(false); });
      const r = this.attachShadow({ mode: 'open' });
      estilizar(r);
      r.innerHTML = `
<div class="au" part="caja">
  <div class="portada">${this.portada ? `<img src="${esc(this.portada)}" alt="" loading="lazy">` : ico('nota')}<div class="ecu" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div>
  <div class="cab">${this.ante ? `<p class="ante">${esc(this.ante)}</p>` : ''}<h3 class="tit">${esc(this.titulo)}</h3>${this.autor ? `<p class="aut">${esc(this.autor)}</p>` : ''}</div>
  <div class="continuar oculto"><span>Te quedaste en <b></b></span><button type="button" data-a="reanudar">Continuar</button><button type="button" class="bt" data-a="no-reanudar" aria-label="Empezar desde el inicio">${ico('cerrar')}</button></div>
  <div class="onda" tabindex="0" role="slider" aria-label="Posición del audio" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><canvas></canvas><span class="punta"></span></div>
  <div class="capitulos oculto"></div>
  <div class="controles">
    <div class="centro">
      <button type="button" class="bt solo-ancho" data-a="anterior" aria-label="Pista anterior" title="Pista anterior">${ico('anterior')}</button>
      <button type="button" class="bt" data-a="atras" aria-label="Retroceder 15 segundos" title="Retroceder 15 s (←)">${ico('atras')}<span class="eti">15</span></button>
      <button type="button" class="bt play" data-a="play" aria-label="Reproducir" title="Reproducir (espacio)">${ico('play')}</button>
      <button type="button" class="bt" data-a="adelante" aria-label="Adelantar 30 segundos" title="Adelantar 30 s (→)">${ico('adelante')}<span class="eti">30</span></button>
      <button type="button" class="bt solo-ancho" data-a="siguiente" aria-label="Pista siguiente" title="Pista siguiente">${ico('siguiente')}</button>
    </div>
    <span class="tiempo"><b class="ya">0:00</b> / <span class="total">--:--</span></span>
    <div class="der">
      <button type="button" class="bt vel" data-a="vel" aria-label="Velocidad" title="Velocidad (&lt; &gt;)">1×</button>
      <div class="vol"><button type="button" class="bt" data-a="mudo" aria-label="Silenciar" title="Silenciar (M)">${ico('vol')}</button><input type="range" min="0" max="1" step="0.05" aria-label="Volumen"></div>
      ${this.sinDescarga ? '' : `<button type="button" class="bt solo-ancho" data-a="descargar" aria-label="Descargar" title="Descargar">${ico('descarga')}</button>`}
      <button type="button" class="bt" data-a="menu" aria-label="Más opciones" aria-haspopup="true" aria-expanded="false">${ico('mas')}</button>
      <div class="menu" hidden role="menu"></div>
    </div>
  </div>
  <div class="aviso" role="status" aria-live="polite"></div>
</div>`;
      this.r = r;
      this.$ = (s) => r.querySelector(s);
      this.canvas = this.$('canvas');
      this.peaks = null;
      this.caps = [];
      this._eventos();
      this._volumen();
      new ResizeObserver(() => { this.toggleAttribute('compacto', this.clientWidth < 520); this.dibujar(); }).observe(this);
      const vis = new IntersectionObserver((e) => {
        this.visible = e[0].isIntersecting;
        if (this.visible && !this.peaks && !this._pidio) this._ondas();
        if (G.mini) G.mini.revisar();
      }, { threshold: 0.15 });
      vis.observe(this);
      capitulosDe(this, m, (c) => { this.caps = c.sort((a, b) => a.t - b.t); this._pintarCaps(); this.dibujar(); });
      const vel = leer('vel', 1);
      if (vel !== 1) { m.playbackRate = vel; m.defaultPlaybackRate = vel; }
      this._velTxt();
      if (m.readyState >= 1) this._meta();
    }
    disconnectedCallback() { G.audios.delete(this); if (G.actual === this && G.mini) G.mini.revisar(); }
    _ondas() {
      this._pidio = true;
      const src = fuenteDe(this.m);
      if (!src) { this._pidio = false; return; }
      const n = 180;
      const tarea = () => picos(src, n).then((p) => { this.peaks = p; this.dibujar(); }).catch(() => { this.peaks = null; this.dibujar(); });
      (window.requestIdleCallback || setTimeout)(tarea, { timeout: 1500 });
    }
    _eventos() {
      const m = this.m;
      const act = () => this._estado();
      ['play', 'pause', 'ended', 'ratechange', 'volumechange', 'durationchange', 'loadedmetadata', 'emptied'].forEach((ev) => m.addEventListener(ev, act));
      m.addEventListener('loadedmetadata', () => this._meta());
      m.addEventListener('play', () => { alSonar(this); this._bucle(); });
      m.addEventListener('timeupdate', () => {
        if (m.paused) this.dibujar();
        const d = m.duration;
        if (d > 180 && m.currentTime > 5) {
          if (m.currentTime > d - 8) guardar(POS(fuenteDe(m)), 0);
          else if (!this._ultimo || Math.abs(m.currentTime - this._ultimo) > 4) { this._ultimo = m.currentTime; guardar(POS(fuenteDe(m)), m.currentTime); }
        }
        this._capActual();
        if (G.mini && G.mini.comp === this) G.mini.tiempo();
      });
      m.addEventListener('ended', () => {
        if (this._dormirFin) { this._dormirFin = false; return; }
        if (!m.loop && leer('continuo', true)) this.vecino(1, true);
      });
      m.addEventListener('emptied', () => { this.peaks = null; this._pidio = false; if (this.visible) this._ondas(); });
      this.r.addEventListener('click', (e) => {
        const b = e.target.closest('[data-a]');
        if (!b) { if (!e.target.closest('.menu')) this._menu(false); return; }
        const a = b.dataset.a;
        const f = this.acciones[a];
        if (f) f.call(this, b);
      });
      const onda = this.$('.onda');
      const pos = (e) => { const r = onda.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
      onda.addEventListener('pointerdown', (e) => {
        onda.setPointerCapture(e.pointerId); onda.classList.add('arrastra');
        this._arr = pos(e); this.dibujar();
      });
      onda.addEventListener('pointermove', (e) => {
        const p = pos(e); this._hover = p;
        const pt = this.$('.punta'); pt.style.left = (p * 100) + '%';
        const cap = this._capEn(p * (m.duration || 0));
        pt.textContent = fmt(p * (m.duration || 0)) + (cap ? ' · ' + cap.titulo : '');
        if (onda.classList.contains('arrastra')) this._arr = p;
        this.dibujar();
      });
      const soltar = () => {
        if (!onda.classList.contains('arrastra')) return;
        onda.classList.remove('arrastra');
        if (this._arr != null && isFinite(m.duration)) m.currentTime = this._arr * m.duration;
        this._arr = null; this.dibujar();
      };
      onda.addEventListener('pointerup', soltar);
      onda.addEventListener('pointercancel', soltar);
      onda.addEventListener('pointerleave', () => { this._hover = null; this.dibujar(); });
      this.r.addEventListener('keydown', (e) => this._tecla(e));
    }
    _tecla(e) {
      if (/^(INPUT|TEXTAREA)$/.test((e.composedPath()[0] || {}).tagName) && e.key !== ' ') return;
      const m = this.m;
      const k = e.key;
      const h = {
        ' ': () => this.acciones.play.call(this), k: () => this.acciones.play.call(this),
        ArrowLeft: () => { m.currentTime = Math.max(0, m.currentTime - 5); },
        ArrowRight: () => { m.currentTime = Math.min(m.duration || 0, m.currentTime + 5); },
        j: () => { m.currentTime = Math.max(0, m.currentTime - 15); }, l: () => { m.currentTime += 30; },
        m: () => this.acciones.mudo.call(this),
        '<': () => this._cambiarVel(-1), '>': () => this._cambiarVel(1),
        Home: () => { m.currentTime = 0; }, End: () => { if (isFinite(m.duration)) m.currentTime = m.duration - 0.5; }
      };
      if (/^[0-9]$/.test(k) && isFinite(m.duration)) { m.currentTime = m.duration * (+k / 10); e.preventDefault(); return; }
      if (h[k]) { e.preventDefault(); h[k](); }
    }
    _cambiarVel(d) {
      const m = this.m, i = VELOCIDADES.indexOf(m.playbackRate);
      const v = VELOCIDADES[Math.max(0, Math.min(VELOCIDADES.length - 1, (i < 0 ? 2 : i) + d))];
      m.playbackRate = v; guardar('vel', v); avisar(this.r, 'Velocidad ' + velTxt(v));
    }
    get acciones() {
      const m = this.m;
      return {
        play: () => { if (m.paused) { const p = m.play(); if (p && p.catch) p.catch(() => avisar(this.r, 'No se pudo reproducir este audio')); } else m.pause(); },
        atras: () => { m.currentTime = Math.max(0, m.currentTime - 15); },
        adelante: () => { m.currentTime = Math.min(m.duration || 0, m.currentTime + 30); },
        anterior: () => { if (m.currentTime > 4) m.currentTime = 0; else this.vecino(-1); },
        siguiente: () => this.vecino(1),
        vel: () => {
          const i = VELOCIDADES.indexOf(m.playbackRate);
          const ciclo = [1, 1.25, 1.5, 1.75, 2, 0.75];
          const v = ciclo[(ciclo.indexOf(m.playbackRate) + 1) % ciclo.length] || (i < 0 ? 1 : 1);
          m.playbackRate = v; guardar('vel', v); avisar(this.r, 'Velocidad ' + velTxt(v));
        },
        mudo: () => { m.muted = !m.muted; },
        descargar: () => descargar(fuenteDe(m), this.titulo),
        menu: () => this._menu(),
        reanudar: () => { m.currentTime = this._reanudar || 0; this.$('.continuar').classList.add('oculto'); this.acciones.play(); },
        'no-reanudar': () => { this.$('.continuar').classList.add('oculto'); guardar(POS(fuenteDe(m)), 0); }
      };
    }
    vecino(d, auto) {
      const lista = ordenados(), i = lista.indexOf(this), o = lista[i + d];
      if (!o) { if (!auto) avisar(this.r, d > 0 ? 'Es la última pista' : 'Es la primera pista'); return; }
      this.m.pause();
      o.m.currentTime = 0;
      const p = o.m.play(); if (p && p.catch) p.catch(() => {});
    }
    _menu(abrir) {
      const menu = this.$('.menu'), b = this.$('[data-a="menu"]');
      if (abrir === undefined) abrir = menu.hidden;
      if (!abrir) { menu.hidden = true; b.setAttribute('aria-expanded', 'false'); this.style.zIndex = ''; return; }
      if (!this.style.position) this.style.position = 'relative';
      this.style.zIndex = '60';
      menu.innerHTML = menuMedio(this);
      menu.hidden = false; b.setAttribute('aria-expanded', 'true');
      /* Se abre hacia donde haya espacio. */
      const arriba = b.getBoundingClientRect().top;
      menu.classList.toggle('abajo', arriba < Math.min(menu.scrollHeight, 360) + 20);
      enlazarMenu(this, menu);
    }
    _volumen() {
      const rg = this.$('input[type=range]'), m = this.m;
      const v = leer('volumen', 1); if (v !== 1) m.volume = v;
      rg.value = m.volume;
      rg.addEventListener('input', () => { m.volume = +rg.value; m.muted = +rg.value === 0; guardar('volumen', m.volume); });
    }
    _velTxt() { const b = this.$('.vel'); if (b) b.textContent = String(this.m.playbackRate).replace('.', ',') + '×'; }
    _meta() {
      const m = this.m;
      this.$('.total').textContent = fmt(m.duration);
      const g = +leer(POS(fuenteDe(m)), 0);
      if (g > 10 && m.duration > 180 && g < m.duration - 10 && m.currentTime < 1) {
        this._reanudar = g;
        const c = this.$('.continuar'); c.querySelector('b').textContent = fmt(g); c.classList.remove('oculto');
      }
      this._estado();
    }
    _estado() {
      const m = this.m, sonando = !m.paused && !m.ended;
      this.$('.au').classList.toggle('sonando', sonando);
      const p = this.$('[data-a="play"]');
      p.innerHTML = ico(sonando ? 'pausa' : 'play');
      p.setAttribute('aria-label', sonando ? 'Pausar' : 'Reproducir');
      const mu = this.$('[data-a="mudo"]'); mu.innerHTML = ico(m.muted || m.volume === 0 ? 'mudo' : 'vol');
      const rg = this.$('input[type=range]'); rg.value = m.muted ? 0 : m.volume; rg.style.setProperty('--p', (m.muted ? 0 : m.volume * 100) + '%');
      this._velTxt();
      if (isFinite(m.duration)) this.$('.total').textContent = fmt(m.duration);
      this.dibujar();
      if (G.mini && G.mini.comp === this) G.mini.estado();
    }
    _bucle() {
      cancelAnimationFrame(this._raf);
      const paso = () => { this.dibujar(); if (!this.m.paused) this._raf = requestAnimationFrame(paso); };
      this._raf = requestAnimationFrame(paso);
    }
    _capEn(t) { let c = null; for (const x of this.caps) if (x.t <= t + 0.01) c = x; return c; }
    _pintarCaps() {
      const box = this.$('.capitulos');
      if (!this.caps.length) { box.classList.add('oculto'); return; }
      box.innerHTML = this.caps.map((c, i) => `<button type="button" data-cap="${i}">${esc(fmt(c.t))} · ${esc(c.titulo)}</button>`).join('');
      box.classList.remove('oculto');
      box.onclick = (e) => { const b = e.target.closest('[data-cap]'); if (b) { this.m.currentTime = this.caps[+b.dataset.cap].t; if (this.m.paused) this.acciones.play(); } };
    }
    _capActual() {
      if (!this.caps.length) return;
      const c = this._capEn(this.m.currentTime), i = this.caps.indexOf(c);
      if (i === this._capI) return; this._capI = i;
      this.r.querySelectorAll('[data-cap]').forEach((b) => b.classList.toggle('actual', +b.dataset.cap === i));
    }
    dibujar() {
      const cv = this.canvas; if (!cv) return;
      const m = this.m, dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      const d = m.duration, prog = this._arr != null ? this._arr : (isFinite(d) && d ? m.currentTime / d : 0);
      const onda = this.$('.onda'); onda.setAttribute('aria-valuenow', Math.round(prog * 100)); onda.setAttribute('aria-valuetext', fmt(m.currentTime) + ' de ' + fmt(d));
      this.$('.ya').textContent = fmt(this._arr != null && isFinite(d) ? this._arr * d : m.currentTime);
      const gradHecho = c.createLinearGradient(0, 0, w, 0); gradHecho.addColorStop(0, '#5b8fff'); gradHecho.addColorStop(1, '#cfe0ff');
      if (this.peaks) {
        const n = this.peaks.length, gap = 2, bw = Math.max(1.5, (w - gap * (n - 1)) / n), mid = h / 2;
        for (let i = 0; i < n; i++) {
          const x = i * (bw + gap), f = x / w, a = Math.max(2, this.peaks[i] * (h - 6));
          c.fillStyle = f <= prog ? gradHecho : (this._hover != null && f <= this._hover ? 'rgba(207,224,255,.42)' : 'rgba(207,224,255,.2)');
          const y = mid - a / 2;
          if (c.roundRect) { c.beginPath(); c.roundRect(x, y, bw, a, Math.min(bw / 2, 2)); c.fill(); } else c.fillRect(x, y, bw, a);
        }
      } else {
        const y = h / 2 - 3;
        c.fillStyle = 'rgba(207,224,255,.2)'; c.beginPath(); (c.roundRect ? c.roundRect(0, y, w, 6, 3) : c.rect(0, y, w, 6)); c.fill();
        if (this._hover != null) { c.fillStyle = 'rgba(207,224,255,.3)'; c.beginPath(); (c.roundRect ? c.roundRect(0, y, w * this._hover, 6, 3) : c.rect(0, y, w * this._hover, 6)); c.fill(); }
        c.fillStyle = gradHecho; c.beginPath(); (c.roundRect ? c.roundRect(0, y, Math.max(6, w * prog), 6, 3) : c.rect(0, y, w * prog, 6)); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(Math.max(6, w * prog), h / 2, 7, 0, Math.PI * 2); c.fill();
      }
      if (this.caps.length && isFinite(d) && d) {
        c.fillStyle = 'rgba(7,20,46,.95)';
        for (const cp of this.caps) if (cp.t > 0) c.fillRect(Math.round((cp.t / d) * w) - 1, 0, 2, h);
      }
    }
  }

  /* Menú de opciones común (audio y video). */
  function menuMedio(comp) {
    const m = comp.m, v = m.playbackRate, esVideo = comp.tipo === 'video';
    const dormir = comp._dormir ? `Se pausa a las ${new Date(comp._dormir).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : (comp._dormirFin ? 'Se pausa al terminar' : 'Desactivado');
    const pistas = esVideo ? [...m.textTracks].filter((t) => t.kind === 'subtitles' || t.kind === 'captions') : [];
    return `<h4>Velocidad</h4><div class="fila">${VELOCIDADES.map((x) => `<button type="button" data-vel="${x}" class="${x === v ? 'activo' : ''}">${velTxt(x)}</button>`).join('')}</div>
${pistas.length ? `<h4>Subtítulos</h4><div class="fila"><button type="button" data-sub="-1" class="${!comp._pista ? 'activo' : ''}">No</button>${pistas.map((t, i) => `<button type="button" data-sub="${i}" class="${t === comp._pista ? 'activo' : ''}">${esc(t.label || t.language || 'Pista ' + (i + 1))}</button>`).join('')}</div>` : ''}
<hr>
<button type="button" data-op="repetir">${ico('repetir')}Repetir${m.loop ? `<span class="marca">${ico('hecho')}</span>` : ''}</button>
${esVideo ? '' : `<button type="button" data-op="continuo">${ico('lista')}Reproducción continua${leer('continuo', true) ? `<span class="marca">${ico('hecho')}</span>` : ''}</button>`}
<button type="button" data-op="dormir">${ico('reloj')}Temporizador<span class="marca" style="font-size:12px">${esc(dormir)}</span></button>
<div class="fila oculto" data-fila-dormir><button type="button" data-dormir="15">15 min</button><button type="button" data-dormir="30">30 min</button><button type="button" data-dormir="60">1 h</button><button type="button" data-dormir="fin">Al terminar</button><button type="button" data-dormir="0">Apagar</button></div>
${esVideo && document.pictureInPictureEnabled ? `<button type="button" data-op="pip">${ico('pip')}Imagen en imagen</button>` : ''}
<button type="button" data-op="enlace">${ico('enlace')}Copiar enlace en ${fmt(m.currentTime)}</button>
${comp.sinDescarga ? '' : `<button type="button" data-op="descargar">${ico('descarga')}Descargar</button>`}`;
  }
  function enlazarMenu(comp, menu) {
    const m = comp.m;
    menu.onclick = (e) => {
      e.stopPropagation();
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.vel) { m.playbackRate = +b.dataset.vel; guardar('vel', m.playbackRate); comp._menu(true); return; }
      if (b.dataset.sub) { const ps = comp.pistas(); comp.elegirPista(ps[+b.dataset.sub] || null); comp._menu(true); return; }
      if (b.dataset.dormir) {
        clearTimeout(comp._dormirT); comp._dormir = null; comp._dormirFin = false;
        const d = b.dataset.dormir;
        if (d === 'fin') { comp._dormirFin = true; m.loop = false; avisar(comp.r, 'Se pausará al terminar'); }
        else if (+d) { comp._dormir = Date.now() + d * 60000; comp._dormirT = setTimeout(() => { m.pause(); comp._dormir = null; }, d * 60000); avisar(comp.r, 'Se pausará en ' + (d >= 60 ? '1 hora' : d + ' minutos')); }
        else avisar(comp.r, 'Temporizador apagado');
        comp._menu(false); return;
      }
      const op = b.dataset.op;
      if (op === 'repetir') { m.loop = !m.loop; comp._menu(true); }
      else if (op === 'continuo') { guardar('continuo', !leer('continuo', true)); comp._menu(true); }
      else if (op === 'dormir') { menu.querySelector('[data-fila-dormir]').classList.toggle('oculto'); }
      else if (op === 'pip') { comp._menu(false); comp.pip(); }
      else if (op === 'enlace') {
        const base = new URL(fuenteDe(m), location.href); base.hash = 't=' + Math.floor(m.currentTime);
        copiar(base.href).then((ok) => avisar(comp.r, ok ? 'Enlace copiado' : 'No se pudo copiar')); comp._menu(false);
      } else if (op === 'descargar') { descargar(fuenteDe(m), comp.titulo); comp._menu(false); }
    };
  }

  /* ═════════════ Minirreproductor fijo (audio) ═════════════ */
  function minirreproductor() {
    if (G.mini) return G.mini;
    const host = document.createElement('saberes-medios-mini');
    host.setAttribute('aria-live', 'off');
    document.body.appendChild(host);
    const r = host.attachShadow({ mode: 'open' });
    estilizar(r);
    r.innerHTML = `<div class="mini" role="region" aria-label="Reproductor de audio">
  <div class="prog" title="Posición"><span></span></div>
  <div class="portada"></div>
  <div class="cab"><h3 class="tit"></h3><p class="aut"></p></div>
  <div class="acc">
    <span class="tiempo solo-ancho"><b class="ya">0:00</b> / <span class="total">--:--</span></span>
    <button type="button" class="bt solo-ancho" data-a="atras" aria-label="Retroceder 15 segundos">${ico('atras')}</button>
    <button type="button" class="bt play" data-a="play" aria-label="Reproducir">${ico('play')}</button>
    <button type="button" class="bt" data-a="siguiente" aria-label="Pista siguiente">${ico('siguiente')}</button>
    <button type="button" class="bt vel solo-ancho" data-a="vel" aria-label="Velocidad">1×</button>
    <button type="button" class="bt" data-a="cola" aria-label="Lista de reproducción" aria-expanded="false">${ico('lista')}</button>
    <button type="button" class="bt solo-ancho" data-a="ir" aria-label="Ir al reproductor">${ico('arriba')}</button>
    <button type="button" class="bt" data-a="cerrar" aria-label="Cerrar">${ico('cerrar')}</button>
    <div class="cola" hidden></div>
  </div>
</div>`;
    const $ = (s) => r.querySelector(s);
    const mini = {
      comp: null, cerrado: false,
      vincular(c) { this.comp = c; this.cerrado = false; this.pintar(); this.revisar(); },
      pintar() {
        const c = this.comp; if (!c) return;
        $('.portada').innerHTML = c.portada ? `<img src="${esc(c.portada)}" alt="">` : ico(c.esVoz ? 'vol' : 'nota') + '<div class="ecu"><i></i><i></i><i></i><i></i></div>';
        $('.tit').textContent = c.titulo; $('.aut').textContent = c.autor || 'Saberes Internacionales';
        $('[data-a="ir"]').classList.toggle('oculto', !!c.esVoz);
        $('[data-a="cola"]').classList.toggle('oculto', !!c.esVoz);
        this.estado(); this.tiempo();
      },
      estado() {
        const c = this.comp; if (!c) return;
        const sonando = !c.m.paused && !c.m.ended;
        $('.mini').classList.toggle('sonando', sonando);
        $('[data-a="play"]').innerHTML = ico(sonando ? 'pausa' : 'play');
        $('[data-a="play"]').setAttribute('aria-label', sonando ? 'Pausar' : 'Reproducir');
        $('.vel').textContent = String(c.m.playbackRate).replace('.', ',') + '×';
        $('.total').textContent = fmt(c.m.duration);
        this.revisar();
      },
      tiempo() { const m = this.comp && this.comp.m; if (!m) return; $('.ya').textContent = fmt(m.currentTime); $('.prog span').style.width = (m.duration ? (m.currentTime / m.duration) * 100 : 0) + '%'; },
      revisar() {
        const c = this.comp;
        const ver = !!c && G.actual === c && c.isConnected && !this.cerrado && !c.visible && (!c.m.paused || c.m.currentTime > 0) && !c.m.ended;
        $('.mini').classList.toggle('ver', ver);
        if (G.vidFlota) G.vidFlota.classList.toggle('sobre-mini', ver);
      },
      cola() {
        const box = $('.cola'), lista = ordenados();
        box.innerHTML = `<h4>Lista de reproducción · ${lista.length}</h4>` + lista.map((a, i) => `<button type="button" data-i="${i}" class="${a === this.comp ? 'actual' : ''}"><span class="n">${a === this.comp && !a.m.paused ? '▶' : i + 1}</span><span>${esc(a.titulo)}${a.autor ? `<br><small>${esc(a.autor)}</small>` : ''}</span><small>${isFinite(a.m.duration) ? fmt(a.m.duration) : ''}</small></button>`).join('');
        box.onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; const a = lista[+b.dataset.i]; if (a === this.comp) { a.acciones.play(); } else { a.m.currentTime = 0; a.m.play().catch(() => {}); } box.hidden = true; };
      }
    };
    r.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); const c = mini.comp; if (!b || !c) return;
      const a = b.dataset.a;
      if (a === 'cerrar') { c.m.pause(); if (c.esVoz) { try { speechSynthesis.cancel(); } catch (x) { /* nada */ } } mini.cerrado = true; mini.revisar(); return; }
      if (a === 'ir') { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (a === 'cola') { const box = $('.cola'); box.hidden = !box.hidden; b.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) mini.cola(); return; }
      if (c.acciones[a]) c.acciones[a]();
    });
    $('.prog').addEventListener('click', (e) => { const m = mini.comp && mini.comp.m; if (!m || !isFinite(m.duration)) return; const rc = e.currentTarget.getBoundingClientRect(); m.currentTime = ((e.clientX - rc.left) / rc.width) * m.duration; });
    G.mini = mini;
    return mini;
  }

  /* ═════════════ Reproductor de video ═════════════ */
  class SVideo extends HTMLElement {
    connectedCallback() {
      if (this._listo) { G.videos.add(this); return; }
      this._listo = true;
      this.tipo = 'video';
      let m = this.querySelector('video');
      if (!m) {
        m = document.createElement('video');
        m.preload = 'metadata'; m.playsInline = true;
        for (const at of ['src', 'poster']) if (this.getAttribute(at)) m.setAttribute(at, this.getAttribute(at));
        this.appendChild(m);
      }
      m.removeAttribute('controls');
      m.setAttribute('playsinline', '');
      this.m = m;
      this.titulo = this.getAttribute('titulo') || m.getAttribute('title') || m.dataset.titulo || '';
      this.autor = this.getAttribute('autor') || m.dataset.autor || '';
      this.portada = m.getAttribute('poster') || '';
      this.sinDescarga = this.hasAttribute('sin-descarga') || m.hasAttribute('data-sin-descarga') || (m.getAttribute('controlslist') || '').includes('nodownload');
      this.caps = [];
      G.videos.add(this);
      if (!this.style.display) this.style.display = 'block';
      document.addEventListener('click', (e) => { if (!e.composedPath().includes(this)) this._menu(false); });
      if (!this.style.position) this.style.position = 'relative';
      const r = this.attachShadow({ mode: 'open' });
      estilizar(r);
      r.innerHTML = `
<div class="vi" tabindex="0" part="caja" aria-label="Reproductor de video${this.titulo ? ': ' + esc(this.titulo) : ''}">
  <slot></slot>
  <div class="velo"></div>
  <div class="cabeza">${esc(this.titulo)}</div>
  <button type="button" class="gran" data-a="play" aria-label="Reproducir">${ico('play')}</button>
  <div class="subt" aria-live="off"></div>
  <div class="destello c" aria-hidden="true"></div><div class="destello i" aria-hidden="true"></div><div class="destello d" aria-hidden="true"></div>
  <button type="button" class="cerrar-flota bt" data-a="no-flotar" aria-label="Volver el video a su lugar">${ico('cerrar')}</button>
  <div class="cuerpo">
    <div class="barra-t" role="slider" tabindex="0" aria-label="Posición del video" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
      <div class="riel"><div class="carga"></div><div class="hecho"></div><div class="bola"></div></div>
      <div class="vista"><canvas width="336" height="188" class="no"></canvas><em></em><span>0:00</span></div>
    </div>
    <div class="fila-c">
      <button type="button" class="bt play" data-a="play" aria-label="Reproducir" title="Reproducir (K)">${ico('play')}</button>
      <button type="button" class="bt solo-ancho" data-a="atras" aria-label="Retroceder 10 segundos" title="Retroceder 10 s (J)">${ico('atras')}<span class="eti">10</span></button>
      <button type="button" class="bt solo-ancho" data-a="adelante" aria-label="Adelantar 10 segundos" title="Adelantar 10 s (L)">${ico('adelante')}<span class="eti">10</span></button>
      <div class="vol"><button type="button" class="bt" data-a="mudo" aria-label="Silenciar" title="Silenciar (M)">${ico('vol')}</button><input type="range" min="0" max="1" step="0.05" aria-label="Volumen"></div>
      <span class="tiempo"><b class="ya">0:00</b> / <span class="total">--:--</span></span>
      <div class="der">
        <button type="button" class="bt vel solo-ancho" data-a="vel" aria-label="Velocidad" title="Velocidad (&lt; &gt;)">1×</button>
        <button type="button" class="bt oculto" data-a="cc" aria-label="Subtítulos" title="Subtítulos (C)">${ico('cc')}</button>
        ${document.pictureInPictureEnabled ? `<button type="button" class="bt solo-ancho" data-a="pip" aria-label="Imagen en imagen" title="Imagen en imagen (P)">${ico('pip')}</button>` : ''}
        <button type="button" class="bt" data-a="menu" aria-label="Ajustes" aria-haspopup="true" aria-expanded="false" title="Ajustes">${ico('ajustes')}</button>
        <button type="button" class="bt pantalla" data-a="pantalla" aria-label="Pantalla completa" title="Pantalla completa (F)">${ico('expandir')}</button>
      </div>
      <div class="menu" hidden role="menu"></div>
    </div>
  </div>
  <div class="aviso" role="status" aria-live="polite"></div>
</div>`;
      this.r = r;
      this.$ = (s) => r.querySelector(s);
      this._eventos();
      const v = leer('volumen', 1); if (v !== 1) m.volume = v;
      const vel = leer('vel', 1); if (vel !== 1) { m.playbackRate = vel; m.defaultPlaybackRate = vel; }
      new ResizeObserver(() => { const w = this.$('.vi').clientWidth || this.clientWidth; this.toggleAttribute('compacto', w < 520); this.toggleAttribute('mini', w < 300); }).observe(this);
      new IntersectionObserver((e) => { this.visible = e[0].intersectionRatio > 0.35; this._flotar(); }, { threshold: [0, 0.35, 0.7] }).observe(this);
      capitulosDe(this, m, (c) => { this.caps = c.sort((a, b) => a.t - b.t); this._marcas(); });
      if (m.readyState >= 1) this._meta();
      /* Si la pista venía activa (default) o la persona los dejó encendidos, se muestran con nuestro estilo. */
      setTimeout(() => {
        const ps = this.pistas(), pref = leer('subt', '');
        const t = ps.find((x) => x.mode === 'showing') || (pref ? ps.find((x) => x.language === pref || x.label === pref) || null : null);
        if (t) this.elegirPista(t);
      }, 0);
      this._estado();
    }
    disconnectedCallback() { G.videos.delete(this); if (G.vidFlota === this.$('.vi')) G.vidFlota = null; }
    _eventos() {
      const m = this.m, vi = this.$('.vi');
      ['play', 'pause', 'ended', 'ratechange', 'volumechange', 'durationchange', 'loadedmetadata', 'progress', 'waiting', 'playing'].forEach((ev) => m.addEventListener(ev, () => this._estado()));
      m.addEventListener('loadedmetadata', () => this._meta());
      m.addEventListener('play', () => { alSonar(this); this._despertar(); });
      m.addEventListener('pause', () => { this._despertar(true); this._flotar(); });
      m.addEventListener('timeupdate', () => {
        this._pos();
        const d = m.duration;
        if (d > 180 && m.currentTime > 5) {
          if (m.currentTime > d - 8) guardar(POS(fuenteDe(m)), 0);
          else if (!this._ultimo || Math.abs(m.currentTime - this._ultimo) > 4) { this._ultimo = m.currentTime; guardar(POS(fuenteDe(m)), m.currentTime); }
        }
      });
      m.addEventListener('enterpictureinpicture', () => this._estado());
      m.addEventListener('leavepictureinpicture', () => this._estado());
      vi.addEventListener('pointermove', () => this._despertar());
      vi.addEventListener('pointerleave', () => { if (!m.paused) vi.classList.add('quieto'); });
      vi.addEventListener('keydown', (e) => this._tecla(e));
      /* Toques: uno = reproducir/pausar (en celular primero muestra los controles); dos a los lados = ±10 s; dos al centro = pantalla completa. */
      const velo = this.$('.velo');
      let ult = 0, tmr;
      velo.addEventListener('click', (e) => {
        const ahora = Date.now(), rc = velo.getBoundingClientRect(), x = (e.clientX - rc.left) / rc.width;
        if (ahora - ult < 300) {
          clearTimeout(tmr); ult = 0;
          if (x < 0.33) { m.currentTime = Math.max(0, m.currentTime - 10); this._destello('i', '−10 s'); }
          else if (x > 0.67) { m.currentTime = Math.min(m.duration || 0, m.currentTime + 10); this._destello('d', '+10 s'); }
          else this.pantalla();
          return;
        }
        ult = ahora;
        const tactil = e.pointerType === 'touch' || (window.matchMedia && matchMedia('(hover: none)').matches);
        tmr = setTimeout(() => {
          if (tactil && vi.classList.contains('quieto') && !m.paused) { this._despertar(); return; }
          this.alternar();
        }, 260);
      });
      this.r.addEventListener('click', (e) => {
        const b = e.target.closest('[data-a]');
        if (!b) { if (!e.target.closest('.menu')) this._menu(false); return; }
        const f = this.acciones[b.dataset.a]; if (f) f(b);
      });
      const vol = this.$('input[type=range]');
      vol.value = m.volume;
      vol.addEventListener('input', () => { m.volume = +vol.value; m.muted = +vol.value === 0; guardar('volumen', m.volume); });
      /* Barra de tiempo con vista previa del cuadro. */
      const bt = this.$('.barra-t');
      const pos = (e) => { const rc = bt.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - rc.left) / rc.width)); };
      bt.addEventListener('pointerdown', (e) => { bt.setPointerCapture(e.pointerId); bt.classList.add('arrastra'); this._arr = pos(e); this._pos(); this._vista(this._arr); });
      bt.addEventListener('pointermove', (e) => { const p = pos(e); this._vista(p); if (bt.classList.contains('arrastra')) { this._arr = p; this._pos(); } });
      const soltar = () => { if (!bt.classList.contains('arrastra')) return; bt.classList.remove('arrastra'); if (this._arr != null && isFinite(m.duration)) m.currentTime = this._arr * m.duration; this._arr = null; this._pos(); };
      bt.addEventListener('pointerup', soltar); bt.addEventListener('pointercancel', soltar);
      bt.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); m.currentTime += e.key === 'ArrowLeft' ? -5 : 5; } });
      document.addEventListener('fullscreenchange', () => this._estadoPantalla());
      document.addEventListener('webkitfullscreenchange', () => this._estadoPantalla());
    }
    get acciones() {
      const m = this.m;
      return {
        play: () => this.alternar(),
        atras: () => { m.currentTime = Math.max(0, m.currentTime - 10); this._destello('i', '−10 s'); },
        adelante: () => { m.currentTime = Math.min(m.duration || 0, m.currentTime + 10); this._destello('d', '+10 s'); },
        mudo: () => { m.muted = !m.muted; },
        vel: () => { const ciclo = [1, 1.25, 1.5, 1.75, 2, 0.75]; const v = ciclo[(ciclo.indexOf(m.playbackRate) + 1) % ciclo.length]; m.playbackRate = v; guardar('vel', v); this._destello('c', velTxt(v)); },
        cc: () => this._subtitulos(),
        pip: () => this.pip(),
        menu: () => this._menu(),
        pantalla: () => this.pantalla(),
        'no-flotar': () => { this._noFlotar = true; this._flotar(); m.pause(); },
        reanudar: () => {}
      };
    }
    alternar() {
      const m = this.m;
      if (m.paused || m.ended) { const p = m.play(); if (p && p.catch) p.catch(() => avisar(this.r, 'No se pudo reproducir este video')); this._destello('c', ico('play')); }
      else { m.pause(); this._destello('c', ico('pausa')); }
    }
    _destello(lado, html) {
      const d = this.$('.destello.' + lado); d.innerHTML = html; d.classList.add('ver');
      clearTimeout(d._t); d._t = setTimeout(() => d.classList.remove('ver'), 520);
    }
    _despertar(fijo) {
      const vi = this.$('.vi'); vi.classList.remove('quieto'); clearTimeout(this._tq);
      if (!fijo && !this.m.paused) this._tq = setTimeout(() => { if (!this.m.paused && this.$('.menu').hidden) vi.classList.add('quieto'); }, 2600);
    }
    _tecla(e) {
      const t = (e.composedPath()[0] || {}).tagName;
      if (/^(INPUT|TEXTAREA)$/.test(t)) return;
      const m = this.m, k = e.key;
      const h = {
        ' ': () => this.alternar(), k: () => this.alternar(), K: () => this.alternar(),
        j: () => this.acciones.atras(), l: () => this.acciones.adelante(),
        ArrowLeft: () => { m.currentTime = Math.max(0, m.currentTime - 5); this._destello('i', '−5 s'); },
        ArrowRight: () => { m.currentTime = Math.min(m.duration || 0, m.currentTime + 5); this._destello('d', '+5 s'); },
        ArrowUp: () => { m.volume = Math.min(1, m.volume + 0.1); m.muted = false; this._destello('c', Math.round(m.volume * 100) + ' %'); },
        ArrowDown: () => { m.volume = Math.max(0, m.volume - 0.1); this._destello('c', Math.round(m.volume * 100) + ' %'); },
        f: () => this.pantalla(), F: () => this.pantalla(), m: () => { m.muted = !m.muted; }, M: () => { m.muted = !m.muted; },
        c: () => this._subtitulos(), C: () => this._subtitulos(), p: () => this.pip(), P: () => this.pip(),
        '<': () => this._vel(-1), '>': () => this._vel(1),
        Escape: () => this._menu(false)
      };
      if (/^[0-9]$/.test(k) && isFinite(m.duration)) { e.preventDefault(); m.currentTime = m.duration * (+k / 10); return; }
      if (h[k]) { e.preventDefault(); h[k](); this._despertar(); }
    }
    _vel(d) {
      const m = this.m, i = VELOCIDADES.indexOf(m.playbackRate);
      const v = VELOCIDADES[Math.max(0, Math.min(VELOCIDADES.length - 1, (i < 0 ? 2 : i) + d))];
      m.playbackRate = v; guardar('vel', v); this._destello('c', velTxt(v));
    }
    /* Subtítulos dibujados por el reproductor (así no los tapan los controles). */
    pistas() { return [...this.m.textTracks].filter((t) => t.kind === 'subtitles' || t.kind === 'captions'); }
    elegirPista(t) {
      const box = this.$('.subt');
      for (const x of this.pistas()) { x.mode = 'disabled'; x.oncuechange = null; }
      this._pista = t || null;
      box.innerHTML = '';
      if (t) {
        t.mode = 'hidden';
        t.oncuechange = () => {
          const c = t.activeCues ? [...t.activeCues] : [];
          box.innerHTML = c.map((q) => `<span>${esc(q.text.replace(/<[^>]+>/g, ''))}</span>`).join('<br>');
        };
        t.oncuechange();
      }
      guardar('subt', t ? (t.language || t.label || 'si') : '');
      this._estado();
    }
    _subtitulos() {
      const ts = this.pistas();
      if (!ts.length) { avisar(this.r, 'Este video no tiene subtítulos'); return; }
      if (this._pista) { this.elegirPista(null); avisar(this.r, 'Subtítulos desactivados'); }
      else { this.elegirPista(ts.find((t) => /^es/.test(t.language)) || ts[0]); avisar(this.r, 'Subtítulos activados'); }
    }
    async pip() {
      const m = this.m;
      try { if (document.pictureInPictureElement === m) await document.exitPictureInPicture(); else await m.requestPictureInPicture(); }
      catch (e) { avisar(this.r, 'Imagen en imagen no disponible'); }
    }
    pantalla() {
      const m = this.m;
      const fs = document.fullscreenElement || document.webkitFullscreenElement;
      if (fs) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
      const pedir = this.requestFullscreen || this.webkitRequestFullscreen;
      if (pedir) { const p = pedir.call(this); if (p && p.catch) p.catch(() => m.webkitEnterFullscreen && m.webkitEnterFullscreen()); }
      else if (m.webkitEnterFullscreen) m.webkitEnterFullscreen();
    }
    _estadoPantalla() {
      const m = this.m, dentro = (document.fullscreenElement || document.webkitFullscreenElement) === this;
      if (dentro && this._cssPrevio == null) { this._cssPrevio = m.style.cssText; m.style.cssText += ';width:100%!important;height:100%!important;max-height:none!important;max-width:none!important;object-fit:contain;border-radius:0!important'; this.$('.vi').style.height = '100%'; }
      else if (!dentro && this._cssPrevio != null) { m.style.cssText = this._cssPrevio; this._cssPrevio = null; this.$('.vi').style.height = ''; }
      const b = this.$('[data-a="pantalla"]'); b.innerHTML = ico(dentro ? 'reducir' : 'expandir'); b.setAttribute('aria-label', dentro ? 'Salir de pantalla completa' : 'Pantalla completa');
      if (dentro) this.$('.vi').focus();
    }
    _menu(abrir) {
      const menu = this.$('.menu'), b = this.$('[data-a="menu"]');
      if (abrir === undefined) abrir = menu.hidden;
      if (!abrir) { menu.hidden = true; b.setAttribute('aria-expanded', 'false'); this._despertar(); return; }
      menu.innerHTML = menuMedio(this);
      menu.hidden = false; b.setAttribute('aria-expanded', 'true'); this._despertar(true);
      enlazarMenu(this, menu);
    }
    _meta() {
      const m = this.m;
      this.$('.total').textContent = fmt(m.duration);
      const g = +leer(POS(fuenteDe(m)), 0);
      if (g > 10 && m.duration > 180 && g < m.duration - 10 && m.currentTime < 1) { m.currentTime = g; avisar(this.r, 'Continúas en ' + fmt(g)); }
      this._marcas(); this._estado();
    }
    _marcas() {
      const riel = this.$('.riel'); riel.querySelectorAll('.cap').forEach((x) => x.remove());
      const d = this.m.duration; if (!this.caps.length || !isFinite(d)) return;
      for (const c of this.caps) if (c.t > 0) { const s = document.createElement('i'); s.className = 'cap'; s.style.left = (c.t / d * 100) + '%'; riel.appendChild(s); }
    }
    _estado() {
      const m = this.m, vi = this.$('.vi'), sonando = !m.paused && !m.ended;
      vi.classList.toggle('en-marcha', sonando || m.currentTime > 0.2);
      this.r.querySelectorAll('[data-a="play"]').forEach((b) => { b.innerHTML = ico(sonando ? 'pausa' : 'play'); b.setAttribute('aria-label', sonando ? 'Pausar' : 'Reproducir'); });
      this.$('[data-a="mudo"]').innerHTML = ico(m.muted || m.volume === 0 ? 'mudo' : 'vol');
      const vol = this.$('input[type=range]'); vol.value = m.muted ? 0 : m.volume; vol.style.setProperty('--p', (m.muted ? 0 : m.volume * 100) + '%');
      this.$('.vel').textContent = String(m.playbackRate).replace('.', ',') + '×';
      const ts = [...m.textTracks].filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
      const cc = this.$('[data-a="cc"]'); cc.classList.toggle('oculto', !ts.length); cc.classList.toggle('activo', !!this._pista);
      const pp = this.$('[data-a="pip"]'); if (pp) pp.classList.toggle('activo', document.pictureInPictureElement === m);
      if (isFinite(m.duration)) this.$('.total').textContent = fmt(m.duration);
      try { if (m.buffered.length && m.duration) this.$('.carga').style.width = (m.buffered.end(m.buffered.length - 1) / m.duration * 100) + '%'; } catch (e) { /* nada */ }
      this._pos();
    }
    _pos() {
      const m = this.m, d = m.duration, p = this._arr != null ? this._arr : (isFinite(d) && d ? m.currentTime / d : 0);
      this.$('.hecho').style.width = (p * 100) + '%';
      this.$('.bola').style.left = (p * 100) + '%';
      this.$('.ya').textContent = fmt(this._arr != null && isFinite(d) ? this._arr * d : m.currentTime);
      const bt = this.$('.barra-t'); bt.setAttribute('aria-valuenow', Math.round(p * 100)); bt.setAttribute('aria-valuetext', fmt(m.currentTime) + ' de ' + fmt(d));
    }
    _vista(p) {
      const m = this.m, d = m.duration; if (!isFinite(d)) return;
      const v = this.$('.vista'), t = p * d;
      v.style.left = Math.max(90, Math.min(this.$('.barra-t').clientWidth - 90, p * this.$('.barra-t').clientWidth)) + 'px';
      v.querySelector('span').textContent = fmt(t);
      let cap = null; for (const c of this.caps) if (c.t <= t) cap = c;
      v.querySelector('em').textContent = cap ? cap.titulo : '';
      /* Cuadro de vista previa: un segundo video oculto que se busca en ese instante. */
      if (!this._sombra) {
        const s = document.createElement('video'); s.muted = true; s.preload = 'auto'; s.playsInline = true; s.src = fuenteDe(m);
        s.addEventListener('seeked', () => { const cv = v.querySelector('canvas'); try { cv.getContext('2d').drawImage(s, 0, 0, cv.width, cv.height); cv.classList.remove('no'); } catch (e) { /* nada */ } });
        s.addEventListener('error', () => { this._sombra = 'no'; });
        this._sombra = s;
      }
      if (this._sombra === 'no') return;
      clearTimeout(this._vt);
      this._vt = setTimeout(() => { try { if (this._sombra.readyState >= 1) this._sombra.currentTime = t; else this._sombra.addEventListener('loadedmetadata', () => { this._sombra.currentTime = t; }, { once: true }); } catch (e) { /* nada */ } }, 60);
    }
    /* Video flotante: si sigue sonando y sale de la vista, se queda en una esquina. */
    _flotar() {
      const vi = this.$('.vi'), m = this.m;
      const debe = !this.visible && !m.paused && !this._noFlotar && !(document.fullscreenElement) && document.pictureInPictureElement !== m;
      if (this.visible) this._noFlotar = false;
      if (debe && !vi.classList.contains('flota')) {
        if (G.vidFlota && G.vidFlota !== vi) return;
        this.style.height = this.getBoundingClientRect().height + 'px';
        vi.classList.add('flota'); G.vidFlota = vi;
        if (G.mini) G.mini.revisar();
      } else if (!debe && vi.classList.contains('flota')) {
        vi.classList.remove('flota', 'sobre-mini'); this.style.height = '';
        if (G.vidFlota === vi) G.vidFlota = null;
      }
    }
  }

  /* ═════════════ Lector PDF común ═════════════ */
  const ORIGEN_LECTOR = new URL(LECTOR).origin;
  function urlLector(o, canal) {
    const q = new URLSearchParams();
    const abs = o.url && !/^(blob|data):/.test(o.url) ? new URL(o.url, location.href).href : '';
    if (abs) q.set('pdf', abs);
    for (const k of ['titulo', 'autores', 'anio', 'fuente', 'doi', 'resumen']) if (o[k]) q.set(k, String(o[k]).slice(0, 600));
    q.set('fuente', o.fuente || document.title.split(/[|·–—-]/).pop().trim() || location.hostname);
    q.set('origen', o.origen || location.href.split('#')[0]);
    if (canal) q.set('canal', '1');
    if (o.incrustado) q.set('incrustado', '1');
    return LECTOR + '?' + q.toString() + (o.pagina ? '#p=' + (+o.pagina) : '');
  }
  /* El lector vive en la web de la editorial; si el sitio que lo abre puede leer
     el PDF (mismo dominio, sesión iniciada o archivo local), se lo entrega por
     mensaje para que no haga falta CORS. */
  function conectar(iframe, o, alCerrar) {
    const oyente = async (e) => {
      if (e.source !== iframe.contentWindow || e.origin !== ORIGEN_LECTOR || !e.data || !e.data.sm) return;
      if (e.data.sm === 'listo') {
        iframe.contentWindow.postMessage({ sm: 'recibiendo' }, ORIGEN_LECTOR);
        try {
          const misma = /^(blob|data):/.test(o.url) || new URL(o.url, location.href).origin === location.origin;
          if (!misma && !o.bytes) throw new Error('otro dominio');
          const buf = o.bytes ? o.bytes.slice(0) : await (await fetch(o.url, { credentials: 'include' }).then((r) => { if (!r.ok) throw new Error(r.status); return r; })).arrayBuffer();
          iframe.contentWindow.postMessage({ sm: 'pdf', datos: buf, nombre: o.nombre || (o.titulo ? o.titulo + '.pdf' : '') }, ORIGEN_LECTOR, [buf]);
        } catch (err) {
          iframe.contentWindow.postMessage({ sm: 'pdf-url' }, ORIGEN_LECTOR);
        }
      } else if (e.data.sm === 'cerrar' && alCerrar) alCerrar();
      else if (e.data.sm === 'abierto') { const w = iframe.parentNode && iframe.parentNode.querySelector('.esperando'); if (w) w.classList.add('fuera'); }
    };
    window.addEventListener('message', oyente);
    return () => window.removeEventListener('message', oyente);
  }
  let capaPdf = null;
  function abrirPdf(o) {
    if (typeof o === 'string') o = { url: o };
    if (!o || (!o.url && !o.bytes)) return;
    if (o.bytes && !o.url) o.url = 'blob:';
    if (!o.titulo) o.titulo = nombreArchivo(o.url) || 'Documento';
    cerrarPdf();
    const host = document.createElement('saberes-medios-lector');
    const r = host.attachShadow({ mode: 'open' });
    estilizar(r);
    r.innerHTML = `<div class="capa" role="dialog" aria-modal="true" aria-label="${esc(o.titulo)}"><div class="esperando"><div class="giro"></div><span>Abriendo el documento…</span></div><iframe title="${esc(o.titulo)}" allow="fullscreen; clipboard-write" allowfullscreen></iframe></div>`;
    const iframe = r.querySelector('iframe');
    const desligar = conectar(iframe, o, cerrarPdf);
    iframe.src = urlLector(o, true);
    document.body.appendChild(host);
    const previo = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const foco = document.activeElement;
    const tecla = (e) => { if (e.key === 'Escape') cerrarPdf(); };
    document.addEventListener('keydown', tecla);
    iframe.addEventListener('load', () => { try { iframe.focus(); } catch (e) { /* nada */ } });
    capaPdf = () => {
      desligar(); document.removeEventListener('keydown', tecla); host.remove();
      document.documentElement.style.overflow = previo;
      if (foco && foco.focus) try { foco.focus(); } catch (e) { /* nada */ }
    };
    return { cerrar: cerrarPdf };
  }
  function cerrarPdf() { if (capaPdf) { const c = capaPdf; capaPdf = null; c(); } }

  class SPdf extends HTMLElement {
    connectedCallback() {
      if (this._listo) return; this._listo = true;
      const o = { url: this.getAttribute('src'), titulo: this.getAttribute('titulo') || '', autores: this.getAttribute('autores') || '', anio: this.getAttribute('anio') || '', doi: this.getAttribute('doi') || '', fuente: this.getAttribute('fuente') || '', pagina: this.getAttribute('pagina') || '' };
      if (!o.url) return;
      if (!o.titulo) o.titulo = nombreArchivo(o.url) || 'Documento';
      if (!this.style.display) this.style.display = 'block';
      const r = this.attachShadow({ mode: 'open' });
      estilizar(r);
      const alto = this.getAttribute('alto');
      r.innerHTML = `<div class="incrustado" style="${alto ? '--alto:' + esc(alto) : ''}"><div class="barra-doc"><span class="doc-ico">PDF</span><strong>${esc(o.titulo)}</strong><button type="button" class="abrir">${ico('expandir')}<span>Pantalla completa</span></button></div><div class="marco"><div class="esperando"><div class="giro"></div><span>Abriendo el documento…</span></div><iframe title="${esc(o.titulo)}" loading="lazy" allow="fullscreen; clipboard-write" allowfullscreen></iframe></div></div>`;
      const iframe = r.querySelector('iframe');
      this._desligar = conectar(iframe, o, null);
      iframe.src = urlLector(Object.assign({}, o, { incrustado: true }), true);
      r.querySelector('.abrir').addEventListener('click', () => abrirPdf(o));
    }
    disconnectedCallback() { if (this._desligar) this._desligar(); }
  }

  customElements.define('saberes-audio', SAudio);
  customElements.define('saberes-video', SVideo);
  customElements.define('saberes-pdf', SPdf);

  /* ═════════════ Mejora automática ═════════════ */
  function envolver(el, etiqueta) {
    if (el.closest('saberes-audio, saberes-video, [data-sm-no]') || el.hasAttribute('data-sm-no')) return;
    const w = document.createElement(etiqueta);
    for (const p of ['margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'maxWidth']) if (el.style[p]) { w.style[p] = el.style[p]; if (p !== 'maxWidth') el.style[p] = '0'; }
    if (etiqueta === 'saberes-video') {
      const ancho = el.getBoundingClientRect().width, padre = el.parentElement ? el.parentElement.clientWidth : 0;
      w.style.width = !ancho || !padre || ancho >= padre * 0.92 || /%/.test(el.style.width || el.getAttribute('width') || '') ? '100%' : Math.round(ancho) + 'px';
      w.style.maxWidth = w.style.maxWidth || '100%';
      const br = getComputedStyle(el).borderRadius; if (br && br !== '0px') w.style.borderRadius = br;
      w.style.overflow = 'hidden';
    }
    if (el.hidden) w.hidden = true;
    new MutationObserver(() => { w.hidden = el.hidden; }).observe(el, { attributes: true, attributeFilter: ['hidden'] });
    /* Primero el medio entra al contenedor y luego el contenedor a la página:
       así, al conectarse, el reproductor ya encuentra su <audio>/<video>. */
    const padre = el.parentNode, sig = el.nextSibling;
    w.appendChild(el);
    padre.insertBefore(w, sig);
  }
  function mejorar(raiz) {
    if (!raiz || !raiz.querySelectorAll) return;
    if (CFG.auto !== 'no') {
      const sel = 'audio[controls]:not([data-sm-no]), video[controls]:not([data-sm-no])';
      const lista = raiz.matches && raiz.matches(sel) ? [raiz] : [...raiz.querySelectorAll(sel)];
      for (const el of lista) envolver(el, el.tagName === 'AUDIO' ? 'saberes-audio' : 'saberes-video');
    }
    /* Visores PDF de terceros (OJS/OMP: pdfJsViewer) → lector común. */
    if (CFG.pdf !== 'no') {
      for (const f of raiz.querySelectorAll('iframe[src*="viewer.html?file="], iframe[src*="viewer.html#file="]')) {
        if (f.closest('[data-sm-no]')) continue;
        try {
          const u = new URL(f.src, location.href), file = u.searchParams.get('file') || new URLSearchParams(u.hash.slice(1)).get('file');
          if (!file) continue;
          const p = document.createElement('saberes-pdf');
          p.setAttribute('src', new URL(file, u).href);
          const t = document.querySelector('meta[name="citation_title"]'), a = [...document.querySelectorAll('meta[name="citation_author"]')].map((x) => x.content).join('; ');
          p.setAttribute('titulo', (t && t.content) || document.title);
          if (a) p.setAttribute('autores', a);
          const fe = document.querySelector('meta[name="citation_date"], meta[name="citation_publication_date"]'); if (fe) p.setAttribute('anio', (fe.content.match(/\d{4}/) || [''])[0]);
          const doi = document.querySelector('meta[name="citation_doi"]'); if (doi) p.setAttribute('doi', doi.content);
          const rc = f.getBoundingClientRect();
          p.setAttribute('alto', rc.height > 300 ? Math.round(rc.height) + 'px' : '85vh');
          p.className = f.className;
          f.replaceWith(p);
        } catch (e) { /* se deja el visor original */ }
      }
    }
  }
  function vigilar() {
    mejorar(document);
    let pend = [];
    const mo = new MutationObserver((muts) => {
      for (const mu of muts) for (const n of mu.addedNodes) if (n.nodeType === 1 && n.localName !== 'saberes-audio' && n.localName !== 'saberes-video') pend.push(n);
      if (pend.length && !vigilar._t) vigilar._t = requestAnimationFrame(() => { vigilar._t = 0; const p = pend; pend = []; for (const n of p) if (n.isConnected) mejorar(n); });
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  /* Enlaces a PDF → lector común (clic normal; con Ctrl/Cmd se respeta el navegador). */
  document.addEventListener('click', (e) => {
    if (CFG.pdf === 'no' || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.composedPath().find((n) => n && n.localName === 'a' && n.href);
    if (!a || a.hasAttribute('download') || (a.closest && a.closest('[data-sm-no]'))) return;
    let u; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (!a.hasAttribute('data-saberes-pdf') && !/\.pdf$/i.test(u.pathname)) return;
    if (!/^https?:|^blob:/.test(u.protocol)) return;
    e.preventDefault();
    const d = a.dataset;
    abrirPdf({ url: u.href, titulo: d.titulo || a.getAttribute('title') || a.textContent.trim().replace(/\s+/g, ' ').slice(0, 200) || nombreArchivo(u.href), autores: d.autores, anio: d.anio, doi: d.doi, fuente: d.fuente, pagina: d.pagina || (u.hash.match(/page=(\d+)/) || [])[1] });
  });


  /* ═════════════ Escuchar textos (voz del navegador) ═════════════
     El mismo reproductor (minirreproductor fijo) lee en voz alta un texto:
     resúmenes, artículos, fichas. SaberesMedios.escuchar({ texto | partes:[{titulo, texto}], titulo, autor, portada }).
     Un elemento con data-saberes-escuchar="selector o texto" lo hace al pulsarlo. */
  const CPS = 14; // caracteres por segundo a velocidad normal (para estimar la duración)
  function frases(t) {
    return String(t || '').replace(/\s+/g, ' ').trim().match(/[^.!?;:…]+[.!?;:…]*\s*/g) || [];
  }
  class VozMedia extends EventTarget {
    constructor(partes) {
      super();
      this.trozos = [];
      for (const p of partes) {
        if (p.titulo) this.trozos.push({ txt: p.titulo + '.', cap: p.titulo });
        for (const f of frases(p.texto)) if (f.trim()) this.trozos.push({ txt: f.trim() });
      }
      let acc = 0;
      for (const t of this.trozos) { t.ini = acc; acc += t.txt.length; }
      this.total = acc; this.i = 0; this.paused = true; this.ended = false; this.loop = false; this.muted = false; this.volume = 1;
      this._rate = leer('vel', 1); this.defaultPlaybackRate = 1; this.readyState = 4; this.src = 'voz:'; this.currentSrc = '';
      this.textTracks = []; this.buffered = { length: 0 };
    }
    get duration() { return this.total / CPS; }
    get currentTime() { const t = this.trozos[this.i]; return t ? (t.ini + (this._dentro || 0)) / CPS : this.duration; }
    set currentTime(v) {
      const c = Math.max(0, Math.min(this.total - 1, v * CPS));
      let i = 0; while (i < this.trozos.length - 1 && this.trozos[i + 1].ini <= c) i++;
      this.i = i; this._dentro = 0; this.ended = false;
      if (!this.paused) this._hablar(); else this._ev('timeupdate');
    }
    get playbackRate() { return this._rate; }
    set playbackRate(v) { this._rate = v; this._ev('ratechange'); if (!this.paused) this._hablar(); }
    querySelector() { return null; }
    getAttribute() { return null; }
    _ev(n) { this.dispatchEvent(new Event(n)); }
    play() {
      if (!window.speechSynthesis) return Promise.reject(new Error('sin voz'));
      if (this.ended) { this.i = 0; this.ended = false; }
      this.paused = false; this._ev('play'); this._hablar(); return Promise.resolve();
    }
    pause() { if (this.paused) return; this.paused = true; this._corta = true; speechSynthesis.cancel(); this._ev('pause'); }
    _voz() {
      if (this._v !== undefined) return this._v;
      const vs = speechSynthesis.getVoices(), es = vs.filter((v) => /^es/i.test(v.lang));
      this._v = es.find((v) => /natural|neural|online|google/i.test(v.name) && /es[-_](EC|US|MX|419|CO)/i.test(v.lang)) || es.find((v) => /natural|neural|online|google/i.test(v.name)) || es.find((v) => /es[-_](EC|US|MX|419)/i.test(v.lang)) || es[0] || null;
      return this._v;
    }
    _hablar() {
      this._corta = true; speechSynthesis.cancel();
      const t = this.trozos[this.i];
      if (!t) { this.paused = true; this.ended = true; this._ev('pause'); this._ev('ended'); return; }
      const u = new SpeechSynthesisUtterance(t.txt);
      u.lang = 'es-EC'; const v = this._voz(); if (v) { u.voice = v; u.lang = v.lang; }
      u.rate = Math.min(2, this._rate); u.volume = this.muted ? 0 : this.volume;
      u.onboundary = (e) => { if (e.charIndex != null) { this._dentro = e.charIndex; this._ev('timeupdate'); } };
      u.onend = () => {
        if (this._u !== u || this.paused) return;
        this.i++; this._dentro = 0; this._ev('timeupdate');
        if (this.i >= this.trozos.length) { if (this.loop) { this.i = 0; this._hablar(); return; } this.paused = true; this.ended = true; this._ev('pause'); this._ev('ended'); return; }
        this._hablar();
      };
      u.onerror = (e) => { if (this._u === u && e.error !== 'interrupted' && e.error !== 'canceled') { this.paused = true; this._ev('pause'); } };
      this._u = u; this._corta = false;
      setTimeout(() => { if (this._u === u && !this.paused) speechSynthesis.speak(u); }, 30);
      this._ev('timeupdate');
    }
  }
  let vozActual = null;
  function escuchar(o) {
    if (typeof o === 'string') o = { texto: o };
    o = o || {};
    if (!window.speechSynthesis) { alert('Tu navegador no puede leer en voz alta.'); return null; }
    const partes = o.partes && o.partes.length ? o.partes : [{ texto: o.texto || '' }];
    if (!partes.some((p) => (p.texto || '').trim())) return null;
    if (vozActual) { vozActual.m.pause(); }
    const m = new VozMedia(partes);
    const comp = {
      tipo: 'audio', esVoz: true, m, isConnected: true, visible: false,
      titulo: o.titulo || 'Lectura en voz alta', autor: o.autor || 'Lectura en voz alta', portada: o.portada || '',
      scrollIntoView() {},
      vecino(d) { m.currentTime = Math.max(0, m.currentTime + d * 20); },
      acciones: {
        play: () => (m.paused ? m.play() : m.pause()),
        atras: () => { m.currentTime = Math.max(0, m.currentTime - 15); },
        adelante: () => { m.currentTime = m.currentTime + 30; },
        siguiente: () => { m.i = Math.min(m.trozos.length - 1, m.i + 1); m.currentTime = m.trozos[m.i].ini / CPS; },
        vel: () => { const ciclo = [1, 1.25, 1.5, 1.75, 2, 0.75]; const v = ciclo[(ciclo.indexOf(m.playbackRate) + 1) % ciclo.length]; m.playbackRate = v; guardar('vel', v); }
      }
    };
    vozActual = comp;
    const mini = minirreproductor();
    const act = () => { if (G.mini && G.mini.comp === comp) { G.mini.estado(); G.mini.tiempo(); } };
    ['pause', 'ratechange', 'ended', 'timeupdate'].forEach((ev) => m.addEventListener(ev, act));
    m.addEventListener('play', () => { for (const x of [...G.audios, ...G.videos]) if (x.m && !x.m.paused) x.m.pause(); G.actual = comp; mini.vincular(comp); sesionMedios(comp); });
    m.play();
    return { pausar: () => m.pause(), seguir: () => m.play(), detener: () => { m.pause(); mini.cerrado = true; mini.revisar(); } };
  }
  /* Cualquier pieza de audio que empiece calla la lectura en voz alta. */
  document.addEventListener('play', (e) => { if (vozActual && e.target && e.target.tagName && vozActual.m && !vozActual.m.paused) vozActual.m.pause(); }, true);
  document.addEventListener('click', (e) => {
    const b = e.composedPath().find((n) => n && n.getAttribute && n.hasAttribute && n.hasAttribute('data-saberes-escuchar'));
    if (!b) return;
    e.preventDefault();
    const v = b.getAttribute('data-saberes-escuchar');
    let texto = v;
    try { const el = v && document.querySelector(v); if (el) texto = el.innerText; } catch (x) { /* era texto */ }
    escuchar({ texto, titulo: b.getAttribute('data-titulo') || document.title, autor: b.getAttribute('data-autor') || '' });
  });

  window.SaberesMedios = {
    version: VERSION,
    abrirPdf, cerrarPdf, escuchar,
    mejorar: (n) => mejorar(n || document),
    urlLector: (o) => urlLector(typeof o === 'string' ? { url: o } : o, false)
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', vigilar); else vigilar();
})();
