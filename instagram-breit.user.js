// ==UserScript==
// @name         Instagram Breit
// @namespace    ig-breit
// @version      1.1.0
// @description  Nutzt den Platz auf instagram.com besser: breiterer Feed, Vorschläge-Spalte ausblenden, mehr Spalten im Profil-/Explore-Raster, breitere Seiten. Wirkt nur auf breiten Bildschirmen (Computer, iPad quer).
// @match        https://www.instagram.com/*
// @run-at       document-start
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @homepageURL  https://github.com/Intertwined4/insta-user
// @supportURL   https://github.com/Intertwined4/insta-user/issues
// @updateURL    https://raw.githubusercontent.com/Intertwined4/insta-user/main/instagram-breit.meta.js
// @downloadURL  https://raw.githubusercontent.com/Intertwined4/insta-user/main/instagram-breit.user.js
// ==/UserScript==

/*
 * Funktionsweise:
 * Instagram verwendet zufällig generierte Klassennamen, die sich laufend ändern.
 * Dieses Script verlässt sich deshalb NICHT auf Klassennamen, sondern auf die Struktur
 * (main, article, Links auf /p/ und /reel/) und markiert die passenden Elemente mit
 * eigenen Klassen (igw-*). Das gesamte CSS hängt an <html class="igw-on">,
 * dadurch lässt sich alles mit Alt+W sofort ein- und ausschalten.
 *
 * Einstellungen: über das Menü des Userscript-Managers (Tampermonkey/Violentmonkey).
 * Ohne solches Menü (Safari-App "Userscripts") und auf Touch-Geräten gibt es unten links
 * einen kleinen ⚙-Knopf mit denselben Einstellungen.
 *
 * Auf schmalen Bildschirmen (unter 1000 px, also Handys und iPad hochkant) bleibt
 * Instagram unverändert – dort ist ohnehin alles bildschirmfüllend.
 */

