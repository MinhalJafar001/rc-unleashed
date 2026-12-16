// RC Unleashed scroll motion. One rAF loop reads window.scrollY (Lenis drives native scroll)
// and updates every effect from its own section progress.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const range = (p, a, b) => clamp((p - a) / (b - a));
const ease = t => 1 - Math.pow(1 - t, 3);
document.documentElement.classList.add('js-motion');

// progress of an element through a pinned scroll: 0 when its top hits the viewport top,
// 1 when its bottom hits the viewport bottom
const pinProgress = el => {
  const r = el.getBoundingClientRect();
  return clamp(-r.top / Math.max(1, r.height - innerHeight));
};
// progress of an element passing through the viewport: 0 when its top enters at the bottom,
// 1 when its top reaches `end` of the viewport height
const viewProgress = (el, end = .35) => {
  const r = el.getBoundingClientRect();
  return clamp((innerHeight - r.top) / (innerHeight * (1 - end)));
};
const splitWords = (el, cls) => {
  const walk = node => {
    [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(t => {
          if (!t) return;
          if (/^\s+$/.test(t)) { frag.append(t); return; }
          const s = document.createElement('span'); s.className = cls; s.textContent = t; frag.append(s);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1) walk(n);
    });
  };
  walk(el);
  return [...el.querySelectorAll('.' + cls)];
};

const updaters = [];

// ---------- hero: frame scrub ----------
const hero = document.querySelector('[data-xhero]');
if (hero && !reduce) {
  const canvas = hero.querySelector('canvas'), ctx = canvas.getContext('2d');
  const n = +canvas.dataset.frames, small = innerWidth < 760;
  const base = canvas.dataset[small ? 'srcSmall' : 'src'];
  const name = i => base.replace('%', String(i + 1).padStart(3, '0'));
  const frames = new Array(n);
  let drawn = -1, want = 0;
  const load = i => new Promise(res => { const im = new Image(); im.decoding = 'async'; im.onload = () => { frames[i] = im; res(); }; im.onerror = res; im.src = name(i); });
  // first frame now, then the rest in order of need
  load(0).then(() => { drawn = -1; draw(); });
  (async () => { for (let i = 1; i < n; i += 4) await load(i); for (let s = 2; s < 4; s++) for (let i = s; i < n; i += 4) load(i); for (let i = 1; i < n; i++) if (i % 4 === 0 && !frames[i]) load(i); })();
  const fit = () => { const d = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(canvas.clientWidth * d); canvas.height = Math.round(canvas.clientHeight * d); drawn = -1; draw(); };
  const draw = () => {
    let i = want; while (i > 0 && !frames[i]) i--;          // nearest loaded frame at or before
    if (!frames[i] || i === drawn) return;
    const im = frames[i], cw = canvas.width, ch = canvas.height, s = Math.max(cw / im.width, ch / im.height);
    const w = im.width * s, h = im.height * s;
    ctx.drawImage(im, (cw - w) / 2, (ch - h) / 2, w, h); drawn = i;
  };
  addEventListener('resize', fit); fit();

  const words = splitWords(hero.querySelector('.hero-title'), 'xh-word');
  const fades = [...hero.querySelectorAll('.kicker, .lead, .hero-cta, .facts, .cue')];
  fades.forEach(f => f.classList.add('xh-fade'));
  const bWords = splitWords(hero.querySelector('.xh-b p'), 'xh-word');
  hero.querySelectorAll('.xh-b [data-hot]').forEach(h => h.querySelectorAll('.xh-word').forEach(w => w.classList.add('hot')));
  const dark = hero.querySelector('.xh-dark');

  updaters.push(() => {
    const p = pinProgress(hero);
    want = Math.round(range(p, 0, .82) * (n - 1)); draw();
    const f = range(p, .01, .12);
    fades.forEach(el => { el.style.opacity = 1 - f; el.style.transform = `translateY(${-30 * f}px)`; });
    words.forEach((w, k) => {
      const t = ease(range(p, .06 + k * .07, .2 + k * .07));
      w.style.opacity = 1 - t; w.style.filter = `blur(${t * 18}px)`; w.style.transform = `translateY(${-t * 24}px) scale(${1 + t * .08})`;
    });
    dark.style.opacity = range(p, .55, .8) * .9;
    bWords.forEach((w, k) => {
      const t = ease(range(p, .6 + k * .045, .72 + k * .045));
      w.style.opacity = t; w.style.filter = `blur(${(1 - t) * 16}px)`; w.style.transform = `translateY(${(1 - t) * 20}px)`;
    });
  });
}

