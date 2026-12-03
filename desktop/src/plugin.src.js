// UNBL0CK — everything blocked on you, in one place. Plain ESM: no JSX, no build step
// beyond desktop/build.py, which inlines the subset fonts (/*@@FONTS@@*/) into
// desktop/plugin.js. Visual language: the X55 Kyanite instrument (hermes-gadget-x55
// design/ART-DIRECTION.md): near-black mineral base, steel structure, cyan data,
// amber action, magenta only for faults. One solid primary action per card.
import {
  atom,
  host,
  useValue,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA,
  STATUSBAR_AREAS
} from '@hermes/plugin-sdk'
import { useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const PATH = '/unblock'
const POLL_MS = 45000
const $queue = atom({ items: [], count: 0, errors: [], loading: true, at: 0 })
function askCount(q) { return q.counts?.asks ?? q.count ?? 0 }
function oldestAskSince(items) {
  return items
    .filter(i => i.tier !== 'stuck' && i.tier !== 'answered')
    .reduce((m, i) => (i.since && (!m || i.since < m) ? i.since : m), 0)
}
const $undo = atom([])   // recent local dismissals, newest first: [{ id, title, at, kind, failed }]
const UNDO_MS = 12000
const UNDO_KEEP = 5
// An answer that says to keep the card blocked, sent with the unblocking button.
const KEEP_BLOCKED = /\b(keep|leave|stay|remain)s?\b[^.]{0,24}\bblocked\b|\b(do not|don't|dont|never)\s+(unblock|release)/i
// What the TL;DR button asks (the /bro rule: bottom line first, plain words, no jargon).
const TLDR_ASK = 'TL;DR: in plain words, what does this card want from me, and what do you recommend? Bottom line first, under 80 words, no jargon.'

const FONTS = /*@@FONTS@@*/ {}

const CSS = `
${Object.entries(FONTS)
  .map(([fam, src]) => `@font-face{font-family:'UB ${fam.split(':')[0]}';font-weight:${fam.split(':')[1]};font-display:swap;src:url(data:font/woff2;base64,${src}) format('woff2')}`)
  .join('\n')}
.ub{--base:#05070a;--panel:#0a0f16;--panel2:#111a24;--text:#f4f7fb;--muted:#b9c4d3;--dim:#7e8a9b;
  --steel:#596e87;--steeld:#38475c;--label:#8ca1ba;--cyan:#00f5ff;--green:#45b280;--amber:#f0a202;--mag:#ff2bd6;--hazard:#6b1357;
  --disp:'UB Rajdhani','Rajdhani','Bahnschrift','DIN Alternate',system-ui,sans-serif;
  --mono:'UB Tech Mono','Share Tech Mono','SF Mono',ui-monospace,monospace;
  position:relative;height:100%;width:100%;overflow:hidden;background:var(--base);color:var(--text);font-family:var(--disp);
  --ascii:ui-monospace,'SF Mono',Menlo,Consolas,monospace}
.ub *{box-sizing:border-box}
.ub-wrap{max-width:980px;margin:0 auto;padding:28px 32px 56px;position:relative}
.ub-corner{position:absolute;width:22px;height:22px;border-color:var(--steel);border-style:solid;opacity:.9;pointer-events:none}
.ub-corner.tl{top:12px;left:12px;border-width:2px 0 0 2px}.ub-corner.tr{top:12px;right:12px;border-width:2px 2px 0 0}
.ub-eyebrow{font-family:var(--mono);font-size:14px;letter-spacing:.14em;color:var(--label);text-transform:uppercase}
.ub-ticks{display:flex;gap:6px;margin:0 0 10px}.ub-ticks i{display:block;width:14px;height:3px}
.ub-head{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;flex-wrap:wrap;
  border-bottom:1px solid var(--steeld);padding-bottom:18px;margin-bottom:22px}
.ub-title{font-weight:700;font-size:52px;line-height:.95;letter-spacing:.02em;margin:6px 0 6px;color:var(--text);
  text-shadow:-2px 0 0 rgba(255,43,214,.75),2px 0 0 rgba(0,245,255,.75)}
.ub-sub{font-size:19px;font-weight:500;color:var(--muted)}
.ub-tiles{display:flex;gap:10px;flex-wrap:wrap}
.ub-tile{min-width:104px;padding:9px 14px 8px;background:var(--panel);border:1px solid var(--steeld);
  clip-path:polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px)}
.ub-tile b{display:block;font-family:var(--mono);font-weight:400;font-size:26px;line-height:1.05;color:var(--cyan)}
.ub-tile span{font-family:var(--mono);font-size:12px;letter-spacing:.14em;color:var(--label)}
.ub-tile.warn b{color:var(--amber)}.ub-tile.ok b{color:var(--green)}
.ub-sec{display:flex;align-items:center;gap:12px;margin:30px 0 14px}
.ub-sec .ub-eyebrow{color:var(--label)}.ub-sec hr{flex:1;border:0;border-top:1px solid var(--steeld);margin:0}
.ub-list{display:flex;flex-direction:column;gap:14px}
.ub-card{position:relative;padding:1px;background:var(--steel);
  clip-path:polygon(0 0,calc(100% - 18px) 0,100% 18px,100% 100%,18px 100%,0 calc(100% - 18px))}
.ub-card>.in{background:var(--panel);padding:18px 22px 18px 18px;display:grid;grid-template-columns:56px minmax(0,1fr);gap:4px 18px;
  clip-path:polygon(0 0,calc(100% - 17px) 0,100% 17px,100% 100%,17px 100%,0 calc(100% - 17px))}
.ub-card>.in>:not(.ub-idx){grid-column:2}
.ub-card:hover,.ub-card:focus-within{background:var(--amber)}
.ub-idx{grid-row:1/span 4;width:52px;height:52px;display:grid;place-items:center;font-family:var(--mono);font-size:20px;color:var(--cyan);
  background:var(--base);border:1px solid var(--steel);clip-path:polygon(12px 0,100% 0,100% 100%,0 100%,0 12px)}
.ub-card.chat .ub-idx{color:var(--green)}
.ub-card.prompt .ub-idx{color:var(--amber)}
.ub-card.pairing .ub-idx{color:var(--mag)}
.ub-top{display:flex;justify-content:space-between;align-items:baseline;gap:14px}
.ub-h{font-weight:700;font-size:22px;line-height:1.15;letter-spacing:.01em;text-transform:uppercase;color:var(--text);margin:0;min-width:0;overflow-wrap:anywhere}
.ub-age{flex:none;font-family:var(--mono);font-size:14px;letter-spacing:.08em;color:var(--dim)}
.ub-age.warn{color:var(--amber)}.ub-age.stale{color:var(--mag)}
.ub-meta{font-family:var(--mono);font-size:13.5px;letter-spacing:.06em;color:var(--dim);text-transform:uppercase;overflow-wrap:anywhere}
.ub-meta em{font-style:normal;color:var(--cyan)}
.ub-ask{margin:8px 0 2px;font-size:18px;font-weight:500;line-height:1.45;color:var(--muted);white-space:pre-wrap;overflow-wrap:anywhere;
  max-height:5.8em;overflow:hidden;cursor:pointer;-webkit-mask-image:linear-gradient(#000 3.6em,transparent 5.8em);mask-image:linear-gradient(#000 3.6em,transparent 5.8em)}
.ub-ask.open{max-height:none;-webkit-mask-image:none;mask-image:none;cursor:default}
.ub-bluf{margin:10px 0 4px;font-size:21px;font-weight:600;line-height:1.35;color:var(--text)}
.ub-full{justify-self:start;background:none;border:0;padding:4px 0;font-family:var(--mono);font-size:13px;letter-spacing:.12em;color:var(--cyan);cursor:pointer}
.ub-full:hover,.ub-full:focus-visible{color:var(--text)}
.ub-pending{font-family:var(--mono);font-size:12px;letter-spacing:.14em;color:var(--cyan);opacity:.8;animation:ub-blink2 1.06s steps(1) infinite}
.ub-zero{font-family:var(--mono);color:var(--cyan);font-size:.92em}
.ub-why{font-size:16px;font-weight:500;color:var(--muted)}.ub-why b{font-family:var(--mono);font-weight:400;color:var(--amber);letter-spacing:.12em;margin-right:8px}
.ub-act{grid-column:2;display:flex;flex-direction:column;gap:10px;margin-top:10px}
.ub-ta{width:100%;resize:vertical;background:var(--base);color:var(--text);border:1px solid var(--steel);
  padding:9px 12px;font:500 17px/1.4 var(--disp);outline:none;height:44px;min-height:44px;transition:height .15s}
.ub-ta:focus,.ub-ta.has{height:110px}
.ub-ta::placeholder{color:var(--dim)}.ub-ta:focus{border-color:var(--amber);box-shadow:0 0 0 1px var(--amber)}
.ub-btns{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.ub-btns.tools{gap:4px 6px;margin-left:-14px}.ub-btns.tools .ub-btn{padding:0 14px}
.ub-btn{height:40px;padding:0 18px;border:1px solid var(--steel);background:var(--panel2);color:var(--text);cursor:pointer;
  font:700 16px/1 var(--disp);letter-spacing:.08em;text-transform:uppercase;
  clip-path:polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px)}
.ub-btn:hover:not(:disabled){border-color:var(--cyan);color:var(--cyan)}
.ub-btn.primary{background:var(--amber);border-color:var(--amber);color:#05070a}
.ub-btn.primary:hover:not(:disabled){background:#ffb420;color:#05070a}
.ub-btn.ghost{background:transparent;border-color:transparent;color:var(--dim);font-weight:500}
.ub-btn.ghost:hover:not(:disabled){color:var(--text);border-color:transparent}
.ub-btn:disabled{opacity:.55;cursor:default}
.ub-btn.primary:disabled{background:transparent;border-color:rgba(240,162,2,.45);color:rgba(240,162,2,.7)}
.ub-btn:focus-visible{outline:2px solid var(--amber);outline-offset:2px}
.ub-key{display:inline-grid;place-items:center;width:20px;height:20px;margin-right:8px;font-family:var(--mono);font-size:13px;
  background:#05070a;color:var(--amber);clip-path:polygon(5px 0,100% 0,100% 100%,0 100%,0 5px)}
.ub-clear{margin-top:30px;padding:28px;border:1px solid var(--steeld);background:var(--panel);display:flex;gap:16px;align-items:center}
.ub-clear b{font-family:var(--mono);font-weight:400;font-size:15px;letter-spacing:.14em;color:var(--green)}
.ub-clear span{font-size:20px;font-weight:500;color:var(--muted)}
.ub-err{margin:0 0 14px;padding:10px 14px;border:1px solid rgba(255,43,214,.45);border-left:3px solid var(--mag);background:rgba(107,19,87,.18);
  font-family:var(--mono);font-size:13px;line-height:1.5;color:var(--mag);letter-spacing:.04em;overflow-wrap:anywhere}
.ub-err b{font-weight:400;color:var(--text);margin-right:8px}
.ub-card:focus{outline:none}
.ub-undo{display:flex;align-items:center;gap:12px;margin:0 0 14px;padding:8px 8px 8px 14px;border:1px solid var(--steeld);border-left:3px solid var(--steel);background:rgba(10,14,20,.7);font-family:var(--mono);font-size:13px;letter-spacing:.04em;color:var(--label)}
.ub-undo span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ub-undo b{font-weight:400;color:var(--text);margin-right:8px}
.ub-hint{margin:2px 0 0;font-family:var(--mono);font-size:12.5px;line-height:1.5;letter-spacing:.04em;color:var(--amber)}
.ub-cmd{font-family:var(--mono);color:var(--text);background:var(--panel2);padding:0 4px;user-select:all;overflow-wrap:anywhere}
.ub-hint::before{content:'▲ ';}
.ub-hazard{height:6px;margin-bottom:12px;background:repeating-linear-gradient(135deg,var(--hazard) 0 8px,transparent 8px 16px)}
.ub-chip{background:none;border:0;cursor:pointer;padding:0 8px;font:400 12px/1 'UB Tech Mono','Share Tech Mono','SF Mono',ui-monospace,monospace;letter-spacing:.1em;color:#f0a202}
.ub-chip:hover,.ub-chip:focus-visible{color:#00f5ff}
/* ── card context + ask drawer ── */
.ub-detail{grid-column:2;display:flex;flex-direction:column;gap:10px;margin-top:2px}
.ub-dtoggle{align-self:flex-start;background:none;border:1px solid var(--steeld);color:var(--label);cursor:pointer;
  padding:5px 12px;font:400 12.5px var(--mono);letter-spacing:.12em;text-transform:uppercase;
  clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)}
.ub-dtoggle:hover,.ub-dtoggle[aria-expanded="true"]{border-color:var(--cyan);color:var(--cyan)}
.ub-panel{border:1px solid var(--steeld);background:rgba(5,7,10,.55);padding:14px 16px;
  clip-path:polygon(0 0,calc(100% - 12px) 0,100% 12px,100% 100%,12px 100%,0 calc(100% - 12px));
  display:flex;flex-direction:column;gap:12px}
.ub-block{margin:0;padding:10px 12px;border-left:3px solid var(--amber);background:rgba(240,162,2,.08);
  font-size:16px;line-height:1.45;color:var(--text);white-space:pre-wrap}
.ub-block b{display:block;font-family:var(--mono);font-weight:400;font-size:11.5px;letter-spacing:.14em;
  color:var(--amber);margin-bottom:4px}
.ub-body{margin:0;font-size:16px;font-weight:500;line-height:1.5;color:var(--muted);white-space:pre-wrap}
.ub-kvs{display:grid;grid-template-columns:max-content 1fr;gap:5px 14px;font-size:15px;color:var(--muted);margin:0}
.ub-kvs dt{font-family:var(--mono);font-size:12px;letter-spacing:.1em;color:var(--label);text-transform:uppercase;padding-top:2px}
.ub-kvs dd{margin:0;min-width:0;overflow-wrap:anywhere}
.ub-kvs dd em{font-style:normal;color:var(--cyan)}
.ub-subhead{font-family:var(--mono);font-size:12px;letter-spacing:.14em;color:var(--label);text-transform:uppercase;
  border-bottom:1px solid var(--steeld);padding-bottom:5px;margin:2px 0 0}
.ub-cmt{padding:8px 0;border-bottom:1px solid rgba(89,110,135,.28)}
.ub-cmt:last-child{border-bottom:0}
.ub-cmt .h{font-family:var(--mono);font-size:11.5px;letter-spacing:.1em;color:var(--dim);text-transform:uppercase;margin-bottom:3px}
.ub-cmt .h em{font-style:normal;color:var(--cyan)}
.ub-cmt p{margin:0;font-size:15.5px;line-height:1.45;color:var(--muted);white-space:pre-wrap}
.ub-ev{display:flex;gap:10px;font-family:var(--mono);font-size:12px;line-height:1.5;color:var(--dim);text-transform:uppercase}
.ub-ev em{font-style:normal;color:var(--cyan);min-width:160px}
.ub-note{font-family:var(--mono);font-size:12px;line-height:1.5;color:var(--dim);letter-spacing:.04em}
.ub-fault{font-family:var(--mono);font-size:12.5px;line-height:1.5;color:var(--mag);white-space:pre-wrap}
.ub-askwrap{border:1px solid var(--steeld);background:rgba(5,7,10,.55);display:flex;flex-direction:column}
.ub-askwrap .hd{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:7px 12px;
  border-bottom:1px solid var(--steeld);font-family:var(--mono);font-size:12px;letter-spacing:.12em;color:var(--label);text-transform:uppercase}
.ub-msgs{display:flex;flex-direction:column;gap:9px;padding:12px;max-height:300px;overflow-y:auto}
.ub-msg{max-width:92%;padding:8px 11px;border:1px solid var(--steeld);background:var(--panel2);
  clip-path:polygon(0 0,calc(100% - 8px) 0,100% 8px,100% 100%,8px 100%,0 calc(100% - 8px))}
.ub-msg.user{align-self:flex-end;border-color:rgba(0,245,255,.45);background:rgba(0,245,255,.06)}
.ub-msg.assistant{align-self:flex-start;border-color:rgba(240,162,2,.35)}
.ub-msg .who{font-family:var(--mono);font-size:10.5px;letter-spacing:.14em;color:var(--label);text-transform:uppercase;margin-bottom:3px}
.ub-msg p{margin:0;font-size:15.5px;line-height:1.48;color:var(--text);white-space:pre-wrap;overflow-wrap:anywhere}
.ub-msg p strong{font-weight:700;color:#fff}
.ub-msg .use{margin-top:7px}
.ub-chatbar{display:flex;gap:8px;align-items:flex-end;padding:10px 12px;border-top:1px solid var(--steeld)}
.ub-chatbar textarea{flex:1;min-height:40px;max-height:120px;resize:vertical;background:var(--base);color:var(--text);
  border:1px solid var(--steel);padding:8px 10px;font:500 15.5px/1.4 var(--disp);outline:none}
.ub-chatbar textarea:focus{border-color:var(--amber);box-shadow:0 0 0 1px var(--amber)}
.ub-chatbar textarea::placeholder{color:var(--dim)}
.ub-thinking{font-family:var(--mono);font-size:12.5px;letter-spacing:.1em;color:var(--cyan)}
.ub-thinking::after{content:'…';animation:ub-blink2 1s steps(2) infinite}
/* ── layers: ASCII contour field (canvas) → tints/scanlines/grain → scrolling content ── */
.ub-field{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.ub-fx{position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(rgba(153,97,255,.07),rgba(153,97,255,0) 320px),
    linear-gradient(0deg,rgba(26,219,184,.045),rgba(26,219,184,0) 220px),
    repeating-linear-gradient(180deg,transparent 0 3px,rgba(0,0,0,.045) 3px 4px)}
.ub-grain{position:absolute;inset:-64px;pointer-events:none;opacity:.07;mix-blend-mode:overlay;background-size:256px 256px;
  animation:ub-grain .9s steps(6) infinite}
@keyframes ub-grain{0%{transform:translate(0,0)}20%{transform:translate(-31px,17px)}40%{transform:translate(23px,-41px)}
  60%{transform:translate(-11px,53px)}80%{transform:translate(47px,9px)}100%{transform:translate(0,0)}}
.ub-scroll{position:absolute;inset:0;overflow-y:auto}
/* ── hero: ANSI-shadow wordmark with the X55 glitch_title split ── */
.ub-hero{display:grid;grid-template-columns:1fr auto;gap:28px;align-items:end;position:relative}
.ub-water{position:absolute;right:-6px;top:-14px;margin:0;font:700 15px/1.05 var(--ascii);white-space:pre;pointer-events:none;user-select:none}
.ub-banner{position:relative;margin:12px 0 10px;font:13px/1.02 var(--ascii);white-space:pre;letter-spacing:0;user-select:none}
.ub-banner pre{margin:0;font:inherit;white-space:pre}
.ub-banner .s{color:var(--steel)}.ub-banner .b{color:var(--text)}
.ub-banner .c,.ub-banner .m{position:absolute;inset:0;opacity:.9;pointer-events:none}
.ub-banner .c{color:var(--cyan);transform:translateX(-1.5px)}.ub-banner .m{color:var(--mag);transform:translateX(1.5px)}
.ub-banner .c *,.ub-banner .m *{color:inherit!important}
.ub-banner .top{position:relative}
.ub-banner .c{animation:ub-gc 5.2s steps(1) infinite}.ub-banner .m{animation:ub-gm 5.2s steps(1) infinite}
.ub-banner .top{animation:ub-gt 5.2s steps(1) infinite}
@keyframes ub-gc{0%,88%,100%{transform:translateX(-1.5px);clip-path:none}
  89%{transform:translateX(-7px);clip-path:inset(18% 0 58% 0)}91%{transform:translateX(5px);clip-path:inset(62% 0 12% 0)}93%{transform:translateX(-3px);clip-path:inset(40% 0 40% 0)}}
@keyframes ub-gm{0%,88%,100%{transform:translateX(1.5px);clip-path:none}
  89%{transform:translateX(6px);clip-path:inset(55% 0 20% 0)}91%{transform:translateX(-5px);clip-path:inset(8% 0 70% 0)}93%{transform:translateX(4px);clip-path:inset(30% 0 52% 0)}}
@keyframes ub-gt{0%,88%,94%,100%{transform:none}90%{transform:translateX(3px)}92%{transform:translateX(-2px)}}
/* ── Nous girl tamagotchi: canvas pet in a chamfered shell, mood meter + XP ── */
.ub-pet{position:relative;width:360px;flex:none;background:rgba(10,15,22,.86);border:1px solid var(--steel);cursor:pointer;
  clip-path:polygon(14px 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%,0 14px)}
.ub-pet canvas{display:block;width:360px;height:392px}
.ub-pet .bar{display:flex;justify-content:space-between;align-items:center;padding:6px 12px 8px;border-top:1px solid var(--steeld);
  font-family:var(--mono);font-size:12px;letter-spacing:.12em;color:var(--label)}
.ub-pet .bar b{font-weight:400}.ub-pet .hearts{color:var(--mag);letter-spacing:.2em;font-family:var(--ascii)}
.ub-pet:hover{border-color:var(--amber)}
/* ── status strip: tiles + SFX + ticker ── */
.ub-strip{display:flex;gap:10px;flex-wrap:wrap;align-items:stretch;margin:18px 0 0}
.ub-filter{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 14px}
.ub-filter input,.ub-filter select{min-width:0;max-width:100%;height:40px;padding:8px 12px;border:1px solid var(--steel);border-radius:0;background:var(--base);color:var(--text);font:500 17px var(--disp)}
.ub-filter input{flex:1 1 240px}.ub-filter input::placeholder{color:var(--dim)}
.ub-filter input:focus,.ub-filter select:focus{outline:2px solid var(--amber);outline-offset:2px}
.ub-filter-status{font-family:var(--mono);font-size:12px;color:var(--label);margin-bottom:14px}
.ub-sfx{display:flex;align-items:center;gap:8px}
.ub-sfx .bars{display:inline-flex;gap:2px;align-items:flex-end;height:14px}
.ub-sfx .bars i{display:block;width:3px;background:currentColor;animation:ub-eq .9s ease-in-out infinite}
.ub-sfx .bars i:nth-child(2){animation-delay:-.3s}.ub-sfx .bars i:nth-child(3){animation-delay:-.6s}
.ub-sfx.off .bars i{animation:none;height:3px!important;opacity:.5}
@keyframes ub-eq{0%,100%{height:4px}50%{height:14px}}
.ub-ticker{position:relative;overflow:hidden;margin:16px 0 0;height:30px;border-top:1px solid var(--steeld);border-bottom:1px solid var(--steeld);
  background:rgba(5,7,10,.7);-webkit-mask-image:linear-gradient(90deg,transparent,#000 40px,#000 calc(100% - 40px),transparent)}
.ub-ticker .run{position:absolute;top:0;left:0;display:flex;white-space:nowrap;height:30px;align-items:center;
  font-family:var(--mono);font-size:13.5px;letter-spacing:.1em;color:var(--label);animation:ub-tick linear infinite}
.ub-ticker .run span{padding-right:44px}.ub-ticker em{font-style:normal;color:var(--cyan)}.ub-ticker b{font-weight:400;color:var(--amber)}
@keyframes ub-tick{from{transform:translateX(0)}to{transform:translateX(-50%)}}
/* ── card motion: staggered boot-in, hover scan, unbl0cked flash ── */
.ub-card{animation:ub-in .42s cubic-bezier(.2,.7,.2,1) both;animation-delay:calc(var(--i,0) * 55ms)}
@keyframes ub-in{0%{opacity:0;transform:translateX(-14px)}55%{opacity:1;transform:translateX(2px)}
  62%{transform:translateX(-3px) skewX(-2deg)}70%{transform:translateX(1px)}100%{opacity:1;transform:none}}
.ub-card>.in{position:relative}
.ub-card.done{background:var(--green)!important}
.ub-card.done>.in::before{content:'■ UNBL0CKED';position:absolute;inset:0;display:grid;place-items:center;z-index:2;
  font:400 26px var(--mono);letter-spacing:.3em;color:var(--green);background:rgba(5,7,10,.88);animation:ub-done .5s steps(4) both}
/* answered but still blocked (keep-blocked or triage): no false UNBL0CKED */
.ub-card.done.kept>.in::before{content:'■ ANSWERED'}
@keyframes ub-done{0%{opacity:0;letter-spacing:1.2em}100%{opacity:1;letter-spacing:.3em}}
.ub-chip.new{animation:ub-blink .5s steps(2) 6}
@keyframes ub-blink{50%{color:#ff2bd6}}
.ub-cursor{display:inline-block;width:.6em;height:1em;margin-left:4px;vertical-align:-2px;background:var(--amber);animation:ub-blink2 1.06s steps(1) infinite}
@keyframes ub-blink2{50%{opacity:0}}
@media (min-width:761px) and (max-width:1100px){.ub-pet,.ub-pet canvas{width:300px}.ub-pet canvas{height:327px}.ub-hero{gap:20px}.ub-banner{font-size:clamp(9.5px,1.34vw,11px)}}
@media (max-width:760px){.ub-hero{grid-template-columns:1fr}.ub-pet{display:none}.ub-banner{font-size:9px}.ub-water{display:none}}
@media (max-width:380px){.ub-banner{font-size:8px}}
@media (max-width:640px){.ub-wrap{padding:20px 16px 40px}
  .ub-card>.in{grid-template-columns:minmax(0,1fr)}.ub-idx{display:none}.ub-card>.in>:not(.ub-idx){grid-column:1}
  .ub-ta{height:72px}.ub-btns.tools{margin-left:-10px}.ub-btns.tools .ub-btn{padding:0 10px;height:34px;font-size:14px}}
.ub.fx-off *,.ub.fx-off *::before,.ub.fx-off *::after{animation:none!important;transition:none!important}
.ub.fx-off .ub-grain,.ub.fx-off .ub-banner .c,.ub.fx-off .ub-banner .m{display:none}
.ub.fx-off .ub-ticker .run{position:static;flex-wrap:wrap}
@media (prefers-reduced-motion:reduce){.ub *,.ub *::before,.ub *::after{transition:none!important;animation:none!important}
  .ub-ticker .run{position:static;flex-wrap:wrap}}
`

// ── ASCII assets (pyfiglet ansi_shadow / standard; crystal = luminance pass over the sunstone logo) ──
const BANNER = [
  '██╗   ██╗███╗   ██╗██████╗ ██╗      ██████╗  ██████╗██╗  ██╗',
  '██║   ██║████╗  ██║██╔══██╗██║     ██╔═████╗██╔════╝██║ ██╔╝',
  '██║   ██║██╔██╗ ██║██████╔╝██║     ██║██╔██║██║     █████╔╝',
  '██║   ██║██║╚██╗██║██╔══██╗██║     ████╔╝██║██║     ██╔═██╗',
  '╚██████╔╝██║ ╚████║██████╔╝███████╗╚██████╔╝╚██████╗██║  ██╗',
  ' ╚═════╝ ╚═╝  ╚═══╝╚═════╝ ╚══════╝ ╚═════╝  ╚═════╝╚═╝  ╚═╝'
]
const HERMES = [
  ' _   _ _____ ____  __  __ _____ ____',
  '| | | | ____|  _ \\|  \\/  | ____/ ___|',
  '| |_| |  _| | |_) | |\\/| |  _| \\___ \\',
  '|  _  | |___|  _ <| |  | | |___ ___) |',
  '|_| |_|_____|_| \\_\\_|  |_|_____|____/'
]
// Nous girl (Hermes Agent mascot art, MIT, © 2025 Nous Research; see NOTICE). 96×52 shape-matched ASCII of
// assets/nous-girl-white.svg: ink inside her silhouette becomes glyphs. blink/wink/talk use hermes-gadget face geometry.
const NOUS = {"base": ["                                          ._____________.", "                                  ,__~=<PMMMM%@@@@@@@@@@@#ggg__", "                             __ygZ______,      ^fM#@@@@@@@@@@@@#gg_", "                         _gg#@@@@@@@@@@@@#gg_      fM@@@@@@@@@@@@@@%g_", "                     ._g#@@@@@@@@@@@@@@@@@@@@%g,     ^M@@@@@@@@@@@@@@@g_.", "                  ._g@@@@@@@@@@@@@@@@@@@@@@@@@@@g_     ^M@@@@@@@@@@@@@@@#p.", "                _g@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@g,     T@@@@@@@@@@@@#@@#}_", "              _@@@@@@@@@@@@@@@@@@@@@@@@@%@@@#@Z%PfM#L     ?%@@@@@@@@@@@ZQ#E'l,", "            _%M#@@@@@@@Q@@@@@@@@@@@@@@@@bf#@B\"   ;p9@L     '%@@@D@@@@@Mfl\"l gp,", "          _gPg#Q%#@%@%l#@@%@#$@@@@@@@@@%M;'Q     J@g7ML     '%M%EfMM%Ml   .;%@p,", "         ;Pl4M5E%@Q#M.dM@B#@l$'^^fT@%MTt   '%ggjgZ@@%gZL     ?gg_ ?gg__g/_$g9@@p,", "        jt.r   fTtMt Z   \"^' $L,.. $     . ,'%@@@@@@@@@#,     ]@@%gZ@@@@#Zp##B@@p", "       jE_c.,; .r_gpj#ggggg@gZ@@@@@g#ggjg$Lg$%@@@@@@@@@@E      Q@@@@Z@@@@#Q@@#@@#L", "      .#Eg@Bggpg@@@##@@@@@@@@@%@@@@@@@@@@#@@%@@@@@@@@@@@@;.___gJ@@@@#$@@@@%%@@@@@EL", "      g#g@@Q@@@@@@@@@@@@@@@@@@EQ@@@@@@@@@@@@@@@@@@@@@@@@@Ld#@@Ml@@@@@@Q@@@@#@@@@@@p,", "     |@#@@%@@@@@@@@@@@@@@@@@@@@/@@@@@@@@@@@@@@@@@@@@@@@@@@@$@@EM%@@@@@E#@@@@@@@@@@#L", "     $@@@@@@@@@@@@@@@@@@@@@@@@@b7@@@@@@@@@@@@@@@@@@@@@@@@%Q#@@@@%gD@@@@Z@@@@@@@@@@@@,", "     $@@@@@@@@@@@@@@@#@@@@@@@@@@L7@@@@@@@@@@@@@@@@@@@@@@@#@@@@@@@@@@@@@%$@@@@@@@@@@@L", "     $@@@@@@@@@@@@@@@EM@@@@@@@@@@Lf#@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@E#@@@@@@@@@@#", "     $@@@@@@@@@@@@@@@@LfM@@@#%@@#MPfM@@@@@@@@$@@@@@@@@@@@@@@@@@@@@@@@@@@@Z@@@@@@@@@@@L", "     '#@@@@@@@@@@@@#MPf\" ^^'j@Pl_gg;_!\"'''''''^ffM@@@@@@@@@@@@@@@@@@@@@@@EQ@@@@@@@@@@E", "      7@@@@#@@@@@PfTL.        sQ@#@@@#gg_        |@@@@@@@@@@@@@@@@@@@@@@@@Z@@@@@@@@@@@,", "       ^M@@#7#@@@L_gg2c       !P\"@@@@@fM#pn-     |@@@@@@@@@@fl___fM@@@@@@@@$@@@@@@@@@@L", "         ^M%%/T#@@#T@@g        - ?%@@P._Mt       |@@@@@@@@@@@@@@@@@@@@@@@@@E#@@@@@@@@@#", "            'f* %@% %@F        \"Y<<nwKf\"         j@@@@@@@@@@@@@@@@@@@@@@@@@#Z@@@@@@@@@@L", "                @@@gpF                           $@@@@@@@@@@@@@@@@@@@@@@@@@@EQ@@@@@@@@@@", "               |@@%^                             @@@@@@@@@@@@@@@@@@@@@@@@@@@@Z@@@@@@@@@@L", "               j@@PL                            :@@@@@@@@@@@@@@@@@@@@@@@@@@@@%$@@@@@@@@@b", "               $@@['5_                          j@@@@@@@@@@@@@@@@@@@@@@@@@@@@@p@@@@@@@@@@L", "               $@@L  J                          %@@@@@@@@@@@@@@@@@@@@@@@@@@@@@bQ@@@@@@@@@b", "               #@@L ]b___                      |@@@@@@@@@@@@@@@@@@@@@@@@@@#@@@@$@@@@@@@@@@L", "              :@@@@, T#g@%g__,                 $@@@@@@@@@#@@@@@@@@@@@@@@@@Q@@@@E@@@@@@@@@@%", "              j@@@@@,?EY  -f^                  #@@@@@@@@E$@@@@@@@@@@@@@@@@Q@@@@%%@@@#@@@@@@L", "              $@@@@@g,'T\"                     j@@@@@@@@% $@@@@@@@@@@@@@@@@@@@@@@@@@@#%@@@@@#,", "    _         %@@@@@@g,                       $@@@@@@@@l ]@@@@@@@@@@@@@@@#@@@@@@@@@@@$@@@@@@L", "  .gl        |@@@@@@@@%_                      @@@@@@@@E .j@@@@@@@@@@@@#@@@@@@@@@@@@@@E@@@@@@#.", "  g@         $@@@@@@@@@#_                    .@@@@@@@#_g@@@@@@@@@@@@@@@@@@@@@@@@@@@@@BQ@@@@@@L", " .@@,       .#@@@@@@@@@@@g_________ggg_,     '@@@@@@@@@#P^$@@@@@@@@@@@@@@@@@@@@@@@@@@@$@@@@@@@", " !@@g,     .g@@@@@@@@@@@@@@@@@@@@@@@@@@@p    '@@@@@@@P\"   ?@@@@@@@@@@@@@@@@@@@@@@@@@@@$@@@@@@@;", " L%@@#g___g#@@@@@E@@@@@@@@@@@@@@@@@@@@@@@%_   Q@@@@@@L   _g@@@@@@@@@@@@@@@@@@@@@@@@@@@$@@@@@@@L", " $/#@@@@@@@@@@@%tg@@@@@@@@@@@@@@@@@@@@@@@@@__g@@@@@@@@#%#@@@@@@@@@@@@@@@@@@@@@@@@@@@@@$@@@@@@@E", " ]%/M#@@@@@@@Mt.g@@@@#Q@@@@@@@@@@@@@@@@@@@@@@M^3@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@B#@@@@@@@B", "  T@g_fffff^ _g#@@@@@l@@@@@@@@@@@@@@@@@@@@@M\"   7#@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@%@@@@@@@@D", "   fM@@#gggg%@@@@@@@F$@@@@@@@@@@@@@@@@#%MP\"      'fM@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@E", "     fM%@@@@@@@@@@M\"j@@@@@@@@@@@@@@@@@@_            ^TM@@@@@@@@@@@@@@@@##%#@@@@@@@@@@@@@@@@@@@L", "        'ff#MMMff\".g@@@@@@@@@@@@@@@@@@@#_           _g#@MQ@MMZg#@#MMMMMMMM@ggZTM@@@@@@@@@@@@@B", "           ]@ggggg@@@@@M$@@@@@@@@@@@@@@@@L      __g##Mf_n^_g#@Mf\"          'fMNgZM@@@@@@@@@@@l", "            fM@@@@@@@Mt|@@@@@@@@@@@@@@@@@@L __g#@MP\" _r'_g@#P\"                 fMg/M@@@@@@@%l", "              'ffff^' .%@@@@@@@@@@@@@@@@@@@#M#Mf'  ./\" g@#P                      f%/M@@@@%P", "                     _@@@@@@@@@@@@@@@@Pi@@P'^     _P .g@M\"                        ?#/#@M^", "                   .g#@@@@@@@@@@#MM@#lg@P\"      _gP  g@P                           ]E]%", "                   ffffffffffff\"'\"ff\"ff\"       'ff   ff'                           'f'T"], "patch": {"blink": [[20, "     '#@@@@@@@@@@@@#MPf\" ^^'j@P\"-~~- \"\"'''''''^ffM@@@@@@@@@@@@@@@@@@@@@@@EQ@@@@@@@@@@E"], [21, "      7@@@@#@@@@@PfTL.                           |@@@@@@@@@@@@@@@@@@@@@@@@Z@@@@@@@@@@@,"], [22, "       ^M@@#7#@@@L_           jg_,      ._gL     |@@@@@@@@@@fl___fM@@@@@@@@$@@@@@@@@@@L"], [23, "         ^M%%/T#@@#,  .        ^TMM@g@@MMf\"      |@@@@@@@@@@@@@@@@@@@@@@@@@E#@@@@@@@@@#"], [24, "            'f* %@#MMMP'                         j@@@@@@@@@@@@@@@@@@@@@@@@@#Z@@@@@@@@@@L"], [25, "                @@@,,                            $@@@@@@@@@@@@@@@@@@@@@@@@@@EQ@@@@@@@@@@"]], "wink": [[20, "     '#@@@@@@@@@@@@#MPf\" ^^'j@P\"-~~- \"\"'''''''^ffM@@@@@@@@@@@@@@@@@@@@@@@EQ@@@@@@@@@@E"], [21, "      7@@@@#@@@@@PfTL.                           |@@@@@@@@@@@@@@@@@@@@@@@@Z@@@@@@@@@@@,"], [22, "       ^M@@#7#@@@L_gg2c       jg_,      ._gL     |@@@@@@@@@@fl___fM@@@@@@@@$@@@@@@@@@@L"], [23, "         ^M%%/T#@@#T@@g        ^TMM@g@@MMf\"      |@@@@@@@@@@@@@@@@@@@@@@@@@E#@@@@@@@@@#"], [24, "            'f* %@% %@F                          j@@@@@@@@@@@@@@@@@@@@@@@@@#Z@@@@@@@@@@L"]], "talk": [[31, "              :@@@@, T#g%#g__,                 $@@@@@@@@@#@@@@@@@@@@@@@@@@Q@@@@E@@@@@@@@@@%"], [32, "              j@@@@@,?EMMMff^                  #@@@@@@@@E$@@@@@@@@@@@@@@@@Q@@@@%%@@@#@@@@@@L"]]}}
// X55 palette as rgb triplets (x55_pocket.py: MINT SIGNAL VIOLET ROSE GOLD PROOF)
const RGB = { mint: '89,255,184', signal: '0,245,255', violet: '153,97,255', rose: '255,97,148', gold: '255,189,56', proof: '240,162,2' }
const reducedMotion = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

// ── Sound: sample-exact port of x55_pocket.py _tone/_seq/_env (22050 Hz mono, v2 levels) ──
const SFX_RATE = 22050
const env = (i, n, attack = 0.1, release = 0.45) => {
  const a = Math.max(1, Math.floor(n * attack)), r = Math.max(1, Math.floor(n * release))
  if (i < a) return i / a
  if (i >= n - r) return Math.max(0, (n - 1 - i) / r)
  return 1
}
const tone = (freq, ms, amp = 0.3, harm = 0) => {
  const n = Math.max(1, Math.floor(SFX_RATE * ms / 1000)), out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const t = i / SFX_RATE
    let v = Math.sin(2 * Math.PI * freq * t)
    if (harm) v = (1 - harm) * v + harm * Math.sin(2 * Math.PI * freq * 2 * t)
    out[i] = v * amp * env(i, n)
  }
  return out
}
const seq = notes => {
  const gap = new Float32Array(Math.floor(SFX_RATE * 6 / 1000))
  const parts = notes.flatMap(([f, ms, amp]) => [tone(f, ms, amp), gap])
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}
const SFX_SPECS = {
  move: () => tone(1500, 14, 0.22, 0.08),
  ok: () => seq([[660, 45, 0.38], [990, 72, 0.3]]),
  warn: () => seq([[300, 70, 0.38], [220, 92, 0.32]]),
  err: () => seq([[200, 80, 0.42], [140, 120, 0.36]])
}
let sfxOnNow = false   // sound is opt-in: a fresh profile stays silent until the SFX toggle is used
try { sfxOnNow = localStorage.getItem('unbl0ck.sfx') === 'on' } catch {}
const $sfxOn = atom(sfxOnNow)
let fxInit = true
try { fxInit = localStorage.getItem('unbl0ck.fx') !== 'off' } catch {}
const $fxOn = atom(fxInit)
const setFx = on => { $fxOn.set(on); try { localStorage.setItem('unbl0ck.fx', on ? 'on' : 'off') } catch {} }
const setSfx = on => { sfxOnNow = on; $sfxOn.set(on); try { localStorage.setItem('unbl0ck.sfx', on ? 'on' : 'off') } catch {} }
const sfx = (() => {
  let ac = null, bufs = null, lastAny = 0
  const last = {}
  const boot = () => {
    if (!sfxOnNow) return null   // no audio context until sound is switched on
    if (ac) return ac.state === 'suspended' ? ac.resume() : null
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)()
      bufs = {}
      for (const [k, make] of Object.entries(SFX_SPECS)) {
        const data = make(), b = ac.createBuffer(1, data.length, SFX_RATE)
        b.copyToChannel(data, 0)
        bufs[k] = b
      }
    } catch { ac = null }
  }
  return {
    boot,
    play(name) {
      if (!sfxOnNow || !ac || !bufs || ac.state !== 'running') return
      const now = performance.now()
      if (now - lastAny < 30 || now - (last[name] || 0) < 45) return // X55 throttles: 30 ms global, 45 ms per sound
      lastAny = last[name] = now
      const src = ac.createBufferSource()
      src.buffer = bufs[name]
      src.connect(ac.destination)
      src.start()
    },
    close() { try { ac && ac.close() } catch {} ac = null }
  }
})()

