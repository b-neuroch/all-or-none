// Standalone shell: start screen, condition picker, touch controls.
const S = window.synapse, $ = id => document.getElementById(id);
const CONDS = [
  ['healthy', 'Healthy', 'Learn the basics'],
  ['epilepsy', 'Epilepsy', 'Echoes and runaway firing'],
  ['schizophrenia', 'Schizophrenia', 'Intrusions you cannot stop'],
  ['alzheimers', "Alzheimer's", 'Fading signals'],
  ['parkinsons', "Parkinson's", 'Freezes and tremor'],
  ['adhd', 'ADHD', 'Decoys everywhere'],
];
let cond = new URLSearchParams(location.search).get('condition') || 'healthy';
const mk = (host, cls) => CONDS.map(([id, name, sub]) => {
  const b = document.createElement('button');
  b.dataset.c = id; b.innerHTML = cls ? `<b>${name}</b><span>${sub}</span>` : name;
  b.onclick = () => choose(id); host.appendChild(b); return b;
});
const startBtns = mk($('spick'), true), ctlBtns = mk($('conds'), false);
function choose(id) {
  cond = id;
  [...startBtns, ...ctlBtns].forEach(b => b.classList.toggle('on', b.dataset.c === id));
  S.setCondition(id);
}
choose(cond);
const begin = mode => { $('start').classList.add('off'); S.setCondition(cond); S.setMode(mode); try { history.replaceState(null, '', '?condition=' + cond + '&mode=' + mode); } catch (e) {} };
$('sgo').onclick = () => begin('play');
$('stour').onclick = () => begin('guided');
// the "ctl" panel can also open the start screen again
const again = document.createElement('button'); again.textContent = 'Menu'; again.onclick = () => $('start').classList.remove('off');
document.querySelector('#ctl .row').appendChild(again);

if (matchMedia('(max-width:860px), (max-aspect-ratio:1/1)').matches) document.getElementById('b-labels').click();   // fewer labels on a small screen
// touch controls
const tap = (id, fn) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); fn(); });
tap('tapfire', () => S.press()); tap('tapbrake', () => S.brakeKey());
// phones have no SPACE key: say TAP instead
if (matchMedia('(pointer:coarse)').matches) {
  const fix = el => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) if (/SPACE|Space/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/SPACE/g, 'FIRE').replace(/\bpress (B|b)\b/g, 'tap BRAKE').replace(/Press FIRE/g, 'Tap FIRE'); };
  const mo = new MutationObserver(() => ['tut', 'presult', 'ncard'].forEach(i => $(i) && fix($(i))));
  mo.observe($('stage'), { childList: true, subtree: true });
  // tapping anywhere on a tutorial card also advances it
  ['tut', 'presult'].forEach(i => $(i).addEventListener('pointerdown', () => S.press()));
}

$('burger').onclick = () => document.body.classList.toggle('ctlopen');

// ---- background music: starts on the first click at a steady low volume, remembers mute
const bgm = new Audio('music/bgm.mp3'); bgm.loop = true; bgm.preload = 'auto';
let muted = false; try { muted = localStorage.getItem('aon-mute') === '1'; } catch (e) {}
let vol = 0, started = false;
const LEVEL = 0.16;                                     // steady and low, so narration sits on top of it
const syncBtn = () => $('mute').classList.toggle('off', muted);
function startMusic() { if (started) return; started = true; bgm.volume = 0; bgm.play().catch(() => { started = false; }); }
['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, startMusic, { once: false, passive: true }));
$('mute').onclick = e => { e.stopPropagation(); muted = !muted; try { localStorage.setItem('aon-mute', muted ? '1' : '0'); } catch (err) {} syncBtn(); startMusic(); };
syncBtn();
setInterval(() => {
  const target = muted || document.hidden ? 0 : LEVEL;
  vol += (target - vol) * 0.18; bgm.volume = Math.max(0, Math.min(1, vol));
  if (document.hidden && !bgm.paused) bgm.pause(); else if (!document.hidden && started && bgm.paused && !muted) bgm.play().catch(() => {});
}, 100);