// ---------- tracks: pinned stepper ----------
const xt = document.querySelector('[data-xtracks]');
if (xt && !reduce) {
  const items = [...xt.querySelectorAll('.xt-item')], figs = [...xt.querySelectorAll('.xt-media figure')], blurs = [...xt.querySelectorAll('.xt-blur img')];
  const num = xt.querySelector('[data-xt-n]'), bar = xt.querySelector('.xt-bar i');
  let cur = -1;
  const set = i => {
    if (i === cur) return; cur = i;
    [items, figs, blurs].forEach(list => list.forEach((el, k) => el.classList.toggle('on', k === i)));
    num.textContent = String(i + 1).padStart(2, '0');
    figs.forEach((f, k) => { const v = f.querySelector('video'); if (!v) return; if (k === i) { v.preload = 'auto'; v.play().catch(() => {}); } else v.pause(); });
  };
  set(0);
  updaters.push(() => {
    const p = pinProgress(xt);
    set(Math.min(items.length - 1, Math.floor(p * items.length * .999)));
    bar.style.width = (p * 100).toFixed(2) + '%';
  });
}

// ---------- light-up text ----------
document.querySelectorAll('[data-lightup]').forEach(el => {
  if (reduce) return;
  const ws = splitWords(el, 'lu-w');
  updaters.push(() => {
    const p = viewProgress(el, .45), k = Math.round(p * ws.length * 1.05);
    ws.forEach((w, i) => w.classList.toggle('lit', i < k));
  });
});

// ---------- sliding headlines ----------
document.querySelectorAll('[data-slide-x]').forEach(el => {
  if (reduce) return;
  const from = parseFloat(el.dataset.slideX) || 14;
  updaters.push(() => { const t = ease(viewProgress(el, .3)); el.style.transform = `translateX(${(1 - t) * from}vw)`; el.style.opacity = .25 + t * .75; });
});

// ---------- opening photos ----------
document.querySelectorAll('[data-open]').forEach(el => {
  if (reduce) return;
  updaters.push(() => {
    const t = ease(viewProgress(el, .25));
    el.style.clipPath = `inset(${(1 - t) * 18}% ${(1 - t) * 12}% ${(1 - t) * 18}% ${(1 - t) * 12}% round 22px)`;
    el.style.transform = `scale(${.92 + t * .08})`;
  });
});

// ---------- gliding cards ----------
document.querySelectorAll('[data-glide]').forEach(grid => {
  if (reduce) return;
  const cards = [...grid.children];
  cards.forEach(c => { c.classList.remove('reveal'); c.style.transitionDelay = '0ms'; });
  updaters.push(() => {
    cards.forEach((c, i) => {
      const t = ease(clamp(viewProgress(grid, .3) * 1.5 - i * .18));
      c.style.opacity = t; c.style.transform = `translateY(${(1 - t) * 120}px) rotate(${(1 - t) * (i % 2 ? 3 : -3)}deg)`;
    });
  });
});

let queued = false;
const tick = () => { queued = false; updaters.forEach(u => u()); };
const ask = () => { if (!queued) { queued = true; requestAnimationFrame(tick); } };
addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); tick();
// keep in step with Lenis' eased scrolling
(function loop() { tick(); requestAnimationFrame(loop); })();