// ── X55 draw_ascii_field: topographic contours of a Gaussian height map, drifting slowly ──
const BUMPS = [[0.16, 0.3, 0.23, 0.92], [0.7, 0.2, 0.3, 0.78], [0.52, 0.88, 0.38, 1.0], [0.9, 0.78, 0.24, 0.62]]
const LEVELS = [[0.3, RGB.mint], [0.46, RGB.signal], [0.62, RGB.violet], [0.78, RGB.rose], [0.92, RGB.gold]]
function heightAt(nx, ny, t) {
  let v = 0
  for (let k = 0; k < 4; k++) {
    const [cx0, cy0, r, a] = BUMPS[k]
    const cx = cx0 + 0.035 * Math.sin(t * 0.045 + k * 1.7), cy = cy0 + 0.03 * Math.cos(t * 0.038 + k * 2.3)
    v += a * Math.exp(-((nx - cx) ** 2 + (ny - cy) ** 2) / (2 * r * r))
  }
  return v + 0.1 * Math.sin(nx * 7 + ny * 2 + t * 0.07) + 0.06 * Math.cos(nx * 2 - ny * 8 - t * 0.05)
}
function paintField(g, w, h, t) {
  const cw = 9, chh = 14, size = 11, cols = Math.floor(w / cw) + 1, rows = Math.floor(h / chh) + 1
  const H = new Float32Array((cols + 1) * (rows + 1))
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) H[r * (cols + 1) + c] = heightAt(c / cols, r / rows, t)
  g.clearRect(0, 0, w, h)
  g.font = `${size}px ui-monospace,Menlo,monospace`
  g.textBaseline = 'alphabetic'
  const batches = LEVELS.map(() => [])
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = H[r * (cols + 1) + c], vr = H[r * (cols + 1) + c + 1], vd = H[(r + 1) * (cols + 1) + c]
      for (let li = 0; li < LEVELS.length; li++) {
        const lv = LEVELS[li][0]
        const hx = (v - lv) * (vr - lv) <= 0 && Math.abs(v - vr) > 1e-9
        const vx = (v - lv) * (vd - lv) <= 0 && Math.abs(v - vd) > 1e-9
        if (hx || vx) {
          batches[li].push(hx && vx ? '+' : hx ? '-' : '|', c * cw, r * chh + size)
          break
        }
      }
    }
  }
  batches.forEach((b, li) => {
    g.fillStyle = `rgba(${LEVELS[li][1]},${0.1 + 0.018 * li})`
    for (let i = 0; i < b.length; i += 3) g.fillText(b[i], b[i + 1], b[i + 2])
  })
  // seeded speckle dust (random.seed(77); 240 per 1280×720)
  let s = 77
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648)
  g.font = '10px ui-monospace,Menlo,monospace'
  g.fillStyle = 'rgba(147,163,183,.045)'
  const n = Math.round(240 * (w * h) / (1280 * 720))
  for (let i = 0; i < n; i++) g.fillText('.:+'[Math.floor(rnd() * 3)], rnd() * w, rnd() * h)
}
function Field({ fx }) {
  const ref = useRef(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const still = !fx || reducedMotion()
    const off = document.createElement('canvas')
    let w = 0, h = 0, dpr = 1, raf = 0, lastField = -1e9, alive = true
    const t0 = performance.now()
    const size = () => {
      const b = cv.getBoundingClientRect()
      dpr = Math.min(2, window.devicePixelRatio || 1)
      w = Math.max(1, Math.round(b.width)); h = Math.max(1, Math.round(b.height))
      for (const c of [cv, off]) { c.width = w * dpr; c.height = h * dpr }
      lastField = -1e9
    }
    const frame = now => {
      if (!alive) return
      raf = still ? 0 : requestAnimationFrame(frame)
      if (document.hidden) return
      const t = (now - t0) / 1000
      if (now - lastField > 260) { // contours drift slowly; re-trace ~4×/s
        const og = off.getContext('2d')
        og.setTransform(dpr, 0, 0, dpr, 0, 0)
        paintField(og, w, h, still ? 0 : t)
        lastField = now
      }
      const g = cv.getContext('2d')
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, cv.width, cv.height)
      g.drawImage(off, 0, 0)
      if (still) return
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      // full-height scan sweep at 52 px/s with trailing glow (draw_ascii_anim)
      const sy = (t * 52) % (h + 40) - 20
      g.fillStyle = 'rgba(0,245,255,.018)'; g.fillRect(0, sy - 28, w, 28)
      g.fillStyle = 'rgba(0,245,255,.10)'; g.fillRect(0, sy, w, 1)
      // occasional horizontal glitch slice, ±4 px
      if (Math.floor(t * 4) % 23 === 0) {
        const gy = Math.floor((t * 91) % Math.max(1, h - 8)), o = Math.floor(t * 7) % 2 ? 4 : -4
        g.save(); g.beginPath(); g.rect(0, gy, w, 6); g.clip()
        g.setTransform(1, 0, 0, 1, 0, 0)
        g.clearRect(0, gy * dpr, cv.width, 6 * dpr); g.drawImage(off, o * dpr, 0)
        g.restore()
        g.fillStyle = 'rgba(255,43,214,.18)'; g.fillRect(0, gy, w, 1)
      }
    }
    const ro = new ResizeObserver(() => { size(); if (still) frame(performance.now()) })
    ro.observe(cv)
    size()
    raf = requestAnimationFrame(frame)
    return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect() }
  }, [fx])
  return jsx('canvas', { ref, className: 'ub-field', 'aria-hidden': true })
}

