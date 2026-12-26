// ==UserScript==
// @name         Instagram Original-Download
// @namespace    ig-download
// @version      1.3.0
// @description  Download-Knopf neben "Speichern" in geöffneten Beiträgen: aktuelles Bild oder alle Bilder eines Karussells in der größten verfügbaren Auflösung. Dazu Download für Kacheln im Profil-/Explore-Raster und für Stories. Läuft am Computer, mit Firefox auf Android und mit Safari auf iPad/iPhone.
// @match        https://www.instagram.com/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM_download
// @grant        GM_addStyle
// @connect      cdninstagram.com
// @connect      fbcdn.net
// @connect      instagram.com
// @homepageURL  https://github.com/Intertwined4/insta-user
// @supportURL   https://github.com/Intertwined4/insta-user/issues
// @updateURL    https://raw.githubusercontent.com/Intertwined4/insta-user/main/instagram-original-download.meta.js
// @downloadURL  https://raw.githubusercontent.com/Intertwined4/insta-user/main/instagram-original-download.user.js
// ==/UserScript==

/*
 * Bedienung:
 *  - Jeder Beitrag (Feed, Popup, Beitragsseite): ⬇-Knopf links neben "Speichern" (Lesezeichen).
 *      Einzelbild/-video  -> lädt sofort.
 *      Karussell          -> Menü: "Dieses Bild", "Alle", oder einzeln per Nummer.
 *  - Alt+D        lädt das gerade sichtbare Bild des geöffneten Beitrags
 *  - Alt+Shift+D  lädt alle Bilder des geöffneten Beitrags
 *  - Profil-/Explore-Raster: ⬇ beim Überfahren einer Kachel (lädt den ganzen Beitrag)
 *  - Stories/Highlights und Seiten ohne erkennbaren "Speichern"-Knopf: runder ⬇ unten rechts
 *
 * Mobil:
 *  - Auf Touch-Geräten sind die ⬇ auf den Kacheln immer sichtbar (kein Überfahren mit der Maus).
 *  - iPad/iPhone: Nach dem Laden erscheint unten ein Knopf "tippen zum Sichern". Er öffnet das
 *    Teilen-Menü mit "Bild sichern" / "Video sichern" (Fotos) oder "In Dateien sichern".
 *  - Läuft mit Tampermonkey, Violentmonkey und der Safari-App "Userscripts".
 *
 * Das Script fragt mit deiner bestehenden Anmeldung die interne Instagram-API nach den
 * Medien und lädt jeweils die größte angebotene Version (Videos als echte .mp4).
 * Dateinamen: benutzername_JJJJ-MM-TT_kürzel_N.jpg / .mp4
 */

