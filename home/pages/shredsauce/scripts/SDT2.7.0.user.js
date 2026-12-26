// ==UserScript==
// @name         Shredsauce dark Theme
// @namespace    stylish
// @version      2.7.0
// @description  All-black / Zen-transparent dark theme for Shredsauce + game-only mode, cinematic game FX (night-vision/CRT/thermal), live ASCII mode, photo mode, a Unity bridge console, and one-click cheat buttons. By Gheat.
// @include      *://shredsauce.com/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @license      CC BY-NC-ND 4.0
// @icon         https://github.com/Gheat1/Gheat.net/blob/main/favicon.png?raw=true
// @downloadURL  https://update.greasyfork.org/scripts/532035/Shredsauce%20dark%20Theme.user.js
// @updateURL    https://update.greasyfork.org/scripts/532035/Shredsauce%20dark%20Theme.meta.js
// @homepage     https://gheat.net/shredsauce/scripts
// ==/UserScript==
// © 2025 Gheat.net. Licensed under CC BY-NC-ND 4.0
// https://creativecommons.org/licenses/by-nc-nd/4.0/

/* ------------------------------------------------------------------ *
 *  2.4.0 — UI rebuild + hardening
 * ------------------------------------------------------------------ *
 *  The whole panel/HUD system was rewritten. The old drag bug (panels
 *  "clip up" and can't be dragged back down) is gone: panels now use
 *  pixel positioning + pointer capture and are clamped fully on-screen
 *  on every drag AND on window resize, so a panel can never be lost.
 *  All UI shares one component (makePanel) and one style system.
 *
 *  Features unchanged: dark/Zen theme, game-only mode, live Game FX,
 *  photo mode, Unity bridge console, WebGL sky/shader injection, and
 *  one-click cheat buttons that type Shredsauce's codes into the game.
 * ------------------------------------------------------------------ */