// film grain: one 256 px noise tile, generated once
let GRAIN = ''
function grainUrl() {
  if (GRAIN) return GRAIN
  try {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d'), img = g.createImageData(256, 256)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 255
    }
    g.putImageData(img, 0, 0)
    GRAIN = `url(${c.toDataURL()})`
  } catch {}
  return GRAIN
}

const bannerRow = line =>
  line.split(/(█+)/).filter(Boolean).map((run, i) => jsx('span', { className: run[0] === '█' ? 'b' : 's', children: run }, i))
const bannerPre = cls => jsx('pre', { className: cls, 'aria-hidden': true, children: BANNER.map((l, i) => jsxs('div', { children: bannerRow(l) }, i)) })
const Banner = () =>
  jsxs('h1', {
    className: 'ub-banner',
    'aria-label': 'UNBL0CK',
    children: [bannerPre('c'), bannerPre('m'), bannerPre('top')]
  })
const WATER_TONES = [RGB.signal, RGB.violet, RGB.proof, RGB.mint, RGB.rose]
const Watermark = () =>
  jsx('pre', {
    className: 'ub-water',
    'aria-hidden': true,
    children: HERMES.map((l, i) => jsx('div', { style: { color: `rgba(${WATER_TONES[i]},.045)` }, children: l }, i))
  })