(function () {
  'use strict';

  const APP_ID = '936619743392459'; // öffentliche Web-App-ID von instagram.com

  // Plattform: Tampermonkey/Violentmonkey kennen GM_xmlhttpRequest, die Safari-App
  // "Userscripts" teils nur GM.xmlHttpRequest.
  const XHR = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
    : (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function') ? (d => GM.xmlHttpRequest(d)) : null;
  const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const ALPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const RE_POST = /\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/;
  const RE_STORY = /\/stories\/([^/]+)\/(\d+)/;
  const RE_HIGHLIGHT = /\/stories\/highlights\/(\d+)/;

  // aria-labels der Aktionsleiste (mehrere Sprachen)
  const LIKE_RE = /^(like|unlike|gefällt mir|gefällt mir nicht mehr|j[’']aime|je n[’']aime plus|me gusta|ya no me gusta|mi piace|non mi piace più|vind ik leuk|vind ik niet meer leuk|curtir|descurtir|lubię to!?|beğen)$/i;
  const SAVE_RE = /^(save|remove|speichern|entfernen|enregistrer|supprimer|guardar|eliminar|salva|rimuovi|opslaan|verwijderen|salvar|remover|zapisz|usuń|kaydet|kaldır)$/i;

  const DL_ICON = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/></svg>';

  // ---------- Styles ----------
  const CSS = `
    .igd-host { position: relative !important; }
    .igd-wrap { display: flex !important; align-items: center !important; }
    .igd-btn {
      position: absolute; top: 8px; right: 8px; z-index: 50;
      width: 34px; height: 34px; padding: 0; border: 0; border-radius: 50%;
      background: rgba(0,0,0,.6); color: #fff; cursor: pointer;
      font: 600 17px/34px system-ui, sans-serif; text-align: center;
      box-shadow: 0 1px 4px rgba(0,0,0,.4);
    }
    .igd-btn:hover { background: rgba(0,0,0,.85); }
    .igd-tile .igd-btn { opacity: 0; transition: opacity .15s; }
    .igd-tile:hover .igd-btn, .igd-tile .igd-btn[data-busy] { opacity: 1; }
    #igd-float {
      position: fixed; top: auto; right: 20px; bottom: 20px;
      width: 50px; height: 50px; font-size: 22px; line-height: 50px;
      z-index: 2147483646; display: none;
    }
    #igd-float.igd-show { display: block; }

    .igd-inline {
      display: inline-flex; align-items: center; justify-content: center;
      padding: 8px; margin: 0; border: 0; background: none; color: inherit;
      cursor: pointer; line-height: 0;
    }
    .igd-inline:hover { opacity: .6; }
    .igd-inline[data-busy] { opacity: .35; cursor: progress; }

    #igd-menu, #igd-menu * { pointer-events: auto !important; }
    #igd-menu {
      position: fixed; z-index: 2147483647; min-width: 220px; max-width: 320px;
      padding: 6px; border-radius: 12px;
      background: rgb(var(--ig-elevated-background, 255,255,255));
      color: rgb(var(--ig-primary-text, 0,0,0));
      box-shadow: 0 4px 24px rgba(0,0,0,.25);
      font: 14px/1.3 system-ui, -apple-system, sans-serif;
    }
    #igd-menu .igd-mi {
      display: block; width: 100%; padding: 10px 12px; border: 0; border-radius: 8px;
      background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
    }
    #igd-menu .igd-mi:hover, #igd-menu .igd-num:hover,
    #igd-menu .igd-hover { background: rgba(128,128,128,.15) !important; }
    #igd-menu .igd-sub { padding: 8px 12px 4px; font-size: 12px; opacity: .65; }
    #igd-menu .igd-nums { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 8px 6px; }
    #igd-menu .igd-num {
      min-width: 34px; height: 30px; padding: 0 6px; border: 1px solid rgba(128,128,128,.35);
      border-radius: 6px; background: none; color: inherit; font: inherit; cursor: pointer;
    }
    #igd-menu .igd-num.igd-cur { border-color: currentColor; font-weight: 700; }

    #igd-toast {
      position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
      z-index: 2147483647; max-width: 90vw; padding: 10px 16px; border-radius: 8px;
      background: rgba(20,20,20,.92); color: #fff; font: 14px/1.4 system-ui, sans-serif;
      pointer-events: none; opacity: 0; transition: opacity .2s;
    }
    #igd-toast.igd-show { opacity: 1; }

    #igd-share {
      position: fixed; left: 50%; transform: translateX(-50%); z-index: 2147483647;
      bottom: calc(84px + env(safe-area-inset-bottom, 0px));
      padding: 14px 22px; border: 0; border-radius: 999px; cursor: pointer;
      background: #0095f6; color: #fff; font: 600 16px/1.2 system-ui, -apple-system, sans-serif;
      box-shadow: 0 4px 18px rgba(0,0,0,.35);
    }

    /* Touch-Geräte: kein Überfahren mit der Maus -> Knöpfe immer zeigen, etwas größer */
    @media (hover: none) {
      .igd-tile .igd-btn { opacity: .9; }
      .igd-inline { padding: 10px; }
      #igd-menu .igd-mi { padding: 13px 14px; }
      #igd-menu .igd-num { min-width: 40px; height: 36px; }
    }
    /* Handy: unten ist Instagrams Navigationsleiste */
    @media (max-width: 767px) {
      #igd-float { right: 14px; bottom: calc(72px + env(safe-area-inset-bottom, 0px)); }
      #igd-toast { bottom: calc(76px + env(safe-area-inset-bottom, 0px)); }
    }
  `;
  if (typeof GM_addStyle === 'function') GM_addStyle(CSS);
  else { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); }

  // ---------- Hilfsfunktionen ----------
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  let toastTimer;
  function toast(msg) {
    let t = document.getElementById('igd-toast');
    if (!t) { t = document.createElement('div'); t.id = 'igd-toast'; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('igd-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('igd-show'), 3500);
  }

  // Kürzel (z. B. "C1a2B3c4D5e") -> numerische Medien-ID
  function codeToId(code) {
    if (code.length > 28) code = code.slice(0, code.length - 28); // Beiträge privater Konten
    let id = 0n;
    for (const ch of code) {
      const i = ALPH.indexOf(ch);
      if (i < 0) break;
      id = id * 64n + BigInt(i);
    }
    return id.toString();
  }

  function targetFromPath(p) {
    let m = p.match(RE_HIGHLIGHT);
    if (m) return { kind: 'highlight', id: m[1] };
    m = p.match(RE_STORY);
    if (m) return { kind: 'story', id: m[2], user: m[1] };
    m = p.match(RE_POST);
    if (m) return { kind: 'post', code: m[1] };
    return null;
  }

  const getCookie = n => (document.cookie.match('(?:^|; )' + n + '=([^;]*)') || [])[1] || '';
  const sanitize = s => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 80);
  const largest = arr => arr.reduce((a, b) => ((b.width || 0) * (b.height || 0) > (a.width || 0) * (a.height || 0) ? b : a));
  const dateStr = ts => (ts ? new Date(ts * 1000).toISOString().slice(0, 10) : '');

  // Dateiname im CDN-Pfad ohne Endung – ist bei allen Größen desselben Bildes gleich
  function stem(u) {
    try { return new URL(u, location.href).pathname.split('/').pop().replace(/\.\w+$/, ''); }
    catch (_) { return ''; }
  }

  function extOf(url, type) {
    try {
      const m = new URL(url).pathname.match(/\.(jpe?g|png|webp|heic|mp4|mov|webm)$/i);
      if (m) return m[1].toLowerCase().replace('jpeg', 'jpg');
    } catch (_) { /* ignorieren */ }
    return type === 'video' ? 'mp4' : 'jpg';
  }

  function srcsetUrls(el) {
    return (el.getAttribute('srcset') || '').split(/,\s+(?=https?:)/)
      .map(s => s.trim().split(/\s+/)[0]).filter(Boolean);
  }

  // ---------- Instagram-API ----------
  async function api(path) {
    const url = 'https://www.instagram.com/api/v1/' + path;
    const headers = {
      'X-IG-App-ID': APP_ID,
      'X-CSRFToken': getCookie('csrftoken'),
      'X-Requested-With': 'XMLHttpRequest',
    };
    let r;
    try {
      r = await fetch(url, { credentials: 'include', headers });
    } catch (e) {
      return apiViaManager(url, headers); // manche Browser blockieren fetch aus Erweiterungen
    }
    if (!r.ok) throw new Error('API HTTP ' + r.status);
    return r.json();
  }

  function apiViaManager(url, headers) {
    return new Promise((resolve, reject) => {
      if (!XHR) return reject(new Error('Netzwerkfehler'));
      XHR({
        method: 'GET', url, headers, responseType: 'text', timeout: 30000,
        onload: r => {
          if (r.status !== 200) return reject(new Error('API HTTP ' + r.status));
          try { resolve(JSON.parse(r.responseText || r.response)); } catch (e) { reject(e); }
        },
        onerror: () => reject(new Error('Netzwerkfehler')),
        ontimeout: () => reject(new Error('Zeitüberschreitung')),
      });
    });
  }

  const cache = new Map();

  // Liefert eine Liste von { url, type, name, keys } – ein Eintrag pro Bild/Video
  async function getEntries(t) {
    const key = t.kind + ':' + (t.code || t.id);
    if (cache.has(key)) return cache.get(key);

    let raw = []; // { item, user, taken, code }
    if (t.kind === 'highlight') {
      const j = await api(`feed/reels_media/?reel_ids=highlight:${t.id}`);
      const reel = (j.reels && j.reels['highlight:' + t.id]) || (j.reels_media && j.reels_media[0]);
      if (!reel) throw new Error('Highlight nicht gefunden');
      raw = (reel.items || []).map(it => ({
        item: it, user: (reel.user && reel.user.username) || (it.user && it.user.username),
        taken: it.taken_at, code: 'highlight' + t.id,
      }));
    } else {
      const id = t.kind === 'post' ? codeToId(t.code) : t.id;
      const j = await api(`media/${id}/info/`);
      const m = j.items && j.items[0];
      if (!m) throw new Error('Beitrag nicht gefunden');
      const list = m.carousel_media && m.carousel_media.length ? m.carousel_media : [m];
      raw = list.map(it => ({
        item: it, user: (m.user && m.user.username) || t.user,
        taken: m.taken_at, code: m.code || t.code || ('story' + t.id),
      }));
    }

    const entries = [];
    raw.forEach((e, i) => {
      const it = e.item;
      const cands = (it.image_versions2 && it.image_versions2.candidates) || [];
      const vids = it.video_versions || [];
      let url, type;
      if (vids.length) { url = largest(vids).url; type = 'video'; }
      else if (cands.length) { url = largest(cands).url; type = 'image'; }
      else return;
      const parts = [sanitize(e.user), dateStr(e.taken || it.taken_at), sanitize(e.code)].filter(Boolean);
      if (raw.length > 1) parts.push(String(i + 1));
      entries.push({
        url, type,
        name: parts.join('_') + '.' + extOf(url, type),
        keys: new Set(cands.map(c => stem(c.url)).filter(Boolean)),
      });
    });
    if (!entries.length) throw new Error('Keine Medien gefunden');
    cache.set(key, entries);
    return entries;
  }

  // ---------- Sichtbares Medium / aktuelle Karussell-Position ----------
  function visibleMedia(scope) {
    let best = null, bestArea = 0;
    const vw = innerWidth, vh = innerHeight;
    for (const el of scope.querySelectorAll('img, video')) {
      const r = el.getBoundingClientRect();
      if (r.width < 150 || r.height < 150) continue; // Profilbilder, Icons
      let L = Math.max(r.left, 0), T = Math.max(r.top, 0), R = Math.min(r.right, vw), B = Math.min(r.bottom, vh);
      // an Vorfahren mit overflow:hidden beschneiden (Karussell-Folien außerhalb des Rahmens)
      let p = el.parentElement;
      for (let d = 0; p && d < 12 && p !== scope; d++, p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
          const pr = p.getBoundingClientRect();
          L = Math.max(L, pr.left); T = Math.max(T, pr.top); R = Math.min(R, pr.right); B = Math.min(B, pr.bottom);
        }
      }
      const area = Math.max(0, R - L) * Math.max(0, B - T);
      if (area > bestArea) { bestArea = area; best = el; }
    }
    return best;
  }

  function currentIndex(scope, entries) {
    if (entries.length <= 1) return 0;
    const el = visibleMedia(scope);

    // 1. sichtbares Bild über den CDN-Dateinamen zuordnen
    if (el) {
      const urls = [el.currentSrc, el.src, el.poster, ...srcsetUrls(el)].filter(u => u && /^https?:/.test(u));
      const stems = new Set(urls.map(stem).filter(Boolean));
      const i = entries.findIndex(e => [...e.keys].some(k => stems.has(k)));
      if (i >= 0) return i;
    }
    // 2. ?img_index= in der Adresse (1-basiert)
    const q = parseInt(new URLSearchParams(location.search).get('img_index'), 10);
    if (q >= 1 && q <= entries.length) return q - 1;
    // 3. Verschiebung der Karussell-Folie
    const li = el && el.closest('li');
    if (li) {
      const m = (li.style.transform || '').match(/translateX\((-?[\d.]+)px\)/);
      const w = li.getBoundingClientRect().width;
      if (m && w > 0) {
        const i = Math.round(parseFloat(m[1]) / w);
        if (i >= 0 && i < entries.length) return i;
      }
    }
    return -1;
  }

  // Notlösung ohne API: Bilder aus der Seite (keine blob:-Videos möglich)
  function domFiles(scope, onlyVisible) {
    const els = onlyVisible ? [visibleMedia(scope)].filter(Boolean) : [...scope.querySelectorAll('img')];
    const seen = new Set(), files = [];
    const t = targetFromPath(location.pathname);
    const base = sanitize(t ? (t.code || t.id) : 'instagram');
    for (const el of els) {
      let best = el.currentSrc || el.src || el.poster, bestW = el.naturalWidth || 0;
      for (const part of (el.getAttribute('srcset') || '').split(/,\s+(?=https?:)/)) {
        const [u, w] = part.trim().split(/\s+/);
        const n = parseInt(w, 10) || 0;
        if (u && n > bestW) { best = u; bestW = n; }
      }
      if (!best || !/^https?:/.test(best) || seen.has(best)) continue;
      if (!onlyVisible && bestW < 300) continue;
      seen.add(best);
      files.push({ url: best, name: `${base}_${files.length + 1}.${extOf(best, 'image')}` });
    }
    return files;
  }

  // ---------- Download (Computer, Firefox Android, Safari iPad/iPhone) ----------
  function mimeOf(name) {
    if (/\.mp4$/i.test(name)) return 'video/mp4';
    if (/\.webp$/i.test(name)) return 'image/webp';
    if (/\.png$/i.test(name)) return 'image/png';
    return 'image/jpeg';
  }

  // Datei als Blob holen (über den Userscript-Manager, weil das CDN fremd ist)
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

  function viaManager(url, name) {
    return new Promise(resolve => {
      if (typeof GM_download !== 'function') { window.open(url, '_blank'); return resolve(false); }
      GM_download({
        url, name, saveAs: false,
        onload: () => resolve(true),
        onerror: () => { window.open(url, '_blank'); resolve(false); },
        ontimeout: () => { window.open(url, '_blank'); resolve(false); },
      });
    });
  }

  // iPad/iPhone: Teilen-Menü anbieten (dort "Bild sichern" -> Fotos, "In Dateien sichern").
  // Das Teilen braucht eine frische Berührung, deshalb ein eigener Knopf nach dem Laden.
  function offerShare(items) {
    if (!IS_IOS || !navigator.share || !navigator.canShare) return false;
    let files;
    try {
      files = items.map(it => new File([it.blob], it.name, { type: mimeOf(it.name) }));
      if (!navigator.canShare({ files })) return false;
    } catch (_) { return false; }
    const old = document.getElementById('igd-share');
    if (old) old.remove();
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.id = 'igd-share';
    pill.textContent = files.length === 1 ? '⬇ Fertig – tippen zum Sichern' : `⬇ ${files.length} Dateien fertig – tippen zum Sichern`;
    pill._files = files;
    document.documentElement.appendChild(pill);
    setTimeout(() => pill.remove(), 60000);
    return true;
  }
  for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
    window.addEventListener(ev, e => {
      const pill = e.target && e.target.closest && e.target.closest('#igd-share');
      if (!pill) return;
      e.stopImmediatePropagation();
      if (ev !== 'click') return;
      e.preventDefault();
      const files = pill._files;
      pill.remove();
      navigator.share({ files }).catch(err => {
        if (err && err.name !== 'AbortError') toast('Teilen fehlgeschlagen: ' + err.message);
      });
    }, true);
  }

  // Lädt alle Dateien. Ergebnis: { ok, failed, shared }
  async function saveAll(files) {
    const items = [];
    let failed = 0;
    for (const f of files) {
      const blob = await fetchBlob(f.url, f.name);
      if (blob) items.push({ blob, name: f.name });
      else { failed++; await viaManager(f.url, f.name); }
    }
    if (items.length && offerShare(items)) return { ok: items.length, failed, shared: true };
    for (let i = 0; i < items.length; i++) {
      saveBlob(items[i].blob, items[i].name);
      if (i < items.length - 1) await sleep(400);
    }
    return { ok: items.length, failed, shared: false };
  }

  async function downloadAll(files, btn) {
    if (btn) btn.dataset.busy = '1';
    try {
      const r = await saveAll(files);
      if (r.shared) return;
      if (r.ok) toast(r.ok > 1 ? `✓ ${r.ok} Dateien heruntergeladen` : '✓ Heruntergeladen');
      else toast('Download blockiert – die Datei wurde in einem neuen Tab geöffnet.');
    } finally {
      if (btn) delete btn.dataset.busy;
    }
  }

  // ---------- Menü ----------
  // Instagram legt im Popup Ebenen über die Seite und fängt Klicks ab. Deshalb werden
  // Klicks aufs Menü ganz früh (window, Capture-Phase) abgefangen und per Mausposition
  // dem Menüpunkt zugeordnet – Instagram bekommt sie gar nicht erst zu sehen.
  let menuEl = null;
  function closeMenu() {
    if (menuEl) { menuEl.remove(); menuEl = null; }
  }

  const inRect = (e, el) => {
    const r = el.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  };
  // null = außerhalb, sonst getroffener Menüpunkt oder das Menü selbst
  function menuHit(e) {
    if (!menuEl || typeof e.clientX !== 'number' || !inRect(e, menuEl)) return null;
    return [...menuEl.querySelectorAll('button')].find(b => inRect(e, b)) || menuEl;
  }

  for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu']) {
    window.addEventListener(ev, e => {
      if (!menuEl) return;
      const hit = menuHit(e);
      if (!hit) {
        // Klick außerhalb schließt das Menü (außer auf den Download-Knopf selbst)
        if (ev === 'pointerdown' && !(e.target.closest && e.target.closest('.igd-inline, #igd-float'))) closeMenu();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      if (ev === 'click' && e.button === 0 && hit._igdAction) {
        const action = hit._igdAction;
        closeMenu();
        action();
      }
    }, true);
  }
  window.addEventListener('pointermove', e => {
    if (!menuEl) return;
    const hit = menuHit(e);
    for (const b of menuEl.querySelectorAll('button')) b.classList.toggle('igd-hover', b === hit);
  }, true);
  window.addEventListener('wheel', e => { if (menuHit(e)) e.stopImmediatePropagation(); }, true);
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menuEl) { closeMenu(); e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('resize', closeMenu);

  function showMenu(anchor, entries, idx) {
    closeMenu();
    const m = document.createElement('div');
    m.id = 'igd-menu';
    const item = (label, files) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'igd-mi';
      b.textContent = label;
      b._igdAction = () => downloadAll(files, anchor);
      m.appendChild(b);
    };

    const n = entries.length;
    const kind = e => (e.type === 'video' ? 'Video' : 'Bild');
    if (idx >= 0) item(`Dieses ${kind(entries[idx])} (${idx + 1} von ${n})`, [entries[idx]]);
    item(`Alle ${n} herunterladen`, entries);

    const sub = document.createElement('div');
    sub.className = 'igd-sub';
    sub.textContent = idx >= 0 ? 'Einzeln:' : 'Aktuelles Bild nicht erkannt – einzeln wählen:';
    m.appendChild(sub);
    const row = document.createElement('div');
    row.className = 'igd-nums';
    entries.forEach((e, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'igd-num' + (i === idx ? ' igd-cur' : '');
      b.textContent = (e.type === 'video' ? '▶ ' : '') + (i + 1);
      b.title = `${kind(e)} ${i + 1} herunterladen`;
      b._igdAction = () => downloadAll([e], anchor);
      row.appendChild(b);
    });
    m.appendChild(row);

    document.documentElement.appendChild(m); // außerhalb von Instagrams React-Baum
    menuEl = m;

    // positionieren (oberhalb des Knopfs, sonst darunter) und ggf. korrigieren
    const r = anchor.getBoundingClientRect();
    const mw = m.offsetWidth, mh = m.offsetHeight;
    let left = Math.min(Math.max(8, r.right - mw), innerWidth - mw - 8);
    let top = r.top - mh - 6;
    if (top < 8) top = Math.min(r.bottom + 6, innerHeight - mh - 8);
    m.style.left = left + 'px';
    m.style.top = top + 'px';
    const actual = m.getBoundingClientRect(); // falls ein Vorfahre "position: fixed" umlenkt
    if (Math.abs(actual.left - left) > 1 || Math.abs(actual.top - top) > 1) {
      m.style.left = (2 * left - actual.left) + 'px';
      m.style.top = (2 * top - actual.top) + 'px';
    }
  }

  // ---------- Geöffneter Beitrag ----------
  function postScope() {
    // nur Popups, die einen Beitrag mit Aktionsleiste enthalten (nicht z. B. das Teilen-Menü)
    const dialogs = [...document.querySelectorAll('div[role="dialog"]')].filter(d =>
      d.querySelector('article') ||
      [...d.querySelectorAll('svg[aria-label]')].some(s => LIKE_RE.test(s.getAttribute('aria-label').trim())));
    return dialogs[dialogs.length - 1] || document.querySelector('main') || null;
  }

  // mode: 'ask' (Menü bei Karussell), 'current', 'all'
  async function openPostAction(btn, scope, mode, target) {
    if (btn && btn.dataset.busy) return;
    const t = target || targetFromPath(location.pathname);
    if (!t) return toast('Beitrag nicht erkannt');
    if (btn) btn.dataset.busy = '1';
    let entries;
    try {
      entries = await getEntries(t);
    } catch (e) {
      console.warn('[IG-Download] API fehlgeschlagen, nutze Seite:', e);
      if (btn) delete btn.dataset.busy;
      const files = domFiles(scope, mode !== 'all');
      if (!files.length) return toast('Download fehlgeschlagen: ' + e.message);
      toast('API nicht erreichbar – lade aus der Seite (ggf. kleiner, ohne Videos).');
      return downloadAll(files, btn);
    }
    if (btn) delete btn.dataset.busy;

    if (entries.length === 1 || mode === 'all') return downloadAll(entries, btn);
    const idx = currentIndex(scope, entries);
    if (mode === 'current') {
      if (idx >= 0) return downloadAll([entries[idx]], btn);
      toast('Aktuelles Bild nicht erkannt – bitte im Menü wählen');
    }
    showMenu(btn || floatBtn, entries, idx);
  }

  // ---------- ⬇ neben "Speichern" – im Feed, im Popup und auf der Beitragsseite ----------
  // Gesucht wird das Lesezeichen ("Speichern"), das in der Nähe ein Herz hat. So klappt es
  // in jeder Aktionsleiste, egal ob sie 2 Symbole hat (Handy-Feed) oder 4 (Computer).
  const labelOf = s => (s.getAttribute('aria-label') || '').trim();
  const isSave = s => SAVE_RE.test(labelOf(s));
  const isLike = s => LIKE_RE.test(labelOf(s));

  function actionSaves() {
    const out = [];
    for (const svg of document.querySelectorAll('svg[aria-label]')) {
      if (!isSave(svg)) continue;
      for (let p = svg.parentElement, d = 0; p && p !== document.body && d < 8; p = p.parentElement, d++) {
        if ([...p.querySelectorAll('svg[aria-label]')].some(isLike)) { out.push(svg); break; }
      }
    }
    return out;
  }

  // Kleinster Bereich um die Aktionsleiste, der genau einen Beitrag enthält
  function postContainer(el) {
    let last = el;
    for (let p = el.parentElement, d = 0; p && p !== document.body && d < 25; p = p.parentElement, d++) {
      if ([...p.querySelectorAll('svg[aria-label]')].filter(isSave).length > 1) break; // schon mehrere Beiträge
      last = p;
      if (p.matches('article, [role="dialog"]')) return p;
      if (p.querySelector('a[href] time')) return p;
    }
    return last;
  }

  // Erst beim Klick lesen, weil Instagram Elemente beim Scrollen wiederverwendet
  function targetOfContainer(c) {
    let m;
    const time = c.querySelector('a[href] time');
    const tl = time && time.closest('a');
    if (tl && (m = tl.getAttribute('href').match(RE_POST))) return { kind: 'post', code: m[1] };
    for (const a of c.querySelectorAll('a[href]')) {
      if (a.querySelector('img')) continue; // Kacheln "Mehr Beiträge" überspringen
      if ((m = a.getAttribute('href').match(RE_POST))) return { kind: 'post', code: m[1] };
    }
    const t = targetFromPath(location.pathname);
    return t && t.kind === 'post' ? t : null;
  }

  function placeInlineButtons() {
    for (const svg of actionSaves()) {
      const save = svg.closest('[role="button"], button') || svg.parentElement;
      const parent = save && save.parentElement;
      if (!parent || parent.querySelector(':scope > .igd-inline')) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'igd-inline';
      b.title = 'Herunterladen (Alt+D: dieses Bild, Alt+Shift+D: alle)';
      b.setAttribute('aria-label', 'Herunterladen');
      b.innerHTML = DL_ICON;
      if (!/flex/.test(getComputedStyle(parent).display)) parent.classList.add('igd-wrap');
      parent.insertBefore(b, save);
    }
  }

  // Klicks auf ⬇ ganz früh abfangen, damit Instagram (z. B. Doppeltipp = Like) nicht dazwischenfunkt
  for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'dblclick']) {
    window.addEventListener(ev, e => {
      const b = e.target && e.target.closest && e.target.closest('.igd-inline');
      if (!b) return;
      e.stopImmediatePropagation();
      if (ev !== 'click') return;
      e.preventDefault();
      if (menuEl) return closeMenu();
      const c = postContainer(b);
      openPostAction(b, c, 'ask', targetOfContainer(c));
    }, true);
  }

  // ---------- Kacheln & Stories ----------
  function makeRoundButton(onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'igd-btn';
    b.textContent = '⬇';
    b.title = 'In Originalgröße herunterladen';
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); onClick(b); });
    for (const ev of ['mousedown', 'mouseup', 'pointerdown', 'pointerup']) {
      b.addEventListener(ev, e => e.stopPropagation());
    }
    return b;
  }

  async function roundAction(btn, target, scope) {
    if (btn.dataset.busy) return;
    btn.dataset.busy = '1';
    const label = btn.textContent;
    btn.textContent = '⏳';
    try {
      if (!target) throw new Error('Kein Beitrag erkannt');
      let files;
      try { files = await getEntries(target); }
      catch (e) {
        console.warn('[IG-Download] API fehlgeschlagen, nutze Seite:', e);
        files = domFiles(scope, false);
        if (files.length) toast('API nicht erreichbar – lade aus der Seite (ggf. kleiner, ohne Videos).');
      }
      if (!files.length) throw new Error('Keine Medien gefunden');
      const r = await saveAll(files);
      btn.textContent = r.ok ? '✓' : '✗';
      if (!r.shared && r.ok > 1) toast(`✓ ${r.ok} Dateien heruntergeladen`);
    } catch (e) {
      btn.textContent = '✗';
      toast('Download fehlgeschlagen: ' + e.message);
    } finally {
      setTimeout(() => { btn.textContent = label; delete btn.dataset.busy; }, 2000);
    }
  }

  const done = new WeakSet();

  // Kacheln im Profil-, Explore- und "Mehr Beiträge"-Raster.
  // Der Beitrag wird erst beim Klick aus dem Link gelesen, weil Instagram Kacheln wiederverwendet.
  function scanTiles() {
    for (const a of document.querySelectorAll('main a[href]')) {
      if (done.has(a)) continue;
      if (!RE_POST.test(a.getAttribute('href')) || a.closest('article') || !a.querySelector('img')) continue;
      if (a.getBoundingClientRect().width < 100) continue;
      done.add(a);
      a.classList.add('igd-host', 'igd-tile');
      a.appendChild(makeRoundButton(b => {
        const m = (a.getAttribute('href') || '').match(RE_POST);
        roundAction(b, m ? { kind: 'post', code: m[1] } : null, a);
      }));
    }
  }

  // Runder Knopf unten rechts: Stories/Highlights und Beiträge ohne erkennbaren "Speichern"-Knopf
  let floatBtn;
  function updateFloat(inlinePlaced) {
    if (!floatBtn) {
      floatBtn = makeRoundButton(b => {
        const t = targetFromPath(location.pathname);
        const scope = postScope() || document.body;
        if (t && t.kind === 'post') openPostAction(null, scope, 'ask');
        else roundAction(b, t, scope);
      });
      floatBtn.id = 'igd-float';
      document.body.appendChild(floatBtn);
    }
    const t = targetFromPath(location.pathname);
    floatBtn.classList.toggle('igd-show', !!t && !inlinePlaced);
  }

  // Tastenkürzel
  window.addEventListener('keydown', e => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyD') return;
    const el = e.target;
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA)$/.test(el.tagName))) return;
    const t = targetFromPath(location.pathname);
    if (!t) return;
    e.preventDefault();
    if (t.kind === 'post') {
      const scope = postScope() || document.body;
      const b = scope.querySelector('.igd-inline');
      const c = b ? postContainer(b) : scope;
      openPostAction(b, c, e.shiftKey ? 'all' : 'current', b ? targetOfContainer(c) : t);
    } else if (floatBtn) {
      floatBtn.click();
    }
  }, true);

  // ---------- Hauptschleife ----------
  let scheduled = false;
  let lastPath = location.pathname + location.search;
  function scan() {
    scheduled = false;
    const path = location.pathname + location.search;
    if (path !== lastPath) { lastPath = path; closeMenu(); }
    placeInlineButtons();
    const scope = postScope();
    updateFloat(!!(scope && scope.querySelector('.igd-inline')));
    scanTiles();
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(scan, 250);
  }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  scan();
})();
