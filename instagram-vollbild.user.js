// ==UserScript==
// @name         Instagram Vollbild-Feed
// @namespace    ig-vollbild
// @version      1.1.0
// @description  Zeigt die Beiträge der aktuellen Seite (Feed, Profil, Explore, Gespeichert) einzeln im Vollbild in größter Auflösung – TikTok-artig von Beitrag zu Beitrag scrollen oder wischen. Läuft am Computer, mit Firefox auf Android und mit Safari auf iPad/iPhone.
// @match        https://www.instagram.com/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM_download
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      cdninstagram.com
// @connect      fbcdn.net
// @homepageURL  https://github.com/Intertwined4/insta-user
// @supportURL   https://github.com/Intertwined4/insta-user/issues
// @updateURL    https://raw.githubusercontent.com/Intertwined4/insta-user/main/instagram-vollbild.meta.js
// @downloadURL  https://raw.githubusercontent.com/Intertwined4/insta-user/main/instagram-vollbild.user.js
// ==/UserScript==

/*
 * Öffnen:
 *  - Knopf "▶ Vollbild" oben rechts (Feed, Profil, Explore, Gespeichert, Hashtags)
 *  - Alt+V
 *  - Alt+Klick auf eine Kachel im Raster -> startet bei genau diesem Beitrag
 *  Gestartet wird beim Beitrag, der gerade auf der Seite sichtbar ist.
 *
 * Im Vollbild:
 *  Mausrad / ↑ ↓ / J K / Leertaste ... vorheriger / nächster Beitrag
 *  ← → / H L ........................ Bilder eines Karussells
 *  M Ton an/aus · D aktuelles Bild/Video herunterladen · O Beitrag auf Instagram öffnen
 *  Klick aufs Video: Pause/Weiter · Klick auf den Text: ganz anzeigen · Esc schließen
 *
 * Mobil (Touch):
 *  Hoch/runter wischen = nächster/vorheriger Beitrag, seitlich wischen = Karussell.
 *  Der Knopf "▶ Vollbild" sitzt auf dem Handy unten rechts über der Navigationsleiste.
 *  iPad/iPhone: ⬇ lädt das Bild und bietet dann "tippen zum Sichern" (Teilen-Menü -> Fotos/Dateien).
 *
 * Funktionsweise:
 * Das Script sammelt die Beitrags-Links der Seite und holt sich zu jedem Beitrag über
 * die interne Instagram-API (mit deiner Anmeldung) die größte Bild-/Videofassung.
 * Wenn du dem Ende nahe kommst, scrollt es die Seite im Hintergrund weiter, damit
 * Instagram neue Beiträge nachlädt.
 */