// ── Pet: tamagotchi loop. Mood follows the queue; events (unbl0cked, fault, new ask, pat) drive reactions ──
const petBus = new Set()
const petEmit = ev => petBus.forEach(f => f(ev))
const PET_ROWS = NOUS.base.length, PET_COLS = 96
const frameRows = name => {
  const rows = NOUS.base.slice()
  for (const [r, line] of NOUS.patch[name] || []) rows[r] = line
  return rows
}
const PET_FRAMES = Object.fromEntries(['idle', 'blink', 'wink', 'talk'].map(n => [n, frameRows(n)]))
// Selective ramps from the X55 accents (not a rainbow): each mood drifts back and forth along 2-3 colours.
const RAMPS = {
  calm: [[0, 245, 255], [92, 140, 255], [153, 97, 255]],      // signal cyan → periwinkle → violet
  scan: [[0, 245, 255], [92, 140, 255], [153, 97, 255]],
  happy: [[89, 255, 184], [0, 245, 255], [120, 200, 255]],    // mint → cyan → ice
  worried: [[255, 189, 56], [240, 162, 2], [255, 97, 148]]   // gold → amber → rose
}
const rampAt = (stops, u) => {
  u = ((u % 2) + 2) % 2; if (u > 1) u = 2 - u                  // ping-pong, no hard wrap
  const f = u * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(f)), k = f - i
  const a = stops[i], b = stops[i + 1]
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}
const DENSE = new Set('@#%*')
const SCHEDULE = { // [frame, ms] loops per mood
  calm: [['idle', 2600], ['blink', 120], ['idle', 1800], ['talk', 140], ['idle', 100], ['talk', 140], ['idle', 1400], ['blink', 120], ['idle', 900], ['wink', 300], ['idle', 1600]],
  happy: [['idle', 1500], ['wink', 320], ['idle', 1200], ['talk', 120], ['idle', 90], ['talk', 120], ['idle', 90], ['talk', 120], ['idle', 1300], ['blink', 110], ['idle', 800]],
  worried: [['idle', 900], ['blink', 110], ['idle', 300], ['blink', 110], ['idle', 1800], ['talk', 140], ['idle', 120], ['talk', 140], ['idle', 2000]],
  scan: [['idle', 500], ['blink', 110], ['idle', 400], ['talk', 120], ['idle', 300]]
}
const MOOD_LABEL = { happy: 'HAPPY', calm: 'OK', worried: 'NEEDS YOU', scan: 'SCANNING' }
function Pet({ count, oldestH, loading, fx }) {
  const ref = useRef(null)
  const [xp, setXp] = useState(0)
  const mood = loading ? 'scan' : !count ? 'happy' : count > 6 || oldestH > 72 ? 'worried' : 'calm'
  const moodRef = useRef(mood)
  moodRef.current = mood
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const still = !fx || reducedMotion()
    const W = 360, H = 392, dpr = Math.min(2, window.devicePixelRatio || 1)
    cv.width = W * dpr; cv.height = H * dpr
    const g = cv.getContext('2d')
    const cw = 3.6, lh = 7.2, size = 6, ox = (W - PET_COLS * cw) / 2, oy = 8
    let raf = 0, alive = true, step = 0, stepAt = performance.now(), react = null, reactUntil = 0
    const parts = []
    const burst = (chars, rgb, n, x = W / 2, y = H * 0.42) => {
      for (let i = 0; i < n; i++) parts.push({ ch: chars[i % chars.length], x: x + (Math.random() - 0.5) * 90, y: y + (Math.random() - 0.5) * 40,
        vx: (Math.random() - 0.5) * 40, vy: -30 - Math.random() * 50, life: 1.4 + Math.random() * 0.6, rgb })
    }
    const onEvent = ev => {
      const now = performance.now()
      if (ev === 'joy') { react = { frame: 'wink', hop: true }; reactUntil = now + 1500; burst('*+*+', [255, 97, 148], 14); setXp(x => x + 1) }
      else if (ev === 'pat') { react = { frame: 'wink', hop: true }; reactUntil = now + 900; burst('*', [255, 43, 214], 4, W * 0.3, 150) }
      else if (ev === 'err') { react = { frame: 'blink', shake: true, tint: [255, 43, 214] }; reactUntil = now + 900; burst('!?', [255, 43, 214], 3, W * 0.78, 50) }
      else if (ev === 'new') { react = { frame: 'talk', hop: true }; reactUntil = now + 700; burst('!', [240, 162, 2], 2, W * 0.78, 50) }
      if (still) draw(now)
    }
    petBus.add(onEvent)
    function draw(now) {
      const t = now / 1000
      const loop = SCHEDULE[moodRef.current] || SCHEDULE.calm
      if (!still && now - stepAt > loop[step % loop.length][1]) { step = (step + 1) % loop.length; stepAt = now }
      const reacting = react && now < reactUntil
      const frame = reacting ? react.frame : still ? 'idle' : loop[step % loop.length][0]
      const rows = PET_FRAMES[frame]
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, W, H)
      // shell glow tinted by mood
      const glow = moodRef.current === 'worried' ? '240,162,2' : moodRef.current === 'happy' ? '89,255,184' : '0,245,255'
      const grd = g.createRadialGradient(W / 2, H * 0.45, 20, W / 2, H * 0.45, 170)
      grd.addColorStop(0, `rgba(${glow},${0.07 + (still ? 0 : 0.03 * Math.sin(t * 1.3))})`); grd.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = grd; g.fillRect(0, 0, W, H)
      // body motion: breathe-bob, hop on joy, shake on fault
      let dx = 0, dy = still ? 0 : Math.sin(t * 2.1) * 1.6
      if (reacting && react.hop) { const k = 1 - (reactUntil - now) / 1500; dy -= Math.abs(Math.sin(k * Math.PI * 3)) * 9 * (1 - k) }
      if (reacting && react.shake) dx = Math.sin(now / 18) * 3.5
      g.font = `${size}px ui-monospace,Menlo,monospace`
      g.textBaseline = 'top'
      // flowing rainbow: hue by diagonal position + time; dense ink saturated, light ink pastel
      const buckets = new Map()
      const speed = moodRef.current === 'worried' ? 0.04 : 0.07
      for (let r = 0; r < rows.length; r++) {
        const line = rows[r]
        const wob = still ? 0 : Math.sin(t * 2.4 + r * 0.35) * 0.35
        for (let c = 0; c < line.length; c++) {
          const ch = line[c]
          if (ch === ' ') continue
          const u = (c * 0.006 + r * 0.012) - (still ? 0 : t * speed)
          const q = Math.round(((u % 2) + 2) % 2 * 18) % 36
          const dense = DENSE.has(ch) ? 1 : 0
          const key = q * 2 + dense
          let arr = buckets.get(key)
          if (!arr) buckets.set(key, (arr = []))
          arr.push(ch, ox + c * cw + dx + wob, oy + r * lh + dy)
        }
      }
      const tint = reacting && react.tint
      for (const [key, arr] of buckets) {
        let [R, G, B] = rampAt(RAMPS[moodRef.current] || RAMPS.calm, (key >> 1) / 18)
        if (!(key & 1)) { R = R + (255 - R) * 0.3; G = G + (255 - G) * 0.3; B = B + (255 - B) * 0.3 }
        if (tint) { R = (R + tint[0]) / 2; G = (G + tint[1]) / 2; B = (B + tint[2]) / 2 }
        g.fillStyle = `rgba(${R | 0},${G | 0},${B | 0},${key & 1 ? 0.96 : 0.62})`
        for (let i = 0; i < arr.length; i += 3) g.fillText(arr[i], arr[i + 1], arr[i + 2])
      }
      // mood props: sparkles when happy (nothing is ever drawn over her ASCII)
      if (!still && moodRef.current === 'happy' && Math.random() < 0.05) burst('*+.', rampAt(RAMPS.happy, Math.random()).map(v => v | 0), 1, 30 + Math.random() * (W - 60), 40 + Math.random() * 200)
      // particles
      g.font = '13px ui-monospace,Menlo,monospace'
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]
        p.life -= 1 / 30; p.x += p.vx / 30; p.y += p.vy / 30; p.vy += 26 / 30
        if (p.life <= 0) { parts.splice(i, 1); continue }
        g.fillStyle = `rgba(${p.rgb[0]},${p.rgb[1]},${p.rgb[2]},${Math.min(1, p.life)})`
        g.fillText(p.ch, p.x, p.y)
      }
      // CRT: scan sweep over the pet
      if (!still) {
        const sy = (t * 52) % (H + 20) - 10
        g.fillStyle = `rgba(${glow},.05)`; g.fillRect(0, sy - 18, W, 18)
        g.fillStyle = `rgba(${glow},.45)`; g.fillRect(0, sy, W, 1)
      }
    }
    let last = 0
    const loop = now => {
      if (!alive) return
      raf = requestAnimationFrame(loop)
      if (document.hidden || now - last < 33) return // ~30 fps
      last = now
      draw(now)
    }
    draw(performance.now())
    if (!still) raf = requestAnimationFrame(loop)
    return () => { alive = false; cancelAnimationFrame(raf); petBus.delete(onEvent) }
  }, [fx])
  useEffect(() => { if (fx === false || reducedMotion()) petEmit('redraw') }, [mood])
  const hearts = mood === 'happy' ? 4 : mood === 'calm' ? 3 : mood === 'scan' ? 2 : 1
  return jsxs('div', {
    className: 'ub-pet',
    title: 'Pat her',
    onClick: () => { sfx.boot(); sfx.play('ok'); petEmit('pat') },
    children: [
      jsx('canvas', { ref, 'aria-label': `Nous mascot, mood ${MOOD_LABEL[mood]}` }),
      jsxs('div', {
        className: 'bar',
        children: [
          jsxs('span', { children: ['NOUS \\\\ ', jsx('b', { style: { color: mood === 'worried' ? '#f0a202' : mood === 'happy' ? '#45b280' : '#00f5ff' }, children: MOOD_LABEL[mood] })] }),
          jsx('span', { className: 'hearts', children: '♥'.repeat(hearts) + '♡'.repeat(4 - hearts) }),
          jsxs('span', { children: ['XP ', jsx('b', { style: { color: '#f0a202' }, children: pad(xp) })] })
        ]
      })
    ]
  })
}
function Ticker({ items }) {
  if (!items.length) return null
  const runs = items.map(i =>
    jsxs('span', {
      children: [jsx('b', { children: '◆ ' }), jsx('em', { children: i.source === 'kanban' ? i.task_id : i.source === 'prompt' ? `${String(i.kind || 'PROMPT').toUpperCase()} · LIVE` : i.source === 'pairing' ? `PAIRING · ${String(i.platform || '').toUpperCase()}` : i.source === 'outside' ? `${String(i.kind || 'other').toUpperCase()} · OUTSIDE` : (i.owner || i.profile || 'CHAT').toUpperCase() }), ` · ${String(i.title || '').toUpperCase()} · ${ago(i.since)}`]
    }, `${i.id}`)
  )
  const chars = items.reduce((n, i) => n + String(i.title || '').length + 24, 0)
  const dur = Math.max(12, (chars * 8.6 + items.length * 44) / 24) // X55 ticker: 24 px/s
  return jsx('div', {
    className: 'ub-ticker',
    'aria-hidden': true,
    children: jsxs('div', { className: 'run', style: { animationDuration: `${dur}s` }, children: [...runs, ...runs.map(r => ({ ...r, key: `${r.key}~` }))] })
  })
}
function FxToggle() {
  const on = useValue($fxOn)
  return button({
    kind: on ? '' : 'ghost',
    'aria-pressed': on,
    title: 'Motion and glitch effects (photosensitivity)',
    onClick: () => { setFx(!on); sfx.play('move') },
    children: on ? 'FX ON' : 'FX OFF'
  })
}
function SfxToggle() {
  const on = useValue($sfxOn)
  return button({
    kind: on ? 'ub-sfx' : 'ub-sfx off',
    'aria-pressed': on,
    title: 'Sound effects',
    onClick: () => {
      const next = !on
      setSfx(next)
      if (next) { sfx.boot(); setTimeout(() => sfx.play('ok'), 30) }
    },
    children: [jsxs('span', { className: 'bars', children: [jsx('i', {}), jsx('i', {}), jsx('i', {})] }), on ? 'SFX ON' : 'SFX OFF']
  })
}

function ago(sec) {
  if (!sec) return ''
  const s = Math.max(0, Date.now() / 1000 - sec)
  if (s < 90) return 'JUST NOW'
  if (s < 5400) return `${Math.round(s / 60)} MIN`
  if (s < 129600) return `${Math.round(s / 3600)} H`
  return `${Math.round(s / 86400)} D`
}
const ageClass = sec => {
  const h = (Date.now() / 1000 - (sec || 0)) / 3600
  return h > 72 ? 'ub-age stale' : h > 24 ? 'ub-age warn' : 'ub-age'
}
const pad = n => String(n).padStart(2, '0')

