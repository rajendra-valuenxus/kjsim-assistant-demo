/*
 * KJSIM admissions assistant (demo; v2 2 Dec 2026). One script tag on any page:
 *   <script src="http://localhost:8787/kjsim-bot.js" data-endpoint="http://localhost:8787/api" async></script>
 * The request is a CORS simple request (POST, text/plain), so a page the Salesforce site allows can call it straight
 * (data-endpoint = the site's /services/apexrest/kjsim/v1): the site answers no preflight (3 Dec 2026).
 * A red button in the corner opens the chat. The assistant greets by the visitor's local time and offers the main menu; the
 * visitor taps or types. Look: our own design in KJSIM's brand colours (F17), one sans; the KJSIM seal from its logo, by its link.
 * Everything the server sends is shown as text (never as HTML). Pictures and links are shown only when they point at
 * https://kjsim.somaiya.edu/. One request at a time. Buttons of earlier turns go away once the visitor acts.
 * The chat survives a reload in the same tab (sessionStorage: the visit key and the messages as text). Typed questions are kept
 * there without email addresses or phone numbers, and what is typed into a form is never kept.
 * Accessibility: a dialog named by its title; full screen and modal under 600 px wide; Escape closes; replies in a polite log.
 * Optional: data-open="true" opens the chat on load.
 */