(function () {
  'use strict';

  // ---------- Einstellungen ----------
  const DEFAULTS = {
    enabled: true,
    feedWidth: 860,    // max. Breite des Home-Feeds in px (wird zusätzlich an die Fensterhöhe angepasst)
    gridCols: 5,       // Spalten im Profil-/Explore-/Gespeichert-Raster
    pageWidth: 1600,   // max. Breite von Profil- und Explore-Seiten in px
    hideSidebar: true, // rechte Spalte "Vorschläge für dich" auf der Startseite ausblenden
  };

  // Speichern: GM_getValue (Tampermonkey/Violentmonkey), sonst localStorage (Safari "Userscripts")
  const load = (k, d) => {
    try { if (typeof GM_getValue === 'function') return GM_getValue(k, d); } catch (_) { /* weiter */ }
    try { const v = localStorage.getItem('igw:' + k); return v === null ? d : JSON.parse(v); } catch (_) { return d; }
  };
  const cfg = {};
  for (const k of Object.keys(DEFAULTS)) cfg[k] = load(k, DEFAULTS[k]);
  const save = (k, v) => {
    cfg[k] = v;
    try { if (typeof GM_setValue === 'function') return GM_setValue(k, v); } catch (_) { /* weiter */ }
    try { localStorage.setItem('igw:' + k, JSON.stringify(v)); } catch (_) { /* egal */ }
  };

  let root = document.documentElement; // zum frühesten Zeitpunkt evtl. noch leer, siehe start()
  const POST_LINK = 'a[href*="/p/"], a[href*="/reel/"]';

  // ---------- CSS ----------
  const MIN_WIDTH = 1000; // darunter (Handy, iPad hochkant) bleibt Instagram unverändert
  const CSS = `
   @media (min-width: ${MIN_WIDTH}px) {
    /* Feed */
    html.igw-on .igw-unclamp   { max-width: none !important; }
    html.igw-on .igw-feed-col  { width: var(--igw-feed) !important; max-width: var(--igw-feed) !important; flex-basis: auto !important; }
    html.igw-on .igw-media     { width: 100% !important; max-width: 100% !important; }
    html.igw-on.igw-hide-sidebar .igw-sidebar { display: none !important; }

    /* Raster (Profil, Explore, Gespeichert, Markiert, Reels-Tab) */
    html.igw-on .igw-page {
      max-width: var(--igw-page) !important;
      width: 100% !important;
      margin-left: auto !important;
      margin-right: auto !important;
    }
    html.igw-on .igw-grid {
      display: grid !important;
      grid-template-columns: repeat(var(--igw-cols), minmax(0, 1fr)) !important;
      gap: 4px !important;
    }
    html.igw-on .igw-grid > :not(.igw-row) { grid-column: 1 / -1 !important; }
    html.igw-on .igw-row  { display: contents !important; }
    html.igw-on .igw-cell {
      width: auto !important;
      max-width: none !important;
      min-width: 0 !important;
      flex: none !important;
      margin: 0 !important;
      grid-row: auto !important;
      grid-column: auto !important;
      height: auto !important;
    }
   }

    /* Einstellungs-Knopf und -Fenster (für Manager ohne Menü und für Touch-Geräte) */
    #igw-gear {
      position: fixed; left: 12px; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); z-index: 2147483000;
      width: 36px; height: 36px; border: 0; border-radius: 50%; padding: 0; cursor: pointer;
      background: rgba(0,0,0,.55); color: #fff; font: 18px/36px system-ui, sans-serif; opacity: .55;
      display: none;
    }
    #igw-gear.igw-show { display: block; }
    #igw-gear:hover { opacity: 1; }
    @media (max-width: ${MIN_WIDTH - 1}px) { #igw-gear { display: none !important; } }
    #igw-panel {
      position: fixed; left: 12px; bottom: calc(56px + env(safe-area-inset-bottom, 0px)); z-index: 2147483001;
      width: 270px; padding: 14px 16px; border-radius: 12px;
      background: #fff; color: #111; box-shadow: 0 6px 28px rgba(0,0,0,.3);
      font: 14px/1.4 system-ui, -apple-system, sans-serif;
    }
    #igw-panel h3 { margin: 0 0 10px; font-size: 15px; }
    #igw-panel label { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 8px 0; }
    #igw-panel input[type=number] { width: 80px; padding: 4px 6px; font: inherit; }
    #igw-panel input[type=checkbox] { width: 20px; height: 20px; }
    #igw-panel .igw-close { margin-top: 8px; width: 100%; padding: 8px; border: 0; border-radius: 8px; background: #efefef; font: inherit; cursor: pointer; }
    @media (prefers-color-scheme: dark) {
      #igw-panel { background: #262626; color: #f5f5f5; }
      #igw-panel .igw-close { background: #3a3a3a; color: #f5f5f5; }
    }
  `;

  function addStyle(css) {
    if (typeof GM_addStyle === 'function') { try { return GM_addStyle(css); } catch (_) { /* Ersatzweg */ } }
    const s = document.createElement('style');
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }

  function applySettings() {
    root.classList.toggle('igw-on', !!cfg.enabled);
    root.classList.toggle('igw-hide-sidebar', !!cfg.hideSidebar);
    // 0.8 = Breite/Höhe eines 4:5-Hochformatbildes -> Bilder passen in die Fensterhöhe
    root.style.setProperty('--igw-feed', `min(${cfg.feedWidth}px, calc((100vh - 170px) * 0.8), 100%)`);
    root.style.setProperty('--igw-page', `min(${cfg.pageWidth}px, 96vw)`);
    root.style.setProperty('--igw-cols', String(cfg.gridCols));
  }

  // ---------- Hilfsfunktionen ----------
  const px = v => (v && v.endsWith('px') ? parseFloat(v) : NaN);
  const isHome = () => location.pathname === '/' || location.pathname === '';
  const done = new WeakSet();

  // ---------- Home-Feed ----------
  function processFeed(main) {
    const articles = main.querySelectorAll('article');
    if (!articles.length) return;

    for (const article of articles) {
      if (done.has(article)) continue;
      done.add(article);

      // Feste Pixelbreiten im Beitrag (Medien-Container) fluid machen
      article.classList.add('igw-media');
      for (const el of article.querySelectorAll('[style*="width"]')) {
        const w = px(el.style.width), mw = px(el.style.maxWidth);
        if ((w >= 380 && w <= 650) || (mw >= 380 && mw <= 650)) el.classList.add('igw-media');
      }

      // Vorfahren bis <main>: Feed-Spalte verbreitern, Begrenzungen aufheben
      const aw = article.getBoundingClientRect().width || 470;
      let el = article.parentElement;
      while (el && el !== main) {
        if (!done.has(el)) {
          const cs = getComputedStyle(el);
          const w = el.getBoundingClientRect().width;
          if (Math.abs(w - aw) < 40 || (px(cs.maxWidth) && px(cs.maxWidth) < 700)) {
            el.classList.add('igw-feed-col');
          } else if (cs.maxWidth !== 'none') {
            el.classList.add('igw-unclamp');
          }
          done.add(el);
        }
        el = el.parentElement;
      }
    }

    // Rechte Spalte mit Vorschlägen finden: Geschwister der Feed-Spalte,
    // das einen Link auf /explore/people enthält, aber keine Beiträge.
    if (!main.querySelector('.igw-sidebar')) {
      let el = articles[0];
      while (el && el !== main) {
        const parent = el.parentElement;
        if (!parent) break;
        const side = [...parent.children].find(s =>
          s !== el && !s.querySelector('article') && s.querySelector('a[href*="/explore/people"]'));
        if (side) { side.classList.add('igw-sidebar'); break; }
        el = parent;
      }
    }
  }

  // ---------- Raster ----------
  // Zeile = nächster Vorfahre, dessen Kinder (>=2) jeweils genau einen Beitragslink enthalten
  function rowOf(link, main) {
    let el = link.parentElement;
    while (el && el !== main) {
      const kids = el.children;
      if (kids.length >= 2) {
        let ok = 0;
        for (const k of kids) if (k.querySelectorAll(POST_LINK).length === 1) ok++;
        if (ok >= 2 && ok >= kids.length - 1) return el;
      }
      el = el.parentElement;
    }
    return null;
  }

  function processGrids(main) {
    for (const link of main.querySelectorAll(POST_LINK)) {
      if (done.has(link)) continue;
      done.add(link);

      const row = rowOf(link, main);
      if (!row) continue;
      const grid = row.parentElement;
      if (!grid || grid === main) continue;

      // Nur echte Raster: mind. 1 Geschwister-Zeile mit ebenfalls mehreren Beiträgen
      // (bei nur einer Zeile auch ok, wenn sie >= 3 Zellen hat)
      const rows = [...grid.children].filter(r => r.querySelectorAll(POST_LINK).length >= 2);
      if (rows.length < 2 && row.children.length < 3) continue;

      grid.classList.add('igw-grid');
      for (const r of rows) {
        r.classList.add('igw-row');
        for (const c of r.children) c.classList.add('igw-cell');
      }

      // Seitenbreite: Begrenzungen zwischen Raster und <main> aufheben
      if (!done.has(grid)) {
        done.add(grid);
        let el = grid;
        while (el && el !== main) {
          const cs = getComputedStyle(el);
          if (cs.maxWidth !== 'none' || (px(cs.width) && px(cs.width) < 1000 && el !== grid)) {
            el.classList.add('igw-page');
          }
          el = el.parentElement;
        }
      }
    }
  }

  // ---------- Hauptschleife ----------
  let scheduled = false;
  function run() {
    scheduled = false;
    updateGear();
    if (!cfg.enabled || window.innerWidth < MIN_WIDTH) return; // Handy/iPad hochkant: nichts ändern
    const main = document.querySelector('main[role="main"], main');
    if (!main) return;
    if (isHome()) processFeed(main);
    else processGrids(main);
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(run, 150);
  }

  function start() {
    root = document.documentElement;
    addStyle(CSS);
    applySettings();
    new MutationObserver(schedule).observe(root, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    schedule();
  }
  if (document.documentElement) start();
  else {
    // sehr früher Start (document-start): warten, bis es die Seite gibt
    const wait = new MutationObserver(() => { if (document.documentElement) { wait.disconnect(); start(); } });
    wait.observe(document, { childList: true });
  }

  // ---------- Einstellungsfenster (ohne Manager-Menü / auf Touch-Geräten) ----------
  const NEEDS_GEAR = typeof GM_registerMenuCommand !== 'function' || window.matchMedia('(hover: none)').matches;
  let gear = null, panel = null;

  function updateGear() {
    if (!NEEDS_GEAR || !document.body) return;
    if (!gear) {
      gear = document.createElement('button');
      gear.type = 'button';
      gear.id = 'igw-gear';
      gear.title = 'Instagram Breit – Einstellungen';
      gear.textContent = '⚙';
      document.documentElement.appendChild(gear);
    }
    gear.classList.add('igw-show');
  }

  function openPanel() {
    if (panel) { panel.remove(); panel = null; return; }
    panel = document.createElement('div');
    panel.id = 'igw-panel';
    panel.innerHTML = `
      <h3>Instagram Breit</h3>
      <label>Aktiv <input type="checkbox" data-k="enabled"></label>
      <label>Vorschläge ausblenden <input type="checkbox" data-k="hideSidebar"></label>
      <label>Feed-Breite (px) <input type="number" data-k="feedWidth" min="470" max="1600" step="10"></label>
      <label>Spalten im Raster <input type="number" data-k="gridCols" min="2" max="10" step="1"></label>
      <label>Seitenbreite (px) <input type="number" data-k="pageWidth" min="935" max="3000" step="10"></label>
      <button type="button" class="igw-close" data-act="close">Schließen</button>`;
    for (const inp of panel.querySelectorAll('input')) {
      const k = inp.dataset.k;
      if (inp.type === 'checkbox') inp.checked = !!cfg[k];
      else inp.value = cfg[k];
      inp.addEventListener('change', () => {
        if (inp.type === 'checkbox') save(k, inp.checked);
        else {
          const n = Math.round(Number(inp.value));
          if (!Number.isFinite(n) || n < +inp.min || n > +inp.max) { inp.value = cfg[k]; return; }
          save(k, n);
        }
        applySettings();
        schedule();
      });
    }
    document.documentElement.appendChild(panel);
  }

  // Klicks auf Knopf und Fenster früh abfangen, damit Instagram nicht dazwischenfunkt.
  // (Nur Weitergabe stoppen – Häkchen setzen und Tippen in Felder funktionieren normal.)
  for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
    window.addEventListener(ev, e => {
      const t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('#igw-gear')) {
        e.stopImmediatePropagation();
        if (ev === 'click') { e.preventDefault(); openPanel(); }
      } else if (t.closest('#igw-panel')) {
        e.stopImmediatePropagation();
        if (ev === 'click' && t.closest('[data-act="close"]')) { e.preventDefault(); openPanel(); }
      } else if (panel && ev === 'pointerdown') {
        panel.remove(); panel = null; // Tippen daneben schließt
      }
    }, true);
  }

  // ---------- Bedienung ----------
  function toggle() {
    save('enabled', !cfg.enabled);
    applySettings();
    schedule();
  }

  // Alt+W: alles an/aus
  window.addEventListener('keydown', e => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyW') {
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName))) return;
      e.preventDefault();
      toggle();
    }
  }, true);

  function askNumber(key, label, min, max) {
    const v = prompt(`${label} (${min}–${max}):`, cfg[key]);
    if (v === null) return;
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < min || n > max) return alert('Ungültiger Wert.');
    save(key, n);
    applySettings();
  }

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('An/Aus (Alt+W)', toggle);
    GM_registerMenuCommand('Feed-Breite einstellen …', () => askNumber('feedWidth', 'Max. Feed-Breite in px', 470, 1600));
    GM_registerMenuCommand('Raster-Spalten einstellen …', () => askNumber('gridCols', 'Spalten im Raster', 2, 10));
    GM_registerMenuCommand('Seitenbreite einstellen …', () => askNumber('pageWidth', 'Max. Seitenbreite in px', 935, 3000));
    GM_registerMenuCommand('Vorschläge-Spalte ein-/ausblenden', () => {
      save('hideSidebar', !cfg.hideSidebar);
      applySettings();
    });
  }
})();