// Models often answer in markdown. The panel shows plain text, so turn tables into
// "label: value" lines, drop heading marks and rules, and keep **bold** as <strong>.
function cleanReply(text) {
  const src = String(text || '').split('\n')
  const isRule = l => /^[\s|:\-]+$/.test(l) && /-{2,}/.test(l)
  const out = []
  src.forEach((raw, i) => {
    let line = raw.replace(/\s+$/, '')
    if (isRule(line)) return
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (i + 1 < src.length && isRule(src[i + 1])) return   // table header row
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()).filter(Boolean)
      line = cells.length > 1 ? `• ${cells[0]}: ${cells.slice(1).join(' · ')}` : cells.join('')
    }
    line = line.replace(/^\s*#{1,6}\s+/, '').replace(/^\s*[-*]\s+/, '• ').replace(/^\s*-{3,}\s*$/, '')
    out.push(line.replace(/`([^`\n]+)`/g, '$1'))
  })
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
// Desktop's Kanban page is a bundled plugin that ships off. Without it the
// router quietly falls back to Home, so say how to turn it on.
const LOCAL_PLATFORMS = ['desktop', 'cli', 'tui', 'local', 'gui']
const PLATFORM_LABELS = { desktop: 'Hermes Desktop', cli: 'the Hermes CLI', tui: 'the Hermes TUI', api_server: 'the API' }
function platformLabel(p) {
  p = String(p || '')
  return PLATFORM_LABELS[p] || p.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}
function openBoard() {
  host.navigate('/kanban')
  setTimeout(() => {
    if (!/^#\/kanban\b/.test(String(window.location.hash || ''))) {
      host.notify({ kind: 'info', message: 'Turn on the bundled Kanban plugin (Capabilities → Plugins → Kanban) to open the board here.' })
    }
  }, 400)
}
const replyPlain = text => cleanReply(text).replace(/\*\*(.+?)\*\*/g, '$1')
const replyParts = text =>
  cleanReply(text).split(/\*\*(.+?)\*\*/g).map((s, i) => (i % 2 ? jsx('strong', { children: s }, i) : s))

const button = ({ kind = '', keycap, children, ...rest }) =>
  jsxs('button', {
    type: 'button',
    className: `ub-btn ${kind}`,
    ...rest,
    children: [keycap ? jsx('span', { className: 'ub-key', children: keycap }) : null, children]
  })

const ts = value => {
  if (!value) return ''
  try { return new Date(value * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) } catch { return '' }
}
const bytes = n => {
  if (!n) return '0 B'
  if (n > 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  if (n > 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

const seedDraft = (item, data) => {
  const d = data || {}
  const parts = [
    'Help me decide about this Kanban card. Do not change anything without asking me first.',
    '',
    `Board: ${item.board}`,
    `Card: ${item.task_id} — ${item.title}`
  ]
  if (item.ask) parts.push(`Blocked because: ${item.ask}`)
  if (d.body) parts.push('', 'Description:', d.body)
  const comments = (d.comments || []).slice(-5)
  if (comments.length) parts.push('', 'Recent comments:', ...comments.map(c => `- ${c.author}: ${c.body}`))
  parts.push('', 'My question: ')
  return parts.join('\n')
}

function CardDetail({ data, loading, error }) {
  if (loading && !data) return jsx('div', { className: 'ub-note', children: 'Loading card context…' })
  if (error && !data) return jsx('div', { className: 'ub-fault', children: `CONTEXT FAULT \\\\ ${error}` })
  if (!data) return null
  const block = data.block || {}
  const ws = data.workspace || {}
  const graph = data.graph || {}
  const run = data.last_run
  const rows = [
    ['STATUS', data.status],
    ['PRIORITY', data.priority != null ? String(data.priority) : ''],
    ['BLOCK KIND', block.kind],
    ['RECURRENCES', block.recurrences != null ? String(block.recurrences) : ''],
    ['ASSIGNEE', data.assignee],
    ['CREATED BY', data.created_by],
    ['SESSION', data.session_id],
    ['CREATED', ts(data.created_at)],
    ['WORKSPACE', ws.kind],
    ['PATH', ws.path],
    ['BRANCH', ws.branch],
    ['PROJECT', ws.project_id],
    ['PR', data.pr ? (data.pr.reference || data.pr.classification || '') : '']
  ].filter(([, value]) => value !== null && value !== undefined && value !== '')
  return jsxs('div', {
    className: 'ub-panel',
    children: [
      block.reason ? jsxs('div', {
        className: 'ub-block',
        children: [
          jsx('b', { children: `LATEST BLOCK${block.kind ? ` · ${String(block.kind).toUpperCase()}` : ''}${block.recurrences > 1 ? ` · LOOP ${block.recurrences}` : ''}` }),
          block.reason
        ]
      }) : null,
      error ? jsx('div', { className: 'ub-fault', children: `CONTEXT REFRESH FAULT \\\\ ${error}` }) : null,
      data.body ? jsxs('div', {
        children: [jsx('div', { className: 'ub-subhead', children: 'DESCRIPTION' }), jsx('p', { className: 'ub-body', children: data.body })]
      }) : null,
      rows.length ? jsx('dl', {
        className: 'ub-kvs',
        children: rows.map(([key, value]) => jsxs('div', {
          style: { display: 'contents' },
          children: [jsx('dt', { children: key }), jsx('dd', { children: String(value) })]
        }, key))
      }) : null,
      (graph.parents?.length || graph.children?.length) ? jsxs('div', {
        children: [
          jsx('div', { className: 'ub-subhead', children: 'GRAPH' }),
          jsx('div', {
            className: 'ub-note',
            children: [
              graph.parents?.length ? `Parents: ${graph.parents.map(x => `${x.id} ${x.title} (${x.status})`).join(' · ')}` : '',
              graph.parents?.length && graph.children?.length ? '\n' : '',
              graph.children?.length ? `Children: ${graph.children.map(x => `${x.id} ${x.title} (${x.status})`).join(' · ')}` : ''
            ].join('')
          })
        ]
      }) : null,
      run ? jsxs('div', {
        children: [
          jsx('div', { className: 'ub-subhead', children: `LAST RUN · ${String(run.outcome || run.status || '').toUpperCase()}` }),
          jsx('div', { className: 'ub-note', children: [run.summary, run.error].filter(Boolean).join('\n') || 'No summary.' })
        ]
      }) : null,
      data.attachments?.length ? jsxs('div', {
        children: [
          jsx('div', { className: 'ub-subhead', children: `ATTACHMENTS · ${data.attachments.length}` }),
          jsx('div', { className: 'ub-note', children: data.attachments.map(a => `${a.filename} (${bytes(a.size)})`).join('\n') })
        ]
      }) : null,
      data.comments?.length ? jsxs('div', {
        children: [
          jsx('div', { className: 'ub-subhead', children: `COMMENTS · ${data.comments.length}` }),
          ...data.comments.slice(-12).map(c => jsxs('div', {
            className: 'ub-cmt',
            children: [
              jsxs('div', { className: 'h', children: [jsx('em', { children: c.author }), ` · ${ts(c.created_at)}`] }),
              jsx('p', { children: c.body })
            ]
          }, c.id))
        ]
      }) : null,
      data.events?.length ? jsxs('div', {
        children: [
          jsx('div', { className: 'ub-subhead', children: 'RECENT EVENTS' }),
          ...data.events.slice(-8).map(e => jsxs('div', {
            className: 'ub-ev',
            children: [
              jsx('em', { children: e.kind }),
              jsx('span', { children: [ts(e.created_at), e.payload?.reason ? ` · ${String(e.payload.reason).slice(0, 180)}` : ''].join('') })
            ]
          }, e.id))
        ]
      }) : null
    ]
  })
}

// Session memory only: source faults and route remounts must not discard a typed answer.
// Keep the original version so recovering a changed question cannot authorize a stale reply.
const ANSWER_DRAFT_TTL = 30 * 60 * 1000
const ASK_MAX_CHARS = 20000       // the server's per-message limit; longer text is refused before it is stored
const ASK_DEADLINE_MS = 150000    // one ask (initial request plus polling) never waits longer than this
// One id per ask, kept across Retry, so a lost response cannot start a second model call.
const newAskRequestId = () => {
  const bytes = new Uint8Array(16)
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes)
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256)
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}
// Local dismissals the human can still undo, newest first, bounded. A second dismissal
// no longer replaces the first. The server keeps a filed record only for a short period,
// so an entry can outlive its record; Undo then says so instead of pretending.
// `order` is the number the server gave the dismissal when it committed it. Neither the order of
// the clicks nor the order the responses arrive in says which dismissal the server holds now, so
// a late response for an older dismissal of this item must not displace the entry (and Undo
// token) of a newer one, and the five kept are the five the server committed last.
// seq is only a local identity for one entry; entries without an order fall back to their time.
let undoSeq = 0
const undoRank = u => (typeof u.order === 'number' ? u.order : u.at || 0)
// An entry belongs to the backend connection (scope) it was made on: the same card id on another
// connection is another card, and Undo must go back to the backend that holds the dismissal.
const sameCard = (u, entry) => u.id === entry.id && (u.scope || '') === (entry.scope || '')
function undoPush(entry) {
  const list = $undo.get?.() || []
  if (list.some(u => sameCard(u, entry) && undoRank(u) > undoRank(entry))) return
  const rest = list.filter(u => !sameCard(u, entry))
  $undo.set([entry, ...rest].sort((a, b) => undoRank(b) - undoRank(a)).slice(0, 5))
}
const answerDrafts = new Map()
function readAnswerDraft(id) {
  const cutoff = Date.now() - ANSWER_DRAFT_TTL
  for (const [key, draft] of answerDrafts) if (draft.at < cutoff) answerDrafts.delete(key)
  return answerDrafts.get(id)
}
function rememberAnswerDraft(id, text, stamp) {
  answerDrafts.delete(id)
  if (text.trim()) answerDrafts.set(id, { text, stamp, at: Date.now() })
  while (answerDrafts.size > 100) answerDrafts.delete(answerDrafts.keys().next().value)
}

// A release failure can move a card into a different section and remount its controls.
const actionErrors = new Map()
const pendingReleaseActions = new Map()
function readActionError(id) {
  const action = actionErrors.get(id)
  return action && Date.now() - action.at < ANSWER_DRAFT_TTL ? action.message : ''
}

// Ask conversations follow the same session-memory policy as answer drafts: they survive
// filtering, a source outage and route remounts (the card unmounting) but never a reload,
// and nothing is written to disk. 30 minutes, 100 conversations. The model reply of a
// request that outlives its card lands here, so a remounted card shows it without asking
// again. `gen` identifies the latest request so an old response cannot overwrite newer work.
const ASK_SESSION_TTL = 30 * 60 * 1000
const ASK_DROPPED = 'This conversation was dropped from session memory while the model was answering. Retry to ask again.'
const askSessions = new Map()
// Request tokens come from one counter for the whole page. A per-card counter restarted at 1 when a
// cache entry expired or was evicted, so a request still outstanding could match a newer one.
let askGenSeq = 0
function readAskSession(id) {
  const cutoff = Date.now() - ASK_SESSION_TTL
  for (const [key, s] of askSessions) if (s.at < cutoff) askSessions.delete(key)
  return askSessions.get(id)
}
function updateAskSession(id, patch) {
  const cur = readAskSession(id) || { msgs: [], stamp: null, job: null, running: false, error: '', gen: 0 }
  askSessions.delete(id)
  askSessions.set(id, { ...cur, ...patch, at: Date.now() })
  while (askSessions.size > 100) askSessions.delete(askSessions.keys().next().value)
  return askSessions.get(id)
}
function clearAskSession(id) { askSessions.delete(id) }
// A conversation belongs to one backend connection: the same card id on another backend or profile
// is a different card. Each registration of the plugin (one per connection) gets its own scope, so
// a remount under another backend never finds, shows or resends this one's conversation.
let askScopeSeq = 0
const askClosed = new Set()
// A request that settles after its connection was disposed writes nothing back to shared state.
const scopeOpen = scope => !askClosed.has(scope)
// The newest request started for each card, whether or not its session still exists. An evicted
// request may only report its loss while it is still the newest one: an older one that finishes
// later must not recreate the entry under its own, older token.
const askLatest = new Map()
function askKey(scope, id) { return scope ? `${scope}|${id}` : id }
// The queue and the Undo list are shared atoms; every value written to them is stamped with the
// connection that wrote it, and disposing a connection removes only what it wrote.
const EMPTY_QUEUE = { items: [], count: 0, errors: [], loading: true, at: 0 }
function endAskScope(scope) {
  askClosed.add(scope)
  if ($queue.get?.()?.scope === scope) $queue.set({ ...EMPTY_QUEUE })
  const keep = ($undo.get?.() || []).filter(u => (u.scope || '') !== scope)
  if (keep.length !== ($undo.get?.() || []).length) $undo.set(keep)
  for (const key of [...askSessions.keys()]) if (key.startsWith(`${scope}|`)) askSessions.delete(key)
  for (const key of [...answerDrafts.keys()]) if (key.startsWith(`${scope}|`)) answerDrafts.delete(key)
  for (const key of actionErrors.keys()) if (key.startsWith(`${scope}|`)) actionErrors.delete(key)
  for (const key of pendingReleaseActions.keys()) if (key.startsWith(`${scope}|`)) pendingReleaseActions.delete(key)
  for (const key of [...askLatest.keys()]) if (key.startsWith(`${scope}|`)) askLatest.delete(key)
}
// The one stamp everything bound to a card compares: block version plus card text (the version does
// not move on a text edit). JSON, so text cannot move between fields and look unchanged.
function cardStamp(item) {
  return JSON.stringify([item.version, item.title, item.ask, item.owner, item.comments_sig, item.body_sig].map(v => String(v ?? '')))
}
// The 100-conversation cap does not bound one conversation, and every update refreshes its expiry:
// keep the newest messages within a message and character budget and say when older ones were dropped.
const ASK_KEEP_MESSAGES = 100
const ASK_KEEP_CHARS = 200000
// Every stored or sent message passes here: each cut to the server's per-message limit, history
// starting with a user turn. `keep` is the stored cap or the API's 50-message cap.
function boundAsk(msgs, keep = ASK_KEEP_MESSAGES) {
  let out = msgs.slice(-keep).map(m => ({ ...m, content: Array.from(String(m.content || '')).slice(0, ASK_MAX_CHARS).join('') }))
  let chars = out.reduce((n, m) => n + m.content.length, 0)
  while (out.length > 1 && (chars > ASK_KEEP_CHARS || out[0].role !== 'user')) {
    chars -= out[0].content.length
    out = out.slice(1)
  }
  return { msgs: out, dropped: msgs.length - out.length }
}
// Every awaited step of one Ask runs against what is left of its 150 s budget; a step that settles
// after the limit is refused, terminal replies included.
function withinDeadline(t0, step) {
  const late = () => Date.now() - t0 >= ASK_DEADLINE_MS
  const tooSlow = () => new Error('The model took too long (over 150 s)')
  if (late()) return Promise.reject(tooSlow())
  let timer
  const limit = new Promise((_, reject) => {
    timer = setInterval(() => { if (late()) reject(tooSlow()) }, Math.max(1, ASK_DEADLINE_MS - (Date.now() - t0)))
    timer?.unref?.()
  })
  // A step that throws synchronously rejects here, so the timer below is always cleared.
  return Promise.race([new Promise(resolve => resolve(step())), limit]).then(
    r => { clearInterval(timer); if (late()) throw tooSlow(); return r },
    e => { clearInterval(timer); throw e }
  )
}

const ANSWER_POST_TIMEOUT_MS = 15000
async function postAnswer(ctx, body) {
  let timer
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('The request timed out. The answer may have reached Hermes; check the refreshed card before retrying.')), ANSWER_POST_TIMEOUT_MS)
  })
  try {
    const reply = await Promise.race([ctx.rest('/kanban/answer', { method: 'POST', body }), deadline])
    if (reply?.ok !== true) throw new Error(reply?.detail || 'Hermes did not confirm the answer request.')
    return reply
  } finally {
    clearTimeout(timer)
  }
}

function actionErrorText(error) {
  const fallback = 'Could not confirm the action. Check the refreshed card before trying again.'
  const raw = typeof error === 'string' ? error : error?.message
  if (typeof raw !== 'string' || !raw.trim()) return fallback
  const message = raw.replace(/^Error invoking remote method '[^']+': Error: /, '')
  // Desktop's REST bridge prefixes backend errors with the HTTP status.
  const response = message.match(/^([45]\d\d):\s*([\s\S]*)$/)
  if (response) {
    try {
      const detail = JSON.parse(response[2])?.detail
      if (typeof detail === 'string' && detail.trim() && detail.length <= 350) return detail
    } catch {
      // An intermediary can return a non-JSON error body.
    }
    return `Hermes returned HTTP ${response[1]}. ${fallback}`
  }
  return message.length <= 350 ? message : fallback
}

function Item({ ctx, item, n, refresh, askEnabled, capabilities, hidden = false, scope = '' }) {
  const askId = askKey(scope, item.id)
  const ctxNow = cardStamp(item)
  const savedDraft = readAnswerDraft(askId)
  const savedAsk = readAskSession(askId)
  const [answer, setAnswer] = useState(savedDraft?.text || '')
  const [answerStamp, setAnswerStamp] = useState(savedDraft ? savedDraft.stamp : ctxNow)
  const updateAnswer = (text, stamp = ctxNow) => {
    rememberAnswerDraft(askId, text, stamp)
    setAnswer(text)
    setAnswerStamp(stamp)
  }
  const [localBusy, setBusy] = useState(false)
  const busy = localBusy || pendingReleaseActions.has(askId)
  const [, setActionErrorRevision] = useState(0)
  // A queue poll can remount this card before its action finishes. Read the current
  // error on every render so a later refresh sees the result from the old instance.
  const actionError = readActionError(askId)
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [outsideText, setOutsideText] = useState(null)
  const [outsideTextLoading, setOutsideTextLoading] = useState(false)
  const [outsideTextError, setOutsideTextError] = useState('')
  const [outsideTextRetry, setOutsideTextRetry] = useState(0)
  const [askOpen, setAskOpen] = useState(!!(savedAsk && (savedAsk.msgs.length || savedAsk.running)))
  const [askMsgs, setAskMsgs] = useState(savedAsk?.msgs || [])
  const [askStamp, setAskStamp] = useState(savedAsk ? savedAsk.stamp : ctxNow)
  const [askTrimmed, setAskTrimmed] = useState(!!savedAsk?.trimmed)
  const [askInput, setAskInput] = useState('')
  const [askBusy, setAskBusy] = useState(!!savedAsk?.running)
  const [askError, setAskError] = useState(savedAsk?.error || '')
  const [askJob, setAskJob] = useState(savedAsk?.job || null)
  const [askReq, setAskReq] = useState(savedAsk?.req ?? null)
  const askEnd = useRef(null)
  const isKanban = item.source === 'kanban'
  const isPrompt = item.source === 'prompt'
  const isPairing = item.source === 'pairing'
  const isOutside = item.source === 'outside'
  // Model help exists for Kanban only; every other source says why, from the published matrix.
  const capKey = isOutside ? (item.origin === 'folder' ? 'outside_folder' : 'outside_filed') : item.source
  const helpCap = !isKanban ? capabilities?.[capKey]?.model_help : null
  // A Kanban card loses the TL;DR button only when Ask is switched off; say so rather than leave a gap.
  const helpLimit = isKanban
    ? (askEnabled ? null : jsx('div', { className: 'ub-hint', role: 'note', children: 'TL;DR is not offered here: Ask is turned off in UNBL0CK settings (ask_enabled).' }))
    : helpCap && helpCap.status !== 'supported' && helpCap.why
      ? jsx('div', { className: 'ub-hint', role: 'note', children: `TL;DR is not offered here: ${helpCap.why}` })
      : null
  // Chats and live prompts poll only a 480-character tail; the whole record is fetched on demand.
  const hasFull = isOutside || (item.ask_truncated === true && (item.source === 'chat' || item.source === 'prompt'))
  // A password prompt and a pairing request show only their excerpt: no Full text, not even unfolded.
  const fullButton = hasFull || !(isPairing || item.kind === 'sudo')
    ? jsx('button', { type: 'button', className: 'ub-full', 'aria-expanded': open, onClick: () => setOpen(!open), children: open ? '− HIDE FULL TEXT' : '+ FULL TEXT' })
    : null
  const answerStale = isKanban && !!answer.trim() && answerStamp !== ctxNow
  const askStale = askStamp !== ctxNow
  const platformName = platformLabel(item.platform)
  // Desktop can open its own sessions (and CLI/TUI ones, which share the store). A Telegram or
  // Discord chat is answered in Telegram or Discord.
  const opensHere = !!item.session_id && (item.bot_chat || LOCAL_PLATFORMS.includes(String(item.platform || '')))
  const triage = isKanban && item.status === 'triage'

  useEffect(() => {
    if (!detailOpen) return
    if (detail && detail.__ctx === ctxNow) return
    let alive = true
    setDetailLoading(true)
    setDetailError('')
    ctx.rest(`/card?id=${encodeURIComponent(item.id)}`)
      .then(d => { if (alive) setDetail({ ...d, __ctx: ctxNow }) })
      .catch(e => { if (alive) setDetailError(String(e?.message || e)) })
      .finally(() => { if (alive) setDetailLoading(false) })
    return () => { alive = false }
  }, [ctxNow, detailOpen])
  useEffect(() => {
    if (!hasFull || !open || outsideText?.__ctx === ctxNow) return
    let alive = true
    setOutsideTextLoading(true)
    setOutsideTextError('')
    const id = encodeURIComponent(item.id), version = encodeURIComponent(item.version)
    ctx.rest(isOutside ? `/outside/text?id=${id}&version=${version}` : `/source/text?id=${id}&version=${version}`)
      .then(d => { if (alive) setOutsideText({ text: d.text, truncated: d.truncated === true, __ctx: ctxNow }) })
      .catch(e => { if (alive) setOutsideTextError(String(e?.message || e)) })
      .finally(() => { if (alive) setOutsideTextLoading(false) })
    return () => { alive = false }
  }, [item.id, ctxNow, hasFull, open, outsideTextRetry])
  useEffect(() => {
    if (askEnd.current) askEnd.current.scrollIntoView({ block: 'nearest' })
  }, [askMsgs, askBusy])
  // A request started before this card remounted is still running and writes its result to
  // the session store. Follow it instead of asking the model a second time.
  useEffect(() => {
    if (!askBusy) return
    const timer = setInterval(() => {
      const s = readAskSession(askId)
      if (s?.running) return
      clearInterval(timer)
      setAskBusy(false)
      if (s) {
        setAskMsgs(s.msgs); setAskStamp(s.stamp)
        setAskError(s.error || ''); setAskJob(s.job || null); setAskTrimmed(!!s.trimmed); setAskReq(s.req ?? null)
      } else {
        // The conversation left session memory while its request was outstanding: say so.
        setAskError(ASK_DROPPED)
      }
    }, 500)
    return () => clearInterval(timer)
  }, [askBusy, askId])
  // The 30-minute retention also applies to a card that stays mounted: once the stored
  // conversation has expired or been evicted, the displayed copy goes with it.
  useEffect(() => {
    if (askBusy || (!askMsgs.length && !askError)) return
    const timer = setInterval(() => {
      if (readAskSession(askId)) return
      setAskMsgs([]); setAskError(''); setAskJob(null); setAskReq(null); setAskTrimmed(false)
      setAskStamp(ctxNow); setAskOpen(false)
    }, 15000)
    return () => clearInterval(timer)
  }, [askBusy, askId, askMsgs.length, askError])

  const loadDetail = async () => {
    if (detail && detail.__ctx === ctxNow) return detail
    if (detailLoading) return null
    setDetailLoading(true)
    setDetailError('')
    try {
      const d = await ctx.rest(`/card?id=${encodeURIComponent(item.id)}`)
      const full = { ...d, __ctx: ctxNow }
      setDetail(full)
      return full
    } catch (e) {
      setDetailError(String(e?.message || e))
      return null
    } finally {
      setDetailLoading(false)
    }
  }
  const toggleDetail = () => setDetailOpen(!detailOpen)
  const toggleAsk = () => {
    const next = !askOpen
    setAskOpen(next)
    if (next && !detailOpen) loadDetail()
    // One click is the ask: opening TL;DR asks for the bottom line straight away (like /bro).
    if (next && !askMsgs.length && !askBusy) return askSend(false, TLDR_ASK)
  }

  // onOk runs the moment the request succeeded, before the queue refresh: a slow or hung
  // refresh must not delay Undo or draft clearing, which only depend on the request result.
  const run = async (fn, okFor, cue = 'ok', onOk = null, releases = false, answerRequest = null) => {
    if (pendingReleaseActions.has(askId)) return null
    setBusy(true)
    const action = { message: '', at: Date.now(), answerRequest }
    if (releases) pendingReleaseActions.set(askId, action)
    const settleRelease = () => {
      if (pendingReleaseActions.get(askId) === action) pendingReleaseActions.delete(askId)
    }
    actionErrors.delete(askId)
    actionErrors.set(askId, action)
    while (actionErrors.size > 100) actionErrors.delete(actionErrors.keys().next().value)
    try {
      const r = await fn()
      if (onOk) onOk(r)
      sfx.play(cue)
      if (okFor) {
        petEmit('joy')
        setDone(r && r.released ? 'up' : 'kept')
        host.notify({ kind: 'success', message: okFor(r) })
        await new Promise(res => setTimeout(res, reducedMotion() ? 0 : 650))
      }
      settleRelease()
      await refresh()
      return r
    } catch (e) {
      sfx.play('err')
      petEmit('err')
      const detail = actionErrorText(e)
      const answerPosted = /answer (?:was|is already) posted.*could not be unblocked/i.test(detail)
      if (actionErrors.get(askId) === action) {
        action.message = !answerRequest || answerPosted
          ? detail
          : `${answerRequest.draft ? 'Failed to send answer' : 'Could not confirm release'}. ${detail}`
        action.at = Date.now()
        setActionErrorRevision(revision => revision + 1)
      }
      host.notifyError(e, 'UNBL0CK: that did not go through')
      // An answer may have been posted before its release failed. Re-read the source so
      // recovery actions and changed questions appear without waiting for the next poll.
      settleRelease()
      if (answerRequest && !answerPosted) void refresh()
      else await refresh()
      return null
    } finally {
      settleRelease()
      if (actionErrors.get(askId) === action && !action.message) actionErrors.delete(askId)
      setBusy(false)
    }
  }
  const releaseBlocked = item.release_blocked
  const canRelease = !triage && !releaseBlocked
  const send = async release => {
    if (answerStale || (release && !canRelease)) return null
    const submittedDraft = answerDrafts.get(askId)
    const result = await run(
      () => postAnswer(ctx, { board: item.board, task_id: item.task_id, text: answer, release, version: item.version }),
      r => (triage
        ? `Answered ${item.task_id} (triage)`
        : r && r.released
          ? `Answered and unblocked ${item.task_id}`
          : `Answered ${item.task_id} (kept blocked)`),
      'ok',
      // A source fault can remount this card and accept a newer draft while this
      // request is in flight. Its late completion owns only the submitted record.
      r => { if (r && answerDrafts.get(askId) === submittedDraft) updateAnswer('') },
      release,
      { draft: submittedDraft, release }
    )
    return result
  }
  const sendPrimary = () => send(canRelease)
  // Answered already (kept blocked, or the release failed): only the release is left to do.
  const answered = isKanban && !triage && (item.tier === 'answered' || item.tier === 'release_failed')
  const release = () => canRelease &&
    run(
      () => postAnswer(ctx, { board: item.board, task_id: item.task_id, text: '', release: true, version: item.version }),
      r => (r && r.released ? `Unblocked ${item.task_id}` : `Could not unblock ${item.task_id}`),
      'ok', null, true, { release: true }
    )
  const dismiss = async (path, kind, cue, took) => {
    const seq = ++undoSeq
    await run(() => ctx.rest(path, { method: 'POST', body: { id: item.id, version: item.version } }), null, cue,
      r => { if (took(r) && scopeOpen(scope)) undoPush({ id: item.id, title: item.title, at: Date.now(), kind, token: r.token, order: r.order, seq, scope }) })
  }
  const hide = () => dismiss('/hide', 'hidden', 'warn', r => !!r)
  const outsideDone = () => dismiss('/outside/done', 'done', 'ok', r => !!(r?.hidden || r?.done))
  const ready = !busy && answer.trim().length > 0 && !answerStale
  const saysKeep = canRelease && KEEP_BLOCKED.test(answer)
  const failedAnswer = actionErrors.get(askId)?.answerRequest
  const retryAnswer = actionError && !answered && failedAnswer?.draft &&
    failedAnswer.draft === savedDraft && (!failedAnswer.release || canRelease)
  const outsideBody = outsideText?.__ctx === ctxNow ? outsideText.text : item.ask
  // The note says so whenever the text on screen is the excerpt: before Full text is opened,
  // after it is closed again, and while a different version is cached.
  const showingFull = open && outsideText?.__ctx === ctxNow
  const cutNote = item.ask_cut === true
  const excerptNote = hasFull && !isOutside && !showingFull
    ? jsx('div', {
        className: 'ub-hint', role: 'note',
        children: cutNote
          ? 'Showing only the last 480 characters. Open Full text to read the whole message.'
          : 'Showing a one-line version. Open Full text to see the original line breaks and spacing.'
      })
    : null
  const fullTextStatus = open && hasFull
    ? outsideTextLoading
      ? jsx('div', { className: 'ub-pending', role: 'status', children: '◇ LOADING FULL TEXT' })
      : outsideTextError
        ? jsxs('div', { className: 'ub-btns', children: [
            jsx('div', { className: 'ub-fault', role: 'alert', children: `Full text could not load: ${outsideTextError}` }),
            button({ kind: 'ghost', onClick: () => setOutsideTextRetry(n => n + 1), children: 'Retry full text' })
          ] })
        : null
    : null

  const lastTurn = askMsgs.length ? askMsgs[askMsgs.length - 1].role : ''
  // One Retry decision for the button and the click: resend the last user turn, send the refused
  // text restored to the input, or null (no button).
  const retryPlan = askStale || lastTurn === 'user' ? 'resend' : askInput.trim() ? 'input' : askMsgs.length ? null : 'resend'
  const askSend = async (retry = false, preset = '') => {
    if (retry && !retryPlan) return
    if (retry && retryPlan === 'input') retry = false
    const q = preset || askInput.trim()
    if (askBusy || (!retry && !q)) return
    // The server refuses a longer message with 422. Refuse it here first, so it never enters
    // the saved history (where every later question would resend it and fail the same way).
    if (!retry && Array.from(q).length > ASK_MAX_CHARS) {
      setAskError(`That message is ${Array.from(q).length} characters long; the limit is ${ASK_MAX_CHARS}. Shorten it and send again.`)
      return
    }
    // A conversation that expired from session memory while this card stayed mounted is gone:
    // it is neither shown nor sent again.
    const gone = askMsgs.length > 0 && !readAskSession(askId)
    const held = gone ? [] : askMsgs
    // A Retry of a conversation that was dropped while it was answering resends only the turn that
    // was lost, never the history that left session memory.
    const lostTurn = gone && lastTurn === 'user' ? [askMsgs[askMsgs.length - 1]] : []
    const built = askStale
      ? [{ role: 'user', content: retry ? TLDR_ASK : q }]
      : retry ? (held.length ? held : lostTurn.length ? lostTurn : [{ role: 'user', content: TLDR_ASK }]) : [...held, { role: 'user', content: q }]
    if (!built.length || built[built.length - 1].role !== 'user') return
    const { msgs: next, dropped } = boundAsk(built)
    const trimmed = (askStale ? false : askTrimmed) || dropped > 0
    const before = { msgs: askMsgs, stamp: askStamp, trimmed: askTrimmed }
    // One id per ask, reused by Retry under the same stamp, so a lost response never starts a second model call.
    const follow = retry && !askStale
    const reqId = follow && askReq ? askReq : newAskRequestId()
    setAskReq(reqId)
    setAskMsgs(next)
    setAskStamp(ctxNow)
    setAskTrimmed(trimmed)
    if (!retry && !preset) setAskInput('')
    setAskBusy(true)
    setAskError('')
    const gen = ++askGenSeq
    askLatest.delete(askId)
    askLatest.set(askId, gen)
    while (askLatest.size > 500) askLatest.delete(askLatest.keys().next().value)
    const mine = () => readAskSession(askId)?.gen === gen
    // The request id lives in the session too: a card that remounts while the response is lost
    // must retry with the same id, or the server would run the model a second time.
    const dropReq = () => { setAskReq(null); if (mine()) updateAskSession(askId, { req: null }) }
    // Stop when a newer request owns the conversation. When the entry was instead evicted or
    // expired, nothing replaced it: report the lost work with a Retry rather than going quiet.
    const abandon = () => {
      if (mine()) return false
      if (readAskSession(askId) === undefined && scopeOpen(scope) && askLatest.get(askId) === gen) {
        updateAskSession(askId, { msgs: next, stamp: ctxNow, trimmed, running: false, error: ASK_DROPPED, job: null, gen })
        setAskBusy(false); setAskError(ASK_DROPPED); setAskJob(null)
      }
      return true
    }
    updateAskSession(askId, { msgs: next, stamp: ctxNow, trimmed, running: true, error: '', gen, req: reqId, job: follow ? askJob : null })
    let admitted = false
    try {
      // The model can outlast the desktop's 30 s request limit: poll the background job. A step
      // cut off by the 150 s limit keeps the job and the request id, so Retry follows the same work.
      const t0 = Date.now()
      // Keep displayed history intact while respecting the API's 50-message transport
      // limit. The server applies the configured model history window within that bound.
      let r = follow && askJob
        ? { pending: true, job: askJob }
        : await withinDeadline(t0, () => ctx.rest('/card/ask', {
            method: 'POST',
            body: { id: item.id, messages: boundAsk(next, 50).msgs, version: item.version, request_id: reqId }
          }))
      admitted = true
      while (r && r.pending && r.job) {
        // A superseded request (evicted session, newer question) stops polling at once and
        // never records its job id, so Retry cannot follow it into a newer conversation.
        if (abandon()) return
        updateAskSession(askId, { job: r.job })
        setAskJob(r.job)
        await withinDeadline(t0, () => new Promise(res => setTimeout(res, 1500)))
        if (abandon()) return
        const job = r.job
        r = await withinDeadline(t0, () => ctx.rest('/card/ask/' + encodeURIComponent(job) + '?poll=true&card=' + encodeURIComponent(item.id)))
      }
      if (abandon()) return
      updateAskSession(askId, { job: null })
      setAskJob(null)
      dropReq()
      // After a gateway restart the plugin never resends on its own. Say which of the five
      // outcomes this is; Retry then sends a new request only because the human chose it.
      if (r?.ok === false && r.state === 'unknown') throw new Error(`Outcome unknown. ${r.detail || ''} Retry sends a new request.`.replace(/\s+/g, ' '))
      if (r?.ok === false && r.state === 'not_submitted') throw new Error(`Not sent. ${r.detail || ''} Retry sends it now.`.replace(/\s+/g, ' '))
      if (r?.ok === false) throw new Error(String(r.detail || 'The model could not answer'))
      const reply = String(r?.reply || '').trim()
      if (!reply) throw new Error('The model returned an empty answer')
      // A newer request owns the conversation now: drop this late response entirely.
      if (abandon()) return
      const kept = boundAsk([...next, { role: 'assistant', content: reply }])
      const msgs = kept.msgs
      const keptTrimmed = trimmed || kept.dropped > 0
      updateAskSession(askId, { msgs, running: false, job: null, error: '', trimmed: keptTrimmed })
      setAskJob(null)
      setAskMsgs(msgs)
      setAskTrimmed(keptTrimmed)
      sfx.play('ok')
    } catch (e) {
      if (abandon()) return
      sfx.play('err')
      const msg = String(e?.message || e)
      const outcomeKnownGone = /^Outcome unknown\.|^Not sent\./.test(msg)
      const unknownJob = /unknown or expired ask job/.test(msg)
      if (unknownJob || outcomeKnownGone) { setAskJob(null); dropReq() }
      const status = Number(e?.status ?? e?.response?.status ?? (/\b(4\d\d)\b/.exec(msg) || [])[1])
      if (!admitted && status >= 400 && status < 500 && status !== 408 && status !== 429) {
        // The server refused the request outright: nothing was stored, so the refused message must
        // not stay in the history (it would be resent and refused again) and the text is restored.
        setAskMsgs(before.msgs)
        setAskStamp(before.stamp)
        setAskTrimmed(before.trimmed)
        dropReq()
        if (!retry && !preset) setAskInput(q)
        updateAskSession(askId, { msgs: before.msgs, stamp: before.stamp, trimmed: before.trimmed })
      }
      // An unknown job is gone from the server: it restarted, or the result outlived its
      // 15-minute retention. Either way the work cannot be fetched again.
      const shown = unknownJob ? 'The answer is no longer available: the gateway restarted or the result expired. Retry to ask again.' : msg
      updateAskSession(askId, { running: false, error: shown, job: unknownJob || outcomeKnownGone ? null : readAskSession(askId)?.job || null })
      setAskError(shown)
    } finally {
      if (mine()) setAskBusy(false)
    }
  }
  const lastAssistant = askMsgs.reduce((index, m, i) => (m.role === 'assistant' ? i : index), -1)
  const lastSuggestion = lastAssistant >= 0 ? replyPlain(askMsgs[lastAssistant].content) : ''
  const useAsAnswer = () => {
    if (!lastSuggestion || askStale || answerStale) return
    updateAnswer(answer.trim() ? `${answer.trim()}\n\n${lastSuggestion}` : lastSuggestion)
    sfx.play('move')
  }
  const discussInChat = async () => {
    try {
      const d = detail?.__ctx === ctxNow ? detail : await loadDetail()
      const draft = seedDraft(item, d)
      host.newChat(null)
      await new Promise(res => setTimeout(res, reducedMotion() ? 0 : 200))
      let ok = false
      if (host.composer?.setDraft) {
        ok = await host.composer.setDraft('new', draft)
        if (!ok) ok = await host.composer.setDraft(null, draft)
      }
      if (!ok) throw new Error('the new chat did not accept the draft')
      sfx.play('move')
    } catch (e) {
      host.notifyError(e, 'UNBL0CK: could not open chat')
    }
  }

  const meta = isKanban
    ? jsxs('div', {
        className: 'ub-meta',
        children: [
          'SOURCE \\\\ ', jsx('em', { children: item.task_id }), ` · ${item.board}`,
          item.owner ? ` · FROM ${item.owner}` : '',
          item.priority != null ? ` · P${item.priority}` : '',
          item.block_kind ? ` · ${String(item.block_kind).toUpperCase()}` : '',
          item.block_recurrences > 1 ? ` · LOOP ${item.block_recurrences}` : '',
          triage ? ' · TRIAGE' : ''
        ]
      })
    : isPrompt
    ? jsxs('div', {
        className: 'ub-meta',
        children: ['LIVE PROMPT \\\\ ', jsx('em', { children: String(item.kind || 'prompt').toUpperCase() }), ` · ${item.profile}`, item.platform ? ` · ${String(item.platform).toUpperCase()}` : '']
      })
    : isPairing
    ? jsxs('div', {
        className: 'ub-meta',
        children: ['PAIRING \\\\ ', jsx('em', { children: platformName.toUpperCase() }), ` · ${item.profile}`]
      })
    : isOutside
    ? jsx('div', {
        className: 'ub-meta',
        children: `${String(item.kind || 'other').toUpperCase()} · ${item.origin === 'filed' ? 'FILED BY AGENT' : 'FOLDER'}`
      })
    : jsxs('div', {
        className: 'ub-meta',
        children: [
          item.bot_chat ? 'BOT CHAT \\\\ ' : `${(platformName || 'CHAT').toUpperCase()} \\\\ `,
          jsx('em', { children: item.owner || item.profile }),
          item.profile && item.owner !== item.profile ? ` · ${item.profile}` : '',
          item.chat_title ? ` · ${String(item.chat_title).toUpperCase()}` : '',
          item.chat_with ? ` · WITH ${String(item.chat_with).toUpperCase()}` : ''
        ]
      })

  const answerButtons = triage
    ? [button({ kind: 'primary', keycap: '⏎', disabled: !ready, onClick: sendPrimary, title: '⌘/Ctrl + Enter · triage cards stay in triage', children: 'Answer (stays in triage)' })]
    : releaseBlocked
    ? [button({ kind: 'primary', keycap: '⏎', disabled: !ready, onClick: sendPrimary, children: 'Answer, keep blocked' })]
    : [
        button({ kind: 'primary', keycap: saysKeep ? undefined : '⏎', disabled: !ready, onClick: sendPrimary, title: saysKeep ? 'Your answer says to keep it blocked' : '⌘/Ctrl + Enter', children: 'Answer + unbl0ck' }),
        button({ keycap: saysKeep ? '⏎' : undefined, disabled: !ready, onClick: () => send(false), title: saysKeep ? '⌘/Ctrl + Enter now keeps it blocked, because your answer says so' : undefined, children: 'Answer, keep blocked' })
      ]
  const tools = [
    button({ kind: 'ghost', disabled: busy, onClick: toggleDetail, 'aria-expanded': detailOpen, children: detailOpen ? 'Hide context' : 'Context' }),
    askEnabled ? button({ kind: 'ghost', disabled: busy, onClick: toggleAsk, 'aria-expanded': askOpen, title: 'Plain-English bottom line for this card. Read-only: the model never acts.', children: askOpen ? 'Hide TL;DR' : 'TL;DR' }) : null,
    button({ kind: 'ghost', disabled: busy, onClick: discussInChat, children: 'Discuss in chat' }),
    button({ kind: 'ghost', disabled: busy, onClick: openBoard, children: 'Open board' }),
    button({ kind: 'ghost', disabled: busy, onClick: hide, children: 'Not for me' })
  ].filter(Boolean)

  const actions = answered
    ? [
        jsx('div', { className: 'ub-hint', role: 'note', children: canRelease ? 'Your answer is on the card. Release it when the work can go on.' : 'Your answer is on the card.' }),
        canRelease ? jsxs('div', { className: 'ub-btns', children: [button({ kind: 'primary', disabled: busy, onClick: release, children: 'Release (unbl0ck)' })] }) : null,
        jsxs('div', { className: 'ub-btns tools', children: tools })
      ]
    : isKanban
    ? [
        jsx('textarea', {
          className: answer ? 'ub-ta has' : 'ub-ta',
          value: answer,
          rows: 2,
          disabled: busy,
          placeholder: 'Your answer. It is posted on the card as you.',
          'aria-label': `Answer for ${item.task_id}`,
          onChange: e => {
            const text = e.target.value
            updateAnswer(text, answerStale && text.trim() ? answerStamp : ctxNow)
          },
          onKeyDown: e => {
            if (e.key === 'Enter' && !e.nativeEvent?.isComposing && (e.metaKey || e.ctrlKey) && ready) { e.preventDefault(); saysKeep ? send(false) : sendPrimary() }
          }
        }),
        answerStale ? jsx('div', { className: 'ub-hint', role: 'status', children: 'This draft is for an older version of this card. Clear it before answering the refreshed question.' }) : null,
        saysKeep ? jsx('div', { className: 'ub-hint', role: 'status', children: 'Your answer says to keep it blocked, so ⌘/Ctrl + Enter now means ANSWER, KEEP BLOCKED.' }) : null,
        jsxs('div', { className: 'ub-btns', children: [...answerButtons, retryAnswer ? button({ kind: 'ghost', disabled: !ready, onClick: () => send(failedAnswer.release), children: 'Retry answer' }) : null] }),
        jsxs('div', { className: 'ub-btns tools', children: tools })
      ]
    : isPrompt
    ? [
        jsx('div', { className: 'ub-hint', role: 'note', children: 'Answer it where it was asked. It leaves this list the moment it is answered.' }),
        jsxs('div', {
          className: 'ub-btns',
          children: [
            item.session_id && (!item.platform || LOCAL_PLATFORMS.includes(String(item.platform)))
              ? button({ kind: 'primary', keycap: '→', disabled: busy, onClick: () => host.openSession(item.session_id, { profile: item.profile }), children: 'Open session' })
              : null,
            button({ kind: 'ghost', disabled: busy, onClick: hide, children: 'Not for me' })
          ].filter(Boolean)
        })
      ]
    : isPairing
    ? [
        jsx('div', {
          className: 'ub-hint',
          role: 'note',
          children: item.approve_command
            ? ['Approve on the dashboard\'s Pairing page, or run ', jsx('code', { className: 'ub-cmd', children: item.approve_command }), '. Ignored requests expire within the hour.']
            : `Approve on the dashboard's Pairing page, or run hermes pairing approve ${item.platform} <code> with the code they were sent. Ignored requests expire within the hour.`
        }),
        jsxs('div', { className: 'ub-btns', children: [button({ kind: 'ghost', disabled: busy, onClick: hide, children: 'Not for me' })] })
      ]
    : isOutside
    ? [
        jsx('div', { className: 'ub-hint', children: `Act in: ${item.act_where}` }),
        item.to ? jsx('div', { className: 'ub-note', children: `To: ${item.to}` }) : null,
        item.ref ? jsx('div', { className: 'ub-note', style: { userSelect: 'text', overflowWrap: 'anywhere' }, children: item.ref }) : null,
        jsxs('div', { className: 'ub-btns', children: [
          button({ kind: 'primary', disabled: busy, onClick: outsideDone, children: item.origin === 'folder' ? 'Done — hides until the file changes' : 'Done' }),
          button({ kind: 'ghost', disabled: busy, onClick: hide, children: 'Not for me' })
        ] }),
        jsx('div', { className: 'ub-hint', role: 'note', children: item.origin === 'folder'
          ? 'Done only hides this card until the file changes. The file is not changed, moved or deleted. You can Undo.'
          : 'Done only clears this card here. It does not send, file or finish anything in the original app. Undo stays on the banner for 12 seconds.' })
      ].filter(Boolean)
    : [
        opensHere ? null : jsx('div', { className: 'ub-hint', role: 'note', children: `Reply in ${platformName || 'the chat'}. It leaves this list once you answer.` }),
        jsxs('div', {
          className: 'ub-btns',
          children: [
            opensHere
              ? button({ kind: 'primary', keycap: '→', disabled: busy, onClick: () => host.openSession(item.session_id, { profile: item.profile }), children: 'Open chat + reply' })
              : null,
            button({ kind: 'ghost', disabled: busy, onClick: hide, children: 'Not for me' })
          ].filter(Boolean)
        })
      ].filter(Boolean)

  const detailNode = detailOpen
    ? jsxs('div', { children: [
        jsx(CardDetail, { data: detail, loading: detailLoading, error: detailError }),
        detailError ? button({ kind: 'ghost', disabled: detailLoading, onClick: loadDetail, children: 'Retry context' }) : null
      ] })
    : null
  const askNode = askOpen && askEnabled
    ? jsxs('div', {
        className: 'ub-askwrap',
        children: [
          jsxs('div', {
            className: 'hd',
            children: [jsx('span', { children: 'TL;DR' }), jsx('span', { children: 'READ-ONLY · NEVER ACTS' })]
          }),
          askStale ? jsx('div', { className: 'ub-hint', role: 'status', children: 'This card changed. Ask again for its current version before using an answer suggestion.' }) : null,
          askTrimmed ? jsx('div', { className: 'ub-hint', role: 'status', children: 'Earlier messages in this conversation were dropped to keep it small.' }) : null,
          jsxs('div', {
            className: 'ub-msgs',
            children: [
              askMsgs.length
                ? askMsgs.map((m, i) => jsxs('div', {
                    className: `ub-msg ${m.role}`,
                    children: [
                      jsx('div', { className: 'who', children: m.role === 'user' ? 'YOU' : 'UNBL0CK' }),
                      jsx('p', { children: m.role === 'assistant' ? replyParts(m.content) : m.content === TLDR_ASK ? 'TL;DR' : m.content }),
                      m.role === 'assistant' && i === lastAssistant
                        ? jsx('div', { className: 'use', children: button({ kind: 'ghost', disabled: askStale || answerStale, onClick: useAsAnswer, children: 'Use as answer' }) })
                        : null
                    ]
                  }, i))
                : jsx('div', { className: 'ub-note', children: 'Asking for the bottom line… The model sees this card only; it cannot change anything.' }),
              askBusy ? jsx('div', { className: 'ub-thinking', children: 'Thinking' }) : null,
              jsx('div', { ref: askEnd })
            ]
          }),
          askError
            ? jsxs('div', {
                style: { padding: '0 12px 8px', display: 'flex', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' },
                children: [
                  jsx('div', { className: 'ub-fault', style: { flex: '1 1 240px' }, children: `ASK FAULT \\\\ ${askError}` }),
                  retryPlan ? button({ kind: 'ghost', disabled: askBusy, onClick: () => askSend(true), children: 'Retry' }) : null
                ]
              })
            : null,
          jsxs('div', {
            className: 'ub-chatbar',
            children: [
              jsx('textarea', {
                value: askInput,
                rows: 1,
                disabled: askBusy,
                'aria-label': 'Ask a follow-up',
                placeholder: 'Ask a follow-up… (Enter sends, Shift+Enter adds a line)',
                onChange: e => setAskInput(e.target.value),
                onKeyDown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) { e.preventDefault(); askSend() } }
              }),
              button({ kind: 'primary', disabled: askBusy || !askInput.trim(), onClick: () => askSend(), children: 'Send' })
            ]
          })
        ]
      })
    : null

  return jsx('section', {
    hidden,
    className: `ub-card ${isKanban ? 'kanban' : isPrompt ? 'prompt' : isPairing ? 'pairing' : isOutside ? 'chat outside' : 'chat'}${done ? ' done' : ''}${done === 'kept' ? ' kept' : ''}`,
    style: { '--i': n - 1 },
    tabIndex: -1,
    onPointerEnter: () => sfx.play('move'),
    onKeyDown: e => {
      if (e.key !== 'Escape') return
      if (askOpen) setAskOpen(false)
      else if (detailOpen) setDetailOpen(false)
      else if (open) setOpen(false)
      else return
      e.stopPropagation()
      // The focused control is about to unmount: move focus to the card now, so the next
      // Escape lands here even when pressed before the next frame.
      const card = e.currentTarget
      if (e.target !== card && e.target.closest('.ub-askwrap, .ub-detail, .ub-full')) card.focus({ preventScroll: true })
      requestAnimationFrame(() => { if (!card.contains(document.activeElement)) card.focus({ preventScroll: true }) })
    },
    onFocus: e => { if (e.target === e.currentTarget.querySelector('textarea, button')) sfx.play('move') },
    children: jsxs('div', {
      className: 'in',
      children: [
        jsx('div', { className: 'ub-idx', children: pad(n) }),
        jsxs('div', {
          className: 'ub-top',
          children: [
            jsx('h3', { className: 'ub-h', children: item.title }),
            jsx('span', { className: ageClass(item.since), children: ago(item.since) })
          ]
        }),
        meta,
        ...(item.bluf
          ? [
              jsx('p', { className: 'ub-bluf', children: item.bluf }),
              item.bluf_why ? jsxs('div', { className: 'ub-why', children: [jsx('b', { children: 'WHY' }), item.bluf_why] }) : null,
              open ? jsx('p', { className: 'ub-ask open', children: hasFull ? outsideBody : item.ask }) : null,
              fullTextStatus,
              excerptNote,
              fullButton
            ]
          : [
              item.bluf_pending ? jsx('div', { className: 'ub-pending', children: '◇ SUMMARIZING' }) : null,
              item.bluf_status ? jsx('div', { className: 'ub-hint', role: 'note', children: item.bluf_status === 'waiting' ? 'Summary waiting for capacity; showing original text.' : 'Summary unavailable; showing original text.' }) : null,
              jsx('p', { className: open ? 'ub-ask open' : 'ub-ask', title: open || !fullButton ? undefined : 'Click to read all', onClick: fullButton ? () => setOpen(true) : undefined, children: hasFull && open ? outsideBody : item.ask }),
              fullTextStatus,
              excerptNote,
              fullButton,
              item.why && item.why !== item.ask ? jsxs('div', { className: 'ub-why', children: [jsx('b', { children: 'WHY' }), item.why] }) : null
            ]),
        !isOutside && hasFull && open && outsideText?.__ctx === ctxNow && outsideText.truncated
          ? jsx('div', { className: 'ub-hint', role: 'note', children: 'This message is longer than 20,000 characters. Only the beginning is shown; the end, which may hold the question, is in the original chat.' })
          : null,
        isOutside && item.truncated ? jsx('div', { className: 'ub-hint', role: 'note', children: 'This export exceeds 256 KiB. Only the beginning is shown; read the complete text in the original app.' }) : null,
        jsx('div', { className: 'ub-act', children: [
          actionError ? jsx('div', { className: 'ub-fault', role: 'alert', children: actionError }) : null,
          releaseBlocked ? jsx('div', { className: 'ub-hint', role: 'note', children: releaseBlocked }) : null,
          ...actions
        ] }),
        helpLimit,
        detailNode || askNode ? jsxs('div', { className: 'ub-detail', children: [detailNode, askNode] }) : null
      ]
    })
  })
}