(() => {
    'use strict';

    // Page realm — needed to reach the game's globals / WebGL from a
    // sandboxed userscript. Falls back to window if unsafeWindow is absent.
    const PW = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;

    /* ================================================================
     *  Settings store
     * ================================================================ */
    const DEFAULTS = {
        themeColor:       '#000000',
        accentColor:      '#66ccff',
        bgOpacity:        100,
        enableColorGrade: false,
        saturation:       1,
        hue:              0,
        enableSlvshAnims: true,
        saveSlvshStats:   false,
        gameOnly:         false,
        orangeGrey:       false,     // recolour the site's orange accents to dark grey
        downTime:         8000,
        siteVolume:       50,
        slvshScore:       0,
        gameFx:           'none',
        edgeBlur:         false,      // cinematic lens blur on the game's edges
        edgeBlurAmt:      8,
        fxHue:            0,
        fxSat:            1,
        fxInvert:         0,
        skyEnabled:       false,
        skyColor:         '#0a0a2a',
        shaderFx:         false,
        shaderColor:      '#ff33aa',
        shaderAmt:        0.3,
        deorange:         false,      // desaturate orange pixels in the live game (shader)
        shaderEffect:     'none',     // none|invert|posterize|duotone|rainbow|redonly
        ascii:            false,      // live ASCII render of the game
        asciiForce:       false,      // show even if the Unity instance wasn't detected
        asciiSet:         'detailed', // classic|detailed|blocks|binary|matrix|dots|lines|custom
        asciiCustom:      ' .oO@',
        asciiSize:        9,          // character height, CSS px
        asciiAspect:      0.6,        // character width ÷ height
        asciiGap:         0,          // extra space between characters (fraction of a cell)
        asciiColor:       'game',     // game|green|amber|white|accent|custom
        asciiTint:        '#66b3ff',
        asciiBoost:       0.65,       // 0 = ink as dark as the game, 1 = every character full-bright
        asciiContrast:    1.2,
        asciiBright:      0,
        asciiInvert:      false,
        asciiBleed:       0,          // how much of the real game shows behind the text
        asciiCellBg:      0.12,       // each cell's own colour glowing behind its character
        asciiEdge:        0.3,        // brighten outlines
        asciiRain:        false,
    };

    const S = {
        get(key) {
            const raw = localStorage.getItem('sdt_' + key);
            if (raw === null) return DEFAULTS[key];
            const def = DEFAULTS[key];
            if (typeof def === 'number')  return Number(raw);
            if (typeof def === 'boolean') return raw === 'true';
            return raw;
        },
        set(key, value) { localStorage.setItem('sdt_' + key, String(value)); },
    };

    /* ================================================================
     *  Helpers
     * ================================================================ */
    const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

    function hexToRgb(hex) {
        let h = String(hex).replace('#', '').trim();
        if (h.length === 3) h = h.split('').map(c => c + c).join('');
        const int = parseInt(h, 16);
        if (Number.isNaN(int)) return { r: 0, g: 0, b: 0 };
        return { r: (int >> 16) & 255, g: (int >> 8) & 255, b: int & 255 };
    }

    function el(tag, props = {}, styles = {}) {
        const node = document.createElement(tag);
        Object.assign(node, props);
        Object.assign(node.style, styles);
        return node;
    }

    function ready(fn) {
        if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(fn, 0);
        else window.addEventListener('DOMContentLoaded', fn, { once: true });
    }

    /* ================================================================
     *  Cheat list  (typed into the game). true = no longer works.
     * ================================================================ */
    const CHEATS = [
        ['Physics', [
            ['cementfeet', 'lock into place'],
            ['dontcrash', "don't crash"],
            ['superspin', 'spin fast'],
            ['lowgravity', 'low gravity'],
            ['reedspeedman', 'remove speed cap'],
        ]],
        ['Skier', [
            ['Turpinturning', 'head turns when switching'],
            ['Harrypottercloak', 'invisible character'],
            ['Startboosted', 'keep speed after respawn (hit Tab)'],
        ]],
        ['Grabs', [
            ['Animpacktest', 'test grab packs'],
            ['Showallposeslots', 'set more grabs'],
            ['grabselectorparams', 'animated grabs'],
            ['Tempforcesave', 'save grab if broken'],
        ]],
        ['Gear', [
            ['Gearpacktest', 'test gear packs', true],
            ['remotefeatures', 'cool map/gear features'],
            ['cleanthatshit', 'fix corrupted gear'],
        ]],
        ['Visuals', [
            ['Starrynight', 'starry night'],
            ['Badtripsky', 'green screen sky'],
            ['nightmodetesting', 'switch night / day'],
            ['oldschoolgraphics', 'old graphics'],
        ]],
        ['Maps — Editor', [
            ['Customfeatures', 'copy & paste features'],
            ['Showownfeatures', 'pasting features'],
            ['Mapoffset', 'shift map around'],
            ['Skypaintertest', 'paint custom sky', true],
        ]],
        ['Maps — Game', [
            ['Bluescreenfix', 'fix old maps'],
            ['Flippityflip', 'flip map'],
            ['Powday', 'makes it pow'],
        ]],
        ['Camera', [
            ['slowbrocamera', 'first person'],
            ['cooldronedawg', 'drone camera'],
            ['Isometricmode', 'top down view'],
        ]],
        ['Filming', [
            ['Eheathplz', 'camera in hand'],
            ['camerasteeze', 'filming'],
            ['nomoreui', 'hide UI'],
            ['Replaytest', 'replay'],
            ['Sunsetshoot', 'sunset', true],
        ]],
        ['Online', [
            ['Savingprivateroom', 'passwords on rooms'],
            ['Andyparry', 'lag everyone / ski everywhere'],
            ['Nonamebrandsauce', 'no name in multiplayer'],
        ]],
        ['Misc', [
            ['scootermcpooter', 'scooter'],
            ['SNWSK8', 'use in APT with snowboard'],
            ['Debugotron', 'error debugger'],
            ['StopOz187', 'unsure', true],
        ]],
    ];

    /* ================================================================
     *  Styles
     * ================================================================ */
    // Tiny tiling film-grain, used by several FX overlays.
    const NOISE = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E";

    const CSS = `
    :root {
      --sdt-bg: #000;
      --sdt-text: #fff;
      --sdt-accent: #66ccff;
      --sdt-accent-hover: #00c2ff;
      --sdt-ink: #001018;
      --sdt-glass: rgba(22, 24, 28, 0.78);
      --sdt-glass-2: rgba(255, 255, 255, 0.06);
      --sdt-line: rgba(255, 255, 255, 0.10);
      --sdt-btn: rgba(255, 255, 255, 0.08);
      --sdt-btn-hover: rgba(255, 255, 255, 0.16);
      --sdt-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
    }

    /* ---- page theme ---- */
    html, body {
      background: var(--sdt-bg) !important;
      color: var(--sdt-text) !important;
      font-family: system-ui, -apple-system, "Segoe UI", Arial, sans-serif !important;
    }
    #webContainer, #mobileContainer, #contentContainer, #playContainerInfoBox,
    #playerContainerOverlay, .scroll-section, .carousel, .navbar, footer,
    .updateTitle, .text, .leaderboardContainer, .skyscraperContainer,
    .pull-right, .clearfix {
      background: var(--sdt-bg) !important; color: var(--sdt-text) !important;
    }
    *:not([id^="gheat"]):not([id^="slvsh"]):not([id^="sdt"]):not([class*="sdt"]):not(#fakedocs):not(html):not(body) {
      background-color: transparent !important;
    }
    button:not([class*="sdt"]), .btn, .flickity-button, .playButton, #playButton {
      background-color: var(--sdt-btn) !important; color: var(--sdt-text) !important;
      border: 1px solid var(--sdt-line) !important;
    }
    button:not([class*="sdt"]):hover, .btn:hover, .flickity-button:hover,
    .playButton:hover, #playButton:hover { background-color: var(--sdt-btn-hover) !important; }
    .logoContainer img, .videoOverlayLogo, .social-icons a img { filter: brightness(0) invert(1) !important; }
    #playIcon path { fill: var(--sdt-text) !important; }
    img, video, .carousel img, .flickity-button svg, .videoOverlayLogo { filter: brightness(0.85) !important; }
    a, a:link, a:visited { color: var(--sdt-accent) !important; }
    a:hover { color: var(--sdt-accent-hover) !important; }
    .myAds, .ad-container, .banner-ad, [id^="div-gpt-ad"],
    #leaderboardContainer, #skyscraperContainer, div[class*="8p7p6pdb282"] { display: none !important; }
    #topRectangle { display: none !important; }
    footer::before { display: none !important; }
    html.sdt-transparent body, html.sdt-transparent .text,
    html.sdt-transparent .updateTitle { text-shadow: 0 1px 3px rgba(0,0,0,0.75); }

    #gheat-message {
      position: fixed; bottom: 12px; right: 18px; font-size: 12px; color: #888;
      font-family: ui-monospace, monospace; z-index: 99998; text-decoration: none;
    }
    #gheat-message:hover { color: #fff !important; }

    /* ---- modern normal-mode layout ---- */
    body:not(.sdt-game-only) #webContainer { max-width: 1080px !important; min-width: 0 !important; margin: 0 auto !important; padding: 22px 20px 64px !important; }
    body:not(.sdt-game-only) .logoContainer { margin: 6px auto 26px !important; padding: 0 !important; height: auto !important; width: 100% !important; display: block !important; text-align: center; }
    body:not(.sdt-game-only) .logoContainer img { width: auto !important; max-width: 320px; height: auto !important; display: inline-block !important; }
    body:not(.sdt-game-only) #playerContainer { position: relative !important; float: none !important; width: 100% !important; margin: 0 auto !important; max-height: none !important; height: auto !important; aspect-ratio: 16 / 9; border: 1px solid var(--sdt-line) !important; border-radius: 16px !important; overflow: hidden !important; box-shadow: var(--sdt-shadow) !important; }
    body:not(.sdt-game-only) .pull-right { display: none !important; }
    body:not(.sdt-game-only) #contentContainer { border: none !important; padding: 0 !important; float: none !important; width: 100% !important; margin: 26px auto 0 !important; }
    body:not(.sdt-game-only) .updateTitle { font-size: 22px !important; font-weight: 700 !important; text-align: center; margin: 34px 0 16px !important; letter-spacing: 0.3px; }
    body:not(.sdt-game-only) .text, body:not(.sdt-game-only) #contentContainer > p {
      max-width: 620px; margin: 0 auto 16px !important; line-height: 1.7; background: var(--sdt-glass) !important;
      border: 1px solid var(--sdt-line) !important; border-radius: 14px; padding: 18px 22px !important;
      backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
    }
    body:not(.sdt-game-only) #contentContainer iframe { display: block; margin: 10px auto; max-width: 100%; border-radius: 12px; }
    body:not(.sdt-game-only) #butta-edit { max-width: 620px; margin: 24px auto 0 !important; }
    body:not(.sdt-game-only) #navbar { border: none !important; margin: 30px auto 6px !important; padding: 0 !important; }
    body:not(.sdt-game-only) #navbar nav { display: flex; flex-wrap: wrap; gap: 14px 22px; align-items: center; justify-content: center; }
    body:not(.sdt-game-only) #navbar ul.group, body:not(.sdt-game-only) #navbar ul.social-icons { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; align-items: center; list-style: none; padding: 0; margin: 0; }
    body:not(.sdt-game-only) #navbar a, body:not(.sdt-game-only) #navbar .dropbtn { filter: none !important; color: var(--sdt-text) !important; padding: 8px 16px; border-radius: 999px; text-decoration: none; background: var(--sdt-btn); border: 1px solid var(--sdt-line); font-size: 14px; transition: background 0.15s ease; }
    body:not(.sdt-game-only) #navbar a:hover, body:not(.sdt-game-only) #navbar .dropbtn:hover { background: var(--sdt-btn-hover); }
    body:not(.sdt-game-only) #navbar .social-icons a { width: 40px; height: 40px; display: inline-flex; align-items: center; justify-content: center; padding: 0; }
    body:not(.sdt-game-only) #navbar .social-icons a img { filter: brightness(0) invert(1) !important; width: 20px; height: 20px; }
    body:not(.sdt-game-only) footer { text-align: center; opacity: 0.6; margin-top: 24px; }

    /* ---- game-only (theater) mode ---- */
    body.sdt-game-only { overflow: hidden !important; }
    body.sdt-game-only #mobileContainer, body.sdt-game-only footer,
    body.sdt-game-only #webContainer > *:not(#playerContainer) { display: none !important; }
    body.sdt-game-only #webContainer { max-width: none !important; min-width: 0 !important; margin: 0 !important; }
    body.sdt-game-only #playerContainer {
      position: fixed !important; top: 50%; left: 50%; transform: translate(-50%, -50%) !important;
      float: none !important; margin: 0 !important; width: min(98vw, calc(98vh * 16 / 9)) !important;
      height: auto !important; max-height: 98vh !important; aspect-ratio: 16 / 9;
      border: none !important; background: transparent !important;
    }

    /* ================= SDT UI COMPONENTS ================= */
    .sdt, .sdt * { box-sizing: border-box; }

    /* Side menu */
    #gheat-menu {
      position: fixed; top: 50%; right: 18px; transform: translate(120%, -50%);
      width: 232px; max-height: 92vh; overflow-y: auto; z-index: 99999;
      background: var(--sdt-glass); border: 1px solid var(--sdt-line);
      border-radius: 18px; box-shadow: var(--sdt-shadow); color: #fff;
      backdrop-filter: blur(16px) saturate(150%); -webkit-backdrop-filter: blur(16px) saturate(150%);
      padding: 14px; opacity: 0; transition: opacity .45s ease, transform .45s cubic-bezier(.2,.8,.2,1);
      font-size: 13px;
    }
    #gheat-menu.in { opacity: 1; transform: translate(0, -50%); }
    .sdt-menu-title { display:flex; align-items:center; justify-content:space-between; font-weight:700; font-size:14px; letter-spacing:.3px; margin: 2px 4px 12px; }
    .sdt-collapse { background:none; border:none; color:#fff; font-size:18px; line-height:1; cursor:pointer; opacity:.7; padding:2px 6px; border-radius:8px; }
    .sdt-collapse:hover { opacity:1; background: var(--sdt-glass-2); }
    .sdt-mbtn {
      display:flex; align-items:center; gap:10px; width:100%; text-align:left;
      padding:10px 12px; margin:4px 0; border:1px solid transparent; border-radius:11px;
      background: var(--sdt-btn); color:#fff; cursor:pointer; font-size:13px; font-weight:500;
      transition: background .14s ease, transform .08s ease, border-color .14s ease;
    }
    .sdt-mbtn:hover { background: var(--sdt-btn-hover); border-color: var(--sdt-line); }
    .sdt-mbtn:active { transform: scale(.98); }
    .sdt-mbtn .ic { font-size:15px; width:18px; text-align:center; }
    .sdt-mbtn.on { background: var(--sdt-accent); color: var(--sdt-ink); font-weight:700; }
    .sdt-sub { margin: 2px 0 6px 6px; padding-left:8px; border-left:2px solid var(--sdt-line); display:flex; flex-direction:column; gap:6px; overflow:hidden; }
    #gheat-menu.collapsed { width:auto; padding:8px; }
    #gheat-menu.collapsed .sdt-menu-title { margin:0; }
    #gheat-menu.collapsed .sdt-menu-title span { display:none; }

    /* Floating panels (HUDs) */
    .sdt-hud {
      position: fixed; z-index: 100001; display: none; flex-direction: column;
      width: 320px; max-height: 88vh;
      background: var(--sdt-glass); border: 1px solid var(--sdt-line);
      border-radius: 16px; box-shadow: var(--sdt-shadow); color: #fff;
      backdrop-filter: blur(18px) saturate(150%); -webkit-backdrop-filter: blur(18px) saturate(150%);
      opacity: 0; transform: scale(.98); transition: opacity .16s ease, transform .16s ease;
      overflow: hidden;
    }
    .sdt-hud.in { opacity: 1; transform: scale(1); }
    .sdt-hud-head {
      display:flex; align-items:center; justify-content:space-between; gap:8px;
      padding: 11px 12px 11px 14px; font-weight:700; font-size:13px;
      background: var(--sdt-glass-2); border-bottom:1px solid var(--sdt-line);
      cursor: grab; user-select:none; touch-action:none; flex:0 0 auto;
    }
    .sdt-hud-head:active { cursor: grabbing; }
    .sdt-hud-close { background:none; border:none; color:#fff; font-size:15px; cursor:pointer; opacity:.7; border-radius:8px; padding:2px 7px; }
    .sdt-hud-close:hover { opacity:1; background: var(--sdt-glass-2); }
    .sdt-hud-body { padding: 14px; overflow-y: auto; flex:1 1 auto; }
    .sdt-hud-body::-webkit-scrollbar { width: 10px; }
    .sdt-hud-body::-webkit-scrollbar-thumb { background: rgba(255,255,255,.16); border-radius: 8px; }
    .sdt-hud-body::-webkit-scrollbar-track { background: transparent; }

    .sdt-sec { font-weight:700; font-size:12px; letter-spacing:.4px; text-transform:uppercase; color:var(--sdt-accent); margin: 14px 0 8px; }
    .sdt-sec:first-child { margin-top: 0; }
    .sdt-hint { font-size:11px; opacity:.62; line-height:1.5; margin: 4px 0 8px; }
    .sdt-hr { border:none; border-top:1px solid var(--sdt-line); margin: 14px 0; }
    .sdt-row { display:flex; align-items:center; gap:8px; margin: 7px 0; font-size:13px; }
    .sdt-row.spread { justify-content: space-between; }
    .sdt-grid { display:grid; grid-template-columns: 1fr 1fr; gap:7px; }
    .sdt-grid.three { grid-template-columns: 1fr 1fr; }

    .sdt-btn {
      appearance:none; border:1px solid var(--sdt-line); border-radius:10px;
      background: var(--sdt-btn); color:#fff; cursor:pointer; font-size:13px; font-weight:500;
      padding:9px 12px; transition: background .14s ease, transform .08s ease, border-color .14s;
    }
    .sdt-btn:hover { background: var(--sdt-btn-hover); }
    .sdt-btn:active { transform: scale(.97); }
    .sdt-btn.full { width:100%; }
    .sdt-btn.accent { background: var(--sdt-accent); color: var(--sdt-ink); font-weight:700; border-color: transparent; }
    .sdt-btn.accent:hover { background: var(--sdt-accent-hover); }
    .sdt-btn.on { background: var(--sdt-accent); color: var(--sdt-ink); font-weight:700; border-color: transparent; }
    .sdt-chip { padding:8px 6px; font-size:11px; font-weight:600; border-radius:9px; text-align:center; }
    .sdt-chip.dnw { opacity:.4; }
    .sdt-input, .sdt-num {
      background: rgba(0,0,0,.35); border:1px solid var(--sdt-line); color:#fff;
      border-radius:9px; padding:8px 10px; font-size:12px; width:100%;
    }
    .sdt-input:focus, .sdt-num:focus { outline:none; border-color: var(--sdt-accent); }
    .sdt-range { width:150px; accent-color: var(--sdt-accent); vertical-align:middle; }
    .sdt-check { width:16px; height:16px; accent-color: var(--sdt-accent); }
    input[type="color"].sdt-color { width:34px; height:26px; border:1px solid var(--sdt-line); border-radius:7px; background:none; cursor:pointer; padding:0; }
    .sdt-badge { font-size:11px; padding:2px 8px; border-radius:999px; background: var(--sdt-glass-2); }

    /* ================= Game FX overlay (over the canvas) ================= */
    /* Cinematic lens blur — blurs only the edges of the game (sharp centre). */
    #sdt-blur {
      position:absolute; inset:0; pointer-events:none; z-index:9; border-radius:inherit;
      backdrop-filter: blur(var(--sdt-eb, 8px)); -webkit-backdrop-filter: blur(var(--sdt-eb, 8px));
      -webkit-mask: radial-gradient(ellipse 74% 74% at 50% 50%, transparent 40%, #000 82%);
      mask: radial-gradient(ellipse 74% 74% at 50% 50%, transparent 40%, #000 82%);
    }
    #sdt-fx-overlay { position:absolute; inset:0; pointer-events:none; z-index:10; overflow:hidden; border-radius:inherit; }
    #sdt-fx-overlay[data-fx="none"] { display:none; }
    #sdt-fx-overlay::before, #sdt-fx-overlay::after { content:""; position:absolute; pointer-events:none; }

    /* Night vision — phosphor green, scanlines, goggle vignette, grain, sweep */
    #sdt-fx-overlay[data-fx="nightvision"] {
      background:
        radial-gradient(ellipse 78% 78% at 50% 50%, transparent 42%, rgba(0,20,0,0.55) 80%, rgba(0,8,0,0.96) 100%),
        repeating-linear-gradient(0deg, rgba(0,0,0,0.30) 0px, rgba(0,0,0,0.30) 1px, transparent 1px, transparent 3px),
        linear-gradient(rgba(12,255,95,0.12), rgba(12,255,95,0.12));
      animation: sdt-flicker .12s steps(2) infinite;
    }
    #sdt-fx-overlay[data-fx="nightvision"]::before { inset:-60%; background-image:url("${NOISE}"); opacity:.09; mix-blend-mode:overlay; animation: sdt-grain .35s steps(3) infinite; }
    #sdt-fx-overlay[data-fx="nightvision"]::after { left:0; right:0; height:26%; background:linear-gradient(rgba(190,255,205,0.10), transparent); animation: sdt-scan 5.5s linear infinite; }

    /* CRT — scanlines, RGB subpixel mask, curvature vignette, flicker */
    #sdt-fx-overlay[data-fx="crt"] {
      background:
        radial-gradient(ellipse 82% 82% at 50% 50%, transparent 58%, rgba(0,0,0,0.5) 100%),
        repeating-linear-gradient(0deg, rgba(0,0,0,0.22) 0 1px, transparent 1px 3px),
        repeating-linear-gradient(90deg, rgba(255,0,0,0.05) 0 1px, rgba(0,255,0,0.05) 1px 2px, rgba(0,0,255,0.05) 2px 3px);
      animation: sdt-flicker .1s steps(2) infinite;
    }

    /* Thermal — colour mapping is the SVG filter; overlay adds grain + vignette */
    #sdt-fx-overlay[data-fx="thermal"] { background:radial-gradient(ellipse at center, transparent 62%, rgba(0,0,0,0.45) 100%); }
    #sdt-fx-overlay[data-fx="thermal"]::before { inset:-60%; background-image:url("${NOISE}"); opacity:.06; mix-blend-mode:overlay; animation: sdt-grain .5s steps(4) infinite; }

    /* Noir — heavy vignette + film grain */
    #sdt-fx-overlay[data-fx="noir"] { background:radial-gradient(ellipse at center, transparent 44%, rgba(0,0,0,0.78) 100%); }
    #sdt-fx-overlay[data-fx="noir"]::before { inset:-60%; background-image:url("${NOISE}"); opacity:.11; mix-blend-mode:overlay; animation: sdt-grain .3s steps(3) infinite; }

    /* Vaporwave — pink/cyan glow + faint scanlines */
    #sdt-fx-overlay[data-fx="vaporwave"] {
      mix-blend-mode:screen;
      background:
        linear-gradient(120deg, rgba(255,40,180,0.14), rgba(40,200,255,0.14)),
        repeating-linear-gradient(0deg, rgba(0,0,0,0.10) 0 1px, transparent 1px 4px);
    }

    /* Dream — soft centre bloom */
    #sdt-fx-overlay[data-fx="dream"] { mix-blend-mode:screen; background:radial-gradient(ellipse at center, rgba(255,255,255,0.12), transparent 62%); }

    /* ================= ASCII mode (GPU text-art layer over the canvas) ================= */
    #sdt-ascii {
      position:absolute; inset:0; width:100% !important; height:100% !important; display:none;
      pointer-events:none; z-index:8; border-radius:inherit; background:#000 !important;
    }

    @keyframes sdt-flicker { 0%{opacity:.9} 100%{opacity:1} }
    @keyframes sdt-grain { 0%{transform:translate(0,0)} 100%{transform:translate(7%,-5%)} }
    @keyframes sdt-scan { 0%{top:-30%} 100%{top:100%} }
  `;
    (document.head || document.documentElement).appendChild(el('style', { id: 'sdt-css', textContent: CSS }));

    /* ================================================================
     *  Theme / grade / game-only
     * ================================================================ */
    function applyTheme() {
        const { r, g, b } = hexToRgb(S.get('themeColor'));
        const op = clamp(S.get('bgOpacity') / 100, 0, 1);
        const root = document.documentElement;
        root.style.setProperty('--sdt-bg', `rgba(${r}, ${g}, ${b}, ${op})`);
        root.style.setProperty('--sdt-accent', S.get('accentColor'));
        root.classList.toggle('sdt-transparent', op < 0.98);
    }
    function applyGameOnly() {
        if (document.body) document.body.classList.toggle('sdt-game-only', S.get('gameOnly'));
    }
    // Recolour the site's orange accents (play button, loading spinner,
    // progress bar) to dark grey. The orange backgrounds are already made
    // transparent by the theme; this also handles the orange borders.
    function applyOrangeGrey() {
        let st = document.getElementById('sdt-orange-grey');
        if (S.get('orangeGrey')) {
            if (!st) { st = el('style', { id: 'sdt-orange-grey' }); document.head.appendChild(st); }
            st.textContent = `
        #playButton, #playButton:hover { background-color:#2b2b2b !important; border-color:#3a3a3a !important; }
        #unity-progress-bar-empty { background-color:#1e1e1e !important; border-color:#3a3a3a !important; }
        #unity-progress-bar-full, #unity-progress-bar-full-fake { background-color:#666 !important; }
        #ad-loading-wheel { border-color:#333 !important; border-top-color:#8a8a8a !important; }`;
        } else if (st) st.remove();
    }

    function applyColorGrade() {
        let st = document.getElementById('sdt-color-grade');
        if (S.get('enableColorGrade')) {
            const f = `saturate(${S.get('saturation')}) hue-rotate(${S.get('hue')}deg) contrast(1.05)`;
            if (!st) { st = el('style', { id: 'sdt-color-grade' }); document.head.appendChild(st); }
            st.textContent = `html { filter: ${f} !important; }`;
        } else if (st) st.remove();
    }

    /* ================================================================
     *  Master volume
     * ================================================================ */
    const gainNodes = [];
    (function patchAudio() {
        const AC = PW.AudioContext || PW.webkitAudioContext;
        if (!AC) return;
        const desc = Object.getOwnPropertyDescriptor(AC.prototype, 'destination');
        if (!desc || !desc.get) return;
        const realGet = desc.get;
        Object.defineProperty(AC.prototype, 'destination', {
            configurable: true,
            get() {
                const realDest = realGet.call(this);
                if (!this.__sdtGain) {
                    const gain = this.createGain();
                    gain.gain.value = clamp(S.get('siteVolume') / 100, 0, 1);
                    gain.connect(realDest);
                    this.__sdtGain = gain; gainNodes.push(gain);
                }
                return this.__sdtGain;
            },
        });
    })();
    function applyVolume() {
        const vol = clamp(S.get('siteVolume') / 100, 0, 1);
        gainNodes.forEach(g => { try { g.gain.value = vol; } catch (_) {} });
        document.querySelectorAll('video, audio').forEach(m => { m.volume = vol; });
    }

    /* ================================================================
     *  Unity / WebGL injection  (installed at document-start)
     * ================================================================ */
    let skyRGB = null;
    let shaderOn = S.get('shaderFx');
    let deorangeOn = S.get('deorange');
    let shaderEffect = S.get('shaderEffect');

    (function installWebGLHooks() {
        try {
            const proto = PW.HTMLCanvasElement && PW.HTMLCanvasElement.prototype;
            if (proto && !proto.__sdtGC) {
                const orig = proto.getContext;
                proto.getContext = function (type, attrs) {
                    if (/webgl/i.test(type)) attrs = Object.assign({}, attrs, { preserveDrawingBuffer: true });
                    return orig.call(this, type, attrs);
                };
                proto.__sdtGC = true;
            }
        } catch (_) {}
        ['WebGLRenderingContext', 'WebGL2RenderingContext'].forEach(name => {
            const C = PW[name];
            if (!C || C.prototype.__sdtGL) return;
            const proto = C.prototype;
            const origClear = proto.clearColor;
            proto.clearColor = function (r, g, b, a) {
                if (skyRGB) return origClear.call(this, skyRGB.r, skyRGB.g, skyRGB.b, a);
                return origClear.call(this, r, g, b, a);
            };
            const origSS = proto.shaderSource;
            proto.shaderSource = function (shader, src) {
                try { if ((shaderOn || deorangeOn || shaderEffect !== 'none') && typeof src === 'string' && !src.includes('SDT_NO_INJECT')) src = injectShader(src); } catch (_) {}
                return origSS.call(this, shader, src);
            };
            proto.__sdtGL = true;
        });
    })();

    // GLSL snippet that transforms the fragment colour held in `_sdt`.
    // Order: whole-frame effect, then orange kill, then colour tint.
    function fragSnippet() {
        let code = '';

        if (shaderEffect === 'invert')    code += `_sdt.rgb=1.0-_sdt.rgb;`;
        else if (shaderEffect === 'posterize') code += `_sdt.rgb=floor(_sdt.rgb*5.0)/5.0;`;
        else if (shaderEffect === 'duotone')   code += `{float _l=dot(_sdt.rgb,vec3(0.299,0.587,0.114));_sdt.rgb=mix(vec3(0.04,0.05,0.22),vec3(1.0,0.5,0.15),_l);}`;
        else if (shaderEffect === 'rainbow')   code += `_sdt.rgb=mix(_sdt.rgb,0.5+0.5*cos(gl_FragCoord.x*0.012+vec3(0.0,2.094,4.188)),0.5);`;
        else if (shaderEffect === 'redonly')   code += `{float _l=dot(_sdt.rgb,vec3(0.299,0.587,0.114));float _rr=step(_sdt.g+0.08,_sdt.r)*step(_sdt.b+0.08,_sdt.r);_sdt.rgb=mix(vec3(_l),_sdt.rgb,_rr);}`;

        if (deorangeOn) {
            // Orange = red is the max channel, blue clearly lower, green in the
            // middle (so pure red and yellow are excluded). Hard mask so matched
            // pixels are fully replaced with a dark grey — no residual orange.
            code += `float _lm=dot(_sdt.rgb,vec3(0.299,0.587,0.114));` +
                    `float _isMax=step(_sdt.g,_sdt.r)*step(_sdt.b,_sdt.r);` +
                    `float _notYellow=step(_sdt.g,_sdt.r*0.9);` +
                    `float _notRed=step(_sdt.r*0.12,_sdt.g);` +
                    `float _or=_isMax*_notYellow*_notRed*step(0.1,_sdt.r-_sdt.b);` +
                    `_sdt.rgb=mix(_sdt.rgb,vec3(_lm*0.6),_or);`;
        }

        if (shaderOn) {
            const { r, g, b } = hexToRgb(S.get('shaderColor'));
            const v = `vec3(${(r / 255).toFixed(3)},${(g / 255).toFixed(3)},${(b / 255).toFixed(3)})`;
            const amt = clamp(S.get('shaderAmt'), 0, 1).toFixed(3);
            code += `_sdt.rgb=mix(_sdt.rgb,${v},${amt});`;
        }
        return code;
    }

    // Inject the snippet at a fragment shader's colour write. Handles legacy
    // gl_FragColor (GLSL ES 1.00) and modern `out vec4 …` (ES 3.00, which Unity
    // uses). Vertex shaders (they write gl_Position) are left untouched.
    function injectShader(src) {
        const snip = fragSnippet();
        if (!snip) return src;
        if (src.includes('gl_FragColor')) {
            return src.replace(/gl_FragColor\s*=\s*([^;]+);/g,
                `{ vec4 _sdt = $1; ${snip} gl_FragColor = _sdt; }`);
        }
        if (!/gl_Position/.test(src)) {
            const m = src.match(/\bout\s+(?:highp\s+|mediump\s+|lowp\s+)?vec4\s+(\w+)\s*;/);
            if (m) {
                const name = m[1];
                const re = new RegExp('\\b' + name + '\\s*=\\s*([^;]+);', 'g');
                let touched = false;
                const out = src.replace(re, (full, expr) => {
                    touched = true;
                    return `{ vec4 _sdt = ${expr}; ${snip} ${name} = _sdt; }`;
                });
                if (touched) return out;
            }
        }
        return src;
    }

    let unity = null;
    function captureUnity() {
        const t = setInterval(() => {
            if (PW.unityInstance) {
                unity = PW.unityInstance; PW.sdtUnity = unity; clearInterval(t);
                applyGameFX();
                const badge = document.getElementById('sdt-unity-status');
                if (badge) { badge.textContent = 'connected ✓'; badge.style.color = '#7CFC9A'; }
            }
        }, 500);
        setTimeout(() => clearInterval(t), 180000);
    }

    /* ================================================================
     *  Game FX + screenshot
     * ================================================================ */
    // Each preset = a CSS filter on the canvas (colour/tone) + an overlay
    // layer name (scanlines / vignette / grain — see the CSS above).
    const FX = {
        none:        { filter: '',                                                                          overlay: 'none' },
        noir:        { filter: 'grayscale(1) contrast(1.35) brightness(0.9)',                               overlay: 'noir' },
        crt:         { filter: 'contrast(1.12) saturate(1.15) brightness(1.02)',                            overlay: 'crt' },
        nightvision: { filter: 'grayscale(1) brightness(1.5) sepia(1) hue-rotate(55deg) saturate(6) contrast(1.25)', overlay: 'nightvision' },
        thermal:     { filter: 'url(#sdt-thermal) contrast(1.15) brightness(1.05)',                         overlay: 'thermal' },
        vaporwave:   { filter: 'saturate(1.8) hue-rotate(300deg) contrast(1.05) brightness(1.05)',          overlay: 'vaporwave' },
        dream:       { filter: 'saturate(1.4) contrast(0.92) brightness(1.08) blur(0.4px)',                 overlay: 'dream' },
        custom:      { filter: null,                                                                        overlay: 'none' },
    };
    const FX_ORDER = ['none', 'noir', 'crt', 'nightvision', 'thermal', 'vaporwave', 'dream', 'custom'];
    const FX_LABELS = { none: 'None', noir: 'Noir', crt: 'CRT', nightvision: 'Night Vision', thermal: 'Thermal', vaporwave: 'Vaporwave', dream: 'Dream', custom: 'Custom' };

    function currentFilter() {
        const key = S.get('gameFx');
        if (key === 'custom') return `hue-rotate(${S.get('fxHue')}deg) saturate(${S.get('fxSat')}) invert(${S.get('fxInvert')})`;
        return (FX[key] || FX.none).filter;
    }
    function injectSVGFilters() {
        if (document.getElementById('sdt-svg-filters')) return;
        const holder = el('div', { id: 'sdt-svg-filters', className: 'sdt' }, { position: 'absolute', width: '0', height: '0', overflow: 'hidden' });
        holder.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><defs>
          <filter id="sdt-thermal" color-interpolation-filters="sRGB">
            <feColorMatrix type="matrix" values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 1 0"/>
            <feComponentTransfer>
              <feFuncR type="table" tableValues="0 0.25 0.65 0.95 1 1 1"/>
              <feFuncG type="table" tableValues="0 0 0.2 0.55 0.9 1 1"/>
              <feFuncB type="table" tableValues="0.2 0.55 0.5 0.2 0.05 0.45 1"/>
            </feComponentTransfer>
          </filter>
        </defs></svg>`;
        (document.body || document.documentElement).appendChild(holder);
    }
    function ensureOverlay() {
        const host = document.getElementById('playerContainer');
        if (!host) return null;
        let ov = document.getElementById('sdt-fx-overlay');
        if (!ov) { ov = el('div', { id: 'sdt-fx-overlay', className: 'sdt' }); host.appendChild(ov); }
        else if (ov.parentElement !== host) host.appendChild(ov);
        return ov;
    }
    function applyGameFX() {
        const f = currentFilter();
        let st = document.getElementById('sdt-game-fx');
        if (!st) { st = el('style', { id: 'sdt-game-fx' }); document.head.appendChild(st); }
        st.textContent = f ? `#unity-canvas, #sdt-ascii, video.video { filter: ${f} !important; }` : '';
        const ov = ensureOverlay();
        if (ov) ov.setAttribute('data-fx', (FX[S.get('gameFx')] || FX.none).overlay);
    }
    function applyEdgeBlur() {
        const host = document.getElementById('playerContainer');
        if (!host) return;
        let bl = document.getElementById('sdt-blur');
        if (S.get('edgeBlur')) {
            if (!bl) { bl = el('div', { id: 'sdt-blur', className: 'sdt' }); host.appendChild(bl); }
            else if (bl.parentElement !== host) host.appendChild(bl);
            bl.style.setProperty('--sdt-eb', S.get('edgeBlurAmt') + 'px');
            bl.style.display = 'block';
        } else if (bl) { bl.style.display = 'none'; }
    }
    function screenshot() {
        const canvas = document.getElementById('unity-canvas');
        if (!canvas || !canvas.width) { alert('Load a level first — no game canvas yet.'); return; }
        try {
            const shot = Ascii.frame() || canvas;      // ASCII layer if it's showing, else the raw game
            const out = el('canvas'); out.width = shot.width; out.height = shot.height;
            const ctx = out.getContext('2d');
            const f = currentFilter(); if (f) ctx.filter = f;
            ctx.drawImage(shot, 0, 0);
            el('a', { href: out.toDataURL('image/png'), download: 'shredsauce_' + Date.now() + '.png' }).click();
        } catch (e) { alert('Screenshot failed (browser blocked reading the canvas). Try reloading first.'); console.error('SDT screenshot:', e); }
    }

    /* ================================================================
     *  ASCII mode — the live game redrawn as text
     * ================================================================
     *  A second WebGL canvas sits over the game. Every frame the game
     *  canvas is uploaded as a texture; a fragment shader splits the
     *  screen into character cells, averages each cell's colour, and
     *  picks a glyph from an atlas sorted dark → bright. The atlas is
     *  rasterised at the exact on-screen cell size, so glyphs stay crisp
     *  at every density. One draw call, so it is cheap at any cell size.
     * ================================================================ */
    const ASCII_SETS = {
        classic:  ' .:-=+*#%@',
        detailed: ' .\'`^",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
        blocks:   ' ░▒▓█',
        binary:   ' 01',
        matrix:   ' ｦｱｳｴｵｶｷｹｺｻｼｽｾｿﾀﾂﾃﾅﾆﾇﾈﾊﾋﾎﾏﾐﾑﾒﾓﾔﾕﾗﾘﾜ0123456789:.=*+-<>|',
        dots:     ' .·:•●',
        lines:    ' .-~/\\|+=#',
    };
    const ASCII_SET_LABELS = [['classic', 'Classic'], ['detailed', 'Detailed'], ['blocks', 'Blocks'], ['binary', 'Binary'],
        ['matrix', 'Matrix'], ['dots', 'Dots'], ['lines', 'Lines'], ['custom', 'Custom…']];
    const ASCII_TINTS = { green: '#33ff66', amber: '#ffb000', white: '#f2f2f2' };
    const ASCII_COLOR_LABELS = [['game', 'Game colours'], ['green', 'Green phosphor'], ['amber', 'Amber'],
        ['white', 'White'], ['accent', 'Theme accent'], ['custom', 'Custom…']];

    // One-click looks. Each is layered on ASCII_BASE so presets fully reset each other.
    const ASCII_BASE = { asciiGap: 0, asciiAspect: 0.6, asciiContrast: 1.2, asciiBright: 0, asciiInvert: false,
        asciiBleed: 0, asciiCellBg: 0, asciiEdge: 0, asciiRain: false };
    const ASCII_PRESETS = [
        ['Classic',   { asciiSet: 'classic',  asciiColor: 'white',  asciiSize: 10, asciiBoost: 0.3 }],
        ['Colour',    { asciiSet: 'detailed', asciiColor: 'game',   asciiSize: 9,  asciiBoost: 0.65, asciiCellBg: 0.12, asciiEdge: 0.3 }],
        ['HD',        { asciiSet: 'detailed', asciiColor: 'game',   asciiSize: 5,  asciiBoost: 0.8,  asciiCellBg: 0.2 }],
        ['Chunky',    { asciiSet: 'classic',  asciiColor: 'game',   asciiSize: 20, asciiBoost: 0.6,  asciiCellBg: 0.1 }],
        ['Matrix',    { asciiSet: 'matrix',   asciiColor: 'green',  asciiSize: 12, asciiBoost: 0.15, asciiContrast: 1.4, asciiRain: true }],
        ['Terminal',  { asciiSet: 'classic',  asciiColor: 'amber',  asciiSize: 10, asciiBoost: 0.25, asciiCellBg: 0.1 }],
        ['Blocks',    { asciiSet: 'blocks',   asciiColor: 'game',   asciiSize: 8,  asciiBoost: 0.9,  asciiAspect: 1 }],
        ['Binary',    { asciiSet: 'binary',   asciiColor: 'accent', asciiSize: 10, asciiBoost: 0.2,  asciiEdge: 0.4 }],
        ['Blueprint', { asciiSet: 'lines',    asciiColor: 'custom', asciiTint: '#66b3ff', asciiSize: 9, asciiBoost: 0.35, asciiCellBg: 0.18, asciiEdge: 1 }],
        ['Ghost',     { asciiSet: 'detailed', asciiColor: 'game',   asciiSize: 8,  asciiBoost: 1,    asciiBleed: 0.45 }],
    ];

    const Ascii = (() => {
        // SDT_NO_INJECT keeps this script's own shader-injection hook off these.
        const VS = `// SDT_NO_INJECT
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
        const FS = `// SDT_NO_INJECT
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uGame;
uniform sampler2D uAtlas;
uniform vec2 uRes;
uniform vec2 uCell;
uniform vec3 uTint;
uniform float uN, uGlyphW, uGap, uMono, uBoost, uContrast, uBright, uInvert, uBleed, uCellBg, uEdge, uRain, uTime;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 cell = floor(fc / uCell);
  vec2 local = fract(fc / uCell);
  vec2 cuv = uCell / uRes;
  vec2 mid = (cell + 0.5) * cuv;
  vec2 q = 0.25 * cuv;
  // 4-tap average so a cell shows its area, not one flickering pixel
  vec3 c = 0.25 * (texture2D(uGame, mid + q).rgb + texture2D(uGame, mid - q).rgb
                 + texture2D(uGame, mid + vec2(q.x, -q.y)).rgb + texture2D(uGame, mid + vec2(-q.x, q.y)).rgb);
  float l = luma(c);
  if (uEdge > 0.0) {
    float lx = luma(texture2D(uGame, mid + vec2(cuv.x, 0.0)).rgb);
    float ly = luma(texture2D(uGame, mid + vec2(0.0, cuv.y)).rgb);
    l += uEdge * 2.5 * (abs(l - lx) + abs(l - ly));
  }
  l = clamp((l - 0.5) * uContrast + 0.5 + uBright, 0.0, 1.0);
  l = mix(l, 1.0 - l, uInvert);

  // falling "digital rain": each column gets its own speed and phase
  float glow = 1.0;
  float head = 0.0;
  if (uRain > 0.5) {
    float h = fract(sin(cell.x * 12.9898) * 43758.5453);
    float rows = uRes.y / uCell.y;
    float t = fract(-cell.y / rows * (0.7 + h * 1.3) - uTime * (0.12 + h * 0.3) + h * 13.0);
    float t3 = t * t * t;
    glow = 0.12 + 1.25 * t3;
    head = smoothstep(0.96, 1.0, t);
    l = max(l, 0.55 * t3);
  }

  float idx = min(floor(l * uN), uN - 1.0);
  vec2 g = (local - 0.5) * (1.0 + uGap) + 0.5;
  float inside = step(0.0, g.x) * step(g.x, 1.0) * step(0.0, g.y) * step(g.y, 1.0);
  float gx = clamp(g.x, 0.5 / uGlyphW, 1.0 - 0.5 / uGlyphW);
  float m = texture2D(uAtlas, vec2((idx + gx) / uN, clamp(g.y, 0.0, 1.0))).r * inside;

  vec3 ink = uMono > 0.5
    ? uTint * mix(l, 1.0, uBoost)
    : mix(c, c / max(max(c.r, max(c.g, c.b)), 0.12), uBoost);
  ink = ink * glow + head * vec3(0.6, 0.8, 0.65);
  vec3 under = (uMono > 0.5 ? uTint * l : c) * uCellBg * glow
             + texture2D(uGame, fc / uRes).rgb * uBleed;
  gl_FragColor = vec4(mix(under, ink, m), 1.0);
}`;

        let cv = null, gl = null, U = {}, texGame = null, texAtlas = null;
        let raf = 0, cfg = null, atlasKey = '', atlasN = 1, atlasGW = 1, dead = false, lastStatus = '';

        function readCfg() {
            const mode = S.get('asciiColor');
            const hex = mode === 'accent' ? S.get('accentColor') : mode === 'custom' ? S.get('asciiTint') : ASCII_TINTS[mode];
            const tint = hexToRgb(hex || '#ffffff');
            const setKey = S.get('asciiSet');
            let chars = setKey === 'custom' ? S.get('asciiCustom') : ASCII_SETS[setKey];
            chars = Array.from(new Set(Array.from(String(chars || '')))).slice(0, 96);
            if (chars.length < 2) chars = Array.from(ASCII_SETS.classic);
            return {
                on: S.get('ascii'), force: S.get('asciiForce'), chars,
                mono: mode === 'game' ? 0 : 1, tint: [tint.r / 255, tint.g / 255, tint.b / 255],
                size: clamp(S.get('asciiSize'), 3, 48), aspect: clamp(S.get('asciiAspect'), 0.35, 1.2),
                gap: clamp(S.get('asciiGap'), -0.3, 1.5), boost: clamp(S.get('asciiBoost'), 0, 1),
                contrast: clamp(S.get('asciiContrast'), 0.2, 4), bright: clamp(S.get('asciiBright'), -1, 1),
                invert: S.get('asciiInvert') ? 1 : 0, bleed: clamp(S.get('asciiBleed'), 0, 1),
                cellBg: clamp(S.get('asciiCellBg'), 0, 1), edge: clamp(S.get('asciiEdge'), 0, 2),
                rain: S.get('asciiRain') ? 1 : 0,
            };
        }

        function status(text, good) {
            if (text === lastStatus) return;
            lastStatus = text;
            const b = document.getElementById('sdt-ascii-status');
            if (b) { b.textContent = text; b.style.color = good ? '#7CFC9A' : '#ffcc66'; }
        }

        function setup() {
            cv = el('canvas', { id: 'sdt-ascii', className: 'sdt' });
            const attrs = { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' };
            gl = cv.getContext('webgl', attrs) || cv.getContext('experimental-webgl', attrs);
            if (!gl) throw new Error('WebGL unavailable');
            const compile = (type, src) => {
                const s = gl.createShader(type);
                gl.shaderSource(s, src); gl.compileShader(s);
                if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
                return s;
            };
            const prog = gl.createProgram();
            gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
            gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
            gl.linkProgram(prog);
            if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
            gl.useProgram(prog);
            ['uGame', 'uAtlas', 'uRes', 'uCell', 'uTint', 'uN', 'uGlyphW', 'uGap', 'uMono', 'uBoost', 'uContrast',
                'uBright', 'uInvert', 'uBleed', 'uCellBg', 'uEdge', 'uRain', 'uTime']
                .forEach(n => { U[n] = gl.getUniformLocation(prog, n); });
            // one oversized triangle covers the viewport
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
            const loc = gl.getAttribLocation(prog, 'p');
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            const mkTex = unit => {
                const t = gl.createTexture();
                gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                return t;
            };
            texGame = mkTex(0); texAtlas = mkTex(1);
            gl.uniform1i(U.uGame, 0); gl.uniform1i(U.uAtlas, 1);
        }

        // Draw one glyph, white on black, filling a gw × gh box.
        function drawGlyph(ctx, ch, gw, gh, font, mWidth) {
            ctx.fillStyle = '#000'; ctx.fillRect(0, 0, gw, gh);
            ctx.fillStyle = '#fff';
            if (ch === '█') { ctx.fillRect(0, 0, gw, gh); return; }
            if (ch === '░' || ch === '▒' || ch === '▓') {
                // shade blocks drawn as real dither patterns so neighbouring cells tile seamlessly
                const px = Math.max(1, Math.round(gh / 12));
                for (let y = 0, iy = 0; y < gh; y += px, iy++) {
                    for (let x = 0, ix = 0; x < gw; x += px, ix++) {
                        const light = (ix + 2 * iy) % 4 === 0;
                        const fill = ch === '▒' ? (ix + iy) % 2 === 0 : ch === '░' ? light : !light;
                        if (fill) ctx.fillRect(x, y, px, px);
                    }
                }
                return;
            }
            ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            const w = ctx.measureText(ch).width || 1;
            let sx = clamp(gw * 0.94 / mWidth, 0.3, 1.5);       // fit the font's advance to the cell
            if (w * sx > gw * 0.98) sx = gw * 0.98 / w;          // squeeze wide fallback glyphs
            ctx.save();
            ctx.translate(gw / 2, gh / 2 + gh * 0.03);
            ctx.scale(sx, 1);
            ctx.fillText(ch, 0, 0);
            ctx.restore();
        }

        // (Re)build the glyph atlas when the charset or the on-screen cell size changes.
        function buildAtlas(cw, ch) {
            const key = cfg.chars.join('') + '|' + cw + '|' + ch + '|' + cfg.gap;
            if (key === atlasKey) return;
            atlasKey = key;
            const n = cfg.chars.length;
            const gh = clamp(Math.round(ch / (1 + cfg.gap)), 3, 160);
            const gw = clamp(Math.round(cw / (1 + cfg.gap)), 2, Math.floor(4096 / n));
            const font = `700 ${Math.max(4, gh * 0.86)}px ui-monospace, "Cascadia Mono", "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", "MS Gothic", monospace`;
            const scratch = el('canvas'); scratch.width = gw; scratch.height = gh;
            const sctx = scratch.getContext('2d', { willReadFrequently: true });
            sctx.font = font;
            const mWidth = sctx.measureText('M').width || gw;
            // rasterise each glyph, measure its ink, then order dark → bright
            const glyphs = cfg.chars.map(c => {
                drawGlyph(sctx, c, gw, gh, font, mWidth);
                const img = sctx.getImageData(0, 0, gw, gh);
                let ink = 0;
                for (let i = 0; i < img.data.length; i += 4) ink += img.data[i];
                return { img, ink };
            }).sort((a, b) => a.ink - b.ink);
            const atlas = el('canvas'); atlas.width = gw * n; atlas.height = gh;
            const actx = atlas.getContext('2d');
            glyphs.forEach((g, i) => actx.putImageData(g.img, i * gw, 0));
            gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texAtlas);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
            atlasN = n; atlasGW = gw;
        }

        function hide() { if (cv) cv.style.display = 'none'; }

        // Draw one frame. Returns true if the ASCII layer is showing.
        function draw() {
            if (dead) return false;
            const host = document.getElementById('playerContainer');
            const src = document.getElementById('unity-canvas');
            const live = host && src && src.width > 0 && src.offsetWidth > 0 && (cfg.force || unity || PW.unityInstance);
            if (!live) { hide(); status('waiting for game…', false); return false; }
            try {
                if (!cv) setup();
                if (cv.parentElement !== host) host.appendChild(cv);
                cv.style.display = 'block';
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                const W = Math.max(1, Math.round(host.clientWidth * dpr)), H = Math.max(1, Math.round(host.clientHeight * dpr));
                if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
                const ch = Math.max(3, Math.round(cfg.size * dpr)), cw = Math.max(2, Math.round(ch * cfg.aspect));
                buildAtlas(cw, ch);
                gl.viewport(0, 0, W, H);
                gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texGame);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
                gl.uniform2f(U.uRes, W, H); gl.uniform2f(U.uCell, cw, ch);
                gl.uniform3f(U.uTint, cfg.tint[0], cfg.tint[1], cfg.tint[2]);
                gl.uniform1f(U.uN, atlasN); gl.uniform1f(U.uGlyphW, atlasGW);
                gl.uniform1f(U.uGap, cfg.gap); gl.uniform1f(U.uMono, cfg.mono); gl.uniform1f(U.uBoost, cfg.boost);
                gl.uniform1f(U.uContrast, cfg.contrast); gl.uniform1f(U.uBright, cfg.bright); gl.uniform1f(U.uInvert, cfg.invert);
                gl.uniform1f(U.uBleed, cfg.bleed); gl.uniform1f(U.uCellBg, cfg.cellBg); gl.uniform1f(U.uEdge, cfg.edge);
                gl.uniform1f(U.uRain, cfg.rain); gl.uniform1f(U.uTime, (performance.now() / 1000) % 4096);
                gl.drawArrays(gl.TRIANGLES, 0, 3);
                status(Math.floor(W / cw) + ' × ' + Math.floor(H / ch) + ' chars', true);
                return true;
            } catch (e) {
                dead = true; hide(); status('failed — see console', false);
                console.error('SDT ascii:', e);
                return false;
            }
        }

        function loop() {
            raf = 0;
            if (!cfg || !cfg.on || dead) return;
            raf = requestAnimationFrame(loop);
            draw();
        }

        return {
            // Re-read settings and start/stop the render loop.
            apply() {
                cfg = readCfg();
                if (!cfg.on) { hide(); status('off', false); return; }
                if (!raf && !dead) loop();
            },
            // For the screenshot button: a freshly drawn ASCII canvas, or null if not showing.
            frame() { return cfg && cfg.on && draw() ? cv : null; },
        };
    })();

    /* ================================================================
     *  ASCII panel
     * ================================================================ */
    let asciiP;
    function toggleAscii() { if (!asciiP) asciiP = buildAscii(); asciiP.toggle(); }
    function buildAscii() {
        const p = makePanel({ id: 'gheat-ascii-hud', title: '🔠 ASCII Mode', width: 330 });
        const b = p.body;
        const syncers = [];                         // each control registers how to refresh itself from S
        const sync = () => syncers.forEach(f => f());
        const commit = (key, value) => { S.set(key, value); Ascii.apply(); };

        const head = el('div', { className: 'sdt-row spread' });
        const power = el('button', { className: 'sdt-btn' }, { flex: '1' });
        power.onclick = () => { commit('ascii', !S.get('ascii')); sync(); };
        syncers.push(() => { const on = S.get('ascii'); power.textContent = on ? 'ASCII on — click to turn off' : 'Turn ASCII on'; power.classList.toggle('on', on); });
        head.append(power, el('span', { id: 'sdt-ascii-status', className: 'sdt-badge', textContent: 'off' }, { color: '#ffcc66', whiteSpace: 'nowrap' }));
        b.appendChild(head);

        b.appendChild(sec('Looks'));
        const grid = el('div', { className: 'sdt-grid' });
        ASCII_PRESETS.forEach(([label, values]) => {
            const btn = el('button', { className: 'sdt-btn', textContent: label });
            btn.onclick = () => {
                Object.entries({ ...ASCII_BASE, ...values }).forEach(([k, v]) => S.set(k, v));
                S.set('ascii', true); Ascii.apply(); sync();
            };
            grid.appendChild(btn);
        });
        b.appendChild(grid);

        const slider = (label, key, min, max, step, fmt) => {
            const row = el('div', { className: 'sdt-row spread' });
            const r = el('input', { className: 'sdt-range', type: 'range', min, max, step }, { width: '118px' });
            const val = el('span', { className: 'sdt-badge' }, { minWidth: '46px', textAlign: 'center' });
            const show = () => { val.textContent = fmt(Number(r.value)); };
            r.addEventListener('input', () => { commit(key, r.value); show(); });
            syncers.push(() => { r.value = S.get(key); show(); });
            const wrap = el('div', { className: 'sdt-row' }, { margin: '0' }); wrap.append(r, val);
            row.append(el('span', { textContent: label }), wrap);
            return row;
        };
        const select = (label, key, options, after) => {
            const row = el('div', { className: 'sdt-row spread' });
            const s = el('select', { className: 'sdt-input' }, { width: '150px', flex: '0 0 auto' });
            options.forEach(([v, l]) => s.appendChild(el('option', { value: v, textContent: l })));
            s.addEventListener('change', () => { commit(key, s.value); if (after) after(); });
            syncers.push(() => { s.value = S.get(key); if (after) after(); });
            row.append(el('span', { textContent: label }), s);
            return row;
        };
        const check = (label, key) => {
            const l = el('label', { className: 'sdt-row' });
            const c = el('input', { className: 'sdt-check', type: 'checkbox' });
            c.addEventListener('change', () => commit(key, c.checked));
            syncers.push(() => { c.checked = S.get(key); });
            l.append(c, el('span', { textContent: label }));
            return l;
        };
        const pct = v => Math.round(v * 100) + '%';
        const px = v => v + 'px';
        const mult = v => v.toFixed(2) + '×';

        b.appendChild(hr());
        b.appendChild(sec('Characters'));
        const customSet = el('input', { className: 'sdt-input', type: 'text', placeholder: 'your characters, any order — e.g.  .oO@', maxLength: 96 });
        customSet.addEventListener('input', () => commit('asciiCustom', customSet.value));
        syncers.push(() => { customSet.value = S.get('asciiCustom'); });
        b.appendChild(select('Character set', 'asciiSet', ASCII_SET_LABELS, () => { customSet.style.display = S.get('asciiSet') === 'custom' ? 'block' : 'none'; }));
        b.appendChild(customSet);
        b.appendChild(slider('Size', 'asciiSize', 4, 32, 1, px));
        b.appendChild(slider('Spacing', 'asciiGap', -0.3, 1, 0.05, v => (v > 0 ? '+' : '') + Math.round(v * 100) + '%'));
        b.appendChild(slider('Width', 'asciiAspect', 0.4, 1, 0.05, mult));
        b.appendChild(hint('Smaller <b>Size</b> packs characters closer for more detail. <b>Spacing</b> opens gaps between them; below 0 they crowd together.'));

        b.appendChild(hr());
        b.appendChild(sec('Colour'));
        const tint = el('input', { className: 'sdt-color', type: 'color' });
        tint.addEventListener('input', () => commit('asciiTint', tint.value));
        syncers.push(() => { tint.value = S.get('asciiTint'); });
        const colourRow = select('Ink', 'asciiColor', ASCII_COLOR_LABELS, () => { tint.style.display = S.get('asciiColor') === 'custom' ? 'block' : 'none'; });
        colourRow.lastChild.style.width = '136px';
        const inkWrap = el('div', { className: 'sdt-row' }, { margin: '0' });
        inkWrap.append(tint, colourRow.lastChild); colourRow.appendChild(inkWrap);
        b.appendChild(colourRow);
        b.appendChild(slider('Vividness', 'asciiBoost', 0, 1, 0.05, pct));
        b.appendChild(slider('Contrast', 'asciiContrast', 0.5, 3, 0.05, mult));
        b.appendChild(slider('Brightness', 'asciiBright', -0.5, 0.5, 0.02, v => (v > 0 ? '+' : '') + Math.round(v * 100)));
        b.appendChild(slider('Outlines', 'asciiEdge', 0, 2, 0.05, pct));
        b.appendChild(check('Invert (dark areas get the heavy characters)', 'asciiInvert'));

        b.appendChild(hr());
        b.appendChild(sec('Behind the text'));
        b.appendChild(slider('Cell glow', 'asciiCellBg', 0, 1, 0.02, pct));
        b.appendChild(slider('Game bleed', 'asciiBleed', 0, 1, 0.05, pct));
        b.appendChild(check('Digital rain', 'asciiRain'));

        b.appendChild(hr());
        b.appendChild(check('Force on if stuck on “waiting for game”', 'asciiForce'));
        b.appendChild(hint('Stacks with <b>Game FX</b> — try CRT or Noir on top. The screenshot button captures the ASCII frame.'));

        sync();
        Ascii.apply();
        return p;
    }

    /* ================================================================
     *  Cheat typing
     * ================================================================ */
    function typeCheat(code) {
        const canvas = document.getElementById('unity-canvas');
        if (canvas) { try { canvas.focus(); } catch (_) {} }
        const targets = [canvas, document.body, document].filter(Boolean);
        let i = 0;
        const fireChar = ch => {
            const upper = ch.toUpperCase(), kc = upper.charCodeAt(0), isLetter = /[a-z]/i.test(ch);
            const base = { key: ch, code: isLetter ? 'Key' + upper : 'Digit' + ch, keyCode: kc, which: kc, bubbles: true, cancelable: true };
            targets.forEach(t => {
                t.dispatchEvent(new KeyboardEvent('keydown', base));
                t.dispatchEvent(new KeyboardEvent('keypress', { ...base, charCode: ch.charCodeAt(0), keyCode: ch.charCodeAt(0), which: ch.charCodeAt(0) }));
                t.dispatchEvent(new KeyboardEvent('keyup', base));
            });
        };
        const step = () => { if (i < code.length) { fireChar(code[i++]); setTimeout(step, 45); } };
        step();
    }

    /* ================================================================
     *  makePanel — hardened floating panel component
     * ================================================================
     *  Pixel positioning (no transform for placement), pointer-capture
     *  drag, and clamp-to-viewport on drag + resize so a panel can never
     *  be dragged off-screen or "lost".
     * ================================================================ */
    const openPanels = [];
    function makePanel({ id, title, width = 320 }) {
        const panel = el('div', { id, className: 'sdt sdt-hud' }, { width: width + 'px' });
        const head = el('div', { className: 'sdt-hud-head' });
        const titleEl = el('span', { textContent: title });
        const close = el('button', { className: 'sdt-hud-close', textContent: '✕', title: 'Close' });
        const body = el('div', { className: 'sdt-hud-body' });
        head.append(titleEl, close);
        panel.append(head, body);
        document.body.appendChild(panel);

        let placed = false;

        function apply(left, top) {
            const w = panel.offsetWidth, h = panel.offsetHeight;
            // Keep the entire panel on-screen with an 8px margin. If it's
            // taller/wider than the viewport, pin to the top/left margin.
            const maxLeft = Math.max(8, innerWidth - w - 8);
            const maxTop  = Math.max(8, innerHeight - h - 8);
            panel.style.left = clamp(left, 8, maxLeft) + 'px';
            panel.style.top  = clamp(top, 8, maxTop) + 'px';
        }
        function center() {
            apply((innerWidth - panel.offsetWidth) / 2, (innerHeight - panel.offsetHeight) / 2);
        }
        function reclamp() {
            if (panel.style.display === 'none') return;
            apply(parseFloat(panel.style.left) || 0, parseFloat(panel.style.top) || 0);
        }

        // Drag via pointer capture on the header.
        head.addEventListener('pointerdown', e => {
            if (e.button !== 0 || e.target.closest('button, input, select, textarea, a, label')) return;
            e.preventDefault();
            head.setPointerCapture(e.pointerId);
            const sx = e.clientX, sy = e.clientY;
            const l0 = parseFloat(panel.style.left) || 0, t0 = parseFloat(panel.style.top) || 0;
            const move = ev => apply(l0 + (ev.clientX - sx), t0 + (ev.clientY - sy));
            const up = () => {
                try { head.releasePointerCapture(e.pointerId); } catch (_) {}
                head.removeEventListener('pointermove', move);
                head.removeEventListener('pointerup', up);
                head.removeEventListener('pointercancel', up);
            };
            head.addEventListener('pointermove', move);
            head.addEventListener('pointerup', up);
            head.addEventListener('pointercancel', up);
        });

        window.addEventListener('resize', reclamp);

        const ctrl = {
            body, titleEl, panel,
            isOpen: () => panel.classList.contains('in'),
            show() {
                panel.style.display = 'flex';
                if (!placed) { placed = true; center(); } else reclamp();
                requestAnimationFrame(() => panel.classList.add('in'));
                if (!openPanels.includes(ctrl)) openPanels.push(ctrl);
            },
            hide() {
                panel.classList.remove('in');
                setTimeout(() => { panel.style.display = 'none'; }, 180);
                const i = openPanels.indexOf(ctrl); if (i >= 0) openPanels.splice(i, 1);
            },
            toggle(force) { (force === undefined ? !ctrl.isOpen() : force) ? ctrl.show() : ctrl.hide(); },
        };
        close.onclick = () => ctrl.hide();
        return ctrl;
    }

    // Small DOM builders for panel contents.
    const sec  = txt => el('div', { className: 'sdt-sec', textContent: txt });
    const hint = html => { const d = el('div', { className: 'sdt-hint' }); d.innerHTML = html; return d; };
    const hr   = () => el('hr', { className: 'sdt-hr' });

    /* ================================================================
     *  Cheats panel
     * ================================================================ */
    let cheatsP;
    function toggleCheats() { if (!cheatsP) cheatsP = buildCheats(); cheatsP.toggle(); }
    function buildCheats() {
        const p = makePanel({ id: 'gheat-cheats-hud', title: '😎 Cheats', width: 360 });
        p.body.appendChild(hint('Click a cheat and it gets typed into the game for you.<br><b>Load a level & click the game first.</b> Faded = no longer works.'));
        CHEATS.forEach(([cat, list]) => {
            p.body.appendChild(sec(cat));
            const grid = el('div', { className: 'sdt-grid' });
            list.forEach(([code, desc, dnw]) => {
                const b = el('button', { className: 'sdt-btn sdt-chip' + (dnw ? ' dnw' : ''), textContent: code, title: desc + (dnw ? ' (broken)' : '') });
                b.onclick = () => { typeCheat(code); b.textContent = '✓ ' + code; setTimeout(() => { b.textContent = code; }, 1000); };
                grid.appendChild(b);
            });
            p.body.appendChild(grid);
        });
        p.body.appendChild(sec('Custom'));
        const fpsRow = el('div', { className: 'sdt-row' });
        const fps = el('input', { className: 'sdt-num', type: 'number', value: '60', title: 'FPS' }, { width: '76px', flex: '0 0 auto' });
        const fpsBtn = el('button', { className: 'sdt-btn', textContent: 'targetfps' }, { flex: '1' });
        fpsBtn.onclick = () => typeCheat('targetfps' + (fps.value || '60'));
        fpsRow.append(fps, fpsBtn); p.body.appendChild(fpsRow);
        const typeRow = el('div', { className: 'sdt-row' });
        const inp = el('input', { className: 'sdt-input', type: 'text', placeholder: 'type any code…' });
        const send = el('button', { className: 'sdt-btn', textContent: 'Send' }, { flex: '0 0 auto' });
        const go = () => { if (inp.value.trim()) typeCheat(inp.value.trim()); };
        send.onclick = go; inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
        typeRow.append(inp, send); p.body.appendChild(typeRow);
        return p;
    }

    /* ================================================================
     *  Game FX panel
     * ================================================================ */
    let fxP;
    function toggleFx() { if (!fxP) fxP = buildFx(); fxP.toggle(); }
    function buildFx() {
        const p = makePanel({ id: 'gheat-fx-hud', title: '✨ Game FX', width: 320 });

        p.body.appendChild(sec('Recolour the live game'));
        const presets = FX_ORDER.map(k => [k, FX_LABELS[k]]);
        const grid = el('div', { className: 'sdt-grid' });
        const btns = {};
        presets.forEach(([key, label]) => {
            const b = el('button', { className: 'sdt-btn' + (S.get('gameFx') === key ? ' on' : ''), textContent: label });
            b.onclick = () => {
                S.set('gameFx', key); applyGameFX();
                Object.values(btns).forEach(x => x.classList.remove('on'));
                b.classList.add('on');
                custom.style.display = key === 'custom' ? 'block' : 'none';
            };
            btns[key] = b; grid.appendChild(b);
        });
        p.body.appendChild(grid);

        const custom = el('div', {}, { display: S.get('gameFx') === 'custom' ? 'block' : 'none', marginTop: '4px' });
        const slider = (label, key, min, max, step) => {
            const row = el('div', { className: 'sdt-row spread' });
            row.appendChild(el('span', { textContent: label }));
            const r = el('input', { className: 'sdt-range', type: 'range', min, max, step, value: S.get(key) });
            r.addEventListener('input', () => { S.set(key, r.value); if (S.get('gameFx') === 'custom') applyGameFX(); });
            row.appendChild(r); return row;
        };
        custom.append(slider('Hue', 'fxHue', -180, 180, 1), slider('Saturation', 'fxSat', 0, 3, 0.05), slider('Invert', 'fxInvert', 0, 1, 0.05));
        p.body.appendChild(custom);

        p.body.appendChild(hr());
        p.body.appendChild(sec('Cinematic'));
        const ebRow = el('div', { className: 'sdt-row spread' });
        const ebL = el('label', { className: 'sdt-row' });
        const ebChk = el('input', { className: 'sdt-check', type: 'checkbox', checked: S.get('edgeBlur') });
        ebL.append(ebChk, el('span', { textContent: 'Edge blur (lens)' }));
        const ebRng = el('input', { className: 'sdt-range', type: 'range', min: 0, max: 24, step: 1, value: S.get('edgeBlurAmt') });
        ebChk.addEventListener('change', () => { S.set('edgeBlur', ebChk.checked); applyEdgeBlur(); });
        ebRng.addEventListener('input', () => { S.set('edgeBlurAmt', ebRng.value); applyEdgeBlur(); });
        ebRow.append(ebL, ebRng); p.body.appendChild(ebRow);

        p.body.appendChild(hr());
        const shot = el('button', { className: 'sdt-btn full', textContent: '📸 Screenshot game' });
        shot.onclick = screenshot; p.body.appendChild(shot);

        p.body.appendChild(hr());
        p.body.appendChild(sec('⚡ WebGL injection'));
        p.body.appendChild(hint('Recolours the actual render. Experimental — if the game goes black, untick and reload.'));

        const skyRow = el('div', { className: 'sdt-row spread' });
        const skyL = el('label', { className: 'sdt-row' });
        const skyChk = el('input', { className: 'sdt-check', type: 'checkbox', checked: S.get('skyEnabled') });
        skyL.append(skyChk, el('span', { textContent: 'Override sky colour' }));
        const skyCol = el('input', { className: 'sdt-color', type: 'color', value: S.get('skyColor') });
        const syncSky = () => {
            S.set('skyEnabled', skyChk.checked); S.set('skyColor', skyCol.value);
            if (skyChk.checked) { const c = hexToRgb(skyCol.value); skyRGB = { r: c.r / 255, g: c.g / 255, b: c.b / 255 }; }
            else skyRGB = null;
        };
        skyChk.addEventListener('change', syncSky); skyCol.addEventListener('input', syncSky);
        skyRow.append(skyL, skyCol); p.body.appendChild(skyRow);

        const shRow = el('div', { className: 'sdt-row spread' });
        const shL = el('label', { className: 'sdt-row' });
        const shChk = el('input', { className: 'sdt-check', type: 'checkbox', checked: S.get('shaderFx') });
        shL.append(shChk, el('span', { textContent: 'Shader tint (reload to apply)' }));
        const shCol = el('input', { className: 'sdt-color', type: 'color', value: S.get('shaderColor') });
        shChk.addEventListener('change', () => { S.set('shaderFx', shChk.checked); shaderOn = shChk.checked; });
        shCol.addEventListener('input', () => S.set('shaderColor', shCol.value));
        shRow.append(shL, shCol); p.body.appendChild(shRow);

        const orL = el('label', { className: 'sdt-row' });
        const orChk = el('input', { className: 'sdt-check', type: 'checkbox', checked: S.get('deorange') });
        orChk.addEventListener('change', () => { S.set('deorange', orChk.checked); deorangeOn = orChk.checked; });
        orL.append(orChk, el('span', { textContent: 'In-game orange → grey (reload)' }));
        p.body.appendChild(orL);

        const efRow = el('div', { className: 'sdt-row spread' });
        efRow.appendChild(el('span', { textContent: 'Shader effect (reload)' }));
        const efSel = el('select', { className: 'sdt-input' }, { width: 'auto', flex: '0 0 auto' });
        [['none', 'None'], ['invert', 'Invert'], ['posterize', 'Toon'], ['duotone', 'Duotone'], ['rainbow', 'Rainbow'], ['redonly', 'Red only']]
            .forEach(([v, l]) => efSel.appendChild(el('option', { value: v, textContent: l, selected: S.get('shaderEffect') === v })));
        efSel.addEventListener('change', () => { S.set('shaderEffect', efSel.value); shaderEffect = efSel.value; });
        efRow.appendChild(efSel); p.body.appendChild(efRow);

        p.body.appendChild(hr());
        const cr = el('div', { className: 'sdt-row spread' });
        cr.append(sec('🎮 Unity bridge'), el('span', { id: 'sdt-unity-status', className: 'sdt-badge', textContent: unity ? 'connected ✓' : 'waiting…' }, { color: unity ? '#7CFC9A' : '#ffcc66' }));
        cr.firstChild.style.margin = '0';
        p.body.appendChild(cr);
        const objI = el('input', { className: 'sdt-input', value: 'BrowserCommunication', placeholder: 'GameObject' }, { marginBottom: '6px' });
        const mI = el('input', { className: 'sdt-input', value: 'ExternalChangeLanguage', placeholder: 'Method' }, { marginBottom: '6px' });
        const vI = el('input', { className: 'sdt-input', value: 'en', placeholder: 'Value' }, { marginBottom: '8px' });
        const send = el('button', { className: 'sdt-btn accent full', textContent: 'SendMessage →' });
        send.onclick = () => {
            if (!unity) { alert('Game not connected yet — load a level.'); return; }
            try { unity.SendMessage(objI.value, mI.value, vI.value); } catch (e) { alert('SendMessage failed: ' + e.message); }
        };
        p.body.append(objI, mI, vI, send);
        p.body.appendChild(hint('The instance is also at <b>window.sdtUnity</b> in the console.'));
        return p;
    }

    /* ================================================================
     *  Settings panel
     * ================================================================ */
    let settingsP;
    function toggleSettings() { if (!settingsP) settingsP = buildSettings(); settingsP.toggle(); }
    function buildSettings() {
        const p = makePanel({ id: 'gheat-settings-hud', title: '✦ Settings ✦', width: 300 });
        const b = p.body;

        b.appendChild(sec('Background'));
        const tintRow = el('div', { className: 'sdt-row spread' });
        tintRow.appendChild(el('span', { textContent: 'Tint' }));
        const tint = el('input', { className: 'sdt-color', type: 'color', value: S.get('themeColor') });
        tint.addEventListener('input', () => { S.set('themeColor', tint.value); applyTheme(); });
        tintRow.appendChild(tint); b.appendChild(tintRow);

        const opRow = el('div', { className: 'sdt-row spread' });
        opRow.appendChild(el('span', { textContent: 'Opacity' }));
        const opVal = el('span', { className: 'sdt-badge', textContent: S.get('bgOpacity') + '%' });
        const op = el('input', { className: 'sdt-range', type: 'range', min: 0, max: 100, step: 1, value: S.get('bgOpacity') });
        op.addEventListener('input', () => { S.set('bgOpacity', op.value); opVal.textContent = op.value + '%'; applyTheme(); });
        const opWrap = el('div', { className: 'sdt-row' }); opWrap.append(op, opVal);
        opRow.appendChild(opWrap); b.appendChild(opRow);
        b.appendChild(hint('Set opacity to <b>0%</b> for Zen browser transparency.'));

        b.appendChild(hr());
        b.appendChild(sec('Misc'));
        const check = (label, key) => {
            const l = el('label', { className: 'sdt-row' });
            const c = el('input', { className: 'sdt-check', type: 'checkbox', checked: S.get(key) });
            c.addEventListener('change', () => S.set(key, c.checked));
            l.append(c, el('span', { textContent: label })); return { l, c };
        };
        const anims = check('SLVSH animations', 'enableSlvshAnims');
        const stats = check('Save SLVSH score', 'saveSlvshStats');
        const orange = check('Orange accents → dark grey', 'orangeGrey');
        orange.c.addEventListener('change', applyOrangeGrey);
        b.append(anims.l, stats.l, orange.l);
        const dtRow = el('div', { className: 'sdt-row spread' });
        dtRow.appendChild(el('span', { textContent: '"Is it down?" timeout (ms)' }));
        const dt = el('input', { className: 'sdt-num', type: 'number', value: S.get('downTime') }, { width: '80px', flex: '0 0 auto' });
        dtRow.appendChild(dt); b.appendChild(dtRow);
        const volRow = el('div', { className: 'sdt-row spread' });
        volRow.appendChild(el('span', { textContent: 'Volume' }));
        const vol = el('input', { className: 'sdt-range', type: 'range', min: 0, max: 100, step: 1, value: S.get('siteVolume') });
        vol.addEventListener('input', () => { S.set('siteVolume', vol.value); applyVolume(); });
        volRow.appendChild(vol); b.appendChild(volRow);

        b.appendChild(hr());
        b.appendChild(sec('Page colour grade'));
        const grade = check('Enable', 'enableColorGrade');
        grade.c.addEventListener('change', applyColorGrade);
        b.appendChild(grade.l);
        const satRow = el('div', { className: 'sdt-row spread' });
        satRow.appendChild(el('span', { textContent: 'Saturation' }));
        const sat = el('input', { className: 'sdt-range', type: 'range', min: 0, max: 2, step: 0.1, value: S.get('saturation') });
        sat.addEventListener('input', () => { S.set('saturation', sat.value); applyColorGrade(); });
        satRow.appendChild(sat); b.appendChild(satRow);
        const hueRow = el('div', { className: 'sdt-row spread' });
        hueRow.appendChild(el('span', { textContent: 'Hue' }));
        const hue = el('input', { className: 'sdt-range', type: 'range', min: -180, max: 180, step: 1, value: S.get('hue') });
        hue.addEventListener('input', () => { S.set('hue', hue.value); applyColorGrade(); });
        hueRow.appendChild(hue); b.appendChild(hueRow);
        const cold = el('button', { className: 'sdt-btn full', textContent: 'Cold Preset ❄️' }, { marginTop: '6px' });
        cold.onclick = () => {
            S.set('enableColorGrade', true); S.set('saturation', 0.6); S.set('hue', -20);
            grade.c.checked = true; sat.value = 0.6; hue.value = -20; applyColorGrade();
        };
        b.appendChild(cold);

        b.appendChild(hr());
        const hub = el('button', { className: 'sdt-btn full', textContent: 'Shredhub' });
        hub.onclick = () => window.open('https://gheat.net/shredsauce', '_blank', 'noopener');
        b.appendChild(hub);
        b.appendChild(hint('Settings save live as you change them.'));
        return p;
    }

    /* ================================================================
     *  Boss key (fake Google Doc on "=")
     * ================================================================ */
    function installBossKey() {
        const docs = el('div', { id: 'fakedocs' }, {
            position: 'fixed', inset: '0', width: '100vw', height: '100vh', background: '#f1f3f4',
            zIndex: '2147483647', color: '#202124', fontFamily: 'Arial, sans-serif', display: 'none', overflowY: 'auto',
        });
        docs.innerHTML = `
      <div style="background:#fff;padding:10px 20px;border-bottom:1px solid #ddd;display:flex;align-items:center;">
        <div style="font-size:16px;font-weight:bold;margin-right:20px;">Untitled document</div>
        <div style="font-size:14px;color:#5f6368;">File&nbsp;&nbsp;Edit&nbsp;&nbsp;View&nbsp;&nbsp;Insert&nbsp;&nbsp;Format&nbsp;&nbsp;Tools&nbsp;&nbsp;Extensions&nbsp;&nbsp;Help</div>
      </div>
      <div style="display:flex;justify-content:center;margin-top:30px;">
        <div contenteditable="true" style="background:#fff;width:816px;min-height:1056px;box-shadow:0 0 8px rgba(0,0,0,0.2);padding:60px;font-size:14px;line-height:1.6;">Start typing your document here...</div>
      </div>`;
        document.body.appendChild(docs);
        let visible = false;
        const set = v => { visible = v; docs.style.display = v ? 'block' : 'none'; document.title = v ? 'Untitled document - Google Docs' : 'Shredsauce'; };
        window.addEventListener('keydown', e => {
            const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
            if (e.key === '=' && !e.repeat && !typing) set(!visible);
            if (e.key === 'Escape') {
                if (visible) set(false);
                else if (openPanels.length) openPanels[openPanels.length - 1].hide();
            }
        });
    }

    /* ================================================================
     *  Status / page decoration / cleanup
     * ================================================================ */
    function checkStatus() {
        const btn = document.getElementById('btnIsItDown');
        if (!btn || typeof GM_xmlhttpRequest === 'undefined') return;
        const label = btn.querySelector('.lbl') || btn;
        label.textContent = 'Checking…';
        GM_xmlhttpRequest({
            method: 'GET', url: 'https://shredsauce.com/test.php', timeout: S.get('downTime'),
            onload: () => { label.textContent = 'Status: UP ✅'; },
            ontimeout: () => { label.textContent = 'Status: DOWN ❌'; },
            onerror: err => { label.textContent = 'Status: DOWN ❌'; console.error('SDT status:', err); },
        });
    }

    function decoratePage() {
        document.head.appendChild(el('link', { rel: 'icon', type: 'image/png', href: 'https://raw.githubusercontent.com/Gheat1/Gheat.net/refs/heads/main/favicon.png' }));
        document.body.appendChild(el('a', { id: 'gheat-message', href: 'https://gheat.net/shredsauce', target: '_blank', rel: 'noopener', textContent: 'gheat.net/shredsauce — Gheat' }));

        const titleDiv = document.querySelector('.updateTitle');
        if (titleDiv) titleDiv.textContent = '';
        const msg = document.querySelector('.text');
        if (msg) {
            msg.innerHTML = `<em>gheat.net/shredsauce</em><br><em>April 6 2025</em><br><br>Thank you for using my theme<br><br>- Gheat`;
            const yt = el('div', { id: 'butta-edit' }, { color: '#fff' });
            yt.innerHTML = `
        <h2 style="margin-bottom:10px;font-size:16px;text-align:left;">Butta Park shredsauce edit by Gheat</h2>
        <div style="width:520px;max-width:100%;aspect-ratio:16/9;">
          <iframe width="520" height="292" style="width:100%;height:100%;" src="https://www.youtube.com/embed/moFxyVw-L78"
            title="YouTube video player" frameborder="0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>
        </div>`;
            msg.appendChild(yt);
        }
        const video = document.querySelector('video.video');
        const source = video && video.querySelector('source');
        if (source) { source.src = 'https://files.catbox.moe/nmgerh.mp4'; video.load(); }
    }

    function installCleanup() {
        const ALLOWED = new Set(['webContainer', 'mobileContainer', 'gheat-message', 'gheat-menu',
            'gheat-cheats-hud', 'gheat-fx-hud', 'gheat-ascii-hud', 'gheat-settings-hud', 'fakedocs', 'sdt-svg-filters']);
        const nuke = () => { for (const c of [...document.body.children]) if (!ALLOWED.has(c.id)) c.remove(); };
        setTimeout(() => { nuke(); new MutationObserver(nuke).observe(document.body, { childList: true }); }, 2500);
    }

    /* ================================================================
     *  SLVSH
     * ================================================================ */
    function wireSlvsh(menu) {
        const p1 = menu.querySelector('#p1Letters'), p2 = menu.querySelector('#p2Letters');
        const stats = menu.querySelector('#slvshScoreStats'), val = menu.querySelector('#scoreValue');
        const panel = menu.querySelector('#gheat-slvsh-section');
        const bump = () => { if (!S.get('enableSlvshAnims')) return; panel.style.transition = 'transform .4s ease'; panel.style.transform = 'scale(1.1)'; setTimeout(() => { panel.style.transform = 'scale(1)'; }, 400); };
        const setScore = n => { if (S.get('saveSlvshStats')) S.set('slvshScore', n); val.textContent = n; stats.style.display = 'block'; return n; };
        let score = S.get('saveSlvshStats') ? S.get('slvshScore') : 0;
        const add = span => {
            if (span.textContent.length < 5) span.textContent += 'SLVSH'[span.textContent.length];
            if (p1.textContent.length >= 5) { score = setScore(score + 1); p1.textContent = ''; bump(); }
            if (p2.textContent.length >= 5) { score = setScore(score - 1); p2.textContent = ''; }
        };
        menu.querySelector('#slvshBtnPlus1').onclick = () => add(p1);
        menu.querySelector('#slvshBtnPlus2').onclick = () => add(p2);
        menu.querySelector('#slvshBtnMinus1').onclick = () => { p1.textContent = p1.textContent.slice(0, -1); };
        menu.querySelector('#slvshBtnMinus2').onclick = () => { p2.textContent = p2.textContent.slice(0, -1); };
        menu.querySelector('#btnSimulateWin').onclick = () => { score = setScore(score + 1); bump(); };
    }

    /* ================================================================
     *  Side menu
     * ================================================================ */
    function buildMenu() {
        const menu = el('div', { id: 'gheat-menu', className: 'sdt' });
        menu.innerHTML = `
      <div class="sdt-menu-title"><span>✦ Gheat Menu</span><button class="sdt-collapse" title="Collapse">–</button></div>
      <div class="sdt-menu-wrap">
        <button class="sdt-mbtn" id="mGameOnly"><span class="ic">🎮</span><span class="lbl">Game Only</span></button>
        <button class="sdt-mbtn" id="mCheats"><span class="ic">😎</span><span>Cheats</span></button>
        <button class="sdt-mbtn" id="mFx"><span class="ic">✨</span><span>Game FX</span></button>
        <button class="sdt-mbtn" id="mAscii"><span class="ic">🔠</span><span>ASCII</span></button>
        <button class="sdt-mbtn" id="mTools"><span class="ic">🛠</span><span>Tools</span></button>
        <div class="sdt-sub" id="toolsSub" style="display:none;">
          <button class="sdt-mbtn" id="btnCustomTextures"><span class="ic">🎨</span><span>Custom Textures</span></button>
          <button class="sdt-mbtn" id="btnIsItDown"><span class="ic">📡</span><span class="lbl">Status: checking…</span></button>
          <button class="sdt-mbtn" id="btnBeta"><span class="ic">🧪</span><span>Beta</span></button>
          <button class="sdt-mbtn" id="btnSettings"><span class="ic">⚙️</span><span>Settings</span></button>
        </div>
        <button class="sdt-mbtn" id="mSlvsh"><span class="ic">🏂</span><span>SLVSH</span></button>
        <div class="sdt-sub" id="slvshSub" style="display:none;">
          <div id="gheat-slvsh-section">
            <div style="margin:2px 0 6px;"><strong>Skier 1</strong> — <span id="p1Letters"></span></div>
            <div style="margin:2px 0 8px;"><strong>Skier 2</strong> — <span id="p2Letters"></span></div>
            <div class="sdt-grid" style="gap:6px;">
              <button class="sdt-btn" id="slvshBtnPlus1">SK1 +</button>
              <button class="sdt-btn" id="slvshBtnMinus1">SK1 −</button>
              <button class="sdt-btn" id="slvshBtnPlus2">SK2 +</button>
              <button class="sdt-btn" id="slvshBtnMinus2">SK2 −</button>
            </div>
            <button class="sdt-btn full" id="btnSimulateWin" style="margin-top:6px;color:#ffd54a;">Simulate Win</button>
            <div id="slvshScoreStats" style="margin-top:6px;font-size:13px;display:none;text-align:center;">Score: <span id="scoreValue">0</span></div>
          </div>
        </div>
      </div>`;
        document.body.appendChild(menu);
        requestAnimationFrame(() => setTimeout(() => menu.classList.add('in'), 150));

        const wrap = menu.querySelector('.sdt-menu-wrap');
        const collapse = menu.querySelector('.sdt-collapse');
        collapse.onclick = () => {
            const collapsed = menu.classList.toggle('collapsed');
            wrap.style.display = collapsed ? 'none' : 'block';
            collapse.textContent = collapsed ? '+' : '–';
            collapse.title = collapsed ? 'Expand' : 'Collapse';
        };
        const toggleSub = id => { const s = menu.querySelector(id); s.style.display = s.style.display === 'none' ? 'flex' : 'none'; };

        const go = menu.querySelector('#mGameOnly');
        const goLbl = go.querySelector('.lbl');
        const syncGo = () => { goLbl.textContent = S.get('gameOnly') ? 'Exit Game Only' : 'Game Only'; go.classList.toggle('on', S.get('gameOnly')); };
        syncGo();
        go.onclick = () => { S.set('gameOnly', !S.get('gameOnly')); applyGameOnly(); syncGo(); };

        menu.querySelector('#mCheats').onclick = toggleCheats;
        menu.querySelector('#mFx').onclick = toggleFx;
        menu.querySelector('#mAscii').onclick = toggleAscii;
        menu.querySelector('#mTools').onclick = () => toggleSub('#toolsSub');
        menu.querySelector('#mSlvsh').onclick = () => toggleSub('#slvshSub');
        menu.querySelector('#btnCustomTextures').onclick = () => window.open('https://gheat.net/shredsauce/tutorials', '_blank', 'noopener');
        menu.querySelector('#btnIsItDown').onclick = checkStatus;
        menu.querySelector('#btnBeta').onclick = () => { if (confirm('Switching to the Beta version will reload the page. Continue?')) window.location.href = 'https://shredsauce.com/beta'; };
        menu.querySelector('#btnSettings').onclick = toggleSettings;

        wireSlvsh(menu);
        checkStatus();
    }

    /* ================================================================
     *  Boot
     * ================================================================ */
    applyTheme();
    applyOrangeGrey();
    applyColorGrade();
    applyGameFX();
    if (S.get('skyEnabled')) { const c = hexToRgb(S.get('skyColor')); skyRGB = { r: c.r / 255, g: c.g / 255, b: c.b / 255 }; }

    ready(() => {
        applyGameOnly();
        decoratePage();
        installBossKey();
        installCleanup();
        injectSVGFilters();
        buildMenu();
        applyGameFX();      // attach the FX overlay to the player now that it exists
        applyEdgeBlur();
        Ascii.apply();
        applyVolume();
        captureUnity();
        setTimeout(applyVolume, 1200);
    });
})();
