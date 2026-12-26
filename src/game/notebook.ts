import type { Game } from './game';
import { LESSONS, NIGHTS, where } from './lessons';
import { KIND_LABEL, TARGETS, type Target } from '../sky/catalog';
import { localDate, localTime, SITE } from '../sky/ephem';
import { EYEPIECES, PARTS, SCOPES, howTo, type EyepieceId, type ScopeId } from '../gear/specs';
import { limitMag } from '../core/optics';

type Tab = 'sky' | 'gear' | 'nights' | 'keys';
const TABS: [Tab, string][] = [['sky', 'What to look at'], ['gear', 'Gear'], ['nights', 'Nights'], ['keys', 'Keys and settings']];
const up1 = (t: string) => t.replace(/^./, (c) => c.toUpperCase());
const KEYS: [string, string][] = [['W A S D', 'walk, or move the view'], ['Shift', 'run, or move slowly while adjusting'], ['E', 'use the outlined thing, or step back'], ['X', 'take a part off'], ['Tab', 'open or close this guide'], ['Q', 'put down what you hold'], ['C', 'crouch or stand up'], ['V', 'look at your watch, which has a compass'], ['L', 'headlamp: red, white, off. Get it from the shed first'], ['F', 'flashlight on or off, while you hold it'], ['T', 'laser pointer on or off. It points at your target, or where you look if you have none. In real life, never point one near aircraft'], ['G', 'use the hand controller, once it is plugged into an equatorial mount'], ['R', 'screw a filter into an eyepiece, or take it off, while you hold them'], ['N', 'show or hide constellation lines'], ['Right mouse', 'zoom in, which makes small parts easier to pick']];
const EYE_KEYS: [string, string][] = [['Scroll', 'focus. Scroll slowly for fine steps, quickly for big ones. Shift makes it finer still. With the red dot or bullseye it sets how bright the red marks are'], ['F', 'switch between finder and eyepiece'], ['R', 'hold it and press W A S D to line up the mirrors']];