function Page({ ctx, refresh, scope = '' }) {
  const queue = useValue($queue)
  // Another connection's queue is not this page's: until this connection loads, show it as loading.
  const q = queue.scope && queue.scope !== scope ? EMPTY_QUEUE : queue
  const [query, setQuery] = useState('')
  const [source, setSource] = useState('all')
  // Full-text results belong to the query that produced them; editing the query drops them.
  const [fullHits, setFullHits] = useState(null)
  // A search answer belongs to the query it was asked for: editing or clearing the query bumps
  // this, and a response that finds it changed is dropped (hits, error and busy flag alike).
  const searchGen = useRef(0)
  const [fullBusy, setFullBusy] = useState(false)
  const [fullError, setFullError] = useState('')
  useEffect(() => { if (Date.now() - (q.at || 0) > 10000) refresh() }, [])   // opening the page shows fresh data
  const fx = useValue($fxOn)
  const undoList = (useValue($undo) || []).filter(u => (u.scope || '') === scope)
  const [undoBusy, setUndoBusy] = useState(false)
  const [ended, setEnded] = useState([])
  useEffect(() => {
    if (!undoList.length || undoBusy) return
    const next = Math.min(...undoList.map(u => u.at + UNDO_MS))
    const t = setTimeout(() => {
      const now = Date.now()
      const gone = ($undo.get() || []).filter(u => u.at + UNDO_MS <= now)
      if (!gone.length) return
      $undo.set(($undo.get() || []).filter(u => u.at + UNDO_MS > now))
      setEnded(gone.map(u => u.title))   // announced politely; the action stays recorded in the host's history
    }, Math.max(0, next - Date.now()))
    return () => clearTimeout(t)
  }, [undoList, undoBusy])
  const undoHide = async (u) => {
    if (!u || undoBusy) return
    setUndoBusy(true)
    // A late response may only touch its own dismissal: the same item can resurface and be dismissed again meanwhile.
    const same = x => x.id === u.id && x.at === u.at && x.token === u.token && x.seq === u.seq
    const drop = () => $undo.set(($undo.get() || []).filter(x => !same(x)))
    try {
      const r = await ctx.rest('/unhide', { method: 'POST', body: u.token ? { id: u.id, token: u.token } : { id: u.id } })
      drop()
      if (r && r.restored === false) {
        host.notify({ kind: 'info', message: `Nothing to restore for "${u.title}": it changed or its undo period ended.` })
      } else {
        sfx.play('move')
      }
      await refresh()
    } catch (e) {
      // Keep a failed restoration for another full retry window, marked so it reads as retryable.
      $undo.set(($undo.get() || []).map(x => (same(x) ? { ...u, at: Date.now(), failed: true } : x)))
      host.notifyError(e, 'UNBL0CK: could not undo')
    } finally {
      setUndoBusy(false)
    }
  }
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  const filtered = source !== 'all' || terms.length > 0
  // Search the text already in the queue; typing never fetches files or calls the model.
  // A full-text hit counts only for the exact item version it was found in.
  const fullKeys = new Set(fullHits && fullHits.query === query.trim() ? fullHits.matches.map(m => `${m.id}@${m.version}`) : [])
  const visible = q.items.filter(i => {
    if (source !== 'all' && i.source !== source) return false
    const text = [i.title, i.ask, i.bluf, i.why, i.act_where, i.ref, i.to, i.task_id, i.board, i.owner, i.profile, i.chat_title, i.chat_with].filter(Boolean).join(' ').toLocaleLowerCase()
    return terms.every(term => text.includes(term)) || fullKeys.has(`${i.id}@${i.version}`)
  })
  const visibleIds = new Set(visible.map(i => i.id))
  // Hide filtered cards without unmounting them: drafts and open conversations survive.
  const kanban = q.items.filter(i => i.source === 'kanban')
  const kanbanAsks = kanban.filter(i => i.tier !== 'stuck' && i.tier !== 'answered')
  const kanbanStuck = kanban.filter(i => i.tier === 'stuck')
  const kanbanAnswered = kanban.filter(i => i.tier === 'answered')
  const verdict = queueVerdict(q)
  const chats = q.items.filter(i => i.source === 'chat')
  const outside = q.items.filter(i => i.source === 'outside')
  const prompts = q.items.filter(i => i.source === 'prompt')
  const pairing = q.items.filter(i => i.source === 'pairing')
  const clearFilters = () => { searchGen.current += 1; setFullBusy(false); setQuery(''); setSource('all'); setFullHits(null); setFullError('') }
  const changeQuery = value => { searchGen.current += 1; setFullBusy(false); setQuery(value); setFullHits(null); setFullError('') }
  // Explicit, one request per click: never from typing, an effect or a timer, and never a model call.
  const runFullSearch = async () => {
    const asked = query.trim()
    if (!asked || fullBusy) return
    const gen = searchGen.current
    setFullBusy(true)
    setFullError('')
    try {
      const d = await ctx.rest(`/search?q=${encodeURIComponent(asked)}`)
      if (searchGen.current !== gen) return
      // The answer is bound to the queue it was asked against: a later refresh makes it say so.
      setFullHits({ ...d, query: asked, queueAt: q.at || 0 })
    } catch (e) {
      if (searchGen.current !== gen) return
      setFullHits(null)
      setFullError(String(e?.message || e))
    } finally {
      if (searchGen.current === gen) setFullBusy(false)
    }
  }
  const fullSummary = h => {
    const parts = [`full text searched ${Object.entries(h.searched || {}).map(([s, n]) => `${n} ${s}`).join(', ') || 'nothing'}`]
    const miss = Object.entries(h.not_searched || {}).map(([s, n]) => `${n} ${s} not searched (limit ${h.limits.items_per_source} per source)`)
    if (miss.length) parts.push(miss.join(', '))
    if ((h.sources_not_searched || []).length) parts.push(`${h.sources_not_searched.join(' and ')} cards are not full-text searched`)
    if (h.chat_sessions_unread) parts.push(`${h.chat_sessions_unread} older chat session(s) not read (scan limit)`)
    if (h.items_cut) parts.push(`${h.items_cut} long item(s) searched only to ${h.limits.chars_per_item} characters`)
    if (h.skipped_private) parts.push(`${h.skipped_private} password prompt(s) never searched`)
    for (const e of h.errors || []) parts.push(e)
    // A match is shown only on a card of the same id and version that is loaded now; say what is not.
    const loaded = new Set(q.items.map(i => `${i.id}@${i.version}`))
    const missing = (h.matches || []).filter(m => !loaded.has(`${m.id}@${m.version}`)).length
    if (missing) parts.push(`${missing} match(es) are not on a card loaded now (changed or gone since the search)`)
    const stale = (h.queueAt || 0) !== (q.at || 0)
    if (stale) parts.push('the queue was refreshed after this search, so search again for current results')
    return parts.join(' · ') + (h.partial || missing || stale ? ' · results may be incomplete' : '')
  }
  const oldest = oldestAskSince(q.items)
  const oldestH = oldest ? (Date.now() / 1000 - oldest) / 3600 : 0
  let n = 0
  const group = (label, items, collapsed = false) =>
    items.length
      ? [
          collapsed
            ? jsx('details', {
                className: 'ub-group',
                hidden: !items.some(i => visibleIds.has(i.id)),
                open: filtered || items.some(i => readActionError(askKey(scope, i.id))) ? true : undefined,
                children: [jsx('summary', {
                  className: 'ub-sec',
                  style: { cursor: 'pointer', listStyle: 'none' },
                  children: [jsx('span', { className: 'ub-eyebrow', children: `\\\\ ${label} · ${pad(items.length)}` }), jsx('hr', {})]
                }), jsx('div', { className: 'ub-list', children: items.map(item => jsx(Item, { ctx, scope, item, n: ++n, refresh, askEnabled: q.ask_enabled !== false, capabilities: q.capabilities, hidden: !visibleIds.has(item.id) }, askKey(scope, item.id))) })]
              }, label)
            : jsxs('div', {
                hidden: !items.some(i => visibleIds.has(i.id)),
                children: [
                  jsxs('div', {
                    className: 'ub-sec',
                    children: [jsx('span', { className: 'ub-eyebrow', children: `\\\\ ${label} · ${pad(items.length)}` }), jsx('hr', {})]
                  }),
                  jsx('div', { className: 'ub-list', children: items.map(item => jsx(Item, { ctx, scope, item, n: ++n, refresh, askEnabled: q.ask_enabled !== false, capabilities: q.capabilities, hidden: !visibleIds.has(item.id) }, askKey(scope, item.id))) })
                ]
              }, label)
        ]
      : []

  const tile = (label, value, tone = '') => jsxs('div', { className: `ub-tile ${tone}`, children: [jsx('b', { children: value }), jsx('span', { children: label })] })

  return jsxs('div', {
    className: fx ? 'ub' : 'ub fx-off',
    onPointerDown: () => sfx.boot(),
    onKeyDown: () => sfx.boot(),
    children: [
      jsx(Field, { fx }),
      jsx('div', { className: 'ub-fx' }),
      jsx('div', { className: 'ub-grain', style: { backgroundImage: grainUrl() } }),
      jsxs('div', { className: 'ub-scroll', children: [
      jsx('i', { className: 'ub-corner tl' }),
      jsx('i', { className: 'ub-corner tr' }),
      jsxs('div', {
        className: 'ub-wrap',
        children: [
          jsxs('header', {
            className: 'ub-head',
            style: { display: 'block' },
            children: [
              jsxs('div', {
                className: 'ub-hero',
                children: [
                  jsxs('div', {
                    style: { position: 'relative', minWidth: 0 },
                    children: [
                      jsx(Watermark, {}),
                      jsx('div', { className: 'ub-ticks', children: ['#00f5ff', '#ff2bd6', '#f0a202', '#45b280'].map(c => jsx('i', { style: { background: c } }, c)) }),
                      jsxs('div', { className: 'ub-eyebrow', children: ['\\\\ NEEDS.YOU  \\  LIVE QUEUE', q.at ? jsx('span', { style: { whiteSpace: 'nowrap' }, children: ` · SYNC ${new Date(q.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` }) : null] }),
                      jsx(Banner, {}),
                      jsxs('div', {
                        className: 'ub-sub',
                        children: [
                          VERDICT_LINE[verdict],
                          jsx('i', { className: 'ub-cursor' })
                        ]
                      })
                    ]
                  }),
                  jsx(Pet, { count: askCount(q), oldestH, loading: q.loading, fx })
                ]
              }),
              jsxs('div', {
                className: 'ub-strip',
                children: [
                  tile('KANBAN', q.loading ? '··' : pad(kanban.length)),
                  tile('CHATS', q.loading ? '··' : pad(chats.length)),
                  outside.length ? tile('OUTSIDE', pad(outside.length)) : null,
                  tile('LIVE', q.loading ? '··' : pad(prompts.length), prompts.length ? 'warn' : ''),
                  pairing.length ? tile('ACCESS', pad(pairing.length), 'warn') : null,
                  tile('OLDEST', oldest ? ago(oldest) : '—', oldestH > 24 ? 'warn' : ''),
                  jsx('div', { style: { flex: 1 } }),
                  jsx('div', { style: { alignSelf: 'center' }, children: jsx(FxToggle, {}) }),
                  jsx('div', { style: { alignSelf: 'center' }, children: jsx(SfxToggle, {}) }),
                  jsx('div', { style: { alignSelf: 'center' }, children: button({ onClick: () => { sfx.play('move'); refresh() }, children: 'Refresh' }) })
                ]
              }),
              jsx(Ticker, { items: q.items })
            ]
          }),
          q.fault ? jsxs('div', { className: 'ub-err', role: 'alert', children: [jsx('b', { children: 'LINK FAULT \\\\ ' }), q.fault] }) : null,
          ...(q.errors || []).map(err => jsxs('div', { className: 'ub-err', role: 'alert', children: [jsx('b', { children: 'SOURCE FAULT \\\\ ' }), err] }, err)),
          jsxs('div', { className: 'ub-filter', role: 'search', 'aria-label': 'Filter the queue', children: [
            jsx('input', { type: 'search', value: query, placeholder: 'Find a card by title, preview, app or reference…', 'aria-label': 'Search queue', onChange: e => changeQuery(e.target.value), onKeyDown: e => { if (e.key === 'Escape') { changeQuery(''); e.stopPropagation() } } }),
            jsx('select', { value: source, 'aria-label': 'Source', onChange: e => setSource(e.target.value), children: [
              ['all', 'All sources'], ['prompt', 'Live prompts'], ['pairing', 'Access requests'], ['kanban', 'Kanban'], ['outside', 'Outside Hermes'], ['chat', 'Chats']
            ].map(([value, label]) => jsx('option', { value, children: label }, value)) }),
            terms.length ? button({ kind: 'ghost', disabled: fullBusy, onClick: runFullSearch, children: fullBusy ? 'Searching…' : 'Search full text' }) : null,
            filtered ? button({ kind: 'ghost', onClick: clearFilters, children: 'Clear filters' }) : null
          ] }),
          filtered ? jsx('div', { className: 'ub-filter-status', role: 'status', children: `${visible.length} of ${q.items.length} cards shown · this box searches titles and previews of the cards loaded here` + (fullHits && fullHits.query === query.trim() ? ` · ${fullSummary(fullHits)}` : '') }) : null,
          fullError ? jsx('div', { className: 'ub-err', role: 'alert', children: `Full-text search failed: ${fullError}. The filter above still works on titles and previews.` }) : null,
          filtered && !visible.length && !q.loading ? jsx('div', { className: 'ub-clear', children: jsx('span', { children: 'No cards match these filters. Clear filters to see the queue.' }) }) : null,
          ended.length
            ? jsxs('div', {
                className: 'ub-undo',
                role: 'status',
                children: [
                  jsx('span', { children: `Undo window ended: ${ended.join(', ')}. Find it again under its source if it is still waiting.` }),
                  button({ kind: 'ghost', onClick: () => setEnded([]), children: 'Dismiss' })
                ]
              })
            : null,
          ...undoList.map(u =>
            jsxs('div', {
              className: 'ub-undo',
              role: 'status',
              children: [
                jsxs('span', { children: [
                  jsx('b', { children: (u.kind === 'done' ? 'DONE (LOCAL ONLY)' : 'HIDDEN') + ' \\\\ ' }),
                  u.title,
                  u.failed ? ' · could not restore, try again' : ''
                ] }),
                button({ kind: 'ghost', disabled: undoBusy, onClick: () => undoHide(u), children: 'Undo' })
              ]
            }, u.id)),
          kanban.length ? jsx('div', { className: 'ub-hazard' }) : null,
          ...group('LIVE.PROMPTS', prompts),
          ...group('ACCESS.REQUESTS', pairing),
          ...group('KANBAN.CARDS', kanbanAsks),
          ...group('KANBAN.STUCK', kanbanStuck, true),
          ...group('KANBAN.ANSWERED', kanbanAnswered, true),
          ...group('OUTSIDE.HERMES', outside),
          ...group('CHATS', chats),
          verdict === 'incomplete'
            ? jsxs('div', { className: 'ub-clear', role: 'status', children: [jsx('b', { children: '● NOT ALL CLEAR' }), jsx('span', { children: `${askCount(q) ? 'The cards above may not be all' : 'No ask was found'}: ${omittedChats(q)} older chat session(s) were not read (scan limit reached).` })] })
            : null,
          verdict === 'clear'
            ? jsxs('div', { className: 'ub-clear', children: [jsx('b', { children: '● ALL CLEAR' }), jsx('span', { children: 'No card, outside item, chat, prompt or pairing request is waiting on you.' })] })
            : null,
          !q.loading ? coverageNote(q) : null,
          !q.loading ? disclosureNote(q) : null
        ]
      })
      ] })
    ]
  })
}

