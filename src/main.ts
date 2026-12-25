import '@fontsource/b612/400.css'; import '@fontsource/b612/700.css'; import '@fontsource/b612-mono/400.css'; import '@fontsource/b612-mono/700.css'; import '@fontsource/patrick-hand/400.css';
import './style.css';
import { Game } from './game/game';
import { LESSONS } from './game/lessons';
import { Notebook } from './game/notebook';

const $ = (id: string) => document.getElementById(id)!;
const title = $('title'), prompt = $('prompt'), root = document.documentElement;
function fail(msg: string) { $('loadText').textContent = msg; $('loadBar').parentElement!.hidden = true; }

async function boot() {
  if (!document.createElement('canvas').getContext('webgl2')) return fail('Your browser cannot show this game. Update it, or turn on graphics acceleration in its settings.');
  // decals are painted with these fonts, so they have to be ready first
  await Promise.all(['700 40px "B612"', '400 40px "B612"', '700 40px "B612 Mono"', '400 40px "B612 Mono"', '400 40px "Patrick Hand"'].map((f) => document.fonts.load(f)));
  const g = new Game(); if (import.meta.env.DEV) (window as any).game = g;
  await g.load((t, f) => { if (t) $('loadText').textContent = t; $('loadBar').style.width = `${f * 100}%`; });
  const home = () => { g.clearRig(); g.setNight('autumn'); g.mode = 'title'; g.toTitle(); title.hidden = false; title.classList.remove('out'); };
  const book = new Notebook(g, home); let last = '';
  title.innerHTML = `<h1>Telescope Simulator</h1><nav>${LESSONS.map((l) => `<button data-l="${l.id}"><b>${l.title}</b><span>${l.blurb}</span></button>`).join('')}</nav>`; title.hidden = false;
  title.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-l]'); if (!b) return; title.classList.add('out'); setTimeout(() => { title.hidden = true; }, 600); g.startLesson(b.dataset.l!); });
  g.onPrompt = (h) => { root.toggleAttribute('data-dark', g.yard.stray < 0.1 && g.headlamp !== 2); if (h === last) return; last = h; if (h) prompt.innerHTML = h; prompt.classList.toggle('on', !!h); };
  let corner = '', dot = ''; const cornerEl = $('corner'), dotEl = $('dot'); g.onCorner = (h) => { if (h !== corner) { corner = h; cornerEl.innerHTML = h; } }; g.onDot = (d) => { if (d !== dot) { dot = d; dotEl.className = d; } };
  const end = $('end'); g.onEnd = () => { const n = g.seenTonight; book.toggle(false); g.paused = true; document.exitPointerLock?.(); end.innerHTML = `<h2>Good morning</h2><p>${n.length ? `Tonight you saw ${n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0]}.` : 'The Sun is coming up, so the stars are gone until tonight.'}</p><button>Finish</button>`; end.hidden = false; end.querySelector('button')!.onclick = () => { end.hidden = true; g.paused = false; home(); }; (end.querySelector('button') as HTMLElement).focus(); };
  g.onMenu = () => book.toggle(true); g.onChange = () => book.draw(); g.applyQuality();
  $('load').classList.add('done'); let t0 = performance.now();
  const loop = (t: number) => { g.frame((t - t0) / 1000); t0 = t; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  if (import.meta.env.DEV) (window as any).ready = true;
}
boot().catch((e) => { console.error(e); fail('The game did not load. Reload the page to try again.'); });