/** The Field Guide. It holds everything a HUD would otherwise shout at you. */
export class Notebook {
  open = false; tab: Tab = 'sky'; private el = document.getElementById('book')!;
  constructor(private g: Game, private quit: () => void) {
    addEventListener('keydown', (e) => { if (g.mode === 'title' || e.repeat) return; if (e.code === 'Tab' || (e.code === 'Escape' && this.open)) { e.preventDefault(); this.toggle(); } });
    this.el.addEventListener('click', (e) => { if (e.target === this.el) return this.toggle(false); const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]'); if (b) this.act(b.dataset.do!, b.dataset.v ?? ''); });
    this.el.addEventListener('input', (e) => { const t = e.target as HTMLInputElement, s = g.settings as any; if (!t.name) return; s[t.name] = t.type === 'range' ? +t.value : t.type === 'checkbox' ? t.checked : t.value; g.saveSettings(); });
  }
  toggle(to = !this.open) { if (to === this.open) return; this.open = to; const g = this.g; g.paused = to; g.sound.page(); this.el.hidden = !to; if (to) { document.exitPointerLock?.(); this.draw(); (this.el.querySelector('.tabs [aria-selected=true]') as HTMLElement)?.focus({ preventScroll: true }); } else g.lock(); }
  private act(a: string, v: string) {
    const g = this.g; if (a === 'tab') this.tab = v as Tab; else if (a === 'target') g.target = g.target?.id === v ? null : TARGETS.find((t) => t.id === v)!; else if (a === 'laser') { g.laser = true; return this.toggle(false); } else if (a === 'show') { g.target = TARGETS.find((t) => t.id === v)!; g.laser = true; return this.toggle(false); } else if (a === 'tidy') g.tidy();
    
    else if (a === 'night') g.setNight(v); else if (a === 'wait') g.wait(+v); else if (a === 'lesson') { this.toggle(false); g.startLesson(v); return; } else if (a === 'quit') { this.toggle(false); document.exitPointerLock?.(); return this.quit(); } g.sound.click(); this.draw();
  }
  draw() {
    if (!this.open) return; const old = [...this.el.querySelectorAll('.page')].map((p) => p.scrollTop); document.documentElement.dataset.light = this.g.headlamp !== 2 && this.g.yard.stray < 0.1 ? 'red' : '';
    this.el.innerHTML = `<section class="spread" role="dialog" aria-label="Field Guide"><div class="page">${this.left()}</div><div class="page">${this[this.tab]()}</div><div class="tabs" role="tablist">${TABS.map(([k, n]) => `<button role="tab" data-do="tab" data-v="${k}" aria-selected="${k === this.tab}">${n}</button>`).join('')}</div></section>`; this.el.querySelectorAll('.page').forEach((p, i) => { p.scrollTop = old[i] ?? 0; });
  }
  private left() {
    const g = this.g, steps = g.lesson.steps(g.rig, g.progress), i = steps.findIndex((s) => !s.done), n = steps[i], ms = g.sky.eph.ms;
    return `<h2>${g.lesson.title}</h2><p class="soft">${localDate(ms)}, ${localTime(ms)}</p>` + (n ? `<div class="next"><b>${n.text}</b><p>${n.how}</p><p class="why">${n.why}</p>${n.show && g.settings.help !== 'purist' ? `<button class="act" data-do="show" data-v="${n.show}">Show me ${n.show} with the laser</button>` : ''}</div>` : `<div class="next"><b>${steps.length ? 'All done' : 'Free play'}</b><p>${steps.length ? 'Choose something else to look at from the list on the right.' : 'Take a tripod or base from the shed to the stone patio. The Gear page shows which parts go together.'}</p></div>`)
      + `<ul class="steps">${steps.map((s, k) => `<li class="${s.done ? 'done' : k === i ? 'now' : ''}">${s.text}</li>`).join('')}</ul>`;
  }
  private sky() {
    const g = this.g, all = TARGETS.map((t) => ({ t, ...g.altAz(t) })).sort((a, b) => b.alt - a.alt), purist = g.settings.help === 'purist';
    const row = ({ t, alt, az }: { t: Target; alt: number; az: number }) => { const sel = g.target?.id === t.id, seen = g.progress.logged.has(t.id); return `<button class="row ${seen ? 'seen' : ''} ${alt <= 8 ? 'down' : ''}" data-do="target" data-v="${t.id}" aria-pressed="${sel}"><b>${t.name}<i>${alt > 8 ? `${Math.round(alt)}° up` : 'not up'}</i></b><span>${KIND_LABEL[t.kind]}${t.sub !== t.name && !['Planet', 'Earth’s moon'].includes(t.sub) ? `, ${t.sub}` : ''}. ${alt > 8 ? up1(where(az, alt)) : 'Below the horizon or behind the trees'}</span></button>${sel ? `<div class="detail"><p>${t.see}</p><p class="soft">Best magnification: ${t.power}.${t.filter ? ` Try the ${t.filter === 'uhc' ? 'nebula' : 'Moon'} filter.` : ''}</p>${alt > 8 && !purist ? `<button class="act" data-do="laser">Point the laser at it</button>` : ''}</div>` : ''}`; };
    const section = (title: string, from: number, to: number) => {
      const rows = all.filter(x => x.alt > from && x.alt <= to);
      if (!rows.length) return '';
      const groups = Object.entries(KIND_LABEL).map(([kind, label]) => {
        const group = rows.filter(x => x.t.kind === kind);
        if (!group.length) return '';
        const open = group.some(x => x.t.id === g.target?.id) || (from === 30 && group.length < 4);
        return `<details class="how" ${open ? 'open' : ''}><summary>${label} (${group.length})</summary>${group.map(row).join('')}</details>`;
      });
      return `<h3>${title}</h3>${groups.join('')}`;
    };
    return `<h2>What to look at</h2><p class="soft">${g.progress.logged.size} of ${TARGETS.length} seen so far. Choose one to make it your target.</p>
      ${section('High in the sky now', 30, 90)}${section('Low in the sky', 8, 30)}${section('Below the trees or horizon', -91, 8)}`;
  }
  private gear() {
    const g = this.g, R = g.rig, o = (() => { const m = g.mode; g.mode = 'eyepiece'; const x = g.optic(); g.mode = m; return x; })(), S = R.spec;
    const sets: [ScopeId, string, string][] = [['dob', '', 'Dobsonian base'], ['refractor', 'altaz', 'alt-az head'], ['mak', 'altaz', 'alt-az head'], ['newtonian', 'eq', 'equatorial mount'], ['sct8', 'eq', 'equatorial mount'], ['sct14', 'heavyEq', 'heavy equatorial mount']];
    return `<h2>${S ? S.name : 'Nothing set up yet'}</h2>${o && S ? `<p class="soft">${S.type} with the ${EYEPIECES[R.eyepiece as EyepieceId].name} eyepiece${R.barlow ? ' and 2x Barlow' : ''}</p><dl><dt>Magnification</dt><dd>${Math.round(o.power)}x</dd><dt>Field of view</dt><dd>${o.field.toFixed(2)}°, or ${(o.field / 0.52).toFixed(1)} Moons wide</dd><dt>Exit pupil</dt><dd>${(o.aperture / o.power).toFixed(1)} mm wide beam of light</dd><dt>Faintest star</dt><dd>magnitude ${limitMag(o).toFixed(1)}</dd></dl><p class="why">${o.power} = ${S.focal} mm ÷ ${EYEPIECES[R.eyepiece as EyepieceId].f} mm${R.barlow ? ' × 2' : ''}</p>`.replace(`>${o.power} =`, `>${Math.round(o.power)}x =`) : '<p>Put a telescope and an eyepiece together to see the magnification.</p>'}
      <h3>Loose gear</h3><button class="act" data-do="tidy">Put everything back in the shed</button><p class="soft">This leaves the telescope on the patio as it is.</p><h3>How to use each piece</h3>${this.manual()}<h3>The telescopes</h3>${sets.map(([s, , n]) => `<div class="row"><b>${SCOPES[s].name}<i>${SCOPES[s].aperture} mm, ${SCOPES[s].mass} kg</i></b><span>${SCOPES[s].type}. ${SCOPES[s].note} Goes on the ${n}${SCOPES[s].diagonal ? ' and needs the star diagonal' : ''}.</span></div>`).join('')}`;
  }
  /** One fold-out per piece of gear. The words live with the gear, in specs.ts. */
  private manual() {
    const seen = new Set<string>(), g: Record<string, string> = { base: 'Stands and mounts', head: 'Stands and mounts', weight: 'Stands and mounts', scope: 'Telescopes', finder: 'On the telescope', diagonal: 'On the telescope', barlow: 'On the telescope', eyepiece: 'On the telescope', filter: 'On the telescope', mask: 'On the telescope', control: 'Tools', tool: 'Tools' }, rows = new Map<string, string>();
    for (const p of PARTS) { const how = howTo(p), key = how.join(), many = ['weight', 'eyepiece', 'finder'].includes(p.kind); if (!how.length || seen.has(key + (many ? '' : p.id))) continue; seen.add(key + (many ? '' : p.id)); const name = many ? { weight: 'counterweights', eyepiece: 'eyepieces', finder: 'finders' }[p.kind as 'weight']! : p.name, t = g[p.kind]; rows.set(t, (rows.get(t) ?? '') + `<details class="how"><summary>${name[0].toUpperCase() + name.slice(1)}</summary><ol>${how.map((s) => `<li>${s}</li>`).join('')}</ol></details>`); }
    return [...rows].map(([t, r]) => `<h4>${t}</h4>${r}`).join('');
  }
  private nights() { const g = this.g; return `<h2>Nights</h2><p class="soft">Each night shows the real sky for that date, seen from ${SITE.name}, ${SITE.lat.toFixed(1)}° north.</p>${NIGHTS.map((n) => `<button class="row" data-do="night" data-v="${n.id}" aria-pressed="${g.night.id === n.id}"><b>${n.name}</b><span>${n.note}</span></button>`).join('')}<h3>Wait</h3>${[[15, '15 minutes'], [60, '1 hour'], [180, '3 hours']].map(([m, t]) => `<button class="act" data-do="wait" data-v="${m}">${t}</button>`).join('')}<h3>Lessons</h3>${LESSONS.map((l) => `<button class="row" data-do="lesson" data-v="${l.id}" aria-pressed="${l.id === g.lesson.id}"><b>${l.title}</b><span>${l.blurb}</span></button>`).join('')}`; }
  private keys() {
    const s = this.g.settings, t = (l: [string, string][]) => `<dl>${l.map(([k, d]) => `<dt><kbd>${k}</kbd></dt><dd style="font-family:inherit">${d}</dd>`).join('')}</dl>`, opt = (n: string, v: string, o: [string, string][]) => `<select name="${n}" aria-label="${n}">${o.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    return `<h2>Keys</h2>${t(KEYS)}<h3>At the eyepiece</h3>${t(EYE_KEYS)}<h3>Settings</h3><div class="set"><span>Help</span>${opt('help', s.help, [['guided', 'Full help'], ['hobbyist', 'Less help: does not show where parts go'], ['purist', 'Expert: no outlines, no automatic pointing']])}<span>Picture quality</span>${opt('quality', s.quality, [['auto', 'Automatic'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']])}<span>Mouse speed</span><input type="range" name="sens" aria-label="Mouse speed" min="0.3" max="2.5" step="0.1" value="${s.sens}"><span>Volume</span><input type="range" name="volume" aria-label="Volume" min="0" max="1" step="0.05" value="${s.volume}"></div><button class="act" data-do="quit">Back to the title</button>`;
  }
}