// What an empty or short list does not prove: the chat window actually read and the fixed
// coverage sentences from the server. Text only; counts and sentences, never card content.
function omittedChats(q) {
  const n = Number(q && q.coverage && q.coverage.chat && q.coverage.chat.sessions_omitted)
  return Number.isFinite(n) && n > 0 ? n : 0
}
// The one judgement of what the queue proves. The subtitle, the ALL CLEAR / NOT ALL CLEAR banners
// and the status chip all read it, so no widget can call a list complete that another calls
// incomplete. Anything that stops the list being whole outranks the asks on it.
const INCOMPLETE = new Set(['fault', 'errors', 'incomplete'])
function queueVerdict(q) {
  if (q.loading) return 'loading'
  if (q.fault) return 'fault'
  if ((q.errors || []).length) return 'errors'
  if (omittedChats(q)) return 'incomplete'
  if (askCount(q)) return 'asks'
  // Stuck and answered cards are listed but are not asks; they still mean the queue is not empty.
  if ((q.items || []).some(i => i.tier === 'stuck' || i.tier === 'answered')) return 'held'
  return 'clear'
}
const VERDICT_LINE = {
  loading: 'Scanning boards, outside items, chats, live prompts and pairing requests',
  fault: 'Cannot reach the queue; showing the last known list.',
  errors: 'See the notices below; the list may be incomplete.',
  incomplete: 'Older chat sessions were not read; the list may be incomplete.',
  asks: 'Everything that is waiting on your word.',
  held: 'No asks, but stuck or answered cards are listed.',
  clear: 'Nothing is blocked on you.'
}