(function () {
  'use strict';
  if (window.__kjsimBot) return;
  window.__kjsimBot = true;

  var me = document.currentScript || document.querySelector('script[src*="kjsim-bot.js"]');
  var API = ((me && me.getAttribute('data-endpoint')) || 'http://localhost:8787/api').replace(/\/$/, '');
  var OPEN_ON_LOAD = me && me.getAttribute('data-open') === 'true';
  // the ValueNexus demo page sets data-demo="valuenexus": the header then says the chat is a demo (3 Dec 2026)
  var DEMO = !!me && me.getAttribute('data-demo') === 'valuenexus';
  var SITE = 'https://kjsim.somaiya.edu/';
  var LOGO = SITE + 'assets_v3/default_asset_v3/img/logos/kjsimlogo.svg';
  var STORE = 'kjsim-assistant', MAX_ITEMS = 300, PHONE = '(max-width: 599px)';
  var POLL_MS = 1500, WAIT_LINE_MS = 3000, GIVE_UP_MS = 115000;
  var OFFLINE = 'Sorry, I can\'t connect just now. Please try again in a minute.';
  /** The forms the server asks for: the action each sends, its button, and the refusals that keep it open for a correction. */
  var FORMS = {
    lead: { action: 'lead', button: 'Send my enquiry', stay: ['name', 'mobile', 'email', 'consent'] },
    'case': { action: 'case', button: 'Send my question', stay: ['name', 'mobile', 'email', 'consent'] },
    checkin: { action: 'verify_start', button: 'Send me a code', stay: ['mobile'] },
    code: { action: 'verify_code', button: 'Check my code', stay: ['code_format', 'code_none', 'code_wrong', 'code_expired'] }
  };
  /** A send that a second try can fix keeps its form (QA M4): no answer or an answer with no code, a server error, a busy minute. */
  var RETRY = { error: true, bad_request: true, busy: true, slow_down: true };
  /** Blocks with buttons or fields: they go away when the visitor acts. */
  var LIVE = { cards: true, menu: true, chips: true, form: true };
  /** Shown only if the server never answers (it offers the admissions team itself after 100 seconds). */
  var GIVE_UP = { ok: true, say: 'Sorry, this is taking too long.', chips: [{ label: 'Call or email instead', tap: 'contact' },
    { label: 'Ask something else', act: 'type' }, { label: 'Main menu', tap: 'menu:home' }] };
  /** Line icons on a 24 px grid, drawn as strokes in the current text colour. */
  var SVG = 'http://www.w3.org/2000/svg';
  var ICON = {
    cap: ['M2 9.5 12 5l10 4.5-10 4.5z', 'M6 11.6V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.4', 'M22 9.5V15'],
    rupee: ['M6 4h12', 'M6 8.5h12', 'M8.5 4c3.3 0 5.5 1.8 5.5 4.5S11.8 13 8.5 13H6l8 7'],
    work: ['M3.5 8h17v11.5h-17z', 'M9 8V5.5h6V8', 'M3.5 13h17'],
    check: ['M6 5h12v15.5H6z', 'M9 3.5h6v3H9z', 'M9 13.5l2 2 4-4'],
    campus: ['M3 9.5 12 4l9 5.5z', 'M5.5 12v6', 'M10 12v6', 'M14 12v6', 'M18.5 12v6', 'M3 20.5h18'],
    date: ['M4 6h16v14H4z', 'M4 10.5h16', 'M8.5 3.5v4', 'M15.5 3.5v4'],
    talk: ['M20 11.5a7.5 7.5 0 0 1-10.9 6.7L4 19.5l1.3-4.6A7.5 7.5 0 1 1 20 11.5z'],
    back: ['M10 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5z', 'M3.5 20c.6-3.4 3.2-5.5 6.5-5.5 1.4 0 2.7.4 3.7 1.1', 'M15.5 18l2 2 3.5-4'],
    go: ['M9.5 6l6 6-6 6'],
    home: ['M4 11 12 4.5l8 6.5', 'M6.5 9.5V19.5h11V9.5', 'M10 19.5v-5h4v5'],
    x: ['M6 6l12 12', 'M18 6 6 18'],
    send: ['M4 11.5 20 4l-7.5 16-2.3-6.2z', 'M10.2 13.8 20 4'],
    out: ['M14 4h6v6', 'M20 4l-8.5 8.5', 'M18 14v5.5H4.5V6H10']
  };
  /** The main menu: an icon for each topic. Talk and check-in reach a person, so they take a full row. */
  var MENU_ICON = { 'menu:programmes': 'cap', 'menu:fees': 'rupee', 'menu:placements': 'work', 'menu:apply': 'check',
    'menu:campus': 'campus', 'menu:dates': 'date', 'menu:talk': 'talk', 'menu:checkin': 'back' };
  var WIDE = { 'menu:talk': true, 'menu:checkin': true };

  // Our own design in KJSIM's brand colours (Rajendra, 2 Dec 2026, F17): KJSIM red is the one accent, ink for text, warm
  // neutrals for surfaces and lines, no blue. One sans (Plus Jakarta Sans) in two weights. Rounded shapes; no gradients, strips
  // or boxes around every part. Text pairs meet 4.5:1; form field borders, chip outlines and focus rings meet 3:1.
  // Design review 1 (2 Dec 2026): red marks only the header, the one primary action, the send button and links. The visitor's
  // lines are ink, reply buttons are outlined in the line colour. Focus is an ink ring (an ink border and a soft ring on a text
  // field); a red border means only a field to correct. Long option sets are list rows. Type sizes: 13, 14, 15, 16 (fields and
  // title), 17 and 26 px.
  // Design review 2 (2 Dec 2026): three or more options are always rows, the step that reaches a person first; a programme photo
  // fades in over its drawn tile, so a slow photo never shows an empty box; below 375 px the header's Main menu is a home icon.
  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box}',
    '.root{--red:#b7202e;--deep:#911923;--ink:#252525;--stone:#675e5b;--warm:#f6f1ef;--warm2:#ece3df;--line:#8b817e;--hair:#ece5e2;'
      + 'font:400 15px/1.5 "Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:var(--ink)}',
    'button,input{font:inherit;color:inherit;margin:0}',
    'button,input[type=text],input[type=tel],input[type=email]{-webkit-appearance:none;appearance:none}',
    'button{cursor:pointer}',
    'svg{display:block;flex:none;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}',
    '.launch{position:fixed;right:20px;bottom:20px;z-index:2147483000;display:flex;align-items:center;gap:10px;min-height:52px;padding:0 22px 0 18px;border:0;border-radius:999px;background:var(--red);color:#fff;font-size:15px;font-weight:600;line-height:1;box-shadow:0 10px 24px -8px rgba(145,25,35,.5),0 2px 6px rgba(37,37,37,.12)}',
    '.launch svg{width:22px;height:22px}',
    '.launch:hover{background:var(--deep)}',
    '.w{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:400px;max-width:calc(100vw - 32px);height:704px;max-height:calc(100vh - 40px);display:flex;flex-direction:column;overflow:hidden;background:#fff;border-radius:16px;box-shadow:0 24px 56px -16px rgba(37,37,37,.35),0 4px 14px rgba(37,37,37,.1)}',
    '.hd{flex:none;display:flex;align-items:center;gap:12px;min-height:68px;padding:12px 10px 12px 16px;background:var(--red);color:#fff}',
    '.mark{flex:none;width:34px;height:34px;overflow:hidden}',
    '.mark img{display:block;width:auto;height:34.6px;filter:brightness(0) invert(1)}',
    '.t{min-width:0}',
    '.t h2{margin:0;font-size:16px;font-weight:600;line-height:1.25;color:#fff}',
    '.t h2:focus{outline:none}',
    '.t p{margin:1px 0 0;font-size:13px;line-height:1.3;color:#fbe6e8}',
    '.tools{margin-left:auto;display:flex;align-items:center;gap:2px}',
    '.hbtn{min-height:36px;padding:0 14px;border:1.5px solid #fff;border-radius:999px;background:none;color:#fff;font-size:14px;font-weight:600;white-space:nowrap}',
    '.hbtn:hover{background:#fff;color:var(--red)}',
    '.hbtn svg{display:none;width:20px;height:20px;stroke-width:2}',
    '.x{display:grid;place-items:center;width:40px;height:40px;border:0;border-radius:50%;background:none;color:#fff}',
    '.x svg{width:20px;height:20px;stroke-width:2}',
    '.x:hover{background:rgba(255,255,255,.16)}',
    '.log{position:relative;flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:24px 16px 14px;scroll-padding-block:28px 16px;display:flex;flex-direction:column;gap:6px;-webkit-mask-image:linear-gradient(#0000,#000 24px);mask-image:linear-gradient(#0000,#000 24px);scrollbar-width:thin;scrollbar-color:var(--warm2) transparent}',
    '.log>*{flex:none;margin:0}',
    '.log>.me,.log>.me+*{margin-top:10px}',
    '.log>.in{margin-left:36px}',
    '.log>.cards+.in,.log>.form+.in,.log>.done+.in{margin-left:0}',
    '.a{display:flex;align-items:flex-start;gap:8px}',
    '.av{flex:none;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:none;color:var(--red);font-size:11px;font-weight:600;line-height:1}',
    '.seal{display:block;width:26px;height:26px;overflow:hidden}',
    '.seal img{display:block;width:auto;height:26.5px}',
    '.a+.a{margin-top:-3px}',
    '.a+.a .av{visibility:hidden}',
    '.a+.a .say{border-radius:18px}',
    '.say{min-width:0;margin:0;padding:9px 14px;border-radius:4px 18px 18px;background:var(--warm);white-space:pre-wrap;overflow-wrap:break-word}',
    '.say.wait{color:var(--stone)}',
    '.me{align-self:flex-end;max-width:82%;padding:9px 14px;border-radius:18px 18px 4px;background:var(--ink);color:#fff;white-space:pre-wrap;overflow-wrap:break-word}',
    '.more a{display:inline-block;padding:2px 0;color:var(--red);font-size:14px;font-weight:600;text-decoration:underline;text-decoration-thickness:1.5px;text-underline-offset:3px}',
    '.more svg{display:inline-block;width:16px;height:16px;margin-left:5px;vertical-align:-3px}',
    '.more a:hover{color:var(--deep)}',
    '.more .nw{white-space:nowrap}',
    '.ttl{margin:2px 0 8px;font-size:13px;font-weight:600;color:var(--stone)}',
    '.chips{display:flex;flex-wrap:wrap;gap:8px}',
    '.chip{display:flex;align-items:center;gap:8px;min-height:40px;padding:8px 16px;border:1.5px solid var(--line);border-radius:999px;background:#fff;color:var(--ink);font-size:14px;font-weight:600;line-height:1.3;text-align:left}',
    '.chip svg{width:18px;height:18px;color:var(--red)}',
    '.chip.p svg{color:#fff}',
    '.chip:hover{border-color:var(--red);color:var(--red);background:#fff}',
    '.chip.p{border-color:var(--red);background:var(--red);color:#fff}',
    '.chip.p:hover{border-color:var(--deep);background:var(--deep);color:#fff}',
    '.chips.list{display:grid;grid-template-columns:1fr;gap:6px}',
    '.chips.list .chip{width:100%;min-height:44px;border-radius:12px}',
    '.menu{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:4px}',
    '.log>.menu{margin-top:12px}',
    '.mi{display:flex;align-items:center;gap:10px;min-height:56px;padding:10px 12px;border:0;border-radius:14px;background:var(--warm);font-size:14px;font-weight:600;line-height:1.3;text-align:left}',
    '.mi svg{width:22px;height:22px;color:var(--red)}',
    '.mi .go{width:18px;height:18px;margin-left:auto;color:var(--stone)}',
    '.mi.wide{grid-column:1/-1;min-height:48px}',
    '.mi:hover{background:var(--warm2)}',
    '.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}',
    '.card{display:flex;flex-direction:column;align-items:stretch;padding:0;border:0;border-radius:14px;overflow:hidden;background:var(--warm);text-align:left}',
    '.card:hover{background:var(--warm2)}',
    '.card .pw{position:relative;display:block;height:92px;background:var(--warm2)}',
    '.card .ph{display:grid;place-items:center;width:100%;height:100%;color:var(--red)}',
    '.card .pic{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover;background:var(--warm2);opacity:0;transition:opacity .2s}',
    '.card .pic.on{opacity:1}',
    '.card .ph svg{width:30px;height:30px}',
    '.card b{display:block;padding:10px 12px 4px;font-size:15px;font-weight:600;line-height:1.3}',
    '.card .f{display:block;padding:0 12px;font-size:13px;line-height:1.45;color:var(--stone)}',
    '.card .go{display:block;margin-top:auto;padding:8px 12px 12px;font-size:14px;font-weight:600;color:var(--red)}',
    '.done{padding:18px;border-radius:16px;background:var(--warm)}',
    '.done h3{margin:0 0 8px;font-size:17px;font-weight:600;line-height:1.35}',
    '.done p{margin:0 0 6px;font-size:15px}',
    '.done p:last-child{margin-bottom:0}',
    '.done .ref{margin:12px 0;padding:12px 14px;border-radius:12px;background:#fff}',
    '.ref span{display:block;font-size:13px;color:var(--stone)}',
    '.ref strong{display:block;margin-top:2px;font-size:26px;font-weight:600;line-height:1.2;letter-spacing:.02em;font-variant-numeric:lining-nums tabular-nums}',
    '.form{padding:16px;border-radius:16px;background:var(--warm)}',
    '.note{margin:16px 0 0;font-size:13px;color:var(--stone)}',
    '.note+.agree{margin-top:10px}',
    '.fld{margin:14px 0 0}',
    '.form>.fld:first-child{margin-top:0}',
    '.fld label{display:block;margin:0 0 6px;font-size:14px;font-weight:600}',
    '.req{color:var(--red)}',
    'input[type=text],input[type=tel],input[type=email]{display:block;width:100%;min-height:48px;padding:0 14px;border:1.5px solid var(--line);border-radius:12px;background:#fff;color:var(--ink);font-size:16px}',
    'input::placeholder{color:var(--stone);opacity:1}',
    'input[type=text]:focus,input[type=tel]:focus,input[type=email]:focus{border-color:var(--ink)}',
    'input[type=text]:focus-visible,input[type=tel]:focus-visible,input[type=email]:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(37,37,37,.14)}',
    'input[aria-invalid=true],input[aria-invalid=true]:focus{border:2px solid var(--red)}',
    '.agree{display:flex;gap:10px;align-items:flex-start;margin:16px 0 0;font-size:14px;line-height:1.45;cursor:pointer}',
    '.agree input{flex:none;width:24px;height:24px;margin:0;accent-color:var(--red)}',
    '.btn{display:block;width:100%;min-height:48px;margin-top:16px;padding:0 18px;border:0;border-radius:999px;background:var(--red);color:#fff;font-size:15px;font-weight:600}',
    '.btn:not(:disabled):hover{background:var(--deep)}',
    '.btn:disabled{opacity:1;background:var(--warm2);color:var(--stone);cursor:not-allowed}',
    '.btn2{display:block;width:100%;min-height:44px;margin-top:8px;padding:0 18px;border:1.5px solid var(--line);border-radius:999px;background:#fff;color:var(--ink);font-size:14px;font-weight:600}',
    '.btn2:hover{border-color:var(--red);color:var(--red)}',
    '.err{margin:8px 0 0;font-size:14px;font-weight:400;line-height:1.4;color:var(--red)}',
    '.err:empty{display:none}',
    '.alt{margin-top:12px}',
    '.dots{display:flex;gap:5px;padding:14px;border-radius:4px 18px 18px;background:var(--warm)}',
    '.dots i{width:7px;height:7px;border-radius:50%;background:var(--stone);opacity:.35;animation:k 1.2s infinite}',
    '.dots i:nth-child(2){animation-delay:.2s}',
    '.dots i:nth-child(3){animation-delay:.4s}',
    '@keyframes k{0%,80%,100%{opacity:.35}40%{opacity:1}}',
    '.ft{flex:none;display:flex;align-items:center;gap:8px;padding:12px 12px 14px 14px;border-top:1px solid var(--hair)}',
    '.ft input{flex:1;min-width:0;padding:0 18px;border-width:1px;border-color:var(--line);border-radius:999px}',
    '.send{flex:none;display:grid;place-items:center;width:48px;height:48px;border:0;border-radius:50%;background:var(--red);color:#fff}',
    '.send svg{width:20px;height:20px;stroke-width:2}',
    '.send:hover{background:var(--deep)}',
    ':focus-visible{outline:2px solid var(--ink);outline-offset:2px}',
    '.hd :focus-visible{outline-color:#fff}',
    '.ft input:focus-visible{outline:none;border-color:var(--ink);box-shadow:0 0 0 3px var(--warm2)}',
    '.vh{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}',
    '.hide{display:none!important}',
    '@media (max-width:599px){.w{inset:0;width:auto;max-width:none;height:auto;max-height:none;border-radius:0;box-shadow:none}.launch{right:16px;bottom:16px}}',
    // below 375 px the title and "Virtual assistant" keep one line each: Main menu becomes a home icon with the same name
    '@media (max-width:374px){.hd{gap:8px;padding-left:12px}.t h2{font-size:15px}.hbtn{display:grid;place-items:center;width:40px;min-height:40px;padding:0;border:0}.hbtn svg{display:block}.hbtn .hl{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}}',
    '@media (prefers-reduced-motion:reduce){.dots i{animation:none;opacity:.6}.card .pic{transition:none}}'
  ].join('\n');

  // ------------------------------------------------------------------ small helpers
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function icon(name, cls) {
    var g = document.createElementNS(SVG, 'svg');
    g.setAttribute('viewBox', '0 0 24 24');
    g.setAttribute('aria-hidden', 'true');
    g.setAttribute('focusable', 'false');
    if (cls) g.setAttribute('class', cls);
    (ICON[name] || []).forEach(function (d) {
      var p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      g.appendChild(p);
    });
    return g;
  }
  /** The KJSIM seal, cut from the left of the logo (as the site's own favicon shows it). "KJ" if the logo cannot load. */
  function seal(cls) {
    var box = el('span', cls), img = el('img');
    box.setAttribute('aria-hidden', 'true');
    img.alt = '';
    img.addEventListener('error', function () { var t = document.createElement('span'); t.setAttribute('aria-hidden', 'true'); t.textContent = cls === 'mark' ? '' : 'KJ'; box.replaceWith(t); });
    img.src = LOGO;
    box.appendChild(img);
    return box;
  }
  /** The assistant's words: a bubble beside a small KJSIM seal (one seal for each run of bubbles). */
  function bubble(text, cls) {
    var row = el('div', 'a'), av = el('span', 'av');
    av.setAttribute('aria-hidden', 'true');
    av.appendChild(seal('seal'));
    row.appendChild(av);
    row.appendChild(el('p', 'say' + (cls ? ' ' + cls : ''), text));
    return row;
  }
  function onSite(u) { return typeof u === 'string' && u.indexOf(SITE) === 0; }
  function has(o, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k); }
  function texts(a) { return Array.isArray(a) ? a.filter(function (x) { return x != null; }).map(String) : []; }
  /** The same removal the server makes: no email address or phone number is kept in the tab's storage. */
  function scrub(s) {
    return s.replace(/[^\s@]+@[^\s@]+\.[A-Za-z]{2,}/g, '[email removed]')
      .replace(/\+?\(?\d[\d\s().\-\/]{6,}\d/g, function (m) { return m.replace(/\D/g, '').length >= 10 ? '[number removed]' : m; });
  }
  function post(action, body) {
    return fetch(API + '/' + action, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (r) { return r && typeof r === 'object' ? r : { ok: false, say: OFFLINE }; })
      .catch(function () { return { ok: false, say: OFFLINE }; });
  }
  function fonts() {
    if (document.querySelector('link[data-kjsim-fonts]')) return;
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600&display=swap';
    l.setAttribute('data-kjsim-fonts', '');
    document.head.appendChild(l);
  }

  // ------------------------------------------------------------------ state (st is what survives a reload in this tab)
  var st = { key: null, items: [], open: false, pending: null };
  var busy = false, refocus = false, seq = 0;
  var shadow, launch, panel, title, log, input, mq;

  function save() {
    try { sessionStorage.setItem(STORE, JSON.stringify(st)); } catch (e) { /* storage blocked or full: the chat still works */ }
  }
  function load() {
    try {
      var s = JSON.parse(sessionStorage.getItem(STORE));
      if (s && Array.isArray(s.items)) {
        st = { key: typeof s.key === 'string' ? s.key : null, items: s.items, open: s.open === true,
          pending: s.pending && typeof s.pending.t0 === 'number' ? s.pending : null };
      }
    } catch (e) { /* nothing kept */ }
  }

  function build() {
    fonts();
    load();
    var host = document.createElement('div');
    host.id = 'kjsim-assistant';
    document.body.appendChild(host);
    shadow = host.attachShadow({ mode: 'open' });
    var style = el('style');
    style.textContent = CSS;
    shadow.appendChild(style);
    var root = el('div', 'root');
    shadow.appendChild(root);

    launch = el('button', 'launch');
    launch.type = 'button';
    launch.appendChild(icon('talk'));
    launch.appendChild(el('span', '', 'Ask KJSIM admissions'));
    launch.setAttribute('aria-haspopup', 'dialog');
    launch.addEventListener('click', function () { open(true); });

    panel = el('div', 'w hide');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', 'kjsim-title');
    panel.addEventListener('keydown', keys);

    var hd = el('div', 'hd'), tools = el('div', 'tools');
    var homeBtn = el('button', 'hbtn');
    homeBtn.type = 'button';
    homeBtn.appendChild(icon('home'));
    homeBtn.appendChild(el('span', 'hl', 'Main menu'));
    homeBtn.addEventListener('click', home);
    var x = el('button', 'x');
    x.type = 'button';
    x.appendChild(icon('x'));
    x.setAttribute('aria-label', 'Close the chat');
    x.addEventListener('click', close);
    tools.appendChild(homeBtn);
    tools.appendChild(x);
    var t = el('div', 't');
    title = el('h2', '', 'KJSIM Admissions');
    title.id = 'kjsim-title';
    title.tabIndex = -1;
    t.appendChild(title);
    t.appendChild(el('p', '', DEMO ? 'Demo by ValueNexus' : 'Virtual assistant'));
    hd.appendChild(seal('mark'));
    hd.appendChild(t);
    hd.appendChild(tools);

    log = el('div', 'log');
    log.setAttribute('role', 'log');
    log.setAttribute('aria-live', 'polite');

    var ft = el('form', 'ft');
    var lab = el('label', 'vh', 'Type your question');
    input = el('input');
    input.type = 'text';
    lab.htmlFor = input.id = 'kjsim-question';
    input.maxLength = 500;
    input.placeholder = 'Type your question';
    input.setAttribute('autocomplete', 'off');
    var send = el('button', 'send');
    send.type = 'submit';
    send.appendChild(icon('send'));
    send.appendChild(el('span', 'vh', 'Send'));
    ft.appendChild(lab);
    ft.appendChild(input);
    ft.appendChild(send);
    ft.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = input.value.trim();
      if (!q || busy) return;
      if (!st.key) { begin(); return; }
      input.value = '';
      ask(q);
    });

    panel.appendChild(hd);
    panel.appendChild(log);
    panel.appendChild(ft);
    root.appendChild(launch);
    root.appendChild(panel);

    mq = window.matchMedia(PHONE);
    if (mq.addEventListener) mq.addEventListener('change', modal);
    else if (mq.addListener) mq.addListener(modal);

    st.items.forEach(function (it) { var n = draw(it); if (n) log.appendChild(n); });
    if (st.key ? st.open : OPEN_ON_LOAD) open(false);
    if (st.key && st.pending) waitForAnswer();
  }

  // ------------------------------------------------------------------ the panel
  function open(focus) {
    st.open = true;
    save();
    launch.classList.add('hide');
    panel.classList.remove('hide');
    modal();
    log.scrollTop = log.scrollHeight;
    if (!st.key) begin();
    if (focus) title.focus();
  }
  function close() {
    st.open = false;
    save();
    panel.classList.add('hide');
    launch.classList.remove('hide');
    launch.focus();
  }
  /** Full screen on a phone covers the page: only then is the panel modal, with focus kept inside. */
  function modal() {
    if (mq.matches) panel.setAttribute('aria-modal', 'true');
    else panel.removeAttribute('aria-modal');
  }
  function keys(e) {
    if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab' || !mq.matches) return;
    var f = Array.prototype.filter.call(panel.querySelectorAll('button,input,a[href]'), function (n) {
      return !n.disabled && n.getClientRects().length > 0;
    });
    if (!f.length) return;
    var a = shadow.activeElement;
    if (e.shiftKey && (a === f[0] || a === title)) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }

  // ------------------------------------------------------------------ the log: every item is kept as text and drawn from it
  function add(node) {
    log.appendChild(node);
    log.scrollTop = log.scrollHeight;
    return node;
  }
  function put(item, shown) {
    var n = draw(shown == null ? item : { t: item.t, text: shown });
    if (!n) return null;
    st.items.push(item);
    if (st.items.length > MAX_ITEMS) st.items.shift();
    save();
    return add(n);
  }
  /** One reply: shown from its first line, and focus moved into it if the button the visitor used has gone. A new form takes
   *  focus at its first field, so a phone's keyboard opens there and not on the question bar (design review 19). */
  function reply(items) {
    var nodes = [], field = null;
    items.forEach(function (it) { var n = put(it); if (n) nodes.push(n); });
    if (nodes.length) log.scrollTop = nodes[0].offsetTop - 12;
    nodes.forEach(function (n) { if (!field && n.classList.contains('form')) field = n.querySelector('input'); });
    if (field) { refocus = false; field.focus(); return; }
    if (refocus) { refocus = false; focusIn(nodes); }
  }
  function focusIn(nodes) {
    for (var i = 0; i < nodes.length; i++) {
      var c = nodes[i].querySelector('button:not([disabled]),input,a[href]');
      if (c) { c.focus({ preventScroll: true }); return; }
    }
    input.focus({ preventScroll: true });
  }
  /** The buttons and forms of earlier turns go when the visitor acts. */
  function clearLive() {
    var a = shadow.activeElement;
    if (a && a.closest && a.closest('.live')) refocus = true;
    var gone = log.querySelectorAll('.live');
    for (var i = 0; i < gone.length; i++) gone[i].remove();
    st.items = st.items.filter(function (it) { return !(it && has(LIVE, it.t)); });
    save();
  }
  /** What the visitor did, as their own line. */
  function said(text, shown) {
    clearLive();
    put({ t: 'me', text: text }, shown);
  }

  // ------------------------------------------------------------------ conversation
  /** One request at a time, with the typing dots while it runs. */
  function call(action, body, then) {
    busy = true;
    var dots = add(typing());
    body.key = st.key;
    post(action, body).then(function (r) {
      dots.remove();
      busy = false;
      if (!expired(r)) (then || show)(r);
    });
  }

  function begin() {
    if (busy) return;
    call('start', { page: location.pathname.slice(0, 200), hour: new Date().getHours() }, function (r) {
      if (r.ok && typeof r.key === 'string') { st.key = r.key; save(); }
      show(r);
    });
  }

  /** Main menu: no line of the visitor's own for it (design review 8), the old buttons go and the menu comes back. */
  function home() {
    if (busy) return;
    if (!st.key) { begin(); return; }
    clearLive();
    call('say', { tap: 'menu:home' }, menuOnly);
  }
  /** The main menu again: the tiles alone, not the same question each time (design review 2, N6). Other replies are shown whole. */
  function menuOnly(r) {
    if (r.ok && Array.isArray(r.menu) && r.menu.length) r.say = '';
    show(r);
  }

  /** A typed question: the server queues it for the model and the widget collects the answer. A button's question shows the
   *  button's own words as the visitor's line (design review 18). */
  function ask(q, label) {
    if (busy) return;
    var shown = label || q;
    said(scrub(shown), shown);
    st.pending = { t0: Date.now() };
    save();
    call('say', { text: q }, function (r) {
      if (r.ok && r.pending) { waitForAnswer(); return; }
      st.pending = null;
      save();
      show(r);
    });
  }

  function waitForAnswer() {
    busy = true;
    var dots = add(typing()), line = null;
    var t0 = st.pending ? st.pending.t0 : Date.now();
    var lineTimer = setTimeout(function () { line = add(bubble('One moment, please.', 'wait')); },
      Math.max(0, WAIT_LINE_MS - (Date.now() - t0)));
    function finish(r) {
      clearTimeout(lineTimer);
      dots.remove();
      if (line) line.remove();
      st.pending = null;
      save();
      busy = false;
      if (!expired(r)) show(r);
    }
    (function poll() {
      setTimeout(function () {
        post('poll', { key: st.key }).then(function (p) {
          // a network or relay error has no code: the question is still on the server, so keep asking until the give-up time
          if ((p.ok && p.pending) || (!p.ok && !p.code)) { if (Date.now() - t0 < GIVE_UP_MS) poll(); else finish(GIVE_UP); return; }
          if (p.ok && !p.say) { finish({ ok: false, say: 'Sorry, something went wrong. Please ask again.' }); return; }
          finish(p);
        });
      }, POLL_MS);
    })();
  }

  /** A visit that has ended (12 hours, or unknown) starts again. */
  function expired(r) {
    if (!r || r.code !== 'expired') return false;
    st.key = null;
    st.pending = null;
    clearLive();
    reply([{ t: 'say', text: String(r.say || '') }]);
    begin();
    return true;
  }

  /** Any reply from the server, in order: words, the page link, programmes, a form, buttons, the main menu. */
  function show(r) {
    var items = [];
    if (r.done) items.push({ t: 'done', head: String(r.say || ''), lines: texts(r.lines), ref: r.ref != null ? String(r.ref) : '' });
    else {
      if (r.say) parts(String(r.say)).forEach(function (p) { items.push({ t: 'say', text: p }); });
      texts(r.lines).forEach(function (l) { items.push({ t: 'say', text: l }); });
    }
    if (r.link && onSite(r.link.url)) items.push({ t: 'link', label: String(r.link.label), url: r.link.url });
    if (Array.isArray(r.cards) && r.cards.length) items.push({ t: 'cards', list: r.cards });
    if (r.form) items.push({ t: 'form', which: String(r.form), notice: texts(r.notice), consent: r.consent ? String(r.consent) : '' });
    if (Array.isArray(r.chips) && r.chips.length) items.push({ t: 'chips', title: r.title ? String(r.title) : '', list: r.chips });
    if (Array.isArray(r.menu) && r.menu.length) items.push({ t: 'menu', list: r.menu });
    reply(items);
  }

  /** A long answer as two or three bubbles, split at sentence ends (design review 21). A short one stays one bubble. */
  function parts(text) {
    var s = text.replace(/([.!?])\s+(?=[A-Z"'(])/g, '$1\u0000').split('\u0000');
    if (text.length < 220 || s.length < 2) return [text];
    var n = Math.min(s.length, text.length > 440 ? 3 : 2), size = text.length / n, out = [s[0]];
    for (var i = 1; i < s.length; i++) {
      if (out.length < n && out[out.length - 1].length + s[i].length / 2 > size) out.push(s[i]);
      else out[out.length - 1] += ' ' + s[i];
    }
    return out;
  }

  /** A button from the server: tap (answered by code), ask (a question), form (drawn here), or act. */
  function choose(c) {
    if (busy) return;
    var label = String(c.label);
    if (typeof c.tap === 'string') {
      if (c.tap === 'menu:home') clearLive();
      else said(label);
      call('say', { tap: c.tap }, c.tap === 'menu:home' ? menuOnly : null);
    } else if (typeof c.ask === 'string') {
      ask(c.ask, label);
    } else if (has(FORMS, c.form)) {
      said(label);
      reply([{ t: 'form', which: c.form, notice: texts(c.notice), consent: c.consent ? String(c.consent) : '' }]);
    } else if (c.act === 'type') {
      said(label);
      reply([{ t: 'say', text: 'Sure. What would you like to know?' }]);
      input.focus();
    } else if (c.act === 'case') {
      said(label);
      call('case', {});
    }
  }

  // ------------------------------------------------------------------ pieces
  function draw(it) {
    if (!it || typeof it !== 'object') return null;
    switch (it.t) {
      case 'me': return meLine(String(it.text));
      case 'say': return bubble(it.text);
      case 'done': return doneBox(it);
      case 'link': return pageLink(it);
      case 'cards': return programmes(it.list);
      case 'menu': return mainMenu(it.list);
      case 'chips': return choices(it);
      case 'form': return form(it);
      default: return null;
    }
  }

  function typing() {
    var row = bubble(''), d = el('div', 'dots');
    row.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 3; i++) d.appendChild(el('i'));
    row.replaceChild(d, row.lastChild);
    return row;
  }

  function meLine(text) {
    var p = el('p', 'me');
    p.appendChild(el('span', 'vh', 'You said: '));
    p.appendChild(document.createTextNode(text));
    return p;
  }

  function pageLink(it) {
    if (!onSite(it.url)) return null;
    // the last word keeps the new-tab icon on its line (design review 2, N5)
    var p = el('p', 'more in'), a = el('a'), label = String(it.label), cut = label.lastIndexOf(' ') + 1, nw = el('span', 'nw', label.slice(cut));
    a.href = it.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.appendChild(document.createTextNode(label.slice(0, cut)));
    nw.appendChild(icon('out'));
    a.appendChild(nw);
    a.appendChild(el('span', 'vh', ' (opens in a new tab)'));
    p.appendChild(a);
    return p;
  }

  /** The confirmation: a heading, plain lines, and the reference number in large figures where its line was. */
  function doneBox(it) {
    var d = el('div', 'done'), ref = typeof it.ref === 'string' ? it.ref : '';
    d.appendChild(el('h3', '', it.head));
    texts(it.lines).forEach(function (l) {
      if (!ref || l.indexOf(ref) < 0) { d.appendChild(el('p', '', l)); return; }
      var r = el('p', 'ref');
      r.appendChild(el('span', '', 'Your reference number'));
      r.appendChild(el('strong', '', ref));
      d.appendChild(r);
    });
    return d;
  }

  /** Programme cards: picture, name, duration and mode, and the action. A tap asks about that programme. */
  function programmes(list) {
    if (!Array.isArray(list)) return null;
    var g = el('div', 'cards live');
    list.forEach(function (c) {
      if (!c || !c.id || !c.name) return;
      // the photo loads at once and fades in over the drawn tile, so a slow photo never shows an empty box (design review 2, N1)
      var b = el('button', 'card'), pw = el('span', 'pw'), ph = el('span', 'ph');
      b.type = 'button';
      ph.appendChild(icon('cap'));
      pw.appendChild(ph);
      if (onSite(c.picture)) {
        var img = el('img', 'pic');
        img.alt = '';
        img.decoding = 'async';
        img.addEventListener('load', function () { img.classList.add('on'); });
        img.addEventListener('error', function () { img.remove(); });
        img.src = c.picture;
        pw.appendChild(img);
      }
      b.appendChild(pw);
      b.appendChild(el('b', '', c.name));
      var f = c.facts || {};
      [f.Duration, f.Mode].forEach(function (x) { if (x) b.appendChild(el('span', 'f', x)); });
      b.appendChild(el('span', 'go', 'Find out more'));
      b.addEventListener('click', function () {
        if (busy) return;
        said(String(c.name));
        call('say', { tap: 'card:' + c.id });
      });
      g.appendChild(b);
    });
    return g;
  }

  function mainMenu(list) {
    if (!Array.isArray(list)) return null;
    var g = el('div', 'menu live');
    list.forEach(function (c) { if (c && c.label) g.appendChild(button(c, 'mi')); });
    return g;
  }

  function choices(it) {
    if (!Array.isArray(it.list)) return null;
    var wrap = el('div', 'live in');
    if (it.title) wrap.appendChild(el('p', 'ttl', it.title));
    var g = el('div', 'chips'), list = it.list.filter(function (c) { return c && c.label; });
    // three or more options, or a long label, are list rows, so one set never switches shape (design review 2, N2); the step that
    // reaches a person comes first (N8)
    if (list.length > 2 || list.some(function (c) { return String(c.label).length > 24; })) g.classList.add('list');
    list = list.filter(primary).concat(list.filter(function (c) { return !primary(c); }));
    list.forEach(function (c) { g.appendChild(button(c, 'chip')); });
    wrap.appendChild(g);
    return wrap;
  }

  /** A menu choice (icon, words, and an arrow on a full row) or a reply button. The step that reaches a person is filled red. */
  function button(c, cls) {
    var b = el('button', cls);
    b.type = 'button';
    if (cls === 'mi') {
      if (has(MENU_ICON, c.tap)) b.appendChild(icon(MENU_ICON[c.tap]));
      b.appendChild(el('span', '', c.label));
      if (has(WIDE, c.tap)) { b.classList.add('wide'); b.appendChild(icon('go', 'go')); }
    } else {
      // a main menu topic offered as a reply keeps its menu icon (design review 2, N10)
      if (has(MENU_ICON, c.tap)) b.appendChild(icon(MENU_ICON[c.tap]));
      b.appendChild(document.createTextNode(c.label));
      if (primary(c)) b.classList.add('p');
    }
    b.addEventListener('click', function () { choose(c); });
    return b;
  }
  function primary(c) { return !!(c.form || c.act === 'case' || c.tap === 'enq:begin'); }

  function field(id, name, label, type, auto, max) {
    var d = el('div', 'fld'), l = el('label', '', label), star = el('span', 'req', ' *'), i = el('input');
    star.setAttribute('aria-hidden', 'true');
    l.appendChild(star);
    l.htmlFor = i.id = id + '-' + name;
    i.name = name;
    i.type = type;
    i.maxLength = max;
    i.required = true;
    i.setAttribute('autocomplete', auto);
    if (type === 'tel') i.setAttribute('inputmode', 'tel');
    if (name === 'code') {
      i.setAttribute('inputmode', 'numeric');
      i.setAttribute('pattern', '[0-9]{6}');
    }
    d.appendChild(l);
    d.appendChild(i);
    return d;
  }

  /**
   * The forms. lead and case: name, mobile and email, then the notice as one paragraph, then the consent box it comes before
   * (DPDP Act s. 5: notice with or before the request), which starts unticked and must be ticked before the button works. The
   * fields come first so a phone shows them on opening (design review 2, N4). checkin: the mobile. code: ONE field that takes typing, paste and the browser's fill-in.
   * Nothing typed here is kept in the tab's storage. A refusal about a field keeps the form open and moves focus to that field.
   */
  function form(it) {
    var kind = has(FORMS, it.which) ? FORMS[it.which] : null, person = it.which === 'lead' || it.which === 'case';
    if (!kind || (person && !it.consent)) return null;
    var id = 'kf' + (++seq);
    var f = el('form', 'form live');
    f.noValidate = true;
    if (person) {
      f.appendChild(field(id, 'name', 'Full name', 'text', 'name', 80));
      f.appendChild(field(id, 'mobile', 'Mobile number', 'tel', 'tel', 20));
      f.appendChild(field(id, 'email', 'Email', 'email', 'email', 80));
    } else if (it.which === 'checkin') {
      f.appendChild(field(id, 'mobile', 'Mobile number', 'tel', 'tel', 20));
    } else {
      f.appendChild(field(id, 'code', '6-digit code', 'text', 'one-time-code', 6));
    }
    var box = null;
    if (person) {
      var note = texts(it.notice).join(' ');
      if (note) f.appendChild(el('p', 'note', note));
      var agree = el('label', 'agree');
      box = el('input');
      box.type = 'checkbox';
      box.name = 'consent';
      agree.appendChild(box);
      agree.appendChild(el('span', '', it.consent));
      f.appendChild(agree);
    }
    var err = el('p', 'err');
    err.id = id + '-err';
    f.appendChild(err);
    var go = el('button', 'btn', kind.button);
    go.type = 'submit';
    f.appendChild(go);
    if (box) {
      go.disabled = true;
      box.addEventListener('change', function () { go.disabled = !box.checked; });
    }
    if (it.which === 'code') {
      var code = f.querySelector('input');
      code.addEventListener('input', function () {
        var d = code.value.replace(/\D/g, '').slice(0, 6);
        if (d !== code.value) code.value = d;
      });
      code.addEventListener('paste', function (e) {
        var p = (e.clipboardData && e.clipboardData.getData('text')) || '';
        var six = p.match(/\b\d{6}\b/);
        e.preventDefault();
        code.value = six ? six[0] : p.replace(/\D/g, '').slice(0, 6);
      });
      var again = el('button', 'btn2', 'Send a new code');
      again.type = 'button';
      again.addEventListener('click', function () {
        if (busy) return;
        said('Send a new code');
        reply([{ t: 'form', which: 'checkin', notice: [], consent: '' }]);
      });
      f.appendChild(again);
    }
    var alt = el('div', 'chips alt hide');
    alt.appendChild(button({ label: 'Call or email instead', tap: 'contact' }, 'chip'));
    alt.appendChild(button({ label: 'Main menu', tap: 'menu:home' }, 'chip'));
    f.appendChild(alt);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy) return;
      err.textContent = '';
      var body = {};
      Array.prototype.forEach.call(f.querySelectorAll('input'), function (i) {
        i.removeAttribute('aria-invalid');
        if (i.type === 'checkbox') body.consent = i.checked;
        else body[i.name] = i.value.trim();
      });
      call(kind.action, body, function (r) {
        if (!r.ok && kind.stay.indexOf(r.code) >= 0) { wrong(f, err, r); return; }
        if (!r.ok && (!r.code || has(RETRY, r.code))) { failed(go, err, alt, r); return; }
        clearLive();
        show(r);
      });
    });
    return f;
  }

  /** A refusal about one field: the message under the fields, the field marked and focused (the message is its description). */
  function wrong(f, err, r) {
    err.textContent = [r.say].concat(texts(r.lines)).filter(Boolean).join(' ');
    var i = f.querySelector('input[name="' + (r.code.indexOf('code_') === 0 ? 'code' : r.code) + '"]');
    refocus = false;
    if (!i) return;
    i.setAttribute('aria-invalid', 'true');
    i.setAttribute('aria-describedby', err.id);
    if (i.name === 'code') i.value = '';
    i.focus();
  }

  /** A send that failed (QA M4): the form keeps what was typed, its button becomes Try again, and the visitor can call or email
   *  instead or go to the main menu. The message is the button's description. */
  function failed(go, err, alt, r) {
    err.textContent = [r.say || OFFLINE].concat(texts(r.lines)).filter(Boolean).join(' ');
    go.textContent = 'Try again';
    go.setAttribute('aria-describedby', err.id);
    alt.classList.remove('hide');
  }

  /** The ValueNexus demo page drives the assistant from its Try it buttons (3 Dec 2026). Each call opens the panel, waits
   *  until the chat has started and no answer is pending, then does what a visitor would do. */
  function whenFree(fn) {
    if (!panel) return;
    if (!st.open) open(true); else if (!st.key) begin();
    var n = 0;
    (function wait() {
      if (!busy && st.key) { fn(); return; }
      if (++n < 150) setTimeout(wait, 200);
    })();
  }
  window.KjsimAssistant = {
    open: function () { if (panel) open(true); },
    menu: function () { whenFree(home); },
    ask: function (q) { whenFree(function () { ask(String(q)); }); },
    tap: function (id, label) { whenFree(function () { choose({ tap: String(id), label: String(label || id) }); }); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
