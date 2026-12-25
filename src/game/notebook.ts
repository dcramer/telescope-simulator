import type { Game } from './game';
import { LESSONS, NIGHTS } from './lessons';
import { KIND_LABEL, TARGETS, type Target } from '../sky/catalog';
import { localDate, localTime } from '../sky/ephem';
import { EYEPIECES, SCOPES, type EyepieceId, type ScopeId } from '../gear/specs';
import { limitMag } from '../core/optics';

type Tab = 'sky' | 'gear' | 'nights' | 'keys';
const TABS: [Tab, string][] = [['sky', 'What to look at'], ['gear', 'Gear'], ['nights', 'Nights'], ['keys', 'Keys and settings']];
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const where = (az: number, alt: number) => `${alt > 72 ? 'Almost overhead' : `${POINTS[Math.round(az / 45) % 8].replace(/^./, (c) => c.toUpperCase())}, ${alt < 15 ? 'low down' : alt < 32 ? 'a third of the way up' : alt < 52 ? 'half way up' : 'high up'}`}`;
const KEYS: [string, string][] = [['W A S D', 'walk, or move the view'], ['Shift', 'run, or make fine adjustments'], ['E', 'use what is outlined, or step back'], ['X', 'take a part off'], ['Q', 'put back what you are holding'], ['Tab', 'open or close this notebook'], ['L', 'headlamp: red, white, off'], ['T', 'laser pointer to your target'], ['G', 'send the equatorial mount to your target'], ['C', 'trace the constellations'], ['Right mouse', 'look closer']];
const EYE_KEYS: [string, string][] = [['Scroll', 'focus (hold Shift for the fine knob)'], ['1 to 6', 'swap eyepiece: 40, 32, 20, 13, 9, 6 mm'], ['M', 'Bahtinov mask on or off'], ['N', 'change filter'], ['F', 'switch between finder and eyepiece']];