function coverageNote(q) {
  const c = q && q.coverage
  if (!c) return null
  const days = c.chat && !c.chat.failed && c.chat.window_days
  const notes = Array.isArray(c.not_covered) ? c.not_covered.filter(x => typeof x === 'string') : []
  if (!days && !notes.length) return null
  return jsxs('details', { className: 'ub-coverage', open: omittedChats(q) > 0, children: [
    jsx('summary', { children: (days ? `Chats checked: last ${days} days. ` : '') + 'What this list does not cover' }),
    ...notes.map(line => jsx('p', { key: line, children: line }))
  ] })
}

// What may leave this machine: per source, whether its text can go to the model provider now
// (the queue's live disclosure matrix, issue #42). Booleans only; never item text.
function disclosureNote(q) {
  const rows = Array.isArray(q && q.disclosure) ? q.disclosure.filter(r => r && typeof r.source === 'string') : []
  if (!rows.length) return null
  const line = r => {
    const uses = [r.summary && 'TL;DR summaries', r.ask && 'Ask'].filter(Boolean)
    return `${r.source}: ${uses.length ? `text may go to the model provider for ${uses.join(' and ')}` : 'text is never sent to the model provider'}`
  }
  const sent = rows.filter(r => r.summary || r.ask).length
  return jsxs('details', { className: 'ub-coverage ub-disclosure', children: [
    jsx('summary', { children: sent ? `What can leave this machine: ${sent} of ${rows.length} sources` : 'Nothing here is sent to a model provider' }),
    ...rows.map(r => jsx('p', { key: r.source, children: line(r) }))
  ] })
}

function Chip() {
  const q = useValue($queue)
  const count = askCount(q)
  const incomplete = INCOMPLETE.has(queueVerdict(q))
  if (!count && !incomplete) return null
  return jsx('button', {
    type: 'button',
    className: q.fresh ? 'ub-chip new' : 'ub-chip',
    onClick: () => host.navigate(PATH),
    title: incomplete ? 'Open UNBL0CK · The queue is incomplete' : 'Open UNBL0CK',
    children: count ? `◆ ${count} ${count === 1 ? 'NEEDS' : 'NEED'} YOU` : '◆ QUEUE INCOMPLETE'
  })
}

export default {
  id: 'unbl0ck',
  name: 'UNBL0CK',
  register(ctx) {
    const scope = `c${++askScopeSeq}`
    const style = document.createElement('style')
    style.dataset.plugin = 'unbl0ck'
    style.textContent = CSS
    document.head.appendChild(style)

    let seen = null
    let follow = 0
    let lastErr = ''
    let inflight = null
    let disposed = false
    // One load at a time. A refresh asked for while a load is running (after an answer or a Done)
    // waits for it and then reads again: the running load may have read the queue before the change.
    let rerun = null
    const refresh = () => {
      if (!inflight) return (inflight = load().finally(() => { inflight = null }))
      return (rerun ||= inflight.then(() => { rerun = null; return refresh() }))
    }
    const load = async () => {
      if (disposed) return
      clearTimeout(follow)
      try {
        const q = await ctx.rest('/queue')
        if (disposed) return
        // Summaries land a few seconds after a new item appears: look again soon instead of
        // making the user wait a whole poll interval.
        if ((q.items || []).some(i => i.bluf_pending)) follow = setTimeout(refresh, 6000)
        const ids = new Set((q.items || []).map(i => i.id))
        const fresh = seen !== null && [...ids].some(id => !seen.has(id))
        seen = ids
        if (fresh) { sfx.play('warn'); petEmit('new') }
        const errKey = (q.errors || []).join('|')
        if (errKey && errKey !== lastErr) { sfx.play('err'); petEmit('err') }   // once per new fault, not every poll
        lastErr = errKey
        $queue.set({ ...q, fresh, fault: '', loading: false, at: Date.now(), scope })
      } catch (e) {
        if (disposed) return
        // Keep the last good queue: a transient fetch fault must not wipe the list
        // or tell the user that nothing is blocked.
        // Only this connection's own last queue: another connection's cards are not ours to show.
        const last = $queue.get() || {}
        const prev = last.scope === scope ? last : { ...EMPTY_QUEUE }
        if (!prev.fault) { sfx.play('err'); petEmit('err') }
        $queue.set({ ...prev, fault: String(e?.message || e), loading: false, scope })
      }
    }

    ctx.registerMany([
      { id: 'page', area: ROUTES_AREA, data: { path: PATH }, render: () => jsx(Page, { ctx, refresh, scope }, scope) },
      { id: 'nav', area: SIDEBAR_NAV_AREA, data: { path: PATH, label: 'UNBL0CK', codicon: 'debug-continue' } },
      { id: 'count', area: STATUSBAR_AREAS.right, order: 115, render: () => jsx(Chip, {}) }
    ])

    refresh()
    const timer = setInterval(() => { if (!document.hidden) refresh() }, POLL_MS)
    // Coming back to the window: refresh at once rather than showing a list up to 45 s old.
    const onVisible = () => { if (!document.hidden && Date.now() - ($queue.get().at || 0) > 10000) refresh() }
    document.addEventListener('visibilitychange', onVisible)
    ctx.onDispose(() => {
      disposed = true
      endAskScope(scope)
      clearInterval(timer)
      clearTimeout(follow)
      document.removeEventListener('visibilitychange', onVisible)
      sfx.close()
      style.remove()
    })
  }
}