(function () {
  'use strict';

  const APP_ID = '936619743392459';
  const ALPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const RE_POST = /\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/;

  // Einstellungen: GM_getValue (Tampermonkey/Violentmonkey), sonst localStorage (Safari "Userscripts")
  const gmGet = (k, d) => {
    try { if (typeof GM_getValue === 'function') return GM_getValue(k, d); } catch (_) { /* weiter */ }
    try { const v = localStorage.getItem('igv:' + k); return v === null ? d : JSON.parse(v); } catch (_) { return d; }
  };
  const gmSet = (k, v) => {
    try { if (typeof GM_setValue === 'function') return GM_setValue(k, v); } catch (_) { /* weiter */ }
    try { localStorage.setItem('igv:' + k, JSON.stringify(v)); } catch (_) { /* egal */ }
  };

  const XHR = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
    : (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function') ? (d => GM.xmlHttpRequest(d)) : null;
  const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // ---------- Styles ----------
  const CSS = `
    #igv-open {
      position: fixed; top: 14px; right: 14px; z-index: 2147483000; display: none;
      padding: 8px 14px; border: 0; border-radius: 999px; cursor: pointer;
      background: rgba(0,0,0,.75); color: #fff; font: 600 13px/1 system-ui, -apple-system, sans-serif;
      box-shadow: 0 2px 8px rgba(0,0,0,.3);
    }
    #igv-open.igv-show { display: block; }
    #igv-open:hover { background: rgba(0,0,0,.9); }

    #igv {
      position: fixed; inset: 0; z-index: 2147483600; background: #000; color: #fff;
      font: 14px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
    }
    #igv button { font: inherit; }
    #igv .igv-scroll {
      position: absolute; inset: 0; overflow-y: auto; overflow-x: hidden;
      scroll-snap-type: y mandatory; overscroll-behavior: contain; scrollbar-width: none;
    }
    #igv .igv-scroll::-webkit-scrollbar, #igv .igv-track::-webkit-scrollbar { display: none; }
    #igv .igv-slide {
      position: relative; height: 100vh; height: 100dvh; overflow: hidden;
      scroll-snap-align: start; scroll-snap-stop: always;
    }
    #igv .igv-track {
      display: flex; height: 100%; overflow-x: auto; overflow-y: hidden;
      scroll-snap-type: x mandatory; scrollbar-width: none;
    }
    #igv .igv-cell {
      position: relative; flex: 0 0 100%; height: 100%; overflow: hidden;
      scroll-snap-align: center;
    }
    #igv .igv-bg {
      position: absolute; inset: -40px; width: calc(100% + 80px); height: calc(100% + 80px);
      object-fit: cover; filter: blur(40px) brightness(.45); pointer-events: none;
    }
    #igv .igv-media {
      position: absolute; inset: 0; width: 100%; height: 100%;
      object-fit: contain; display: block; background: transparent;
    }
    #igv .igv-msg {
      position: absolute; inset: 0; display: flex; flex-direction: column; gap: 12px;
      align-items: center; justify-content: center; color: rgba(255,255,255,.75); text-align: center;
    }
    #igv .igv-msg a, #igv .igv-msg button {
      color: #fff; background: rgba(255,255,255,.15); border: 0; border-radius: 8px;
      padding: 8px 14px; text-decoration: none; cursor: pointer;
    }

    #igv .igv-info {
      position: absolute; left: 0; right: 0; bottom: 0; padding: 80px 110px 26px 24px;
      background: linear-gradient(transparent, rgba(0,0,0,.75)); pointer-events: none;
    }
    #igv .igv-info > * { pointer-events: auto; max-width: 680px; }
    #igv .igv-user { font-weight: 700; font-size: 15px; color: #fff; text-decoration: none; }
    #igv .igv-user:hover { text-decoration: underline; }
    #igv .igv-date { opacity: .7; margin-left: 6px; font-size: 13px; }
    #igv .igv-cap {
      margin-top: 6px; white-space: pre-wrap; word-break: break-word; cursor: pointer;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    #igv .igv-cap.igv-full { display: block; max-height: 45vh; overflow-y: auto; }

    #igv .igv-actions {
      position: absolute; right: 22px; bottom: 110px; display: flex; flex-direction: column;
      align-items: center; gap: 14px;
    }
    #igv .igv-act {
      width: 50px; height: 50px; border-radius: 50%; border: 0; cursor: pointer;
      background: rgba(255,255,255,.16); color: #fff; font-size: 20px; text-decoration: none;
      display: flex; align-items: center; justify-content: center;
    }
    #igv .igv-act:hover { background: rgba(255,255,255,.3); }
    #igv .igv-stat { display: flex; flex-direction: column; align-items: center; font-size: 12px; font-weight: 600; }
    #igv .igv-stat span:first-child { font-size: 22px; line-height: 1.1; }

    #igv .igv-dots {
      position: absolute; left: 50%; top: 66px; transform: translateX(-50%);
      display: flex; gap: 5px; pointer-events: none;
    }
    #igv .igv-dot { width: 7px; height: 7px; border-radius: 50%; background: rgba(255,255,255,.4); }
    #igv .igv-dot.igv-on { background: #fff; }
    #igv .igv-arrow {
      position: absolute; top: 50%; transform: translateY(-50%); width: 42px; height: 42px;
      border: 0; border-radius: 50%; background: rgba(255,255,255,.22); color: #fff;
      font-size: 22px; line-height: 42px; cursor: pointer;
    }
    #igv .igv-arrow:hover { background: rgba(255,255,255,.38); }
    #igv .igv-arrow[disabled] { opacity: 0; pointer-events: none; }
    #igv .igv-arrow-l { left: 18px; }
    #igv .igv-arrow-r { right: 90px; }

    #igv .igv-top {
      position: absolute; top: 0; left: 0; right: 0; z-index: 5; padding: 14px 16px;
      display: flex; justify-content: space-between; align-items: center; pointer-events: none;
    }
    #igv .igv-top > * { pointer-events: auto; }
    #igv .igv-btn {
      width: 42px; height: 42px; border: 0; border-radius: 50%; cursor: pointer;
      background: rgba(255,255,255,.16); color: #fff; font-size: 18px;
    }
    #igv .igv-btn:hover { background: rgba(255,255,255,.3); }
    #igv .igv-counter {
      font-size: 13px; font-weight: 600; padding: 6px 12px; border-radius: 999px;
      background: rgba(0,0,0,.45);
    }
    #igv .igv-nav {
      position: absolute; right: 22px; top: 50%; transform: translateY(-50%); z-index: 5;
      display: flex; flex-direction: column; gap: 10px;
    }
    #igv-toast {
      position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
      z-index: 2147483647; max-width: 90vw; padding: 10px 16px; border-radius: 8px;
      background: rgba(30,30,30,.95); color: #fff; font: 14px/1.4 system-ui, sans-serif;
      pointer-events: none; opacity: 0; transition: opacity .2s;
    }
    #igv-toast.igv-show { opacity: 1; }

    .igv-host { position: relative !important; }
    .igv-tilebtn {
      position: absolute; top: 8px; left: 8px; z-index: 50; display: none;
      width: 32px; height: 32px; border-radius: 50%; background: rgba(0,0,0,.6); color: #fff;
      font: 14px/32px system-ui, sans-serif; text-align: center; box-shadow: 0 1px 4px rgba(0,0,0,.4);
    }
    @media (hover: none) { .igv-tilebtn { display: block; } }

    #igv-share {
      position: fixed; left: 50%; transform: translateX(-50%); z-index: 2147483647;
      bottom: calc(96px + env(safe-area-inset-bottom, 0px));
      padding: 14px 22px; border: 0; border-radius: 999px; cursor: pointer;
      background: #0095f6; color: #fff; font: 600 16px/1.2 system-ui, -apple-system, sans-serif;
      box-shadow: 0 4px 18px rgba(0,0,0,.45);
    }

    /* Notch/Home-Balken (iPhone, iPad ohne Home-Taste) */
    #igv .igv-top { padding-top: calc(14px + env(safe-area-inset-top, 0px)); }
    #igv .igv-info { padding-bottom: calc(26px + env(safe-area-inset-bottom, 0px)); }
    #igv .igv-actions { bottom: calc(110px + env(safe-area-inset-bottom, 0px)); }

    /* Touch: gewischt wird von selbst, Pfeile nur störend; Text unten etwas größer */
    @media (hover: none) {
      #igv .igv-nav, #igv .igv-arrow { display: none; }
      #igv .igv-cap { font-size: 15px; }
      #igv .igv-dots { top: calc(66px + env(safe-area-inset-top, 0px)); }
    }

    /* Handy */
    @media (max-width: 767px) {
      #igv-open {
        top: auto; right: 12px; bottom: calc(72px + env(safe-area-inset-bottom, 0px));
        padding: 10px 14px; font-size: 14px;
      }
      #igv .igv-info { padding-left: 16px; padding-right: 76px; }
      #igv .igv-actions { right: 12px; gap: 12px; }
      #igv .igv-act { width: 46px; height: 46px; }
      #igv-toast { bottom: calc(76px + env(safe-area-inset-bottom, 0px)); }
    }
  `;
  if (typeof GM_addStyle === 'function') GM_addStyle(CSS);
  else { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); }

  // ---------- Hilfsfunktionen ----------
  const div = (cls, html) => { const d = document.createElement('div'); if (cls) d.className = cls; if (html) d.innerHTML = html; return d; };
  const sanitize = s => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 80);
  const largest = arr => arr.reduce((a, b) => ((b.width || 0) * (b.height || 0) > (a.width || 0) * (a.height || 0) ? b : a));
  const fmt = n => (typeof n === 'number' ? n.toLocaleString('de-DE') : '');
  const isTyping = t => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  const getCookie = n => (document.cookie.match('(?:^|; )' + n + '=([^;]*)') || [])[1] || '';

  let toastTimer;
  function toast(msg) {
    let t = document.getElementById('igv-toast');
    if (!t) { t = div(); t.id = 'igv-toast'; document.documentElement.appendChild(t); }
    t.textContent = msg;
    t.classList.add('igv-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('igv-show'), 3000);
  }

  function codeToId(code) {
    if (code.length > 28) code = code.slice(0, code.length - 28);
    let id = 0n;
    for (const ch of code) {
      const i = ALPH.indexOf(ch);
      if (i < 0) break;
      id = id * 64n + BigInt(i);
    }
    return id.toString();
  }

  // ---------- API ----------
  const infoCache = new Map();
  function getInfo(code) {
    if (infoCache.has(code)) return infoCache.get(code);
    const url = `https://www.instagram.com/api/v1/media/${codeToId(code)}/info/`;
    const headers = { 'X-IG-App-ID': APP_ID, 'X-CSRFToken': getCookie('csrftoken'), 'X-Requested-With': 'XMLHttpRequest' };
    const p = fetch(url, { credentials: 'include', headers })
      .catch(() => new Promise((resolve, reject) => {
        // manche Browser blockieren fetch aus Erweiterungen -> über den Userscript-Manager
        if (!XHR) return reject(new Error('Netzwerkfehler'));
        XHR({
          method: 'GET', url, headers, responseType: 'text', timeout: 30000,
          onload: r => resolve({ ok: r.status === 200, status: r.status, json: async () => JSON.parse(r.responseText || r.response) }),
          onerror: () => reject(new Error('Netzwerkfehler')),
          ontimeout: () => reject(new Error('Zeitüberschreitung')),
        });
      })).then(r => {
      if (r.status === 429) throw new Error('Instagram bremst gerade (zu viele Anfragen) – kurz warten.');
      if (!r.ok) throw new Error('Fehler ' + r.status);
      return r.json();
    }).then(j => {
      const m = j.items && j.items[0];
      if (!m) throw new Error('Beitrag nicht gefunden');
      return m;
    });
    infoCache.set(code, p);
    p.catch(() => infoCache.delete(code)); // bei Fehler später neu versuchen
    return p;
  }

  function toEntry(it) {
    const cands = (it.image_versions2 && it.image_versions2.candidates) || [];
    const img = cands.length ? largest(cands).url : '';
    if (it.video_versions && it.video_versions.length) {
      return { type: 'video', url: largest(it.video_versions).url, poster: img };
    }
    return { type: 'image', url: img, poster: img };
  }

  // ---------- Beiträge auf der Seite finden ----------
  function codeOfArticle(art) {
    const t = art.querySelector('a[href] time');
    const a = (t && t.closest('a')) || [...art.querySelectorAll('a[href]')].find(x => RE_POST.test(x.getAttribute('href')));
    const m = a && a.getAttribute('href').match(RE_POST);
    return m ? m[1] : null;
  }

  // [{ code, el }] in Seitenreihenfolge
  function scanPage() {
    const out = [], seen = new Set();
    for (const el of document.querySelectorAll('main article, main a[href]')) {
      let code = null;
      if (el.tagName === 'ARTICLE') code = codeOfArticle(el);
      else {
        if (el.closest('article') || !el.querySelector('img')) continue;
        const m = el.getAttribute('href').match(RE_POST);
        code = m && m[1];
      }
      if (code && !seen.has(code)) { seen.add(code); out.push({ code, el }); }
    }
    return out;
  }

  // ---------- Zustand ----------
  const S = {
    open: false, root: null, scroller: null, counter: null, muteBtn: null,
    codes: [], set: new Set(), slides: [], idx: 0,
    muted: gmGet('muted', false), lastMore: 0,
  };

  // ---------- Viewer ----------
  function openViewer(startCode) {
    if (S.open) return;
    const found = scanPage();
    const pathCode = (location.pathname.match(RE_POST) || [])[1];
    if (!startCode) startCode = pathCode;
    if (!startCode) {
      const vis = found.find(f => f.el.getBoundingClientRect().bottom > innerHeight * 0.35);
      startCode = vis ? vis.code : (found[0] && found[0].code);
    }
    if (!startCode) return toast('Auf dieser Seite wurden keine Beiträge gefunden.');

    S.codes = found.map(f => f.code);
    if (!S.codes.includes(startCode)) S.codes.unshift(startCode);
    S.set = new Set(S.codes);
    S.slides = [];
    S.open = true;

    for (const v of document.querySelectorAll('video')) { try { v.pause(); } catch (_) { /* egal */ } }

    const root = div();
    root.id = 'igv';
    root.innerHTML = `
      <div class="igv-scroll"></div>
      <div class="igv-top">
        <button class="igv-btn" data-act="close" title="Schließen (Esc)">✕</button>
        <span class="igv-counter"></span>
        <button class="igv-btn igv-mute" data-act="mute"></button>
      </div>
      <div class="igv-nav">
        <button class="igv-btn" data-act="prev" title="Vorheriger Beitrag (↑)">▲</button>
        <button class="igv-btn" data-act="next" title="Nächster Beitrag (↓)">▼</button>
      </div>`;
    S.root = root;
    S.scroller = root.querySelector('.igv-scroll');
    S.counter = root.querySelector('.igv-counter');
    S.muteBtn = root.querySelector('.igv-mute');
    updateMuteBtn();
    S.codes.forEach(addSlide);
    document.documentElement.appendChild(root);
    updateOpenBtn();

    let st;
    S.scroller.addEventListener('scroll', () => {
      clearTimeout(st);
      st = setTimeout(() => {
        const i = Math.round(S.scroller.scrollTop / S.scroller.clientHeight);
        if (i !== S.idx) setIndex(i);
        updatePlayback();
      }, 120);
    }, { passive: true });

    const start = S.codes.indexOf(startCode);
    S.scroller.scrollTop = start * S.scroller.clientHeight;
    S.idx = -1;
    setIndex(start);
  }

  function closeViewer() {
    if (!S.open) return;
    const code = S.codes[S.idx];
    for (const v of S.root.querySelectorAll('video')) v.pause();
    S.root.remove();
    S.root = null;
    S.slides = [];
    S.open = false;
    updateOpenBtn();
    // auf der Seite zum zuletzt angesehenen Beitrag springen, falls vorhanden
    const a = code && document.querySelector(`main a[href*="/p/${code}/"], main a[href*="/reel/${code}/"]`);
    const target = a && (a.closest('article') || a);
    if (target) target.scrollIntoView({ block: 'center' });
  }

  function addSlide(code) {
    const s = document.createElement('section');
    s.className = 'igv-slide';
    s.dataset.code = code;
    s.appendChild(div('igv-msg', 'Lädt …'));
    S.slides.push(s);
    S.scroller.appendChild(s);
  }

  function mergeFromPage() {
    let added = 0;
    for (const { code } of scanPage()) {
      if (S.set.has(code)) continue;
      S.set.add(code);
      S.codes.push(code);
      addSlide(code);
      added++;
    }
    if (added) { updateCounter(); setIndex(S.idx, true); }
  }

  function updateCounter() {
    if (S.counter) S.counter.textContent = `${S.idx + 1} / ${S.codes.length}`;
  }

  function setIndex(i, force) {
    i = Math.max(0, Math.min(S.slides.length - 1, i));
    if (i === S.idx && !force) return;
    S.idx = i;
    updateCounter();
    // in der Nähe laden, weit entfernte wieder freigeben
    S.slides.forEach((s, k) => {
      if (k >= i - 1 && k <= i + 3) loadSlide(k);
      else if (k < i - 3 || k > i + 5) unloadSlide(k);
    });
    // Ende in Sicht -> Seite im Hintergrund weiterscrollen, damit Instagram nachlädt
    if (i >= S.codes.length - 4 && Date.now() - S.lastMore > 1500) {
      S.lastMore = Date.now();
      window.scrollTo(0, document.documentElement.scrollHeight);
    }
    setTimeout(updatePlayback, 60);
  }

  function go(i, instant) {
    if (!S.open) return;
    i = Math.max(0, Math.min(S.slides.length - 1, i));
    S.scroller.scrollTo({ top: i * S.scroller.clientHeight, behavior: instant ? 'auto' : 'smooth' });
    setIndex(i);
  }

  function loadSlide(k) {
    const s = S.slides[k];
    if (!s || s.dataset.state === 'loading' || s.dataset.state === 'ready') return;
    s.dataset.state = 'loading';
    getInfo(s.dataset.code).then(m => {
      if (!S.open || s.dataset.state !== 'loading') return;
      render(s, m);
      s.dataset.state = 'ready';
      if (S.slides[S.idx] === s) updatePlayback();
    }).catch(e => {
      if (!S.open || s.dataset.state !== 'loading') return;
      s.dataset.state = 'error';
      s.innerHTML = '';
      const msg = div('igv-msg');
      msg.append(Object.assign(document.createElement('div'), { textContent: e.message || 'Konnte nicht geladen werden.' }));
      const row = div();
      row.style.cssText = 'display:flex;gap:8px';
      row.innerHTML = `<button data-act="retry">Erneut versuchen</button><a href="/p/${s.dataset.code}/" target="_blank" rel="noopener">Auf Instagram öffnen</a>`;
      msg.append(row);
      s.append(msg);
    });
  }

  function unloadSlide(k) {
    const s = S.slides[k];
    if (!s || !s.dataset.state) return;
    for (const v of s.querySelectorAll('video')) { v.pause(); v.removeAttribute('src'); v.load(); }
    s.innerHTML = '';
    s.appendChild(div('igv-msg', 'Lädt …'));
    delete s.dataset.state;
    s._items = null;
  }

  function render(s, m) {
    const items = (m.carousel_media && m.carousel_media.length ? m.carousel_media : [m]).map(toEntry).filter(e => e.url);
    s.innerHTML = '';
    s._items = items;
    s._active = 0;
    s._meta = {
      user: (m.user && m.user.username) || '',
      date: m.taken_at ? new Date(m.taken_at * 1000) : null,
      code: m.code || s.dataset.code,
    };

    const track = div('igv-track');
    items.forEach(e => {
      const cell = div('igv-cell');
      if (e.poster) {
        const bg = new Image();
        bg.className = 'igv-bg'; bg.alt = ''; bg.src = e.poster; bg.decoding = 'async';
        cell.appendChild(bg);
      }
      if (e.type === 'video') {
        const v = document.createElement('video');
        v.className = 'igv-media';
        v.dataset.src = e.url;
        v.dataset.act = 'toggle';
        if (e.poster) v.poster = e.poster;
        v.loop = true; v.playsInline = true; v.preload = 'none';
        cell.appendChild(v);
      } else {
        const img = new Image();
        img.className = 'igv-media'; img.alt = ''; img.src = e.url; img.decoding = 'async';
        cell.appendChild(img);
      }
      track.appendChild(cell);
    });
    let tt;
    track.addEventListener('scroll', () => {
      clearTimeout(tt);
      tt = setTimeout(() => {
        const k = Math.round(track.scrollLeft / track.clientWidth);
        if (k !== s._active) { s._active = k; updateItemUi(s); updatePlayback(); }
      }, 80);
    }, { passive: true });
    s.appendChild(track);

    if (items.length > 1) {
      const dots = div('igv-dots');
      items.forEach(() => dots.appendChild(div('igv-dot')));
      s.appendChild(dots);
      s.insertAdjacentHTML('beforeend',
        '<button class="igv-arrow igv-arrow-l" data-act="item-prev" title="Vorheriges Bild (←)">‹</button>' +
        '<button class="igv-arrow igv-arrow-r" data-act="item-next" title="Nächstes Bild (→)">›</button>');
    }

    // Text unten links
    const info = div('igv-info');
    const head = div();
    if (s._meta.user) {
      const a = document.createElement('a');
      a.className = 'igv-user'; a.href = `/${s._meta.user}/`; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = '@' + s._meta.user;
      head.appendChild(a);
    }
    if (s._meta.date) {
      const d = document.createElement('span');
      d.className = 'igv-date';
      d.textContent = s._meta.date.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
      head.appendChild(d);
    }
    info.appendChild(head);
    const capText = m.caption && m.caption.text;
    if (capText) {
      const cap = div('igv-cap');
      cap.dataset.act = 'caption';
      cap.textContent = capText;
      info.appendChild(cap);
    }
    s.appendChild(info);

    // Spalte rechts
    const actions = div('igv-actions');
    if (typeof m.like_count === 'number') actions.appendChild(div('igv-stat', `<span>♥</span><span>${fmt(m.like_count)}</span>`));
    if (typeof m.comment_count === 'number') actions.appendChild(div('igv-stat', `<span>💬</span><span>${fmt(m.comment_count)}</span>`));
    actions.insertAdjacentHTML('beforeend',
      '<button class="igv-act" data-act="download" title="Herunterladen (D)">⬇</button>' +
      `<a class="igv-act" href="/p/${s._meta.code}/" target="_blank" rel="noopener" title="Auf Instagram öffnen (O)">↗</a>`);
    s.appendChild(actions);

    updateItemUi(s);
  }

  function updateItemUi(s) {
    const n = s._items ? s._items.length : 0;
    s.querySelectorAll('.igv-dot').forEach((d, k) => d.classList.toggle('igv-on', k === s._active));
    const l = s.querySelector('.igv-arrow-l'), r = s.querySelector('.igv-arrow-r');
    if (l) l.disabled = s._active <= 0;
    if (r) r.disabled = s._active >= n - 1;
  }

  function stepItem(dir) {
    const s = S.slides[S.idx];
    if (!s || !s._items || s._items.length < 2) return;
    const k = Math.max(0, Math.min(s._items.length - 1, s._active + dir));
    if (k === s._active) return;
    const track = s.querySelector('.igv-track');
    track.scrollTo({ left: k * track.clientWidth, behavior: 'smooth' });
    s._active = k;
    updateItemUi(s);
    updatePlayback();
  }

  // nur das sichtbare Video spielt
  function updatePlayback() {
    if (!S.open) return;
    const s = S.slides[S.idx];
    const cell = s && s._items && s.querySelectorAll('.igv-cell')[s._active];
    const active = cell && cell.querySelector('video.igv-media');
    for (const v of S.root.querySelectorAll('video')) if (v !== active && !v.paused) v.pause();
    if (!active) return;
    if (!active.getAttribute('src')) active.src = active.dataset.src;
    active.muted = S.muted;
    if (active.paused && !active._userPaused) {
      active.play().catch(() => {
        if (!active.muted) {
          // Browser blockiert Ton ohne vorherige Interaktion
          active.muted = true; S.muted = true; updateMuteBtn();
          active.play().catch(() => {});
          toast('Ton ist aus – mit M einschalten');
        }
      });
    }
  }

  function updateMuteBtn() {
    if (!S.muteBtn) return;
    S.muteBtn.textContent = S.muted ? '🔇' : '🔊';
    S.muteBtn.title = S.muted ? 'Ton einschalten (M)' : 'Ton ausschalten (M)';
  }

  function toggleMute() {
    S.muted = !S.muted;
    gmSet('muted', S.muted);
    updateMuteBtn();
    if (S.root) for (const v of S.root.querySelectorAll('video')) v.muted = S.muted;
    updatePlayback();
  }

  // ---------- Download (Computer, Firefox Android, Safari iPad/iPhone) ----------
  const mimeOf = name => (/\.mp4$/i.test(name) ? 'video/mp4' : /\.webp$/i.test(name) ? 'image/webp' : /\.png$/i.test(name) ? 'image/png' : 'image/jpeg');

  function fetchBlob(url, name) {
    return new Promise(resolve => {
      if (!XHR) return resolve(null);
      try {
        XHR({
          method: 'GET', url, responseType: 'blob', timeout: 120000,
          onload: r => {
            const res = r && r.response;
            if (!r || r.status !== 200 || !res) return resolve(null);
            if (typeof res.size === 'number') return resolve(res.size ? res : null);
            try { resolve(new Blob([res], { type: mimeOf(name) })); } catch (_) { resolve(null); }
          },
          onerror: () => resolve(null),
          ontimeout: () => resolve(null),
        });
      } catch (_) { resolve(null); }
    });
  }

  function saveBlob(blob, name) {
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href; a.download = name; a.style.display = 'none';
    document.documentElement.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  }

  // iPad/iPhone: Teilen-Menü ("Bild sichern" -> Fotos, "In Dateien sichern").
  // Teilen braucht eine frische Berührung, deshalb ein eigener Knopf nach dem Laden.
  function offerShare(blob, name) {
    if (!IS_IOS || !navigator.share || !navigator.canShare) return false;
    let file;
    try {
      file = new File([blob], name, { type: mimeOf(name) });
      if (!navigator.canShare({ files: [file] })) return false;
    } catch (_) { return false; }
    const old = document.getElementById('igv-share');
    if (old) old.remove();
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.id = 'igv-share';
    pill.textContent = '⬇ Fertig – tippen zum Sichern';
    pill._file = file;
    document.documentElement.appendChild(pill);
    setTimeout(() => pill.remove(), 60000);
    return true;
  }
  for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
    window.addEventListener(ev, e => {
      const pill = e.target && e.target.closest && e.target.closest('#igv-share');
      if (!pill) return;
      e.stopImmediatePropagation();
      if (ev !== 'click') return;
      e.preventDefault();
      const file = pill._file;
      pill.remove();
      navigator.share({ files: [file] }).catch(err => {
        if (err && err.name !== 'AbortError') toast('Teilen fehlgeschlagen: ' + err.message);
      });
    }, true);
  }

  // true = gespeichert bzw. Teilen angeboten
  async function download(url, name) {
    const blob = await fetchBlob(url, name);
    if (blob) {
      if (offerShare(blob, name)) return 'share';
      saveBlob(blob, name);
      return 'saved';
    }
    if (typeof GM_download === 'function') {
      const ok = await new Promise(res => GM_download({ url, name, saveAs: false,
        onload: () => res(true), onerror: () => res(false), ontimeout: () => res(false) }));
      if (ok) return 'saved';
    }
    window.open(url, '_blank');
    return 'tab';
  }

  async function downloadCurrent() {
    const s = S.slides[S.idx];
    if (!s || !s._items) return toast('Beitrag lädt noch …');
    const e = s._items[s._active];
    const meta = s._meta;
    let ext = e.type === 'video' ? 'mp4' : 'jpg';
    try { const m = new URL(e.url).pathname.match(/\.(jpe?g|png|webp|heic|mp4|mov|webm)$/i); if (m) ext = m[1].toLowerCase().replace('jpeg', 'jpg'); } catch (_) { /* egal */ }
    const parts = [sanitize(meta.user), meta.date ? meta.date.toISOString().slice(0, 10) : '', sanitize(meta.code)].filter(Boolean);
    if (s._items.length > 1) parts.push(String(s._active + 1));
    toast('Lädt herunter …');
    const r = await download(e.url, parts.join('_') + '.' + ext);
    if (r === 'saved') toast('✓ Heruntergeladen');
    else if (r === 'tab') toast('Download blockiert – in neuem Tab geöffnet.');
    else toast('Bereit – unten auf „tippen zum Sichern“ tippen');
  }

  // ---------- Aktionen ----------
  function act(name, el) {
    const s = S.slides[S.idx];
    switch (name) {
      case 'close': closeViewer(); break;
      case 'mute': toggleMute(); break;
      case 'prev': go(S.idx - 1); break;
      case 'next': go(S.idx + 1); break;
      case 'item-prev': stepItem(-1); break;
      case 'item-next': stepItem(1); break;
      case 'download': downloadCurrent(); break;
      case 'caption': el.classList.toggle('igv-full'); break;
      case 'toggle':
        if (el.paused) { el._userPaused = false; el.play().catch(() => {}); }
        else { el._userPaused = true; el.pause(); }
        break;
      case 'retry': {
        const slide = el.closest('.igv-slide');
        const k = S.slides.indexOf(slide);
        if (k >= 0) { delete slide.dataset.state; loadSlide(k); }
        break;
      }
      default: if (s) { /* nichts */ }
    }
  }

  // Alle Maus-/Touch-Ereignisse im Viewer ganz früh abfangen, damit Instagram nicht
  // dazwischenfunkt; unsere Knöpfe werden hier zentral ausgewertet.
  for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'touchstart', 'touchend']) {
    window.addEventListener(ev, e => {
      const t = e.target;
      if (!(t instanceof Element)) return;

      // Öffnen-Knopf
      if (t.closest('#igv-open')) {
        e.stopImmediatePropagation();
        if (ev === 'click') { e.preventDefault(); openViewer(); }
        return;
      }
      // ▶ auf einer Kachel (Touch-Geräte)
      const tb = t.closest('.igv-tilebtn');
      if (tb && !S.open) {
        e.stopImmediatePropagation();
        if (ev === 'click') {
          e.preventDefault();
          const a = tb.closest('a[href]');
          const m = a && a.getAttribute('href').match(RE_POST);
          if (m) openViewer(m[1]);
        }
        return;
      }
      // Alt+Klick auf eine Kachel
      if (!S.open && ev === 'click' && e.altKey && e.button === 0) {
        const a = t.closest('main a[href]');
        const m = a && a.getAttribute('href').match(RE_POST);
        if (m) { e.preventDefault(); e.stopImmediatePropagation(); openViewer(m[1]); }
        return;
      }
      if (!S.open || !S.root.contains(t)) return;
      e.stopImmediatePropagation();
      if (ev === 'click' && e.button === 0) {
        const el = t.closest('[data-act]');
        if (el && S.root.contains(el)) {
          if (el.tagName !== 'A') e.preventDefault();
          act(el.dataset.act, el);
        }
      }
    }, true);
  }

  // Mausrad: eine Geste = ein Beitrag weiter
  const wheel = { acc: 0, last: 0, locked: false };
  window.addEventListener('wheel', e => {
    if (!S.open) return;
    e.stopImmediatePropagation();
    const cap = e.target.closest && e.target.closest('.igv-cap.igv-full');
    if (cap && cap.scrollHeight > cap.clientHeight) return; // langen Text normal scrollen
    e.preventDefault();
    const now = performance.now();
    const quiet = now - wheel.last > 220;
    wheel.last = now;
    if (wheel.locked && !quiet) return;
    if (wheel.locked) { wheel.locked = false; wheel.acc = 0; }
    const horiz = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    wheel.acc += horiz ? e.deltaX : e.deltaY;
    if (Math.abs(wheel.acc) < 25) return;
    const dir = Math.sign(wheel.acc);
    wheel.acc = 0;
    wheel.locked = true;
    if (horiz) stepItem(dir); else go(S.idx + dir);
  }, { capture: true, passive: false });

  // Tastatur
  window.addEventListener('keydown', e => {
    if (!S.open) {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyV' && !isTyping(e.target)) {
        e.preventDefault();
        openViewer();
      }
      return;
    }
    e.stopImmediatePropagation();
    let handled = true;
    switch (e.key) {
      case 'ArrowDown': case 'PageDown': case 'j': case 'J': go(S.idx + 1); break;
      case 'ArrowUp': case 'PageUp': case 'k': case 'K': go(S.idx - 1); break;
      case ' ': go(S.idx + (e.shiftKey ? -1 : 1)); break;
      case 'ArrowRight': case 'l': case 'L': stepItem(1); break;
      case 'ArrowLeft': case 'h': case 'H': stepItem(-1); break;
      case 'Home': go(0); break;
      case 'End': go(S.slides.length - 1); break;
      case 'Escape': closeViewer(); break;
      case 'm': case 'M': toggleMute(); break;
      case 'd': case 'D': if (!e.altKey) downloadCurrent(); break;
      case 'o': case 'O': window.open(`/p/${S.codes[S.idx]}/`, '_blank'); break;
      default: handled = false;
    }
    if (handled) e.preventDefault();
  }, true);
  window.addEventListener('keyup', e => { if (S.open) e.stopImmediatePropagation(); }, true);
  window.addEventListener('resize', () => { if (S.open) go(S.idx, true); });

  // ---------- Öffnen-Knopf & Beobachtung der Seite ----------
  let openBtn;
  function updateOpenBtn() {
    if (!openBtn) {
      openBtn = document.createElement('button');
      openBtn.id = 'igv-open';
      openBtn.type = 'button';
      openBtn.textContent = '▶ Vollbild';
      openBtn.title = 'Beiträge im Vollbild ansehen (Alt+V, Alt+Klick auf eine Kachel)';
      document.documentElement.appendChild(openBtn);
    }
    const show = !S.open && !/^\/stories\//.test(location.pathname) &&
      (RE_POST.test(location.pathname) || !!document.querySelector('main article, main a[href*="/p/"] img, main a[href*="/reel/"] img'));
    openBtn.classList.toggle('igv-show', show);
    if (!S.open && TOUCH.matches) addTileButtons();
  }

  // Touch-Geräte: kleiner ▶ auf jeder Kachel startet den Vollbild-Modus bei genau diesem Beitrag
  // (ersetzt Alt+Klick). Der Beitrag wird erst beim Antippen aus dem Link gelesen.
  const TOUCH = window.matchMedia('(hover: none)');
  function addTileButtons() {
    for (const a of document.querySelectorAll('main a[href]')) {
      if (a.querySelector(':scope > .igv-tilebtn')) continue;
      if (!RE_POST.test(a.getAttribute('href')) || a.closest('article') || !a.querySelector('img')) continue;
      if (a.getBoundingClientRect().width < 100) continue;
      const b = document.createElement('span');
      b.className = 'igv-tilebtn';
      b.setAttribute('role', 'button');
      b.setAttribute('aria-label', 'Im Vollbild ansehen');
      b.textContent = '▶';
      a.classList.add('igv-host');
      a.appendChild(b);
    }
  }

  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      if (S.open) mergeFromPage();
      else updateOpenBtn();
    }, 400);
  }).observe(document.body, { childList: true, subtree: true });
  updateOpenBtn();

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('Vollbild-Feed öffnen (Alt+V)', () => openViewer());
  }
})();
