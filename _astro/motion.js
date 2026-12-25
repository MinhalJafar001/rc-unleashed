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
  const canvas = hero.querySelector('canvas'), ctx = canvas.getContext('2d', { alpha: false });
  const small = innerWidth < 760, n = +((small && canvas.dataset.framesSmall) || canvas.dataset.frames);
  const base = canvas.dataset[small ? 'srcSmall' : 'src'];
  const name = i => base.replace('%', String(i + 1).padStart(3, '0'));
  const blobs = new Array(n), pics = new Map(), busy = new Set();
  let target = 0, play = 0, last = -1;
  const fetchFrame = i => fetch(name(i)).then(r => r.ok ? r.blob() : Promise.reject()).then(b => { blobs[i] = b; pump(); }).catch(() => {});
  const decode = async b => {
    if (self.createImageBitmap) return createImageBitmap(b);
    const im = new Image(); im.src = URL.createObjectURL(b);
    await im.decode(); URL.revokeObjectURL(im.src); return im;
  };
  // Only a small window of frames around the playhead is kept decoded, ready before it is drawn.
  // Every 16th frame stays decoded for good, so a fast flick always has a picture close by.
  const anchor = i => i % 16 === 0 || i === n - 1;
  const BACK = 5, AHEAD = 14;
  const pump = () => {
    const dir = target < play ? -1 : 1, c = Math.round(play), want = [];
    for (let k = 0; k <= AHEAD; k++) { want.push(c + k * dir); if (k && k <= BACK) want.push(c - k * dir); }
    for (let i = 0; i < n; i += 16) want.push(i);
    want.push(n - 1);
    for (const i of want) {
      if (busy.size >= 4) break;
      if (i < 0 || i >= n || !blobs[i] || pics.has(i) || busy.has(i)) continue;
      busy.add(i);
      decode(blobs[i]).then(im => { pics.set(i, im); if (Math.abs(i - play) < 2) last = -1; }).catch(() => { blobs[i] = null; })
        .finally(() => { busy.delete(i); pump(); });
    }
    for (const [i, im] of pics) if (!anchor(i) && Math.abs(i - play) > AHEAD + 6) { pics.delete(i); im.close && im.close(); }
  };
  // staged loading: a coarse pass first so scrubbing works at once, then the in-between frames
  (async () => {
    await fetchFrame(0);
    const order = [], seen = new Set([0]);
    const pass = step => { for (let i = 0; i < n; i += step) if (!seen.has(i)) { seen.add(i); order.push(i); } };
    pass(16); if (!seen.has(n - 1)) { seen.add(n - 1); order.push(n - 1); }
    pass(8); pass(4); pass(2); pass(1);
    let k = 0; const worker = async () => { while (k < order.length) await fetchFrame(order[k++]); };
    await Promise.all(Array.from({ length: 6 }, worker));
  })();
  const nearest = x => { let best = -1, d = 1e9; for (const i of pics.keys()) { const e = Math.abs(i - x); if (e < d) { d = e; best = i; } } return best; };
  const fit = () => { const d = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(canvas.clientWidth * d); canvas.height = Math.round(canvas.clientHeight * d); ctx.imageSmoothingQuality = 'high'; last = -1; };
  const paint = (im, a) => {
    const cw = canvas.width, ch = canvas.height, sc = Math.max(cw / im.width, ch / im.height), w = im.width * sc, h = im.height * sc;
    ctx.globalAlpha = a; ctx.drawImage(im, (cw - w) / 2, (ch - h) / 2, w, h);
  };
  const draw = () => {
    const f = Math.floor(play), t = play - f, both = t > .02 && pics.has(f) && pics.has(f + 1);
    const i0 = both || pics.has(f) ? f : nearest(play);
    if (i0 < 0) return;
    const key = both ? f + '-' + t.toFixed(2) : i0;
    if (key === last) return; last = key;
    paint(pics.get(i0), 1);
    if (both) paint(pics.get(f + 1), t);                  // crossfade to the next frame
    ctx.globalAlpha = 1;
  };
  addEventListener('resize', fit); fit();

  const words = splitWords(hero.querySelector('.xh-title'), 'xh-word');
  const fades = [...hero.querySelectorAll('.xh-kick, .xh-bottom, .xh-cue')];
  fades.forEach(f => f.classList.add('xh-fade'));
  const bWords = splitWords(hero.querySelector('.xh-b p'), 'xh-word');
  const dark = hero.querySelector('.xh-dark');
  let seen = performance.now();

  updaters.push(() => {
    const p = pinProgress(hero);
    target = Math.round(range(p, 0, .84) * (n - 1));       // whole frame, so it is sharp at rest
    const now = performance.now(), dt = Math.min(.1, (now - seen) / 1000); seen = now;
    play += (target - play) * (1 - Math.exp(-14 * dt));    // eased playhead: same glide on any screen speed
    if (Math.abs(target - play) < .005) play = target;
    pump(); draw();
    const f = range(p, .01, .1);
    fades.forEach(el => { el.style.opacity = 1 - f; el.style.transform = `translateY(${18 * f}px)`; });
    words.forEach((w, k) => {
      const t = ease(range(p, .05 + k * .045, .17 + k * .045));
      w.style.opacity = 1 - t; w.style.filter = `blur(${t * 18}px)`; w.style.transform = `translateY(${-t * 30}px) scale(${1 + t * .06})`;
    });
    dark.style.opacity = range(p, .6, .84) * .78;
    bWords.forEach((w, k) => {
      const t = ease(range(p, .6 + k * .036, .7 + k * .036));
      w.style.opacity = t; w.style.filter = `blur(${(1 - t) * 16}px)`; w.style.transform = `translateY(${(1 - t) * 24}px)`;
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
let stamp = -1;
const tick = now => {                                     // once per screen refresh, however many callers ask
  queued = false; if (now !== undefined && now === stamp) return; stamp = now;
  updaters.forEach(u => u());
};
const ask = () => { if (!queued) { queued = true; requestAnimationFrame(tick); } };
addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); tick();
// keep in step with Lenis' eased scrolling
(function loop(now) { tick(now); requestAnimationFrame(loop); })();