/** The field notebook. It holds everything a HUD would otherwise shout at you. */
export class Notebook {
  open = false; tab: Tab = 'sky'; private el = document.getElementById('book')!;
  constructor(private g: Game, private quit: () => void) {
    addEventListener('keydown', (e) => { if (g.mode === 'title' || e.repeat) return; if (e.code === 'Tab' || (e.code === 'Escape' && this.open)) { e.preventDefault(); this.toggle(); } });
    this.el.addEventListener('click', (e) => { if (e.target === this.el) return this.toggle(false); const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]'); if (b) this.act(b.dataset.do!, b.dataset.v ?? ''); });
    this.el.addEventListener('input', (e) => { const t = e.target as HTMLInputElement, s = g.settings as any; if (!t.name) return; s[t.name] = t.type === 'range' ? +t.value : t.type === 'checkbox' ? t.checked : t.value; g.saveSettings(); });
  }
  toggle(to = !this.open) { if (to === this.open) return; this.open = to; const g = this.g; g.paused = to; g.sound.page(); this.el.hidden = !to; if (to) { document.exitPointerLock?.(); this.draw(); (this.el.querySelector('.tabs [aria-selected=true]') as HTMLElement)?.focus({ preventScroll: true }); } else g.lock(); }
  private act(a: string, v: string) {
    const g = this.g; if (a === 'tab') this.tab = v as Tab; else if (a === 'target') g.target = g.target?.id === v ? null : TARGETS.find((t) => t.id === v)!; else if (a === 'laser') { g.laser = true; return this.toggle(false); } else if (a === 'goto') { this.toggle(false); return g.sendMount(); }
    else if (a === 'setup') { const [s, h] = v.split('|'); if (g.mode !== 'walk') g.leave(); g.quickSetup(s as ScopeId, h); g.say(`The ${SCOPES[s as ScopeId].name} is set up on the pad`); return this.toggle(false); } else if (a === 'clear') { if (g.mode !== 'walk') g.leave(); g.clearRig(); g.onChange(); }
    else if (a === 'night') g.setNight(v); else if (a === 'wait') g.wait(+v); else if (a === 'lesson') { this.toggle(false); g.startLesson(v); return; } else if (a === 'quit') { this.toggle(false); document.exitPointerLock?.(); return this.quit(); } g.sound.click(); this.draw();
  }
  draw() {
    if (!this.open) return; const old = [...this.el.querySelectorAll('.page')].map((p) => p.scrollTop); document.documentElement.dataset.light = this.g.headlamp !== 2 && this.g.yard.stray < 0.1 ? 'red' : '';
    this.el.innerHTML = `<section class="spread" role="dialog" aria-label="Field notebook"><div class="page">${this.left()}</div><div class="page">${this[this.tab]()}</div><div class="tabs" role="tablist">${TABS.map(([k, n]) => `<button role="tab" data-do="tab" data-v="${k}" aria-selected="${k === this.tab}">${n}</button>`).join('')}</div></section>`; this.el.querySelectorAll('.page').forEach((p, i) => { p.scrollTop = old[i] ?? 0; });
  }
  private left() {
    const g = this.g, steps = g.lesson.steps(g.rig, g.progress), i = steps.findIndex((s) => !s.done), n = steps[i], ms = g.sky.eph.ms;
    return `<h2>${g.lesson.title}</h2><p class="soft">${localDate(ms)}, ${localTime(ms)}</p>` + (n ? `<div class="next"><b>${n.text}</b><p>${n.how}</p><p class="why">${n.why}</p></div>` : `<div class="next"><b>${steps.length ? 'Everything here is done' : 'The night is yours'}</b><p>${steps.length ? 'Pick anything on the right and go and find it.' : 'Carry something to the pad to start, or let the Gear page set a telescope up for you.'}</p></div>`)
      + `<ul class="steps">${steps.map((s, k) => `<li class="${s.done ? 'done' : k === i ? 'now' : ''}">${s.text}</li>`).join('')}</ul>`;
  }
  private sky() {
    const g = this.g, all = TARGETS.map((t) => ({ t, ...g.altAz(t) })), up = all.filter((x) => x.alt > 8).sort((a, b) => a.t.kind === b.t.kind ? 0 : 0), down = all.filter((x) => x.alt <= 8), purist = g.settings.help === 'purist';
    const row = ({ t, alt, az }: { t: Target; alt: number; az: number }) => { const sel = g.target?.id === t.id, seen = g.progress.logged.has(t.id); return `<button class="row ${seen ? 'seen' : ''} ${alt <= 8 ? 'down' : ''}" data-do="target" data-v="${t.id}" aria-pressed="${sel}"><b>${t.name}<i>${alt > 8 ? `${Math.round(alt)}° up` : 'not up'}</i></b><span>${KIND_LABEL[t.kind]}${t.sub !== t.name && !['Planet', 'Our satellite'].includes(t.sub) ? `, ${t.sub}` : ''}. ${alt > 8 ? where(az, alt) : 'Below the trees tonight'}</span></button>${sel ? `<div class="detail"><p>${t.see}</p><p class="soft">Best power: ${t.power}.${t.filter ? ` Try the ${t.filter === 'uhc' ? 'nebula' : 'Moon'} filter.` : ''}</p>${alt > 8 && !purist ? `<button class="act" data-do="laser">Point the laser at it</button>${g.rig.equatorial && g.rig.scope ? '<button class="act" data-do="goto">Send the mount there</button>' : ''}` : ''}</div>` : ''}`; };
    return `<h2>What to look at</h2><p class="soft">${g.progress.logged.size} of ${TARGETS.length} seen so far. Pick one to make it your target.</p>${up.map(row).join('')}<h3>Not up tonight</h3>${down.map(row).join('')}`;
  }
  private gear() {
    const g = this.g, R = g.rig, o = (() => { const m = g.mode; g.mode = 'eyepiece'; const x = g.optic(); g.mode = m; return x; })(), S = R.spec;
    const sets: [ScopeId, string, string][] = [['dob', '', 'Dobsonian base'], ['refractor', 'altaz', 'alt-az head'], ['mak', 'altaz', 'alt-az head'], ['newtonian', 'eq', 'equatorial mount'], ['sct8', 'eq', 'equatorial mount'], ['sct14', 'heavyEq', 'heavy equatorial mount']];
    return `<h2>${S ? S.name : 'Nothing set up yet'}</h2>${o && S ? `<p class="soft">${S.type} with the ${EYEPIECES[R.eyepiece as EyepieceId].name} eyepiece${R.barlow ? ' and 2x Barlow' : ''}</p><dl><dt>Magnification</dt><dd>${Math.round(o.power)}x</dd><dt>Field of view</dt><dd>${o.field.toFixed(2)}°, or ${(o.field / 0.52).toFixed(1)} Moons wide</dd><dt>Exit pupil</dt><dd>${(o.aperture / o.power).toFixed(1)} mm</dd><dt>Faintest star</dt><dd>magnitude ${limitMag(o).toFixed(1)}</dd></dl><p class="why">${o.power} = ${S.focal} mm ÷ ${EYEPIECES[R.eyepiece as EyepieceId].f} mm${R.barlow ? ' × 2' : ''}</p>`.replace(`>${o.power} =`, `>${Math.round(o.power)}x =`) : '<p>Fit a telescope and an eyepiece to see what they do together.</p>'}
      <h3>Set one up for me</h3><p class="soft">Skips the carrying, balancing and alignment.</p>${sets.map(([s, h, n]) => `<button class="row" data-do="setup" data-v="${s}|${h}"><b>${SCOPES[s].name}<i>${SCOPES[s].aperture} mm</i></b><span>${SCOPES[s].type} on the ${n}. ${SCOPES[s].note}</span></button>`).join('')}${R.base ? '<button class="act" data-do="clear">Put everything away</button>' : ''}`;
  }
  private nights() { const g = this.g; return `<h2>Nights</h2><p class="soft">The sky is the real one for each date, seen from 40° north.</p>${NIGHTS.map((n) => `<button class="row" data-do="night" data-v="${n.id}" aria-pressed="${g.night.id === n.id}"><b>${n.name}</b><span>${n.note}</span></button>`).join('')}<h3>Let time pass</h3>${[[15, '15 minutes'], [60, '1 hour'], [180, '3 hours']].map(([m, t]) => `<button class="act" data-do="wait" data-v="${m}">${t}</button>`).join('')}<h3>Lessons</h3>${LESSONS.map((l) => `<button class="row" data-do="lesson" data-v="${l.id}" aria-pressed="${l.id === g.lesson.id}"><b>${l.title}</b><span>${l.blurb}</span></button>`).join('')}`; }
  private keys() {
    const s = this.g.settings, t = (l: [string, string][]) => `<dl>${l.map(([k, d]) => `<dt><kbd>${k}</kbd></dt><dd style="font-family:inherit">${d}</dd>`).join('')}</dl>`, opt = (n: string, v: string, o: [string, string][]) => `<select name="${n}" aria-label="${n}">${o.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    return `<h2>Keys</h2>${t(KEYS)}<h3>At the eyepiece</h3>${t(EYE_KEYS)}<h3>Settings</h3><div class="set"><span>Help</span>${opt('help', s.help, [['guided', 'Guided'], ['hobbyist', 'Hobbyist: no ghost parts'], ['purist', 'Purist: no outlines, no GoTo']])}<span>Picture quality</span>${opt('quality', s.quality, [['auto', 'Automatic'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']])}<span>Mouse speed</span><input type="range" name="sens" aria-label="Mouse speed" min="0.3" max="2.5" step="0.1" value="${s.sens}"><span>Volume</span><input type="range" name="volume" aria-label="Volume" min="0" max="1" step="0.05" value="${s.volume}"></div><button class="act" data-do="quit">Back to the title</button>`;
  }
}
