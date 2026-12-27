/* Caddy PTC · estrategia para bajar handicap con los datos de Garmin de Paulo.
   Lee /caddy-data.json (lo genera caddy/caddy_sync.py) y pinta la pestaña #tab-caddy. */
(function () {
  'use strict';

  const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt1 = (n) => Number(n).toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmt0 = (n) => Math.round(Number(n)).toLocaleString('es-MX');
  const pct = (n) => `${Math.round(n)}%`;
  const yd = (m) => Math.round(Number(m) * 1.0936);
  const mYd = (m) => `${fmt0(m)} m (${yd(m)} yd)`;
  // v2 (22-nov): tabla nueva. Los ajustes guardados contra la tabla anterior ya no aplican.
  const BAG_KEY = 'caddy_ptc_bolsa_v2';

  let data = null;
  let campos = [];
  let rendered = false;
  const COURSE_KEY = 'caddy_ptc_campo';
  const TEE_KEY = 'caddy_ptc_salida_';
  let courseKey = 'huerta';
  try { courseKey = localStorage.getItem(COURSE_KEY) || 'huerta'; } catch (e) { /* sin almacenamiento */ }
  let selectedHole = 1;
  const active = new Set();

  const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const shortDate = (iso) => { const [, m, d] = iso.split('-'); return `${Number(d)}-${MONTHS[Number(m) - 1]}`; };

  // Hacia dónde se van tus salidas según Garmin (sus últimas 10 rondas). Manda el lado con
  // más fallas; si la diferencia es de menos de 10 puntos no hay lado y se apunta al centro.
  // Hasta el 1-dic el consejo era fijo («fallas a la derecha»); el 2-dic Garmin ya marcaba
  // 36% a la izquierda y 7% a la derecha, así que ahora sigue al dato.
  function teeMiss() {
    const f = (data && data.fairway) || {};
    const r = f.percentFairwayRight || 0;
    const l = f.percentFairwayLeft || 0;
    if (Math.abs(r - l) < 10) return { side: null, aim: null, pct: Math.max(r, l) };
    return r > l ? { side: 'derecha', aim: 'izquierdo', pct: r } : { side: 'izquierda', aim: 'derecho', pct: l };
  }
  // Arena: el reloj no la registra, así que el dato es lo que dicta Paulo (SAND en
  // caddy_sync.py). El Caddy da el palo con el que sale en menos golpes; sin dato, el 56°.
  // `here` son las caídas anotadas en ese hoyo de La Huerta.
  const golpes = (n) => `${Number.isInteger(n) ? n : fmt1(n)} golpe${n === 1 ? '' : 's'}`;
  const elPalo = (name) => `el ${name.replace(/^\S+ /, '')}`; // «Lob 60°» → «el 60°»
  function sandInfo(hole) {
    const s = (data && data.sand) || { events: [], byClub: [] };
    const club = s.best || 'Sand 56°';
    const why = s.byClub.length > 1
      ? ` Tu dato: ${s.byClub.map((c) => `con ${elPalo(c.club)} sales en ${golpes(c.avg)}`).join('; ')}.`
      : '';
    return { club, why, here: s.events.filter((e) => e.hole === hole) };
  }
  // Renglón de arena en el detalle del hoyo (Mi plan, La Huerta)
  function sandHoleNote(n) {
    const s = sandInfo(n);
    if (!s.here.length) return '';
    const txt = s.here.map((e) => `el ${shortDate(e.date)} (${golpes(e.strokes)} para salir con ${elPalo(e.club)})`).join(' y ');
    return `<p class="text-[12px] text-amber-300 mt-2 leading-snug">🏖️ Arena: aquí caíste ${txt}. Si caes otra vez: ${s.club}, cara abierta, y primero salir.</p>`;
  }
  // Salida de los par 3 (tee3 en caddy_sync.py): en las últimas tres tarjetas, cuántas se
  // quedaron abajo (avanzaron menos de la mitad del hoyo) y en qué hoyos. Paulo dictó el
  // 25-dic que no la está levantando.
  const enLista = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : `${xs[0] ?? ''}`);
  const teeLow = (n) => (((data && data.tee3) || {}).byHole || []).find((h) => h.n === n && h.low.length) || null;
  const LIFT = 'Tee bajito, bola apenas adelante del centro y roza el pasto después de la bola: el palo la levanta, tú no.';
  function teeLowNote(n) {
    const h = teeLow(n);
    return h ? `<p class="text-[12px] text-rose-300 mt-2 leading-snug">🔧 Salida: ${h.low.length} de tus últimas ${h.times} se ${h.low.length === 1 ? 'quedó' : 'quedaron'} abajo (${enLista(h.low)} m). ${LIFT}</p>` : '';
  }
  // Lo mejor que has hecho en un hoyo, dictado por Paulo (highlights en caddy_sync.py)
  const bestHere = (n) => ((data && data.highlights) || []).filter((x) => x.hole === n).slice(-1)[0] || null;
  const bestSteps = (b) => b.steps.map((s) => `${s.club}${s.m ? ` de ${mYd(s.m)}` : ''}`);
  const bestScore = (b) => ({ '-1': 'birdie', 0: 'par', 1: 'bogey' }[b.strokes - b.par] || `${b.strokes} golpes`);
  function bestNote(n) {
    const b = bestHere(n);
    return b ? `<p class="text-[12px] text-emerald-300 mt-2 leading-snug">⭐ El ${shortDate(b.date)} hiciste ${bestScore(b)} aquí desde ${b.tee}: ${enLista(bestSteps(b))}.</p>` : '';
  }
  // Palos de arena que no están en la tabla de distancias (el 60°: la guía no lo trae)
  const sandExtras = () => (((data && data.sand) || {}).byClub || []).filter((c) => !bag.some((b) => b.name === c.club)).map((c) => `
      <div class="flex items-center gap-2">
        <span class="w-20 text-xs font-bold text-white shrink-0">${c.club}</span>
        <div class="flex-1 h-6 bg-[#0a2019] rounded-lg flex items-center pl-2 text-[11px] font-bold cd-muted">para la arena · sales en ${golpes(c.avg)}</div>
      </div>`).join('');
  // Párrafo de «Tu bolsa» con lo anotado de arena
  function sandBagLine() {
    const s = (data && data.sand) || null;
    if (!s || !s.events.length) return '';
    const ev = s.events.map((e) => `hoyo ${e.hole}, ${shortDate(e.date)}, con ${elPalo(e.club)}: ${golpes(e.strokes)} para salir`).join(' · ');
    const fuera = s.byClub.filter((c) => !bag.some((b) => b.name === c.club)).map((c) => elPalo(c.club));
    return ` Arena, lo que me dictaste: ${ev}. Por eso en la arena el Caddy te da ${elPalo(s.best)}${s.best.startsWith('Lob') ? ' (lob wedge: el wedge más abierto de la bolsa, levanta la bola rápido)' : ''}.${fuera.length ? ` ${cap1(fuera.join(' y '))} es solo para salir de la arena: no entra a la tabla de distancias ni al plan de los demás golpes.` : ''}`;
  }

  // Frase de puntería para la salida de un par 4 o 5 (empieza en minúscula)
  function aimText() {
    const m = teeMiss();
    return m.side
      ? `apunta al lado ${m.aim} del fairway: ${pct(m.pct)} de tus salidas se van a la ${m.side}`
      : 'apunta al centro del fairway: tus salidas fallan parejo a los dos lados';
  }

  // ---------- animación de números ----------
  function countUp(el, to, decimals, ms) {
    if (!el) return;
    const f = decimals ? fmt1 : fmt0;
    if (REDUCED) { el.textContent = f(to); return; }
    const from = Number(el.dataset.v || 0);
    const t0 = performance.now();
    const dur = ms || 1200;
    function step(t) {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      el.textContent = f(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step); else el.dataset.v = to;
    }
    requestAnimationFrame(step);
  }

  // ---------- escenas SVG animadas ----------
  function ball(path, color, dur, delay) {
    if (REDUCED) {
      const nums = path.match(/-?\d+(\.\d+)?/g) || [0, 0];
      return `<circle cx="${nums[nums.length - 2]}" cy="${nums[nums.length - 1]}" r="4" fill="${color}"/>`;
    }
    return `<circle r="4" fill="${color}" stroke="#fff" stroke-width="1">
      <animateMotion dur="${dur}s" begin="${delay}s" repeatCount="indefinite" path="${path}"
        keyPoints="0;1;1" keyTimes="0;0.55;1" calcMode="linear"/></circle>`;
  }

  const SCENES = {
    // Par 3: la salida se queda corta; con un palo más llega al green
    tee3: () => `
      <svg viewBox="0 0 300 120" class="cd-scene" role="img" aria-label="Con un palo más la bola llega al green">
        <rect x="0" y="0" width="300" height="120" fill="#0a2019"/>
        <ellipse cx="160" cy="70" rx="70" ry="34" fill="#14532d" opacity=".55"/>
        <ellipse cx="245" cy="62" rx="38" ry="24" fill="#22c55e" opacity=".85"/>
        <line x1="252" y1="62" x2="252" y2="34" stroke="#fef3c7" stroke-width="1.5"/>
        <path d="M252 34 L266 39 L252 44 Z" fill="#f59e0b"/>
        <circle cx="252" cy="62" r="3" fill="#052e22"/>
        <rect x="18" y="58" width="16" height="10" rx="2" fill="#1f4d3d"/>
        <path d="M26 62 Q110 -10 190 64" fill="none" stroke="#fb7185" stroke-width="1.5" class="cd-dash"/>
        <path d="M26 62 Q140 -30 246 62" fill="none" stroke="#34d399" stroke-width="1.5" class="cd-dash"/>
        ${ball('M26 62 Q110 -10 190 64', '#fb7185', 2.6, 0)}
        ${ball('M26 62 Q140 -30 246 62', '#34d399', 2.6, 1.3)}
        <text x="168" y="104" fill="#fb7185" font-size="10" font-weight="700">tu salida hoy</text>
        <text x="214" y="104" fill="#34d399" font-size="10" font-weight="700" dx="40">+1 palo</text>
      </svg>`,
    // Juego corto: rodar en vez de volar
    short: () => `
      <svg viewBox="0 0 300 120" class="cd-scene" role="img" aria-label="Golpe rodado hacia el hoyo">
        <rect x="0" y="0" width="300" height="120" fill="#0a2019"/>
        <rect x="0" y="86" width="300" height="34" fill="#14532d" opacity=".6"/>
        <rect x="110" y="86" width="190" height="34" fill="#22c55e" opacity=".8"/>
        <circle cx="240" cy="92" r="5" fill="#052e22"/>
        <circle cx="240" cy="92" r="9" fill="none" stroke="#34d399" class="cd-pulse"/>
        <line x1="240" y1="92" x2="240" y2="58" stroke="#fef3c7" stroke-width="1.5"/>
        <path d="M240 58 L254 63 L240 68 Z" fill="#f59e0b"/>
        <path d="M40 90 Q120 -10 200 92" fill="none" stroke="#fb7185" stroke-width="1.5" class="cd-dash"/>
        <path d="M40 90 Q80 66 118 90 L238 92" fill="none" stroke="#34d399" stroke-width="1.5" class="cd-dash"/>
        ${ball('M40 90 Q120 -10 200 92', '#fb7185', 2.4, 0)}
        ${ball('M40 90 Q80 66 118 90 L238 92', '#34d399', 2.4, 1.2)}
        <text x="96" y="30" fill="#fb7185" font-size="10" font-weight="700">globo: rebota y se pasa</text>
        <text x="20" y="112" fill="#052e22" font-size="10" font-weight="800" dx="110">rodada: hierro 8</text>
      </svg>`,
    // Par 4: apunta al lado contrario de tu falla (ver teeMiss). El hoyo se juega de izquierda a
    // derecha de la pantalla, así que la izquierda del jugador queda arriba; si la falla es a
    // la izquierda el dibujo se voltea de arriba abajo, y sin lado claro la línea va al centro.
    par4: () => {
      const m = teeMiss();
      const up = m.side !== 'izquierda'; // true: se apunta arriba (izquierda del jugador)
      const y = (v) => (up ? v : 120 - v);
      const k = up ? 1 : -1;
      const bg = `
        <rect x="0" y="0" width="300" height="120" fill="#0a2019"/>
        <path d="M20 60 C90 20 200 20 280 60 C200 100 90 100 20 60 Z" fill="#14532d" opacity=".25"/>
        <rect x="20" y="40" width="250" height="40" rx="20" fill="#166534" opacity=".7"/>
        <ellipse cx="272" cy="60" rx="20" ry="16" fill="#22c55e"/>
        <circle cx="276" cy="60" r="2.5" fill="#052e22"/>`;
      if (!m.side) {
        return `
      <svg viewBox="0 0 300 120" class="cd-scene" role="img" aria-label="Apuntar al centro del fairway">${bg}
        <line x1="30" y1="60" x2="140" y2="60" stroke="#fef3c7" stroke-width="1.5" stroke-dasharray="3 4"/>
        <path d="M140 60 l-8 -4 l0 8 Z" fill="#fef3c7"/>
        <path d="M30 60 Q100 44 160 60" fill="none" stroke="#34d399" stroke-width="1.5" class="cd-dash"/>
        ${ball('M30 60 Q100 44 160 60', '#34d399', 2.4, 0)}
        <text x="96" y="30" fill="#fef3c7" font-size="10" font-weight="700">mira al centro del fairway</text>
      </svg>`;
      }
      const good = `M30 60 Q100 ${y(32)} 150 ${y(64)}`;
      const bad = `M30 60 Q100 60 150 ${y(96)}`;
      return `
      <svg viewBox="0 0 300 120" class="cd-scene" role="img" aria-label="Apuntar al lado ${m.aim} del fairway">${bg}
        <line x1="30" y1="60" x2="140" y2="${y(44)}" stroke="#fef3c7" stroke-width="1.5" stroke-dasharray="3 4"/>
        <path d="M140 ${y(44)} l-9 ${-1 * k} l5 ${7 * k} Z" fill="#fef3c7"/>
        <path d="${good}" fill="none" stroke="#34d399" stroke-width="1.5" class="cd-dash"/>
        <path d="${bad}" fill="none" stroke="#fb7185" stroke-width="1.5" class="cd-dash"/>
        ${ball(bad, '#fb7185', 2.4, 0)}
        ${ball(good, '#34d399', 2.4, 1.2)}
        <text x="96" y="${up ? 30 : 98}" fill="#fef3c7" font-size="10" font-weight="700">mira aquí (${m.aim === 'izquierdo' ? 'izquierda' : 'derecha'})</text>
        <text x="156" y="${up ? 104 : 20}" fill="#fb7185" font-size="10" font-weight="700">tu falla: ${m.side}</text>
      </svg>`;
    },
    // Control de daños: sacar de lado en vez de arriesgar
    damage: () => `
      <svg viewBox="0 0 300 120" class="cd-scene" role="img" aria-label="Sacar la bola a lo seguro">
        <rect x="0" y="0" width="300" height="120" fill="#0a2019"/>
        <rect x="0" y="62" width="300" height="34" fill="#166534" opacity=".7"/>
        <g fill="#14532d">${[60, 85, 110, 135].map((x) => `<path d="M${x} 58 l10 -26 l10 26 Z"/>`).join('')}</g>
        <ellipse cx="262" cy="78" rx="26" ry="14" fill="#22c55e"/>
        <circle cx="40" cy="30" r="4" fill="#fbbf24"/>
        <path d="M40 30 Q90 0 130 40" fill="none" stroke="#fb7185" stroke-width="1.5" class="cd-dash"/>
        <path d="M40 30 Q50 52 70 78" fill="none" stroke="#34d399" stroke-width="1.5" class="cd-dash"/>
        ${ball('M40 30 Q90 0 130 40', '#fb7185', 2.4, 0)}
        ${ball('M40 30 Q50 52 70 78', '#34d399', 2.4, 1.2)}
        <text x="138" y="30" fill="#fb7185" font-size="10" font-weight="700">héroe: árbol y 8 golpes</text>
        <text x="80" y="112" fill="#34d399" font-size="10" font-weight="700">de lado al fairway: sigues vivo</text>
      </svg>`,
  };

  // Hoyo dibujado según par y largo
  function holeSvg(h, teeLabel) {
    const long = h.par >= 4;
    const greenX = long ? 262 : 70 + Math.min(190, (h.len || 80) * 1.6);
    const teeDist = Math.min(greenX - 30, 30 + (h.tee || 60) * (long ? 1.0 : 1.6));
    const shortfall = (h.len || 0) - (h.tee || 0);
    return `
      <svg viewBox="0 0 300 110" class="cd-scene cd-pop" role="img" aria-label="Hoyo ${h.n}, par ${h.par}, ${fmt0(h.len)} metros">
        <rect width="300" height="110" fill="#0a2019"/>
        <rect x="24" y="${long ? 38 : 46}" width="${greenX - 24}" height="${long ? 34 : 18}" rx="${long ? 17 : 9}" fill="#166534" opacity="${long ? .75 : .35}"/>
        <ellipse cx="${greenX}" cy="55" rx="${long ? 22 : 20}" ry="16" fill="#22c55e"/>
        <circle cx="${greenX + 3}" cy="55" r="2.5" fill="#052e22"/>
        <line x1="${greenX + 3}" y1="55" x2="${greenX + 3}" y2="30" stroke="#fef3c7" stroke-width="1.5"/>
        <path d="M${greenX + 3} 30 l13 5 l-13 5 Z" fill="#f59e0b"/>
        <rect x="14" y="50" width="14" height="10" rx="2" fill="#1f4d3d"/>
        <path d="M21 55 Q${(21 + teeDist) / 2} 8 ${teeDist} 55" fill="none" stroke="${shortfall > 12 && !long ? '#fb7185' : '#fbbf24'}" stroke-width="1.5" class="cd-dash"/>
        ${ball(`M21 55 Q${(21 + teeDist) / 2} 8 ${teeDist} 55`, shortfall > 12 && !long ? '#fb7185' : '#fbbf24', 2.2, 0)}
        <text x="${Math.max(24, teeDist - 40)}" y="80" fill="#cbd5e1" font-size="10" font-weight="700">${teeLabel || 'tu salida'} ${fmt0(h.tee)} m / ${yd(h.tee)} yd</text>
        <text x="${Math.min(greenX - 40, 236)}" y="98" fill="#34d399" font-size="10" font-weight="700">${fmt0(h.len)} m / ${yd(h.len)} yd</text>
      </svg>`;
  }

  // ---------- bolsa y palo sugerido ----------
  let bag = [];
  // Factor de distancia del campo: tus palos están medidos en Puebla (~2,100 m); al nivel
  // del mar la bola vuela menos, así que el plan descuenta ese porcentaje.
  let distScale = 1;
  function loadBag() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(BAG_KEY) || '{}') || {}; } catch (e) { saved = {}; }
    // El 52° se llamaba «Sand 52°»: si lo habías ajustado, el ajuste se queda
    if (saved['Sand 52°'] != null && saved['Wedge 52°'] == null) saved['Wedge 52°'] = saved['Sand 52°'];
    bag = (data.clubs || []).map((c) => ({ ...c, est: c.m, m: Number(saved[c.name]) || c.m, edited: saved[c.name] != null && Number(saved[c.name]) !== c.m }));
  }
  function saveBag() {
    const out = {};
    bag.forEach((c) => { if (c.m !== c.est) out[c.name] = c.m; });
    try { localStorage.setItem(BAG_KEY, JSON.stringify(out)); } catch (e) { /* sin almacenamiento: queda en memoria */ }
  }
  // Reloj de wedges de la guía de Paulo (22-nov), en yardas con el 56°. La guía trae las 7
  // en 30 y en 15 yd según la fuerza: Paulo eligió 30, y por eso no va la fila de las 8 (30).
  // El 52° va en proporción a su golpe completo contra el del 56°.
  const WEDGE_CLOCK = [[10, 60], [9, 45], [7, 30]];
  // Holgura en metros: la bolsa guarda metros redondeados, y sin esto 140 yd (128.02 m) ya
  // no «alcanzaría» con el hierro 7 de 128 m que la misma tabla muestra como 140 yd.
  const REACH = 0.5;
  function clockShots() {
    const base = bag.find((c) => c.name === 'Sand 56°');
    if (!base) return [];
    return ['Sand 56°', 'Wedge 52°'].flatMap((name) => {
      const c = bag.find((x) => x.name === name);
      if (!c) return [];
      const k = c.m / base.est;
      return WEDGE_CLOCK.map(([hour, y]) => ({ name: `${name} a las ${hour}`, club: name, hour, yd: Math.round(y * k), m: (y / 1.0936) * k }));
    });
  }
  const shotLadder = () => [...bag, ...clockShots()].sort((a, b) => a.m - b.m);
  // El tiro de reloj más corto que alcanza. Si falta bastante menos que el más corto de
  // todos, es ese mismo reloj con menos fuerza.
  function clockPick(dist) {
    const byLen = clockShots().sort((a, b) => a.m - b.m);
    const s = byLen.find((c) => c.m + REACH >= dist) || byLen[byLen.length - 1];
    if (!s) return null;
    return s === byLen[0] && dist + 3 < s.m ? { ...s, name: `${s.name}, con menos fuerza` } : s;
  }
  // Para un chip que hay que volar
  function clockFor(dist) {
    const s = clockPick(dist / distScale);
    return s ? s.name : null;
  }
  // Un palo más: el más corto que llega y luego el siguiente más largo, porque tu
  // fallo es quedarte corto. Tope en el Híbrido 4: las maderas no son para tirar a green.
  function clubFor(dist) {
    dist /= distScale;
    const byLen = shotLadder();
    const i = byLen.findIndex((c) => c.m + REACH >= dist);
    if (i < 0) return byLen[byLen.length - 1];
    const cap = byLen.findIndex((c) => c.name === CAP_CLUB);
    const up = Math.min(i + 1, byLen.length - 1);
    return byLen[cap >= 0 && i <= cap ? Math.min(up, cap) : i];
  }
  // El palo justo: el más corto que alcanza (para cuando ya mediste lo que te falta)
  function clubExact(dist) {
    dist /= distScale;
    const byLen = shotLadder();
    return byLen.find((c) => c.m + REACH >= dist) || byLen[byLen.length - 1];
  }
  // Palo más largo para tirar a green y chip alrededor del green. El chipper salió de la
  // bolsa el 10-dic: el rodado de hasta 30 m es con el PW y golpe de putt.
  const CAP_CLUB = 'Híbrido 4';
  const CHIP_SHOT = 'PW rodado como putt';
  function steadyClub() {
    return bag.find((c) => c.name === 'Hierro 7') || bag[Math.floor(bag.length / 2)];
  }
  // Salida con el M4 a su distancia real (mediana de tus golpes). Si ajustaste el Driver en
  // «Tu bolsa» manda tu ajuste. La mediana no se escala por campo: ya viene casi toda de
  // nivel del mar. El Driver sigue fuera de clubFor: no es palo para tirar a green.
  function driverTee() {
    const c = bag.find((x) => x.name === 'Driver');
    if (!c) return null;
    const real = c.dictated && c.dictated.median;
    return { name: `${c.name}${c.model ? ` ${c.model}` : ''}`, m: Math.round(!c.edited && real ? real : c.m * distScale) };
  }
  // Par 4 y 5: salida con el M4 y de ahí al green, también en los hoyos para cuidar
  // (Paulo, 10-dic: «ya dale como salida al Driver»). Si el hoyo es más corto que tu
  // salida, no hace falta el Driver y queda el plan con hierros.
  function longHoleSteps(len, labels) {
    const d = driverTee();
    if (!d || len <= d.m) return stepsFrom(len, labels, false);
    const left = len - d.m;
    return [{ label: labels[0], club: d.name, shot: d.m, left }, ...stepsFrom(left, labels.slice(1), true)];
  }
  // Pasos del hoyo: palo, distancia del golpe y lo que queda al hoyo
  function holeSteps(h) {
    const len = h.len || 0;
    if (!bag.length || !len) return [];
    if (h.par === 3) {
      const c = clubFor(len);
      return [{ label: (groupHole(h.n) || {}).mode === 'ataca' ? 'Salida a la bandera' : 'Salida al centro del green', club: c.name, shot: len, left: 0 }];
    }
    // Par 4: salida con el M4 (Paulo, 22-nov y 10-dic); hierro 7 si todavía no alcanzas, y al
    // green con un palo más (o el PW rodado si quedan 30 m o menos).
    return longHoleSteps(len, ['Salida', 'Segundo', 'Tercero', 'Cuarto', 'Quinto', 'Sexto', 'Séptimo']);
  }
  // Golpes desde una distancia: hierro 7 mientras no alcances, luego un palo más al
  // green, o el PW rodado con golpe de putt si quedan 30 m o menos.
  function stepsFrom(dist, labels, chipFirst, exact) {
    const st = steadyClub();
    const steps = [];
    let left = dist;
    while (left > 0 && steps.length < 6) {
      const label = labels[steps.length] || `Golpe ${steps.length + 1}`;
      if (left <= 30 && (chipFirst || steps.length)) {
        steps.push({ label: 'Al green', club: CHIP_SHOT, alt: clockFor(left), shot: left, left: 0 });
        left = 0;
      } else if (left > st.m * distScale + REACH) {
        const m = Math.round(st.m * distScale);
        left -= m;
        steps.push({ label, club: st.name, shot: m, left });
      } else {
        steps.push({ label: 'Al green', club: (exact ? clubExact(left) : clubFor(left)).name, shot: left, left: 0 });
        left = 0;
      }
    }
    return steps;
  }

  // Agua antes del green (El Coral, 27-dic): `leave` (caddy-campos.json) = metros a la bandera
  // donde conviene dejar la bola, antes de la laguna, para cruzarla con un golpe completo.
  function stepsOverWater(dist, labels, leave) {
    const st = steadyClub();
    const full = Math.round(st.m * distScale);
    const steps = [];
    let left = dist;
    while (left - leave >= 30 && steps.length < 5) {
      const shot = Math.min(full, left - leave);
      left -= shot;
      steps.push({ label: labels[steps.length] || `Golpe ${steps.length + 1}`, club: shot === full ? st.name : clubExact(shot).name, shot, left });
    }
    steps.push({ label: 'Al green, por arriba del agua', club: clubFor(left).name, shot: left, left: 0 });
    return steps;
  }

  // ---------- tu juego en el grupo: HC del grupo en La Huerta ----------
  // /caddy-grupo.json lo llenas tú (caddy_sync.py no lo toca). H19 da el HC a 9 hoyos
  // (`holes: 9`): el Caddy lo lleva a 18 (× 2) y reparte los golpes con la dificultad de la
  // tarjeta de 18 de La Huerta (plan[].index): con HC 32 te toca 1 en cada hoyo y un segundo
  // golpe en los de dificultad 1 a 14 (11-dic, pedido de Paulo: el handicap a 18 hoyos).
  let grupo = null;
  const PAR_REF = 76;
  const hc18 = () => (grupo && grupo.holes === 9 ? grupo.hc * 2 : grupo ? grupo.hc : null);
  let gpCache = null;
  const MODES = {
    ataca: { icon: '🔥', label: 'Ataca' },
    centro: { icon: '🎯', label: 'Al centro' },
    cuida: { icon: '🛡️', label: 'Cuida' },
  };
  // Cuánto vale cada logro en Puntajes (lo que tengas guardado en ⚙️ Puntos)
  function pointRules() {
    const base = { holeWin: 2, par: 1, birdie: 3, oyes: 2 };
    try {
      const saved = window.GolfosScore && window.GolfosScore.rules ? window.GolfosScore.rules() : null;
      return { ...base, ...(saved || {}) };
    } catch (e) { return base; }
  }
  // Modo de cada hoyo, con reglas que salen de tus números:
  //   Cuida  → par 4, o promedias 2.5 o más sobre par (tarjeta del grupo o Garmin, la peor),
  //            o el hoyo es más largo que tu golpe completo del 90%.
  //   Ataca  → par 3 corto para ti (hasta la mitad entre tu golpe típico y el de tus mejores
  //            3 de 4) donde ya hiciste par.
  //   Al centro → todo lo demás.
  function groupPlan() {
    if (!grupo || !(grupo.hc > 0) || !data || !data.plan || data.plan.some((h) => h.index == null)) return null;
    if (gpCache) return gpCache;
    const H = hc18();
    const fs = data.fullShots || {};
    const shortMax = fs.p50 && fs.p75 ? (fs.p50 + fs.p75) / 2 : 90;
    const pars = new Set(grupo.parsOn || []);
    gpCache = data.plan.map((h) => {
      const strokes = Math.floor(H / 18) + (h.index <= H % 18 ? 1 : 0);
      const gAvg = grupo.holeAvg && grupo.holeAvg[h.n] != null ? grupo.holeAvg[h.n] : null;
      const avgs = [h.avg, gAvg].filter((v) => v != null);
      const worst = avgs.length ? Math.max(...avgs) : null;
      const madePar = (h.best != null && h.best <= h.par) || pars.has(h.n);
      let mode = 'centro';
      let why;
      if (h.par >= 4) { mode = 'cuida'; why = `par ${h.par} de ${fmt0(h.len)} m, dificultad ${h.index} de 18`; }
      else if (worst != null && worst >= h.par + 2.5) { mode = 'cuida'; why = `aquí promedias ${fmt1(worst)} en un par ${h.par}`; }
      else if (fs.p90 && h.len > fs.p90) { mode = 'cuida'; why = `mide ${fmt0(h.len)} m, más que casi todos tus golpes completos`; }
      else if (h.par === 3 && h.len <= shortMax && madePar) { mode = 'ataca'; why = `mide ${fmt0(h.len)} m y aquí ya hiciste par`; }
      else why = h.len > shortMax ? `mide ${fmt0(h.len)} m, largo para tirarle a la bandera` : 'todavía no te sale el par aquí';
      return { n: h.n, par: h.par, len: h.len, index: h.index, strokes, net: h.par + strokes, cap: h.par + 2 + strokes, gAvg, worst, madePar, mode, why };
    });
    return gpCache;
  }
  const groupHole = (n) => { const gp = groupPlan(); return gp ? gp.find((g) => g.n === n) : null; };
  // Tu meta en un hoyo de La Huerta: par neto del grupo si lo hay; si no, el par personal de Garmin
  const metaOf = (h) => { const g = groupHole(h.n); return g ? g.net : h.personalPar; };
  const overName = (k) => (k === 1 ? 'el bogey' : k === 2 ? 'el doble bogey' : `${k} sobre par`);
  // Una línea para la pantalla En vivo
  const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  function groupLine(g) {
    if (g.mode === 'ataca') return `${cap1(g.why)}. Bandera con un palo más; el O'yes vale +${pointRules().oyes}.`;
    if (g.mode === 'cuida') return `${cap1(g.why)}. Bola en juego y al centro del green, sin números grandes. ${g.net} es par neto.`;
    return `Centro del green y dos putts. ${g.net} es par neto.`;
  }
  // El consejo completo del hoyo
  function groupTip(g) {
    const r = pointRules();
    const st = `Recibes ${g.strokes} golpe${g.strokes === 1 ? '' : 's'}, así que ${g.net} es tu par neto`;
    if (g.mode === 'ataca') return `Hoyo para atacar: ${g.why}. Tira a la bandera con un palo más. Si la salida queda en green peleas el O'yes (+${r.oyes}) y el par te da +${r.par}; si se queda en el collar, PW rodado para dejarla cerca. ${st} y ${g.par} sería birdie neto.`;
    if (g.mode === 'cuida') {
      const tee = g.par >= 4 ? 'Sal con tu M4 al centro del fairway. ' : 'Salida en juego, ';
      return `Hoyo para cuidar el número: ${g.why}. ${st} y ${g.net + 1} todavía es bogey neto. ${tee}${tee.endsWith(', ') ? 'al' : 'Al'} centro del green y nada de golpes de héroe; si quedas corto, PW rodado y dos putts. Tu tope es ${g.cap}: si ya vas en ${g.net} sin embocar, juega solo a terminar.`;
    }
    return `Al centro del green con un palo más y dos putts (${g.why}). ${st}: con eso cumples.`;
  }
  const andList = (t) => (t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t[t.length - 1]}` : t[0] || '');

  // Tarjeta «Tu juego en el grupo» de Mi plan
  function renderGroup() {
    const gp = groupPlan();
    if (!gp) return '';
    const r = pointRules();
    const n = gp.length;
    const sum = (k) => gp.reduce((a, g) => a + g[k], 0);
    const net9 = sum('net');
    const par9 = sum('par');
    const H = hc18();
    const base = Math.floor(H / 18);
    const extra = H % 18;
    const got9 = sum('strokes');
    // El mismo HC llevado a un campo par 76, en proporción al par (11-dic, pedido de Paulo)
    const par18 = (data.course && data.course.par18) || par9 * 2;
    const hcRef = Math.round((H * PAR_REF) / par18);
    const last = (grupo.last || []).filter((x) => x > 0);
    const gap = last.length ? Math.min(...last) - net9 : null;
    const netIs = (arr) => {
      const ks = [...new Set(arr.map((g) => g.strokes))];
      return ks.length === 1 ? `Ahí ${overName(ks[0])} ya es par neto.` : 'Tu par neto de cada uno está en la tabla.';
    };
    const text = {
      ataca: () => `Cortos para ti y ahí ya hiciste par. Bandera con un palo más: de aquí salen el O'yes (+${r.oyes}) y el par (+${r.par}).`,
      cuida: (arr) => {
        const p4 = arr.filter((g) => g.par >= 4);
        const tee = p4.length ? ` En ${andList(p4.map((g) => `el H${g.n}`))} sal con tu M4 al centro del fairway.` : '';
        return `Aquí se te van los números grandes. ${netIs(arr)}${tee} Bola en juego, al centro del green y, si quedas corto, PW rodado y dos putts. Nunca pases del tope.`;
      },
      centro: (arr) => `Un palo más al centro del green y dos putts. ${netIs(arr)}`,
    };
    const tile = (v, label, cls) => `<div class="bg-[#0a2019] rounded-xl py-2"><div class="text-lg font-extrabold ${cls} cd-big leading-tight">${v}</div><div class="text-[10px] cd-muted leading-tight">${label}</div></div>`;
    const row = (label, cell, total) => `<tr class="border-t border-emerald-900/60"><th scope="row" class="text-left font-semibold cd-muted py-1.5 pl-2 pr-1 whitespace-nowrap">${label}</th>${gp.map(cell).join('')}<td class="font-extrabold text-white pr-2 pl-1">${total}</td></tr>`;
    const [y, m, d] = String(grupo.updated || '').split('-');
    const asOf = d ? `${Number(d)}-${MONTHS[Number(m) - 1]}-${y}` : '';
    return `
      <div class="cd-card cd-reveal">
        <div class="cd-kicker">🏆 Tu juego en el grupo${grupo.app ? ` · ${grupo.app}` : ''}</div>
        <h2 class="text-lg font-extrabold text-white leading-tight mt-1">Dónde atacar y dónde cuidar con tu HC ${H}</h2>
        <div class="grid grid-cols-4 gap-2 mt-3 text-center">
          ${tile(H, `tu HC del grupo<br>a 18 hoyos<br><span class="text-[9px] text-slate-400">en par ${PAR_REF}: ${hcRef}</span>`, 'text-white')}
          ${grupo.rank ? tile(`${grupo.rank}<span class="text-[11px] cd-muted font-bold">/${grupo.players}</span>`, 'tu lugar<br>en el grupo', 'text-amber-300') : ''}
          ${grupo.avgGross ? tile(fmt1(grupo.avgGross), `promedio<br>neto ${fmt1(grupo.avgNet)}`, 'text-rose-300') : ''}
          ${tile(net9, 'meta: par<br>neto en 9', 'text-emerald-300')}
        </div>
        <div class="overflow-x-auto mt-3 rounded-xl bg-[#0a2019]">
          <table class="w-full text-[11px] text-center cd-big">
            <caption class="sr-only">Golpes, par neto, tope y plan de cada hoyo de La Huerta con tu HC del grupo</caption>
            <thead><tr><th scope="col" class="text-left font-semibold cd-muted py-1.5 pl-2">Hoyo</th>${gp.map((g) => `<th scope="col" class="font-extrabold text-white px-0.5">${g.n}</th>`).join('')}<th scope="col" class="font-semibold cd-muted pr-2 pl-1">Total</th></tr></thead>
            <tbody>
              ${row('Par', (g) => `<td class="text-slate-200">${g.par}</td>`, par9)}
              ${row('Recibes', (g) => `<td class="${g.strokes > base ? 'text-amber-300 font-bold' : 'text-slate-300'}">${g.strokes}</td>`, got9)}
              ${row('Par neto', (g) => `<td class="font-extrabold text-emerald-300">${g.net}</td>`, net9)}
              ${row('Tope', (g) => `<td class="text-rose-300">${g.cap}</td>`, '')}
              ${row('Plan', (g) => `<td class="cd-m-${g.mode} py-1" title="${MODES[g.mode].label}">${MODES[g.mode].icon}</td>`, '')}
            </tbody>
          </table>
        </div>
        <div class="space-y-2 mt-3">
          ${['ataca', 'cuida', 'centro'].map((k) => {
            const arr = gp.filter((g) => g.mode === k);
            return arr.length ? `<div class="cd-mode cd-mode-${k}"><b>${MODES[k].icon} ${MODES[k].label}: ${andList(arr.map((g) => `H${g.n}`))}.</b> ${text[k](arr)}</div>` : '';
          }).join('')}
        </div>
        ${gap != null ? `<p class="text-[12px] text-emerald-300 mt-3 leading-snug font-semibold">${gap > 0
          ? `Promedias ${fmt1(grupo.avgGross)} y tus últimas fueron ${andList(last.map(String))}: te falta${gap === 1 ? '' : 'n'} ${gap} golpe${gap === 1 ? '' : 's'} para tu meta de ${net9}.`
          : `Tus últimas fueron ${andList(last.map(String))}: ya estás en tu meta de ${net9}. Ahora el chiste es repetirla.`}</p>` : ''}
        <p class="text-[11px] cd-muted mt-2 leading-snug"><b class="text-slate-200">Cómo caen tus golpes</b>: tu HC va a 18 hoyos${grupo.holes === 9 ? ` (H19 te lo da en 9: ${grupo.hc} × 2 = ${H})` : ''}. Con HC ${H} recibes ${base} golpe${base === 1 ? '' : 's'} en cada hoyo${extra ? ` y uno más en los de dificultad 1 a ${extra} de la tarjeta de 18 de La Huerta (1 = el más difícil)` : ''}: en esta vuelta de ${n} son ${got9} y en los 18 del jueves, ${H}. <b class="text-slate-200">Par neto</b> = par + tus golpes; si lo haces en los ${n} tiras ${net9} (par ${par9} + ${got9}), y en los 18, ${par18} + ${H} = ${par18 + H}. <span class="text-[10px]">En un campo par ${PAR_REF} tu HC sería ${hcRef} (${H} × ${PAR_REF} ÷ ${par18}, redondeado: los mismos golpes sobre par, en proporción al par).</span> <b class="text-slate-200">Tope</b> = par neto + 2: arriba de eso el hoyo ya no cuenta para tu handicap, pero en el torneo te sigue costando.</p>
        <p class="text-[10px] cd-muted mt-2">Datos del grupo${asOf ? ` al ${asOf}` : ''}${grupo.app ? ` (${grupo.app})` : ''}. La dificultad de cada hoyo es la de la tarjeta de La Huerta en Garmin; confírmala con la tarjeta del club.</p>
      </div>`;
  }

  // ---------- Ventajas del jueves: HC de cada golfo con las tarjetas del grupo ----------
  // /caddy-golfos.json lo llenas tú (caddy_sync.py no lo toca): tramos [del hoyo, al hoyo, golpes]
  // de cada tarjeta; 10 a 18 es la 2ª vuelta de La Huerta. HC = golpes sobre par por hoyo × 18.
  // Con el rating y el slope de La Huerta la fórmula WHS da lo mismo si no se descartan rondas.
  // Ventajas = HC del jugador − HC del rival, primero en los hoyos más difíciles (dificultad 1);
  // de 19 en adelante cae un segundo golpe, otra vez desde el más difícil.
  let golfos = null;
  function golfosTable() {
    const c = data && data.course;
    const ok18 = (a) => Array.isArray(a) && a.length === 18;
    if (!golfos || !Array.isArray(golfos.cards) || !c || !ok18(c.pars) || !ok18(c.holeIndex)) return null;
    const acc = {};
    golfos.cards.forEach((card) => Object.entries(card.scores || {}).forEach(([who, parts]) => {
      const a = acc[who] || (acc[who] = { name: who, holes: 0, strokes: 0, par: 0, cards: 0 });
      a.cards += 1;
      (parts || []).forEach(([from, to, s]) => {
        if (!(from >= 1 && to <= 18 && to >= from && s > 0)) return;
        a.holes += to - from + 1;
        a.strokes += s;
        for (let i = from; i <= to; i++) a.par += c.pars[i - 1];
      });
    }));
    const players = Object.values(acc).filter((p) => p.holes > 0)
      .map((p) => ({ ...p, over: p.strokes - p.par, hc: Math.round(((p.strokes - p.par) / p.holes) * 18) }))
      .sort((a, b) => a.hc - b.hc || a.name.localeCompare(b.name, 'es'));
    const rivals = (golfos.rivals || []).map((n) => players.find((p) => p.name === n)).filter(Boolean);
    const dates = golfos.cards.map((k) => k.date).filter(Boolean).sort();
    return { players, rivals, dates, pars: c.pars, index: c.holeIndex };
  }
  // Golpes que recibe en cada uno de los 18 hoyos quien tiene `diff` de ventaja
  const golfoStrokes = (diff, index) => index.map((ix) => (diff > 0 ? Math.floor(diff / 18) + (ix <= diff % 18 ? 1 : 0) : 0));

  // Tarjeta «Ventajas del jueves» de Mi plan
  function renderGolfos() {
    const t = golfosTable();
    if (!t || !t.rivals.length) return '';
    const me = golfos.me || 'Paulo';
    const dm = (s) => { const [, m, d] = String(s).split('-'); return `${Number(d)}-${MONTHS[Number(m) - 1]}`; };
    const rivalSet = new Set(t.rivals.map((r) => r.name));
    // Los rivales con el mismo HC comparten tabla
    const groups = [];
    t.rivals.forEach((r) => { const g = groups.find((x) => x.hc === r.hc); if (g) g.names.push(r.name); else groups.push({ hc: r.hc, names: [r.name] }); });
    const who = (p) => (p.name === me ? `<span class="text-emerald-300">${p.name} (tú)</span>` : p.name);
    const vsCell = (p, r) => {
      if (p.name === r.name) return '<td class="cd-muted">—</td>';
      const d = p.hc - r.hc;
      if (d > 0) return `<td class="font-extrabold text-amber-300">${d}</td>`;
      if (d < 0) return `<td class="text-slate-300">da ${-d}</td>`;
      return '<td class="text-slate-300">0</td>';
    };
    const hcTable = `
        <div class="overflow-x-auto mt-3 rounded-xl bg-[#0a2019]">
          <table class="w-full text-[12px] text-center cd-big">
            <caption class="sr-only">HC de cada jugador del grupo y golpes de ventaja contra ${andList(t.rivals.map((r) => r.name))}</caption>
            <thead><tr class="cd-muted text-[11px]"><th scope="col" class="text-left font-semibold py-1.5 pl-2">Jugador</th><th scope="col" class="font-semibold">Hoyos</th><th scope="col" class="font-semibold">Sobre par</th><th scope="col" class="font-semibold">HC</th>${t.rivals.map((r) => `<th scope="col" class="font-semibold pr-2">vs ${r.name}</th>`).join('')}</tr></thead>
            <tbody>
              ${t.players.map((p) => `<tr class="border-t border-emerald-900/60"><th scope="row" class="text-left font-bold text-white py-1.5 pl-2 whitespace-nowrap">${who(p)}</th><td class="text-slate-300">${p.holes}</td><td class="text-rose-300">+${p.over}</td><td class="font-extrabold text-white">${p.hc}</td>${t.rivals.map((r) => vsCell(p, r)).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    const nineTable = (g, receivers, from) => {
      const cols = [...Array(9)].map((_, i) => from + i);
      const row = (label, cell, total, cls = 'cd-muted') => `<tr class="border-t border-emerald-900/60"><th scope="row" class="text-left font-semibold ${cls} py-1.5 pl-2 pr-1 whitespace-nowrap">${label}</th>${cols.map(cell).join('')}<td class="font-extrabold text-white pr-2 pl-1">${total}</td></tr>`;
      return `
        <div class="overflow-x-auto mt-2 rounded-xl bg-[#0a2019]">
          <table class="w-full text-[11px] text-center cd-big">
            <caption class="sr-only">Golpes de ventaja por hoyo contra ${andList(g.names)}, hoyos ${from} a ${from + 8}</caption>
            <thead><tr><th scope="col" class="text-left font-semibold cd-muted py-1.5 pl-2">${from === 1 ? '1ª vuelta' : '2ª vuelta'}</th>${cols.map((n) => `<th scope="col" class="font-extrabold text-white px-0.5">${n}</th>`).join('')}<th scope="col" class="font-semibold cd-muted pr-2 pl-1">Total</th></tr></thead>
            <tbody>
              ${row('Par', (n) => `<td class="text-slate-200">${t.pars[n - 1]}</td>`, cols.reduce((a, n) => a + t.pars[n - 1], 0))}
              ${row('Dificultad', (n) => `<td class="${t.index[n - 1] <= 3 ? 'text-rose-300 font-bold' : 'cd-muted'}">${t.index[n - 1]}</td>`, '')}
              ${receivers.map((p) => {
                const st = p.st.slice(from - 1, from + 8);
                const base = Math.floor(p.diff / 18);
                return row(who(p), (n, i) => `<td class="${st[i] > base ? 'text-amber-300 font-bold' : 'text-slate-300'}">${st[i]}</td>`, st.reduce((a, b) => a + b, 0), 'text-white');
              }).join('')}
            </tbody>
          </table>
        </div>`;
    };
    const blocks = groups.map((g) => {
      const receivers = t.players.filter((p) => !rivalSet.has(p.name) && p.hc > g.hc)
        .map((p) => ({ ...p, diff: p.hc - g.hc, st: golfoStrokes(p.hc - g.hc, t.index) }));
      if (!receivers.length) return '';
      const title = `Contra ${andList(g.names)}${g.names.length > 1 ? `, los ${g.names.length === 2 ? 'dos' : g.names.length} con HC ${g.hc}` : ` (HC ${g.hc})`}`;
      return `
        <p class="text-sm font-bold text-white mt-4">${title}</p>
        <p class="text-[11px] cd-muted leading-snug">Golpes que recibe cada quien en cada hoyo. En amarillo, los hoyos donde cae un golpe de más.</p>
        ${nineTable(g, receivers, 1)}
        ${nineTable(g, receivers, 10)}`;
    }).join('');
    // Ejemplo con tus golpes en el hoyo más difícil
    const mine = t.players.find((p) => p.name === me);
    const g0 = groups[0];
    let example = '';
    if (mine && !rivalSet.has(me) && mine.hc > g0.hc) {
      const hard = t.index.indexOf(1) + 1;
      const s = golfoStrokes(mine.hc - g0.hc, t.index)[hard - 1];
      const par = t.pars[hard - 1];
      const where = hard > 9 ? ` (el ${hard - 9} en la 2ª vuelta)` : '';
      if (s > 0) example = `<p class="text-[12px] text-emerald-300 mt-3 leading-snug font-semibold">Ejemplo: en el H${hard}${where}, el más difícil, recibes ${s} golpe${s === 1 ? '' : 's'}. Si ${g0.names[0]} hace ${par} y tú ${par + s}, empatan el hoyo; si haces ${par + s - 1}, lo ganas.</p>`;
    }
    const thin = t.players.filter((p) => p.holes < 18);
    const one = t.players.filter((p) => p.holes >= 18 && p.cards === 1);
    const dates = [...new Set(t.dates)].map(dm);
    return `
      <div class="cd-card cd-reveal">
        <div class="cd-kicker">🤝 Ventajas del jueves · La Huerta</div>
        <h2 class="text-lg font-extrabold text-white leading-tight mt-1">Cuántos golpes te dan ${andList(t.rivals.map((r) => r.name))}</h2>
        ${hcTable}
        ${blocks}
        ${example}
        <p class="text-[11px] cd-muted mt-3 leading-snug"><b class="text-slate-200">Cómo sale el HC</b> (handicap): los golpes sobre par de cada quien, por hoyo jugado, llevados a 18 hoyos. Con el rating y el slope de La Huerta, la fórmula del WHS (World Handicap System, el sistema mundial de handicap) da lo mismo si no se descartan rondas. <b class="text-slate-200">Ventajas</b> = tu HC menos el del rival: un golpe por hoyo empezando por el de dificultad 1, y de 19 en adelante un segundo golpe, otra vez desde el más difícil.</p>
        <p class="text-[10px] cd-muted mt-2">Tarjetas del grupo del ${andList(dates)}.${thin.length ? ` ${andList(thin.map((p) => `${p.name} (${p.holes} hoyos)`))} no ${thin.length === 1 ? 'completó' : 'completaron'} una ronda: su HC se mueve mucho con la siguiente tarjeta.` : ''}${one.length ? ` ${andList(one.map((p) => p.name))} sale${one.length === 1 ? '' : 'n'} de una sola tarjeta.` : ''} El WHS pide 54 hoyos para un handicap oficial; con cada jueves el número se asienta. La dificultad de cada hoyo es la de la tarjeta de La Huerta en Garmin.</p>
      </div>`;
  }

  // Recuadro del modo en el detalle de cada hoyo de Mi plan
  function renderGroupHole(g) {
    if (!g) return '';
    const m = MODES[g.mode];
    return `
      <div class="cd-mode cd-mode-${g.mode} mt-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <b class="text-sm">${m.icon} ${m.label}</b>
          <span class="text-[11px] font-bold cd-big">recibes ${g.strokes} · par neto ${g.net} · tope ${g.cap}</span>
        </div>
        <p class="mt-1">${groupTip(g)}</p>
      </div>`;
  }

  // ---------- consejos ----------
  function holeTip(h) {
    if (h.par === 4) {
      const s = holeSteps(h);
      const first = s[0] && /^(Driver|Híbrido)/.test(s[0].club) ? `Salida con ${/^Driver/.test(s[0].club) ? 'tu' : 'el'} ${s[0].club} a ${mYd(s[0].shot)}` : 'Salida recta';
      const last = s.length ? s[s.length - 1].club : 'un palo más';
      return `${first} y al green con ${last}. ${cap1(aimText())}. Si haces ${metaOf(h)}, ganaste el hoyo contra tu handicap.`;
    }
    const short = (h.len || 0) - (h.tee || 0);
    // En los hoyos para atacar del grupo se tira a la bandera; en los demás, al centro
    const attack = (groupHole(h.n) || {}).mode === 'ataca';
    const lowHere = teeLow(h.n);
    if (short >= 12 && lowHere && lowHere.low.length * 2 >= lowHere.times) {
      return `Tu salida promedia ${mYd(h.tee)} en un hoyo de ${mYd(h.len)}, y buena parte es porque se te queda abajo. Primero contacto limpio: el palo del plan ya trae uno de más.`;
    }
    if (short >= 12) {
      return `Te quedas corto: tu salida promedia ${mYd(h.tee)} y el hoyo mide ${mYd(h.len)}. Toma un palo más y ${attack ? 'apunta a la bandera: con ese palo ya llegas' : 'apunta al centro del green, no a la bandera'}.`;
    }
    if ((h.inside || 0) >= 3.5) {
      return `Llegas cerca, pero gastas ${fmt1(h.inside)} golpes desde 30 m. Rueda la bola con el PW, con golpe de putt, y busca dejar un putt corto.`;
    }
    return attack
      ? `Es de tus hoyos buenos y aquí se pelea el par. Un palo más a la bandera y dos putts. Tu meta aquí es ${metaOf(h)}.`
      : `Es de tus hoyos buenos. Repite la rutina: centro del green y dos putts. Tu meta aquí es ${metaOf(h)}.`;
  }

  // ---------- rondas por vuelta ----------
  // La Huerta es de 9 hoyos: una tarjeta larga se separa en sus vueltas completas de 9 y, si
  // sobran hoyos, lo que quedó de la última. Las demás rondas se quedan como están.
  const laps = () => data.rounds.flatMap((r) => {
    const nines = r.nines || [];
    if (!nines.length || r.course || r.excluded) return [r];
    const lap = (holes, strokes, par) => ({ ...r, nines: undefined, holes, strokes, par, overPerHole: Math.round(((strokes - par) / holes) * 100) / 100 });
    const rest = r.holes - 9 * nines.length;
    const out = nines.map((v) => lap(9, v, data.par9));
    if (rest > 0) out.push(lap(rest, r.strokes - nines.reduce((a, v) => a + v, 0), r.par - data.par9 * nines.length));
    return out;
  });
  // Tu mejor vuelta de 9 en La Huerta; si la igualaste, vienen todas
  const bestLaps = (all = laps()) => {
    const nine = all.filter((r) => r.holes === 9 && !r.excluded && !r.course);
    const min = Math.min(...nine.map((r) => r.strokes));
    return nine.filter((r) => r.strokes === min);
  };

  // ---------- tus últimas salidas ----------
  // Última práctica que dictó Paulo con ese palo (practice en caddy_sync.py)
  const lastPractice = (club) => (data.practice || []).filter((p) => p.club === club).slice(-1)[0] || null;
  const practiceText = (p) => `los primeros ${p.warm} salieron muy mal y de los siguientes ${p.next}, ${p.good} fueron derechos, de ${p.yd[0]} a ${p.yd[1]} yd (${Math.round(p.yd[0] * YD2M)} a ${Math.round(p.yd[1] * YD2M)} m)`;
  // Driver (27-dic): salidas que midió el reloj en las últimas tarjetas y la práctica dictada
  function renderDrives() {
    const dr = data.drives || [];
    const p = lastPractice('Driver');
    if (!dr.length && !p) return '';
    const good = dr.filter((x) => !x.bad);
    const bad = dr.filter((x) => x.bad).map((x) => x.m);
    const top = Math.max(...dr.map((x) => x.m), 1);
    const days = [...new Set(dr.map((x) => x.date))].map(shortDate);
    const c = (data.clubs || []).find((x) => x.name === 'Driver');
    const med = c && c.dictated && c.dictated.median;
    return `
        <p class="text-sm font-bold text-white mt-4">🏌️ Tu Driver M4</p>
        ${dr.length ? `
        <p class="text-[12px] text-slate-200 mt-1 leading-snug">De ${dr.length} salidas que midió el reloj (${enLista(days)}), <b class="${bad.length ? 'text-rose-300' : 'text-emerald-300'}">${good.length} ${good.length === 1 ? 'salió' : 'salieron'} bien</b>${bad.length ? `. Las cortas quedaron entre ${Math.min(...bad)} y ${Math.max(...bad)} m` : ''}.${med ? ` Tu mediana cuando la pegas bien: ${mYd(med)}.` : ''}</p>
        <div class="flex items-end gap-1.5 h-28 mt-3" role="img" aria-label="Salidas con Driver: ${dr.map((x) => `${shortDate(x.date)}, hoyo ${x.hole}, ${x.m} metros`).join('; ')}">
          ${dr.map((x) => `
            <div class="flex-1 flex flex-col items-center justify-end h-full">
              <span class="text-[10px] font-bold ${x.bad ? 'text-rose-300' : 'text-emerald-300'} cd-big">${x.m} m</span>
              <div class="w-full rounded-t-md mt-0.5 ${x.bad ? 'bg-rose-400' : 'bg-emerald-500'}" style="height:${(x.m / top) * 58}%"></div>
              <span class="text-[11px] font-bold text-white mt-1">${x.hole}</span>
              <span class="text-[9px] cd-muted">${shortDate(x.date)}</span>
            </div>`).join('')}
        </div>
        <p class="text-[10px] cd-muted mt-1">Verde = bien pegada, rojo = corta. Debajo, el hoyo y el día.</p>` : ''}
        ${p ? `
        <p class="text-[12px] text-slate-200 mt-2 leading-snug"><b class="text-white">Práctica del ${shortDate(p.date)}, ${p.shots} tiros:</b> ${practiceText(p)}. El tiro lo tienes: te costó ${p.warm} encontrarlo, y en una vuelta de La Huerta el Driver solo sale 2 veces.</p>
        <a href="#calentamiento" class="inline-block mt-2 text-[12px] font-bold text-emerald-300 underline">Gasta esos ${p.warm} antes de empezar: Calentamiento ›</a>` : ''}`;
  }
  function renderRecent() {
    const t = data.tee3;
    if (!t || !t.n) return '';
    const cards = data.rounds.filter((r) => !r.course && !r.excluded && t.dates.includes(r.date));
    const lows = t.byHole.filter((h) => h.low.length);
    const top = Math.max(...t.byHole.map((h) => h.times), 1);
    const detail = (r) => {
      const nines = r.nines || [];
      const restH = r.holes - 9 * nines.length;
      const parts = nines.map((v) => `${v} en 9`);
      if (nines.length && restH) parts.push(`${r.strokes - nines.reduce((a, v) => a + v, 0)} en ${restH}`);
      return parts.join(' + ');
    };
    const b = ((data.highlights || []).filter((x) => t.dates.includes(x.date))).slice(-1)[0];
    return `
      <div class="cd-card cd-reveal" id="cdRecent">
        <div class="cd-kicker">Tus últimas salidas · La Huerta</div>
        <div class="space-y-1.5 mt-2">
          ${cards.map((r) => `
            <div class="flex items-center justify-between gap-2 bg-[#0a2019] rounded-xl px-3 py-2">
              <span class="text-xs font-bold text-white">${shortDate(r.date)} <span class="font-normal cd-muted">· ${r.holes} hoyos</span></span>
              <span class="text-right"><b class="text-white cd-big">${r.strokes}</b>${detail(r) ? `<span class="text-[11px] cd-muted"> golpes · ${detail(r)}</span>` : '<span class="text-[11px] cd-muted"> golpes</span>'}</span>
            </div>`).join('')}
        </div>

        <p class="text-sm font-bold text-white mt-4">🔧 A corregir: la salida de los par 3</p>
        <p class="text-[12px] text-slate-200 mt-1 leading-snug">${t.note ? `Tu nota del ${shortDate(t.note.date)}: «${t.note.text}». ` : ''}${t.low
          ? `De ${t.n} salidas que midió el reloj, <b class="text-rose-300">${t.low} se ${t.low === 1 ? 'quedó' : 'quedaron'} abajo</b> (menos de la mitad del hoyo), en ${lows.length === 1 ? 'el hoyo' : 'los hoyos'} ${enLista(lows.map((h) => h.n))}. Al green llegaron ${t.green}.`
          : `De ${t.n} salidas que midió el reloj, ninguna se quedó abajo. Al green llegaron ${t.green}.`}</p>
        <div class="flex items-end gap-1.5 h-28 mt-3" role="img" aria-label="Salidas abajo por hoyo: ${t.byHole.map((h) => `hoyo ${h.n}, ${h.low.length} de ${h.times}`).join('; ')}">
          ${t.byHole.map((h) => `
            <div class="flex-1 flex flex-col items-center justify-end h-full">
              <span class="text-[10px] font-bold ${h.low.length ? 'text-rose-300' : 'text-slate-300'} cd-big">${h.low.length} de ${h.times}</span>
              <div class="w-full rounded-t-md overflow-hidden flex flex-col justify-end bg-emerald-800/70 mt-0.5" style="height:${(h.times / top) * 58}%">
                <div class="w-full bg-rose-400" style="height:${h.times ? (h.low.length / h.times) * 100 : 0}%"></div>
              </div>
              <span class="text-[11px] font-bold text-white mt-1">${h.n}</span>
              <span class="text-[9px] cd-muted">${h.len} m</span>
            </div>`).join('')}
        </div>
        <p class="text-[10px] cd-muted mt-1">Rojo = se quedó abajo. Debajo, el hoyo y su largo.</p>
        ${t.low ? `<p class="text-[12px] text-slate-200 mt-2 leading-snug">Cuando sí la levantas, quedas a ${mYd(t.cleanLeft)} de la bandera en promedio. Falta contacto, no palo.</p>` : ''}
        <ol class="mt-2 space-y-1.5 text-[12px] text-slate-200 leading-snug">
          <li><b class="text-emerald-300">1.</b> Tee bajito y la bola apenas adelante del centro.</li>
          <li><b class="text-emerald-300">2.</b> No trates de levantarla: la inclinación de la cara del palo la sube.</li>
          <li><b class="text-emerald-300">3.</b> Pasa el peso al pie de adelante y roza el pasto después de la bola.</li>
        </ol>
        <a href="#trainer/ficha/pasito" class="inline-block mt-2 text-[12px] font-bold text-emerald-300 underline">Practícalo en Trainer: El pasito (traslado de peso) ›</a>
        ${renderDrives()}

        ${b ? `
        <p class="text-sm font-bold text-white mt-4">⭐ Lo mejor: ${bestScore(b)} en el hoyo ${b.hole}</p>
        <p class="text-[11px] cd-muted">${shortDate(b.date)}, desde ${b.tee}</p>
        <ol class="mt-2 space-y-2">
          ${b.steps.map((s, i) => `
            <li class="flex items-center gap-3">
              <span class="w-7 h-7 rounded-full bg-emerald-500/20 text-emerald-300 font-black text-xs flex items-center justify-center shrink-0">${i + 1}</span>
              <div class="min-w-0 flex-1"><div class="text-sm font-extrabold text-white">${s.club}</div><div class="text-[11px] cd-muted">${cap1(s.text)}</div></div>
              ${s.m ? `<div class="text-sm font-bold text-white cd-big shrink-0">${s.m} m · ${yd(s.m)} yd</div>` : ''}
            </li>`).join('')}
        </ol>` : ''}
      </div>`;
  }

  // ---------- render ----------
  function render(root) {
    const d = data;
    const sv = d.savings;
    const miss = teeMiss();
    const plays = [
      { key: 'short', icon: '🎯', title: 'Dentro de 30 m: rueda, no vueles', save: sv.short,
        why: `Desde 30 m (33 yd) usas ${fmt1(d.par3.insideAvg)} golpes en los par 3. Un buen jugador de tu nivel usa 3. PW rodado con golpe de putt y a embocar.` },
      { key: 'tee3', icon: '🏌️', title: 'Par 3: un palo más', save: sv.tee3,
        why: `Tus salidas promedian ${mYd(d.par3.teeDist)} en hoyos de ${mYd(d.par3.holeLen)}. Solo ${d.par3.teeOnGreen} de ${d.par3.nTee || d.par3.n} cayeron en green; ${d.par3.teeRough} se fueron al rough.` },
      { key: 'par4', icon: !miss.side ? '⬆️' : miss.aim === 'izquierdo' ? '↖️' : '↗️',
        title: `Par 4: salida en juego y wedge, apunta ${!miss.side ? 'al centro' : miss.aim === 'izquierdo' ? 'a la izquierda' : 'a la derecha'}`, save: sv.par4,
        why: `Promedias ${fmt1(d.par4.avgStrokes)} golpes en los par 4. En tus últimas 10 rondas, ${pct(d.fairway.percentFairwayHit)} de tus salidas cayeron en fairway, ${pct(d.fairway.percentFairwayLeft)} se fueron a la izquierda y ${pct(d.fairway.percentFairwayRight)} a la derecha.` },
      { key: 'damage', icon: '🛟', title: 'Control de daños: nada de golpes de héroe', save: sv.damage,
        why: `${d.blowups} de tus ${d.holesWithShots} hoyos terminaron en 4 o más sobre par. Desde problemas, saca de lado al fairway y olvida el árbol.` },
    ].filter((p) => p.save > 0);

    const sg = (d.strokesGained || []).filter((s) => s.you != null)
      .map((s) => ({ ...s, gap: s.you - s.group }))
      .sort((a, b) => a.gap - b.gap);
    const sgMax = Math.max(...sg.map((s) => Math.max(Math.abs(s.you), Math.abs(s.group))), 0.1);
    const noData = (d.strokesGained || []).filter((s) => s.you == null).map((s) => s.name);

    const updated = new Date(d.updated);
    // Cada vuelta por separado, y la mejor de 9 hoyos que sí fue tu juego, en La Huerta
    const byLap = laps();
    const best = bestLaps(byLap);
    const bestRound = best[0] || null;
    const updatedTxt = `${updated.getDate()}-${MONTHS[updated.getMonth()]}-${updated.getFullYear()}`;

    root.innerHTML = `
      <!-- 1. Tu número -->
      <div class="cd-card cd-reveal relative overflow-hidden">
        <div class="absolute -right-16 -top-16 w-56 h-56 rounded-full bg-emerald-500/10 blur-2xl" aria-hidden="true"></div>
        <div class="flex flex-col sm:flex-row items-center gap-3 sm:gap-4 text-center sm:text-left">
          <svg viewBox="0 0 120 120" class="w-32 h-32 shrink-0" role="img" aria-label="Handicap ${fmt1(d.handicap)} a 18 hoyos">
            <defs><linearGradient id="cdRingGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34d399"/><stop offset="1" stop-color="#f59e0b"/></linearGradient></defs>
            <circle cx="60" cy="60" r="50" fill="none" stroke-width="10" class="cd-ring-track"/>
            <circle id="cdRing" cx="60" cy="60" r="50" fill="none" stroke-width="10" class="cd-ring-bar"
              stroke-dasharray="314.16" stroke-dashoffset="314.16" transform="rotate(-90 60 60)"/>
            <text x="60" y="62" text-anchor="middle" fill="#fff" font-size="28" font-weight="800" class="cd-big"><tspan id="cdHcp">0</tspan></text>
            <text x="60" y="78" text-anchor="middle" fill="#94a3b8" font-size="9" font-weight="600">HANDICAP</text>
            <text x="60" y="89" text-anchor="middle" fill="#64748b" font-size="7.5" font-weight="600">A 18 HOYOS</text>
          </svg>
          <div class="min-w-0 w-full">
            <div class="cd-kicker">🎯 Caddy PTC</div>
            <h2 class="text-xl font-extrabold text-white leading-tight mt-1">Tu plan para bajar el handicap</h2>
            <p class="text-xs cd-muted mt-1">Handicap de Garmin a 18 hoyos, con ${d.numRounds} rondas en ${d.course.name}.</p>
            <p class="text-[10px] text-slate-400 mt-0.5">En La Huerta (18 hoyos): ${ch18Huerta()} golpes.</p>
            <div class="grid grid-cols-3 gap-2 mt-3 text-center">
              <div class="bg-[#0a2019] rounded-xl py-2"><div class="text-lg font-extrabold text-rose-300 cd-big" id="cdAvg9">0</div><div class="text-[10px] cd-muted leading-tight">tu promedio<br>en 9 hoyos</div></div>
              <div class="bg-[#0a2019] rounded-xl py-2"><div class="text-lg font-extrabold text-amber-300 cd-big" id="cdGoal">0</div><div class="text-[10px] cd-muted leading-tight">meta del<br>Caddy</div></div>
              <div class="bg-[#0a2019] rounded-xl py-2"><div class="text-lg font-extrabold text-emerald-300 cd-big" id="cdPP">0</div><div class="text-[10px] cd-muted leading-tight">tu par<br>personal</div></div>
            </div>
          </div>
        </div>
        <p class="text-[11px] cd-muted mt-3 leading-snug"><b class="text-slate-200">Par personal</b>: lo que alguien con tu handicap debería tirar en 9 hoyos de ${d.course.name} (par ${d.par9} más los golpes que te da tu handicap). Cada vez que lo igualas, tu handicap baja.</p>
      </div>

      ${renderRecent()}

      ${renderGroup()}

      ${renderGolfos()}

      <!-- 2. Simulador de jugadas -->
      <div class="cd-card cd-reveal">
        <div class="flex items-end justify-between gap-3">
          <div>
            <div class="cd-kicker">Las jugadas del Caddy</div>
            <p class="text-sm text-white font-semibold mt-1">Toca cada jugada y mira cuánto baja tu ronda de 9 hoyos</p>
          </div>
          <div class="text-right shrink-0">
            <div class="text-4xl font-black text-white cd-big leading-none" id="cdSim">${fmt0(d.avg9)}</div>
            <div class="text-[10px] cd-muted">golpes en 9 hoyos</div>
          </div>
        </div>
        <div class="relative h-3 rounded-full bg-[#0a2019] mt-3 overflow-hidden" aria-hidden="true">
          <div id="cdSimBar" class="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-rose-500 to-amber-400" style="width:100%;transition:width .8s cubic-bezier(.2,.8,.2,1)"></div>
          <div class="absolute inset-y-0 w-0.5 bg-emerald-300" style="left:${(d.personalPar9 / d.avg9) * 100}%"></div>
        </div>
        <div class="flex justify-between text-[10px] cd-muted mt-1"><span>0</span><span class="text-emerald-300">par personal ${d.personalPar9}</span><span>${fmt0(d.avg9)} hoy</span></div>
        <div class="grid sm:grid-cols-2 gap-3 mt-4">
          ${plays.map((p) => `
            <button type="button" class="cd-play text-left rounded-2xl border border-emerald-900/70 bg-[#0a2019] p-3" data-play="${p.key}" aria-pressed="false">
              <div class="flex items-start gap-2">
                <span class="cd-check mt-0.5 w-5 h-5 rounded-full border-2 border-emerald-400 flex items-center justify-center text-[11px] text-[#052e22] font-black shrink-0">✓</span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-bold text-white text-sm leading-tight">${p.icon} ${p.title}</span>
                    <span class="shrink-0 text-xs font-extrabold text-emerald-300 bg-emerald-500/15 rounded-full px-2 py-0.5">−${fmt1(p.save)}</span>
                  </div>
                  <p class="text-[11px] cd-muted mt-1 leading-snug">${p.why}</p>
                </div>
              </div>
              <div class="mt-2">${SCENES[p.key]()}</div>
            </button>`).join('')}
        </div>
        <p class="text-[10px] cd-muted mt-3">El −número es lo que el Caddy estima que ahorras por cada 9 hoyos con esa jugada, sacado de tus golpes en Garmin.</p>
      </div>

      <!-- 3. Dónde se te van los golpes -->
      <div class="cd-card cd-reveal">
        <div class="cd-kicker">¿Dónde se te van los golpes?</div>
        <p class="text-sm text-white font-semibold mt-1">Golpes que pierdes por ronda en cada tipo de tiro, contra golfistas de tu nivel</p>
        <div class="flex gap-3 text-[10px] cd-muted mt-2"><span class="flex items-center gap-1"><i class="w-3 h-2 rounded-full cd-bar-you inline-block"></i>tú</span><span class="flex items-center gap-1"><i class="w-3 h-2 rounded-full cd-bar-group inline-block"></i>tu nivel</span></div>
        <div class="space-y-3 mt-3">
          ${sg.map((s) => `
            <div>
              <div class="flex justify-between text-xs"><span class="font-bold text-white">${s.name}</span>
                <span class="${s.gap < 0 ? 'text-rose-300' : 'text-emerald-300'} font-semibold">${s.gap < 0 ? `pierdes ${fmt1(-s.gap)} más` : `tu fuerte: ${fmt1(s.gap)} mejor`}</span></div>
              <div class="flex items-center gap-2 mt-1"><div class="h-2.5 flex-1 bg-[#0a2019] rounded-full"><div class="cd-bar ${s.gap < 0 ? 'cd-bar-you' : 'cd-bar-good'}" data-w="${(Math.abs(s.you) / sgMax) * 100}"></div></div><span class="w-9 text-right text-[11px] font-bold text-slate-200 cd-big">${fmt1(Math.abs(s.you))}</span></div>
              <div class="flex items-center gap-2 mt-1"><div class="h-1.5 flex-1 bg-[#0a2019] rounded-full"><div class="cd-bar cd-bar-group" data-w="${(Math.abs(s.group) / sgMax) * 100}"></div></div><span class="w-9 text-right text-[10px] cd-muted cd-big">${fmt1(Math.abs(s.group))}</span></div>
            </div>`).join('')}
        </div>
        ${noData.length ? `<p class="text-[11px] text-amber-300/90 mt-3">Sin dato: ${noData.join(', ')}. Marca los putts en el reloj al terminar cada hoyo y el Caddy los medirá.</p>` : ''}
      </div>

      <!-- 4. Plan hoyo por hoyo -->
      <div class="cd-card cd-reveal">
        <div class="cd-kicker">Plan hoyo por hoyo · ${d.course.name}</div>
        <div class="flex gap-2 overflow-x-auto no-scrollbar py-2 mt-1" role="group" aria-label="Elige hoyo">
          ${d.plan.map((h) => `<button type="button" class="cd-hole-btn shrink-0" data-hole="${h.n}" aria-pressed="${h.n === selectedHole}">${h.n}</button>`).join('')}
        </div>
        <div id="cdHole"></div>
        <div class="mt-4">
          <p class="text-xs font-bold text-white">Tu promedio contra ${groupPlan() ? `tu par neto en el grupo (HC ${hc18()})` : 'tu par personal'}, por hoyo</p>
          <div class="flex items-end gap-1.5 h-36 mt-2" id="cdHoleBars">
            ${d.plan.map((h) => {
              const max = Math.max(...d.plan.map((x) => x.avg || 0), 1) + 0.5;
              const meta = metaOf(h);
              const g = groupHole(h.n);
              const over = (h.avg || 0) > meta;
              return `<button type="button" class="flex-1 flex flex-col items-center justify-end h-full relative" data-hole="${h.n}" aria-label="Hoyo ${h.n}: promedio ${fmt1(h.avg)}, ${g ? `par neto ${meta}, ${MODES[g.mode].label}` : `par personal ${meta}`}">
                <span class="text-[10px] font-bold ${over ? 'text-rose-300' : 'text-emerald-300'} cd-big">${h.avg != null ? fmt1(h.avg) : 's/d'}</span>
                <div class="w-full relative flex items-end" style="height:78%">
                  <div class="absolute left-0 right-0 z-10 border-t-2 border-dashed border-emerald-200" style="bottom:${(meta / max) * 100}%"></div>
                  <div class="cd-col w-full rounded-t-md ${over ? 'bg-gradient-to-t from-rose-600 to-rose-400' : 'bg-gradient-to-t from-emerald-600 to-emerald-400'}" data-h="${((h.avg || 0) / max) * 100}"></div>
                </div>
                <span class="text-[10px] cd-muted mt-1">${h.n}</span>
                ${g ? `<span class="text-[11px] leading-none" aria-hidden="true">${MODES[g.mode].icon}</span>` : ''}
              </button>`;
            }).join('')}
          </div>
          <p class="text-[10px] cd-muted mt-1">${groupPlan() ? 'Línea punteada verde = tu par neto en el grupo. Barra roja = ahí estás arriba de tu meta. 🔥 ataca · 🎯 al centro · 🛡️ cuida.' : 'Línea punteada verde = tu par personal en ese hoyo. Barra roja = ahí estás arriba de tu meta.'}</p>
        </div>
      </div>

      <!-- 4b. Tu bolsa -->
      <div class="cd-card cd-reveal">
        <div class="flex items-center justify-between gap-2">
          <div class="cd-kicker">Tu bolsa · cuánto mandas cada palo</div>
          <button type="button" id="cdBagReset" class="text-[11px] text-emerald-300 underline">Volver a la tabla</button>
        </div>
        <div id="cdBag" class="space-y-1.5 mt-3"></div>
        ${(data.clubs || []).filter((c) => c.dictated).map((c) => {
          const r = c.dictated;
          const donde = Object.entries(r.byCourse).map(([w, n]) => `${n} en ${w}`).join(', ');
          return r.n >= 3
            ? `<p class="text-[11px] text-emerald-300 mt-3 leading-snug"><b>${c.name}${c.model ? ` ${c.model}` : ''}, tus golpes reales:</b> ${r.n} ${c.name === 'Driver' ? 'salidas' : 'golpes'} (${donde}). La mediana es ${r.median} m / ${yd(r.median)} yd y la mejor ${r.best} m / ${yd(r.best)} yd. ${c.name === 'Driver' ? 'Tu plan de salida usa esa mediana; si ajustas el Driver con − y +, usa tu ajuste.' : 'Es lo que anotaste; el plan de este palo sigue con la distancia de la guía.'}</p>`
            : `<p class="text-[11px] text-emerald-300 mt-1 leading-snug"><b>${c.name}:</b> ${r.n} golpe${r.n === 1 ? '' : 's'} anotado${r.n === 1 ? '' : 's'} (${donde}), ${r.range || `${r.median} m`} según lo que anotaste. Con 3 o más ya sale su distancia.</p>`;
        }).join('')}
        <p class="text-[11px] cd-muted mt-3 leading-snug">${(data.clubs || []).some((c) => c.source === 'estimado')
          ? `Distancias de la guía que mandaste (columna de hombres). La guía no trae el AW ni el 52°: quedan repartidos parejo entre el PW y el 56°. Los híbridos 4 y 5 toman la fila del hierro que reemplazan hasta que marques 3 golpes con cada uno. El plan ya te da un palo más del que alcanza, porque tu fallo es quedarte corto. Si un palo no te cuadra, ajústalo con − y + (se guarda en tu teléfono) y el plan de cada hoyo se recalcula. Si marcas el palo en el reloj después de cada golpe, el Caddy usará tus distancias reales.`
          : 'Distancias reales: la mediana de tus golpes con cada palo marcado en el reloj.'} PW = pitching wedge y AW = approach wedge; el 52° también es de aproximación y el 56° es el de arena. Fuera del green y hasta 30 m, rueda la bola con el PW y golpe de putt: es el tiro que antes hacías con el chipper.${sandBagLine()}</p>
      </div>

      <!-- 5. Progreso -->
      <div class="cd-card cd-reveal">
        <div class="cd-kicker">Tu progreso</div>
        <p class="text-sm text-white font-semibold mt-1">Golpes sobre par por hoyo en cada vuelta (más bajo es mejor)</p>
        <div id="cdProgress" class="overflow-x-auto overflow-y-hidden mt-3">
        <div class="flex items-end gap-2 h-36" style="min-width:${byLap.length * 38}px">
          ${byLap.map((r) => {
            const max = Math.max(...byLap.map((x) => x.overPerHole || 0), 1);
            const off = r.excluded || r.course;
            const isBest = best.includes(r);
            return `<div class="flex-1 min-w-0 flex flex-col items-center justify-end h-full" title="${off ? (r.excluded || r.course) : ''}">
              <span class="text-[10px] font-bold ${r.excluded ? 'text-slate-500 line-through' : 'text-slate-100'} cd-big">+${fmt1(r.overPerHole)}</span>
              ${isBest ? '<span class="text-[11px] cd-pop" aria-label="Tu mejor ronda de 9 hoyos">🏆</span>' : ''}
              <div class="cd-col w-full rounded-t-md ${r.excluded ? 'bg-slate-600/60 border border-dashed border-slate-400' : isBest ? 'bg-gradient-to-t from-emerald-600 to-emerald-300' : r.course ? 'bg-gradient-to-t from-sky-700 to-sky-400' : 'bg-gradient-to-t from-amber-600 to-amber-300'}" data-h="${(r.overPerHole / max) * 78}"></div>
              <span class="text-[9px] cd-muted mt-1 text-center leading-tight">${shortDate(r.date)}<br>${r.excluded ? 'no fue tu juego' : isBest ? `<b class="text-emerald-300">${r.strokes} golpes</b>` : `${r.holes} h`}${r.followedPlan ? '<br><b class="text-emerald-300">★ plan</b>' : ''}</span>
            </div>`;
          }).join('')}
        </div>
        </div>
        ${bestRound ? `<p class="text-[11px] text-emerald-300 mt-2">🏆 Tu mejor ronda de 9 hoyos: ${bestRound.strokes} golpes el ${enLista([...new Set(best.map((r) => shortDate(r.date)))])} (par ${bestRound.par}).</p>` : ''}
        ${d.rounds.some((r) => r.excluded) ? `<p class="text-[11px] text-slate-400 mt-2">Barra gris punteada: ${d.rounds.filter((r) => r.excluded).map((r) => `${shortDate(r.date)} · ${r.excluded}`).join('; ')}. Garmin sí la contó en tu handicap; el Caddy la deja fuera de tus promedios y distancias.</p>` : ''}
        ${d.rounds.some((r) => r.followedPlan) ? `<p class="text-[11px] text-emerald-300/90 mt-1">★ plan: ${d.rounds.filter((r) => r.followedPlan).map((r) => `${shortDate(r.date)} · ${r.strokes} golpes, ${r.followedPlan}`).join('; ')}.</p>` : ''}
        ${d.rounds.some((r) => r.nines) ? `<p class="text-[11px] text-slate-300 mt-1">Tarjetas de más de 9 hoyos, separadas por vuelta. Vueltas completas de 9: ${d.rounds.filter((r) => r.nines).map((r) => `${shortDate(r.date)} · ${enLista(r.nines)}`).join('; ')}. Cuentan en tu promedio.</p>` : ''}
        ${d.rounds.some((r) => r.course) ? '<p class="text-[11px] text-sky-300/80 mt-1">Barra azul: ronda en otro campo.</p>' : ''}
        <p class="text-[11px] cd-muted mt-2">Para bajar tu handicap, esta barra tiene que llegar a +${fmt1((d.personalPar9 - d.par9) / 9)} por hoyo (tu par personal).</p>
      </div>

      <p class="text-[10px] cd-muted text-center pb-2">Datos de Garmin Golf · actualizado ${updatedTxt} · ${d.holesWithShots} hoyos con golpe por golpe. Con más rondas el Caddy afina sus números.</p>
    `;

    // Simulador
    root.querySelectorAll('.cd-play').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.play;
        if (active.has(k)) active.delete(k); else active.add(k);
        btn.setAttribute('aria-pressed', active.has(k));
        updateSim();
      });
    });
    // Hoyos
    root.querySelectorAll('[data-hole]').forEach((btn) => {
      btn.addEventListener('click', () => { selectedHole = Number(btn.dataset.hole); renderHole(); });
    });
    const reset = document.getElementById('cdBagReset');
    if (reset) reset.addEventListener('click', () => {
      try { localStorage.removeItem(BAG_KEY); } catch (e) { /* nada */ }
      loadBag(); renderBag(); renderHole();
    });
    renderBag();
    renderHole();
  }

  function updateSim() {
    const saved = [...active].reduce((acc, k) => acc + (data.savings[k] || 0), 0);
    const score = Math.max(data.personalPar9, data.avg9 - saved);
    countUp(document.getElementById('cdSim'), Math.round(score), 0, 700);
    const bar = document.getElementById('cdSimBar');
    if (bar) bar.style.width = `${(score / data.avg9) * 100}%`;
  }

  function renderHole() {
    const h = data.plan.find((x) => x.n === selectedHole) || data.plan[0];
    document.querySelectorAll('.cd-hole-btn').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.hole) === h.n));
    const box = document.getElementById('cdHole');
    if (!box) return;
    box.innerHTML = `
      <div class="grid sm:grid-cols-2 gap-3 items-center">
        <div>${holeSvg(h)}</div>
        <div>
          <div class="grid grid-cols-4 gap-1.5 text-center">
            ${[['Par', h.par, 'text-white'], [groupHole(h.n) ? 'Par neto' : 'Tu meta', metaOf(h), 'text-emerald-300'], ['Promedio', h.avg != null ? fmt1(h.avg) : 's/d', 'text-rose-300'], ['Mejor', h.best ?? 's/d', 'text-amber-300']]
              .map(([k, v, c]) => `<div class="bg-[#0a2019] rounded-xl py-1.5"><div class="text-lg font-extrabold ${c} cd-big">${v}</div><div class="text-[10px] cd-muted">${k}</div></div>`).join('')}
          </div>
          <div class="flex items-center justify-between bg-[#0a2019] rounded-xl px-3 py-2 mt-2">
            <span class="text-[11px] cd-muted">Largo del hoyo</span>
            <span class="font-extrabold text-white cd-big">${fmt0(h.len)} m <span class="text-emerald-300">· ${yd(h.len)} yd</span></span>
          </div>
          <p class="text-[11px] cd-muted mt-2">Dificultad ${h.index} de 18 (1 es el más difícil) · jugado ${h.times} veces</p>
          <p class="text-sm text-slate-100 mt-2 leading-snug">💬 ${holeTip(h)}</p>
          ${teeLowNote(h.n)}
          ${bestNote(h.n)}
          ${sandHoleNote(h.n)}
        </div>
      </div>
      ${renderGroupHole(groupHole(h.n))}
      ${renderSteps(h)}
      ${renderLeftBox()}`;
    bindLeftBox(h);
  }

  // ---------- en la cancha: ¿cuánto te falta? ----------
  const UNIT_KEY = 'caddy_ptc_unidad';
  let unit = 'yd';
  try { unit = localStorage.getItem(UNIT_KEY) === 'm' ? 'm' : 'yd'; } catch (e) { /* sin almacenamiento */ }
  function renderLeftBox() {
    const ub = (u) => `<button type="button" class="px-3 h-9 text-xs font-bold rounded-lg ${unit === u ? 'bg-emerald-500 text-[#052e22]' : 'bg-[#0a2019] text-slate-300 border border-emerald-900'}" data-unit="${u}" aria-pressed="${unit === u}">${u === 'm' ? 'metros' : 'yardas'}</button>`;
    return `
      <div class="mt-3 rounded-2xl border border-amber-500/40 bg-[#1a1a0d]/40 p-3">
        <label for="cdLeftIn" class="text-xs font-bold text-white">📍 ¿Cuánto te falta al green?</label>
        <p class="text-[10px] cd-muted mt-0.5">Lee la distancia en el reloj y el plan se ajusta desde ahí.</p>
        <div class="flex items-center gap-2 mt-2">
          <input id="cdLeftIn" type="number" inputmode="numeric" min="1" max="400" placeholder="ej. 106" class="w-24 h-9 rounded-lg bg-[#0a2019] border border-emerald-900 text-white font-extrabold text-center cd-big focus:outline-none focus:border-emerald-400" />
          ${ub('yd')}${ub('m')}
        </div>
        <div id="cdLeftPlan" class="mt-2" aria-live="polite"></div>
      </div>`;
  }
  function renderLeftPlan() {
    const out = document.getElementById('cdLeftPlan');
    const inp = document.getElementById('cdLeftIn');
    if (!out || !inp) return;
    const v = Number(inp.value);
    if (!v || v <= 0) { out.innerHTML = ''; return; }
    const m = unit === 'yd' ? v / 1.0936 : v;
    const steps = stepsFrom(m, ['Siguiente', 'Después', 'Luego'], true, true);
    out.innerHTML = `
      <ol class="space-y-2">
        ${steps.map((s, i) => `
          <li class="flex items-center gap-3 cd-pop" style="animation-delay:${i * 100}ms">
            <span class="w-7 h-7 rounded-full bg-amber-400/20 text-amber-300 font-black text-xs flex items-center justify-center shrink-0">${i + 1}</span>
            <div class="min-w-0 flex-1">
              <div class="text-[11px] cd-muted">${s.label}</div>
              <div class="text-sm font-extrabold text-white">🏌️ ${s.club}</div>
              ${s.alt ? `<div class="text-[10px] text-emerald-300">Si tienes que volarla: ${s.alt}</div>` : ''}
            </div>
            <div class="text-right shrink-0">
              <div class="text-sm font-bold text-white cd-big">${fmt0(s.shot)} m · ${yd(s.shot)} yd</div>
              <div class="text-[10px] ${s.left ? 'text-amber-300' : 'text-emerald-300'}">${s.left ? `quedan ${fmt0(s.left)} m · ${yd(s.left)} yd` : 'al green'}</div>
            </div>
          </li>`).join('')}
      </ol>
      <p class="text-[10px] cd-muted mt-2">Es el palo justo que alcanza esa distancia según la tabla. Si vienes pegando corto, súmale uno.</p>`;
  }
  function bindLeftBox() {
    const inp = document.getElementById('cdLeftIn');
    if (inp) inp.addEventListener('input', renderLeftPlan);
    document.querySelectorAll('[data-unit]').forEach((b) => b.addEventListener('click', () => {
      const next = b.dataset.unit;
      let prev = inp ? Number(inp.value) : 0;
      if (prev && next !== unit) prev = Math.round(next === 'm' ? prev / 1.0936 : prev * 1.0936);
      unit = next;
      try { localStorage.setItem(UNIT_KEY, unit); } catch (e) { /* sin almacenamiento */ }
      const box = b.closest('.rounded-2xl');
      box.outerHTML = renderLeftBox();
      bindLeftBox();
      const ni = document.getElementById('cdLeftIn');
      if (ni && prev) { ni.value = prev; renderLeftPlan(); }
    }));
  }

  function renderSteps(h) {
    const steps = h.steps || holeSteps(h);
    if (!steps.length) return '';
    return `
      <div class="mt-3 rounded-2xl border border-emerald-900/70 bg-[#0a2019] p-3">
        <p class="text-xs font-bold text-white">🧭 Tu plan en este hoyo</p>
        <div class="relative h-2 rounded-full bg-[#13352a] mt-3 mb-1" aria-hidden="true">
          ${steps.map((s, i) => {
            const done = steps.slice(0, i + 1).reduce((a, x) => a + x.shot, 0);
            return `<span class="absolute -top-1 w-4 h-4 rounded-full border-2 border-[#0a2019] ${s.left ? 'bg-amber-300' : 'bg-emerald-400'} cd-pop" style="left:calc(${(done / h.len) * 100}% - 8px);animation-delay:${i * 120}ms"></span>`;
          }).join('')}
          <span class="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 cd-bar" data-w="100" style="width:100%"></span>
        </div>
        <div class="flex justify-between text-[10px] cd-muted"><span>salida</span><span>green</span></div>
        <ol class="mt-2 space-y-2">
          ${steps.map((s, i) => `
            <li class="flex items-center gap-3 cd-pop" style="animation-delay:${i * 120}ms">
              <span class="w-7 h-7 rounded-full bg-emerald-500/20 text-emerald-300 font-black text-xs flex items-center justify-center shrink-0">${i + 1}</span>
              <div class="min-w-0 flex-1">
                <div class="text-[11px] cd-muted">${s.label}</div>
                <div class="text-sm font-extrabold text-white">🏌️ ${s.club}</div>
                ${s.alt ? `<div class="text-[10px] text-emerald-300">Si tienes que volarla: ${s.alt}</div>` : ''}
              </div>
              <div class="text-right shrink-0">
                <div class="text-sm font-bold text-white cd-big">${fmt0(s.shot)} m · ${yd(s.shot)} yd</div>
                <div class="text-[10px] ${s.left ? 'text-amber-300' : 'text-emerald-300'}">${s.left ? `quedan ${fmt0(s.left)} m · ${yd(s.left)} yd` : 'al green'}</div>
              </div>
            </li>`).join('')}
        </ol>
        <p class="text-[10px] cd-muted mt-2">${h.over ? 'Dejas la bola antes del agua y la cruzas con un golpe completo, con un palo más del que te alcanza.' : /^Driver/.test(steps[0].club) ? 'Salida con el M4 a tu distancia real y al green con un palo más del que te alcanza.' : steps.length > 1 ? 'Golpes rectos con el hierro 7 y al green con un palo más del que te alcanza.' : 'Ya es un palo más del que te alcanza, porque tu fallo es quedarte corto.'} Las distancias de cada palo están en «Tu bolsa».</p>
      </div>`;
  }

  // Tabla del reloj en «Tu bolsa»: se recalcula si ajustas el 52° o el 56° con − y +
  function clockTable() {
    const shots = clockShots();
    if (!shots.length) return '';
    const cell = (y, m) => `<td class="py-1 text-right font-extrabold text-white cd-big">${y} yd <span class="cd-muted font-semibold">· ${fmt0(m)} m</span></td>`;
    const at = (name, hour) => shots.find((s) => s.club === name && s.hour === hour);
    const full = (name) => bag.find((c) => c.name === name);
    const rows = WEDGE_CLOCK.map(([hour]) => {
      const a = at('Sand 56°', hour);
      const b = at('Wedge 52°', hour);
      return `<tr class="border-t border-emerald-900/60"><th scope="row" class="py-1 text-left font-bold text-amber-300">A las ${hour}</th>${cell(a.yd, a.m)}${b ? cell(b.yd, b.m) : '<td></td>'}</tr>`;
    }).join('');
    const f56 = full('Sand 56°');
    const f52 = full('Wedge 52°');
    return `
      <div class="rounded-xl bg-[#0a2019] p-3" style="margin-top:.75rem">
        <p class="text-xs font-bold text-white">🕙 Reloj de wedges</p>
        <p class="text-[10px] cd-muted mt-0.5 leading-snug">La hora es hasta dónde subes los brazos en el backswing (la subida del palo), como si fueran la manecilla.</p>
        <table class="w-full text-[11px] mt-2">
          <thead><tr class="cd-muted"><th scope="col" class="text-left font-semibold pb-1">Subida</th><th scope="col" class="text-right font-semibold pb-1">56°</th><th scope="col" class="text-right font-semibold pb-1">52°</th></tr></thead>
          <tbody>
            ${rows}
            <tr class="border-t border-emerald-900/60"><th scope="row" class="py-1 text-left font-bold text-emerald-300">Completo</th>${cell(yd(f56.m), f56.m)}${f52 ? cell(yd(f52.m), f52.m) : '<td></td>'}</tr>
          </tbody>
        </table>
        <p class="text-[10px] cd-muted mt-1 leading-snug">El 56° viene de tu guía. El 52° se calcula en proporción a su golpe completo. Para menos de 30 yd, sube a las 7 con menos fuerza.</p>
      </div>`;
  }

  let onBag = null;
  function renderBag(cb) {
    if (cb) onBag = cb; else if (cb === undefined && courseKey === 'huerta') onBag = null;
    const box = document.getElementById('cdBag');
    if (!box) return;
    const max = Math.max(...bag.map((c) => c.m), 1);
    box.innerHTML = bag.map((c, i) => `
      <div class="flex items-center gap-2">
        <span class="w-20 text-xs font-bold text-white shrink-0 leading-tight">${c.name}${c.model ? `<span class="block text-[10px] font-semibold cd-muted">${c.model}</span>` : ''}</span>
        <div class="flex-1 h-6 bg-[#0a2019] rounded-lg relative overflow-hidden">
          <div class="h-full rounded-lg bg-gradient-to-r from-emerald-700 to-emerald-400" style="width:${(c.m / max) * 100}%;transition:width .4s"></div>
          <span class="absolute inset-0 flex items-center pl-2 text-[11px] font-extrabold text-white cd-big">${c.m} m · ${yd(c.m)} yd${c.edited ? ' ✎' : ''}</span>
        </div>
        <button type="button" class="w-8 h-8 rounded-lg bg-[#0a2019] border border-emerald-900 text-white font-bold" data-bag="${i}" data-step="-1" aria-label="Restar 1 metro a ${c.name}">−</button>
        <button type="button" class="w-8 h-8 rounded-lg bg-[#0a2019] border border-emerald-900 text-white font-bold" data-bag="${i}" data-step="1" aria-label="Sumar 1 metro a ${c.name}">+</button>
      </div>`).join('') + sandExtras() + `
      <div class="flex items-center gap-2">
        <span class="w-20 text-xs font-bold text-white shrink-0 leading-tight">Putter<span class="block text-[10px] font-semibold cd-muted">Spider</span></span>
        <div class="flex-1 h-6 bg-[#0a2019] rounded-lg flex items-center pl-2 text-[11px] font-bold cd-muted">en el green</div>
      </div>${clockTable()}`;
    box.querySelectorAll('[data-bag]').forEach((b) => {
      b.addEventListener('click', () => {
        const c = bag[Number(b.dataset.bag)];
        c.m = Math.max(10, c.m + Number(b.dataset.step));
        c.edited = c.m !== c.est;
        saveBag();
        if (onBag) { onBag(); return; }
        renderBag();
        renderHole();
      });
    });
  }

  function animateIn(root) {
    // Con muchas rondas la gráfica se desliza de lado: abre en las más recientes
    const progress = document.getElementById('cdProgress');
    if (progress) progress.scrollLeft = progress.scrollWidth;
    const ring = document.getElementById('cdRing');
    if (ring) ring.style.strokeDashoffset = String(314.16 * (1 - Math.min(1, data.handicap / 54)));
    countUp(document.getElementById('cdHcp'), data.handicap, 1, 1600);
    countUp(document.getElementById('cdAvg9'), data.avg9, 0, 1200);
    const goal = Math.max(data.personalPar9, Math.round(data.avg9 - Object.values(data.savings).reduce((a, b) => a + b, 0)));
    countUp(document.getElementById('cdGoal'), goal, 0, 1400);
    countUp(document.getElementById('cdPP'), data.personalPar9, 0, 1200);
    const items = root.querySelectorAll('.cd-reveal');
    const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('cd-in');
        e.target.querySelectorAll('.cd-bar').forEach((b) => { b.style.width = `${b.dataset.w}%`; });
        e.target.querySelectorAll('.cd-col').forEach((b) => { b.style.height = `${b.dataset.h}%`; });
        io.unobserve(e.target);
      });
    }, { threshold: 0.15 }) : null;
    items.forEach((el, i) => {
      el.style.transitionDelay = `${Math.min(i, 3) * 90}ms`;
      if (io) io.observe(el); else el.classList.add('cd-in');
    });
    if (!io) root.querySelectorAll('.cd-bar, .cd-col').forEach((b) => { b.style.width = b.dataset.w ? `${b.dataset.w}%` : ''; b.style.height = b.dataset.h ? `${b.dataset.h}%` : ''; });
  }


  // ---------- otros campos: plan de 18 hoyos con la tarjeta oficial ----------
  const YD2M = 0.9144;
  // Handicap de cancha (WHS) con el handicap index de Garmin y el slope/rating de esa salida
  // Golpes que da el index de Garmin en los 18 de La Huerta (WHS con su slope y rating; 11-dic, pedido de Paulo)
  function ch18Huerta() {
    if (Number.isFinite(data.courseHandicap18)) return data.courseHandicap18;
    const c = data.course || {};
    return Math.round(data.handicap * c.slope / 113 + (c.rating18 - c.par18));
  }
  function courseHcp(tee) {
    return Math.round(data.handicap * tee.slope / 113 + (tee.rating - 72));
  }
  function strokesOn(index, ch) {
    return Math.floor(ch / 18) + (index <= ch % 18 ? 1 : 0);
  }
  const shortGame = () => (data.par3 && data.par3.insideAvg) || 3;
  function pickTee(c) {
    let name = null;
    try { name = localStorage.getItem(TEE_KEY + c.key); } catch (e) { /* nada */ }
    // Manda la que elegiste; si no, la del grupo (`groupTee`, El Coral: blancas, 7-dic) y si
    // el campo no la trae, la más corta de caballeros.
    return c.tees.find((t) => t.name === name) || c.tees.find((t) => t.name === c.groupTee) || c.tees[0];
  }
  // Marcas del hoyo (7-dic): 🛡️ cuida = los 3 más difíciles de la tarjeta; ⛳ par 3 largo =
  // más de lo que mandan 9 de cada 10 de tus golpes completos (p90 de Garmin). El largo se
  // compara como juega (al nivel del mar el hoyo juega más largo).
  const fullReach = () => (data.fullShots && data.fullShots.p90) || 0;
  function holeFlags(h) {
    const reach = fullReach();
    return { cuida: h.index <= 3, long: h.par === 3 && reach > 0 && h.len / distScale > reach };
  }
  const flagMarks = (f) => `${f.cuida ? '<span class="cd-flag cd-flag-top" aria-hidden="true">🛡️</span>' : ''}${f.long ? '<span class="cd-flag cd-flag-bot" aria-hidden="true">⛳</span>' : ''}`;
  const flagLabel = (f) => [f.cuida ? 'hoyo para cuidar' : '', f.long ? 'par 3 largo' : ''].filter(Boolean).join(', ');
  function coursePlan(c, tee) {
    const ch = courseHcp(tee);
    return c.pars.map((par, i) => {
      const h = { n: i + 1, par, index: c.index[i], personalPar: par + strokesOn(c.index[i], ch), len: Math.round(tee.yd[i] * YD2M) };
      h.land = (c.holes || {})[h.n] || null; // terreno del hoyo: agua, trampas y orillas
      h.steps = courseSteps(h);
      h.over = h.steps.some((x) => /agua/.test(x.label)); // el plan deja la bola antes del agua
      h.tee = h.steps.length ? h.steps[0].shot : h.len;
      // Golpes completos hasta tener el green a 30 m o menos + lo que de verdad gastas desde
      // ahí según Garmin (chip y putts), no los dos putts de manual.
      h.full = h.steps.filter((x) => !/^Chip/.test(x.club)).length;
      h.caddy = Math.round((h.full + shortGame()) * 10) / 10;
      h.flags = holeFlags(h);
      return h;
    });
  }
  // Menor número de golpes: par 3 al green si te alcanza un hierro; si no, golpes rectos con
  // el hierro 7. En par 4 y 5, salida con el M4, hierro 7 si falta y al green con un palo más.
  function courseSteps(h) {
    if (!bag.length) return [];
    const labels = ['Salida', 'Segundo', 'Tercero', 'Cuarto', 'Quinto', 'Sexto', 'Séptimo'];
    const cap = bag.find((c) => c.name === CAP_CLUB);
    // Con agua antes del green: la salida de siempre (M4 en par 4 y 5) y de ahí a `leave`
    const leave = h.land && h.land.leave;
    const d = driverTee();
    if (leave && h.par === 3 && h.len - leave >= 30) return stepsOverWater(h.len, labels, leave);
    if (leave && h.par > 3 && d && h.len - d.m - leave >= 30) {
      const left = h.len - d.m;
      return [{ label: labels[0], club: d.name, shot: d.m, left }, ...stepsOverWater(left, labels.slice(1), leave)];
    }
    if (h.par === 3 && (!cap || h.len <= cap.m * distScale)) return [{ label: 'Salida al centro del green', club: clubFor(h.len).name, shot: h.len, left: 0 }];
    if (h.par === 3) return stepsFrom(h.len, labels, false);
    return longHoleSteps(h.len, labels);
  }
  function courseTip(h, ch) {
    const extra = h.personalPar - h.par;
    const hard = h.index <= 3 ? `Es de los más difíciles (ventaja ${h.index}): aquí el handicap te da ${extra} golpes, así que ${h.personalPar} es un buen hoyo. ` : '';
    const steps = h.steps.length;
    const sg = `desde 30 m gastas ${fmt1(shortGame())} golpes (tu promedio en Garmin)`;
    if (h.par === 3 && steps === 1) return `${hard}Un solo golpe al centro del green, no a la bandera; ${sg}: ${fmt1(h.caddy)} golpes. Si fallas, que sea corto y al frente, donde el chip es fácil.`;
    if (h.par === 3 && h.over) return `${hard}Dos golpes al green: el primero corto, antes del agua, y el segundo la cruza; ${sg}: ${fmt1(h.caddy)}.`;
    if (h.par === 3) return `${hard}Par 3 largo para tu bolsa: no lo fuerces con madera. Deja la bola al frente del green y entra rodando; ${sg}: ${fmt1(h.caddy)}.`;
    return `${hard}${h.full} golpe${h.full === 1 ? '' : 's'} completo${h.full === 1 ? '' : 's'} hasta el green y ${sg}: ${fmt1(h.caddy)}. ${h.steps[0] && /^Driver/.test(h.steps[0].club) ? 'Sal con el M4' : 'Sal recto'} y ${aimText()}. Tu meta con handicap es ${h.personalPar}.`;
  }

  // Plan de juego del campo (7-dic, para El Coral): reglas para pegar menos sacadas de la
  // tarjeta (meta, hoyos difíciles, par 3 largos, par 5) y de tus números de Garmin (salida,
  // juego corto, arena, desastres). Lo propio de cada campo va en `notes` de caddy-campos.json.
  function renderGamePlan(c, tee, plan, ch) {
    const sumOf = (arr, k) => arr.reduce((a, h) => a + h[k], 0);
    const meta = sumOf(plan, 'personalPar');
    const hard = plan.filter((h) => h.flags.cuida).sort((a, b) => a.index - b.index);
    const reach = fullReach();
    const longP3 = plan.filter((h) => h.flags.long);
    const p5 = plan.filter((h) => h.par === 5);
    const p5full = p5.map((h) => h.full);
    const d = driverTee();
    const chip = (data.strokesGained || []).find((s) => s.key === 'CHIP' && s.you != null);
    const sand = sandInfo(null);
    const items = [
      ['🎯', 'Tu meta', `${meta} golpes, que son par ${sumOf(plan, 'par')} más los ${ch} que te da tu handicap desde las ${tee.es.toLowerCase()} (ida ${sumOf(plan.slice(0, 9), 'personalPar')}, vuelta ${sumOf(plan.slice(9), 'personalPar')}). Cuenta cada hoyo contra su meta, no contra el par.`],
    ];
    const warm = lastPractice('Driver');
    if (warm) items.push(['🔥', 'Antes del hoyo 1', `pega ${warm.shots} con el M4 en la práctica. El ${shortDate(warm.date)} ${practiceText(warm)}: que los malos se queden ahí y no en la primera salida. <a href="#calentamiento" class="font-bold text-emerald-300 underline">Calentamiento ›</a>`]);
    if (hard.length) items.push(['🛡️', 'Hoyos para cuidar', `${andList(hard.map((h) => `el ${h.n} (par ${h.par}, ${fmt0(h.len)} m, meta ${h.personalPar})`))} son los más difíciles de la tarjeta. Ahí un doble bogey ya le gana a tu meta: juega seguro (al fairway en los par 4 y 5, al frente del green en los par 3), nada de golpes de héroe.`]);
    if (d) items.push(['🏌️', 'Salidas', `M4 en los par 4 y 5 (tu mediana real: ${fmt0(d.m)} m) y ${aimText()}.`]);
    if (longP3.length) items.push(['⛳', 'Par 3 largos', `${andList(longP3.map((h) => `el ${h.n} (${fmt0(h.len)} m)`))} piden más de lo que mandan 9 de cada 10 de tus golpes completos (${fmt0(reach)} m). Sal con el palo del plan, que quede al frente del green, y entra rodando: la bandera no importa.${longP3.some((h) => h.over) ? ` En el ${andList(longP3.filter((h) => h.over).map((h) => String(h.n)))} no: hay agua en medio, déjala antes y crúzala con el segundo.` : ''}`]);
    const wet = plan.filter((h) => h.land && h.land.w);
    const over = wet.filter((h) => h.over).map((h) => String(h.n));
    if (over.length) items.push(['🌊', 'Agua', `en ${wet.length} hoyos: ${andList(wet.map((h) => String(h.n)))}. En ${over.length > 1 ? 'los hoyos' : 'el hoyo'} ${andList(over)} el plan deja la bola antes de la laguna y la cruza con un golpe completo. Abre cada hoyo abajo para ver dónde está.`]);
    if (p5.length) items.push(['🧭', 'Par 5', `los hoyos ${andList(p5.map((h) => String(h.n)))} piden ${Math.min(...p5full) === Math.max(...p5full) ? Math.min(...p5full) : `${Math.min(...p5full)} a ${Math.max(...p5full)}`} golpes completos hasta el green. El segundo no es para llegar: es para avanzar recto con el ${steadyClub().name.toLowerCase()}.`]);
    items.push(['🟢', 'Desde 30 m', `gastas ${fmt1(shortGame())} golpes en promedio${chip ? `, y el chip es lo que más te cuesta en Garmin (${fmt1(chip.you).replace('-', '−')} golpes ganados contra ${fmt1(chip.group).replace('-', '−')} de tu grupo)` : ''}. PW rodado como putt; levanta la bola solo si hay arena o agua en medio.`]);
    items.push(['🏖️', 'Arena', `${sand.club}, cara abierta, y primero salir.${sand.why}`]);
    if (data.blowups) items.push(['🛟', 'Cero desastres', `${data.blowups} de tus ${data.holesWithShots} hoyos en Garmin terminaron en 4 o más sobre par. Detrás de un árbol o en problema, saca de lado al fairway con un golpe corto.`]);
    (c.notes || []).forEach((n) => items.push(['📍', 'Este campo', n]));
    // Las salidas lado a lado (7-dic: el grupo sale de blancas y tu handicap da amarillas)
    const rows = c.tees.map((t) => {
      const pl = coursePlan(c, t);
      const nums = (k) => andList(pl.filter((h) => h.flags[k]).map((h) => String(h.n))) || 'ninguno';
      return { t, ch: courseHcp(t), meta: sumOf(pl, 'personalPar'), caddy: Math.round(sumOf(pl.slice(0, 9), 'caddy')) + Math.round(sumOf(pl.slice(9), 'caddy')), cuida: nums('cuida'), long: nums('long') };
    });
    const teeTable = rows.length > 1 ? `
        <div class="overflow-x-auto mt-2">
          <table class="w-full text-[12px] text-center">
            <thead><tr class="cd-muted text-[10px]"><th class="text-left font-semibold py-1">Salida</th><th class="font-semibold">te da</th><th class="font-semibold">meta</th><th class="font-semibold">plan</th><th class="font-semibold">⛳ par 3 largos</th></tr></thead>
            <tbody>${rows.map((r) => `<tr class="border-t border-emerald-900/60 ${r.t.name === tee.name ? 'text-white font-bold' : 'text-slate-300'}">
              <th scope="row" class="text-left py-1.5 font-semibold">${r.t.name === tee.name ? '▸ ' : ''}${r.t.es}${r.t.name === c.groupTee ? ' <span class="text-[10px] text-emerald-300">del grupo</span>' : ''}<div class="text-[10px] cd-muted font-normal">${fmt0(r.t.yd.reduce((a, b) => a + b, 0))} yd</div></th>
              <td>${r.ch}</td><td class="text-emerald-300 font-extrabold">${r.meta}</td><td class="text-amber-300 font-extrabold">${r.caddy}</td><td>${r.long}</td>
            </tr>`).join('')}</tbody>
          </table>
        </div>
        <p class="text-[10px] cd-muted mt-1">«te da» = golpes de tu handicap desde esa salida · «meta» = tu par personal · «plan» = ronda del Caddy. Toca la salida arriba para ver su plan hoyo por hoyo; 🛡️ cuida (${hard.map((h) => h.n).join(', ')}) es igual en todas.</p>` : '';
    return `
      <div class="cd-card cd-reveal cd-in">
        <div class="cd-kicker">🗺️ Plan de juego · ${c.name.split(' · ')[0]} · ${tee.es.toLowerCase()}</div>
        ${teeTable}
        <ul class="mt-3 space-y-2">
          ${items.map(([icon, t, txt]) => `<li class="flex gap-2 text-[13px] text-slate-100 leading-snug"><span aria-hidden="true">${icon}</span><span><b class="text-white">${t}:</b> ${txt}</span></li>`).join('')}
        </ul>
      </div>`;
  }

  function renderSwitch(box) {
    const all = [{ key: 'huerta', name: data.course.name, short: 'La Huerta' }]
      .concat(campos.map((c) => ({ key: c.key, name: c.name, short: c.name.split(' · ')[0].replace('Club ', '').replace(' Golf & Country Club', '') })));
    all.sort((a, b) => (a.key === 'huerta' ? -1 : b.key === 'huerta' ? 1 : 0));
    if (!all.some((c) => c.key === courseKey)) courseKey = 'huerta';
    box.innerHTML = `
      <div class="flex gap-2 overflow-x-auto no-scrollbar" role="group" aria-label="Elige campo">
        ${all.map((c) => `<button type="button" class="cd-hole-btn shrink-0 px-3 text-xs whitespace-nowrap" data-course="${c.key}" aria-pressed="${c.key === courseKey}" title="${c.name}">⛳ ${c.short}</button>`).join('')}
      </div>`;
    box.querySelectorAll('[data-course]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.course === courseKey) return;
      courseKey = b.dataset.course;
      try { localStorage.setItem(COURSE_KEY, courseKey); } catch (e) { /* nada */ }
      selectedHole = 1;
      paint();
    }));
  }

  // Tus rondas de Garmin en este campo (la tarjeta liga por su nombre en Garmin)
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function roundsOn(c) {
    if (!c.garmin) return [];
    return data.rounds.filter((r) => r.course && !r.excluded && Array.isArray(r.perHole) && norm(r.course).includes(norm(c.garmin)));
  }
  function renderMyRound(r, plan) {
    const max = Math.max(...plan.map((h, i) => Math.max(r.perHole[i] || 0, h.personalPar))) + 0.5;
    const pp = plan.reduce((a, h, i) => a + (r.perHole[i] ? h.personalPar : 0), 0);
    const hits = plan.filter((h, i) => r.perHole[i] && r.perHole[i] <= h.personalPar).length;
    const half = (a, b) => r.perHole.slice(a, b).reduce((s, v) => s + (v || 0), 0);
    return `
      <div class="cd-card cd-reveal cd-in">
        <div class="cd-kicker">Tu ronda real · ${shortDate(r.date)}</div>
        <p class="text-sm text-white font-semibold mt-1">${r.strokes} golpes en ${r.holes} hoyos (par ${r.par}) contra tu par personal de ${pp}</p>
        <div class="grid grid-cols-3 gap-2 mt-3 text-center">
          <div class="bg-[#0a2019] rounded-xl py-2"><div class="text-lg font-extrabold text-rose-300 cd-big">${r.strokes}</div><div class="text-[10px] cd-muted leading-tight">tus golpes<br>ese día</div></div>
          <div class="bg-[#0a2019] rounded-xl py-2"><div class="text-lg font-extrabold text-emerald-300 cd-big">${hits}</div><div class="text-[10px] cd-muted leading-tight">hoyos en tu par<br>personal o mejor</div></div>
          <div class="bg-[#0a2019] rounded-xl py-2"><div class="text-lg font-extrabold text-white cd-big">${half(0, 9)} · ${half(9, 18)}</div><div class="text-[10px] cd-muted leading-tight">ida · vuelta</div></div>
        </div>
        <p class="text-xs font-bold text-white mt-4">Tus golpes contra tu par personal, por hoyo</p>
        <div class="flex items-end gap-0.5 sm:gap-1 h-32 mt-2">
          ${plan.map((h, i) => {
            const v = r.perHole[i];
            const over = v > h.personalPar;
            return `<button type="button" class="flex-1 min-w-0 flex flex-col items-center justify-end h-full" data-chole="${h.n}" aria-label="Hoyo ${h.n}: ${v || 'sin dato'} golpes, par personal ${h.personalPar}">
              <span class="text-[9px] font-bold ${over ? 'text-rose-300' : 'text-emerald-300'} cd-big">${v || 's/d'}</span>
              <div class="w-full relative flex items-end" style="height:78%">
                <div class="absolute left-0 right-0 z-10 border-t-2 border-dashed border-emerald-200" style="bottom:${(h.personalPar / max) * 100}%"></div>
                <div class="w-full rounded-t-sm ${over ? 'bg-gradient-to-t from-rose-600 to-rose-400' : 'bg-gradient-to-t from-emerald-600 to-emerald-400'}" style="height:${((v || 0) / max) * 100}%"></div>
              </div>
              <span class="text-[9px] cd-muted mt-1">${h.n}</span>
            </button>`;
          }).join('')}
        </div>
        <p class="text-[10px] cd-muted mt-1">Golpes de Garmin${r.tee ? ` (salida ${({ Mens: 'de caballeros', Ladies: 'de damas' })[r.tee] || r.tee})` : ''}. Línea punteada = tu par personal desde la salida elegida arriba. Barra roja = ahí te pasaste de tu meta.</p>
      </div>`;
  }

  let current = null; // { c, tee, plan, ch, mine }
  function renderCourse(root, c) {
    distScale = c.distFactor || 1;
    const tee = pickTee(c);
    const ch = courseHcp(tee);
    const plan = coursePlan(c, tee);
    const mine = roundsOn(c);
    const last = mine[mine.length - 1] || null;
    current = { c, tee, plan, ch, last };
    const sum = (arr, k) => Math.round(arr.reduce((a, h) => a + h[k], 0));
    const front = plan.slice(0, 9);
    const back = plan.slice(9);
    root.innerHTML = `
      <div class="cd-card cd-reveal cd-in relative overflow-hidden">
        <div class="absolute -right-16 -top-16 w-56 h-56 rounded-full bg-sky-500/10 blur-2xl" aria-hidden="true"></div>
        <div class="cd-kicker">🎯 Caddy PTC · plan de campo</div>
        <h2 class="text-xl font-extrabold text-white leading-tight mt-1">${c.name}</h2>
        <p class="text-xs cd-muted mt-0.5">${c.city} · par 72 · ${last ? `${mine.length === 1 ? 'tu ronda' : `${mine.length} rondas tuyas; la última`} del ${shortDate(last.date)}: <b class="text-rose-300">${last.strokes} golpes</b>` : 'aún sin rondas tuyas en Garmin aquí'}</p>
        ${c.distNote ? `<p class="text-[11px] text-sky-300 mt-1">${c.distFactor && c.distFactor < 1 ? '🌊' : '⛰️'} ${c.distNote}</p>` : ''}
        <div class="flex gap-2 overflow-x-auto no-scrollbar mt-3" role="group" aria-label="Salida">
          ${c.tees.map((t) => `<button type="button" class="cd-hole-btn shrink-0 px-3 text-xs whitespace-nowrap" data-tee="${t.name}" aria-pressed="${t.name === tee.name}">${t.es} · ${fmt0(t.yd.reduce((a, b) => a + b, 0))} yd</button>`).join('')}
        </div>
        <div class="grid grid-cols-3 gap-2 mt-3 text-center">
          <div class="bg-[#0a2019] rounded-xl py-2"><div class="text-lg font-extrabold text-amber-300 cd-big">${sum(front, 'caddy') + sum(back, 'caddy')}</div><div class="text-[10px] cd-muted leading-tight">ronda del<br>Caddy (18)</div></div>
          <div class="bg-[#0a2019] rounded-xl py-2"><div class="text-lg font-extrabold text-emerald-300 cd-big">${sum(plan, 'personalPar')}</div><div class="text-[10px] cd-muted leading-tight">tu par<br>personal</div></div>
          <div class="bg-[#0a2019] rounded-xl py-2"><div class="text-lg font-extrabold text-white cd-big">${ch}</div><div class="text-[10px] cd-muted leading-tight">golpes que<br>te da el campo</div></div>
        </div>
        <div class="grid grid-cols-2 gap-2 mt-2 text-[11px] text-center">
          <div class="bg-[#0a2019] rounded-xl py-1.5"><span class="cd-muted">Ida (1-9):</span> <b class="text-amber-300">${sum(front, 'caddy')}</b> <span class="cd-muted">plan ·</span> <b class="text-emerald-300">${sum(front, 'personalPar')}</b> <span class="cd-muted">meta</span></div>
          <div class="bg-[#0a2019] rounded-xl py-1.5"><span class="cd-muted">Vuelta (10-18):</span> <b class="text-amber-300">${sum(back, 'caddy')}</b> <span class="cd-muted">plan ·</span> <b class="text-emerald-300">${sum(back, 'personalPar')}</b> <span class="cd-muted">meta</span></div>
        </div>
        <p class="text-[11px] cd-muted mt-3 leading-snug"><b class="text-slate-200">Ronda del Caddy</b>: los golpes completos del plan (siempre recto, sin golpes de héroe) más lo que hoy gastas desde 30 m según Garmin (${fmt1(shortGame())} por hoyo). Asume que cada palo llega a lo que dice «Tu bolsa»: si no, ajústala y el número se recalcula. <b class="text-slate-200">Par personal</b>: par 72 más los ${ch} golpes que tu handicap ${fmt1(data.handicap)} recibe desde las ${tee.es.toLowerCase()} (rating ${tee.rating}, slope ${tee.slope}). Si la ronda del Caddy sale arriba del par personal, ese hoyo es para cuidar el número, no para atacar.</p>
      </div>

      ${renderGamePlan(c, tee, plan, ch)}

      <div class="cd-card cd-reveal cd-in">
        <div class="cd-kicker">Plan hoyo por hoyo · ${c.name.split(' · ')[0]}</div>
        <div class="flex gap-2.5 overflow-x-auto no-scrollbar pt-3 pb-3 pr-2 mt-1" role="group" aria-label="Elige hoyo">
          ${plan.map((h) => `<button type="button" class="cd-hole-btn shrink-0" data-chole="${h.n}" aria-pressed="${h.n === selectedHole}" aria-label="Hoyo ${h.n}${flagLabel(h.flags) ? `, ${flagLabel(h.flags)}` : ''}">${h.n}${flagMarks(h.flags)}</button>`).join('')}
        </div>
        <p class="text-[10px] cd-muted">🛡️ hoyo para cuidar (los 3 más difíciles) · ⛳ par 3 largo (más de ${fmt0(fullReach())} m, lo que mandan 9 de cada 10 de tus golpes)</p>
        <div id="cdHole"></div>
        <div class="mt-4">
          <p class="text-xs font-bold text-white">Golpes del plan contra tu par personal, por hoyo</p>
          <div class="flex items-end gap-0.5 sm:gap-1 h-32 mt-2">
            ${plan.map((h) => {
              const max = Math.max(...plan.map((x) => Math.max(x.caddy, x.personalPar))) + 0.5;
              const over = h.caddy > h.personalPar;
              return `<button type="button" class="flex-1 min-w-0 flex flex-col items-center justify-end h-full" data-chole="${h.n}" aria-label="Hoyo ${h.n}: plan ${fmt1(h.caddy)}, par personal ${h.personalPar}">
                <span class="text-[9px] font-bold ${over ? 'text-rose-300' : 'text-emerald-300'} cd-big">${Math.round(h.caddy)}</span>
                <div class="w-full relative flex items-end" style="height:78%">
                  <div class="absolute left-0 right-0 z-10 border-t-2 border-dashed border-emerald-200" style="bottom:${(h.personalPar / max) * 100}%"></div>
                  <div class="w-full rounded-t-sm ${over ? 'bg-gradient-to-t from-rose-600 to-rose-400' : 'bg-gradient-to-t from-sky-700 to-sky-400'}" style="height:${(h.caddy / max) * 100}%"></div>
                </div>
                <span class="text-[9px] cd-muted mt-1">${h.n}</span>
              </button>`;
            }).join('')}
          </div>
          <p class="text-[10px] cd-muted mt-1">Línea punteada = tu par personal. Barra azul = el plan te deja en tu meta o mejor.</p>
        </div>
      </div>

      ${last ? renderMyRound(last, plan) : ''}

      <div class="cd-card cd-reveal cd-in">
        <div class="flex items-center justify-between gap-2">
          <div class="cd-kicker">Tu bolsa · la misma de La Huerta</div>
          <button type="button" id="cdBagReset" class="text-[11px] text-emerald-300 underline">Volver a la tabla</button>
        </div>
        <div id="cdBag" class="space-y-1.5 mt-3"></div>
        <p class="text-[11px] cd-muted mt-3 leading-snug">Distancias medidas en Puebla.${c.distFactor && c.distFactor !== 1 ? ` En este campo el plan las toma al ${Math.round(c.distFactor * 100)}%: tu hierro 7 de ${(bag.find((b) => b.name === 'Hierro 7') || {}).m || 137} m aquí es de ${Math.round(((bag.find((b) => b.name === 'Hierro 7') || {}).m || 137) * c.distFactor)} m.` : ''} Si ajustas un palo, el plan de todos los campos se recalcula.</p>
      </div>

      <p class="text-[10px] cd-muted text-center pb-2">Tarjeta oficial de ${c.name} (par, ventaja y yardas por salida, fuente ${c.source}). ${last ? 'Tus golpes reales salen de Garmin Golf.' : 'Cuando juegues aquí con el reloj, el Caddy sumará tus golpes reales.'}</p>`;

    root.querySelectorAll('[data-tee]').forEach((b) => b.addEventListener('click', () => {
      try { localStorage.setItem(TEE_KEY + c.key, b.dataset.tee); } catch (e) { /* nada */ }
      renderCourse(root, c);
    }));
    root.querySelectorAll('[data-chole]').forEach((b) => b.addEventListener('click', () => { selectedHole = Number(b.dataset.chole); renderCourseHole(); }));
    const reset = document.getElementById('cdBagReset');
    if (reset) reset.addEventListener('click', () => {
      try { localStorage.removeItem(BAG_KEY); } catch (e) { /* nada */ }
      loadBag(); renderCourse(root, c);
    });
    renderBag(() => renderCourse(root, c));
    renderCourseHole();
  }

  function renderCourseHole() {
    const { plan, ch } = current;
    const h = plan.find((x) => x.n === selectedHole) || plan[0];
    document.querySelectorAll('[data-chole].cd-hole-btn').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.chole) === h.n));
    const box = document.getElementById('cdHole');
    if (!box) return;
    box.innerHTML = `
      <div class="grid sm:grid-cols-2 gap-3 items-center">
        <div>${holeSvg(h, 'salida del plan')}</div>
        <div>
          <div class="grid grid-cols-3 gap-1.5 text-center">
            ${[['Par', h.par, 'text-white'], ['Plan Caddy', fmt1(h.caddy), 'text-amber-300'], ['Tu meta', h.personalPar, 'text-emerald-300']]
              .map(([k, v, cl]) => `<div class="bg-[#0a2019] rounded-xl py-1.5"><div class="text-lg font-extrabold ${cl} cd-big">${v}</div><div class="text-[10px] cd-muted">${k}</div></div>`).join('')}
          </div>
          <div class="flex items-center justify-between bg-[#0a2019] rounded-xl px-3 py-2 mt-2">
            <span class="text-[11px] cd-muted">Largo del hoyo</span>
            <span class="font-extrabold text-white cd-big">${fmt0(h.len)} m <span class="text-emerald-300">· ${yd(h.len)} yd</span></span>
          </div>
          <p class="text-[11px] cd-muted mt-2">Dificultad ${h.index} de 18 (1 es el más difícil) · te da ${h.personalPar - h.par} golpe${h.personalPar - h.par === 1 ? '' : 's'}</p>
          ${h.flags.cuida ? `<div class="cd-badge cd-badge-cuida"><b>🛡️ Cuida</b> Es de los 3 más difíciles de la tarjeta: tu meta es ${h.personalPar} y un doble bogey ya le gana. ${h.par === 3 ? 'Al frente del green' : 'Bola al fairway y recto'}, nada de golpes de héroe.</div>` : ''}
          ${h.flags.long ? `<div class="cd-badge cd-badge-largo"><b>⛳ Par 3 largo</b> ${fmt0(h.len)} m: más de lo que mandan 9 de cada 10 de tus golpes (${fmt0(fullReach())} m). ${h.land && h.land.w ? 'Aquí ojo con el agua.' : 'Que quede al frente del green y entra rodando; la bandera no importa.'}</div>` : ''}
          ${h.land ? `<div class="cd-badge ${h.land.w ? 'cd-badge-agua' : 'cd-badge-tierra'}"><b>${h.land.w ? '🌊 Agua' : '🌳 El terreno'}</b> ${h.land.t}</div>` : ''}
          ${current.last && current.last.perHole[h.n - 1] ? `<p class="text-[11px] mt-1 ${current.last.perHole[h.n - 1] > h.personalPar ? 'text-rose-300' : 'text-emerald-300'}">Tu ronda del ${shortDate(current.last.date)}: ${current.last.perHole[h.n - 1]} golpes en este hoyo</p>` : ''}
          <p class="text-sm text-slate-100 mt-2 leading-snug">💬 ${courseTip(h, ch)}</p>
        </div>
      </div>
      ${renderSteps(h)}
      ${renderLeftBox()}`;
    bindLeftBox();
  }

  function paint() {
    const root = document.getElementById('tab-caddy');
    if (!root) return;
    active.clear();
    root.innerHTML = '<div id="cdSwitch"></div><div id="cdBody" class="space-y-4"></div>';
    renderSwitch(document.getElementById('cdSwitch'));
    const body = document.getElementById('cdBody');
    const c = campos.find((x) => x.key === courseKey);
    if (c) { renderCourse(body, c); return; }
    distScale = 1;
    render(body);
    requestAnimationFrame(() => animateIn(body));
  }

  // Una sola carga de datos para «Mi plan» y «En vivo»
  let loading = null;
  function ensureData() {
    if (data) return Promise.resolve(data);
    if (!loading) {
      loading = (async () => {
        const [r, rc, rg, rv] = await Promise.all([
          fetch('/caddy-data.json', { cache: 'no-store' }),
          fetch('/caddy-campos.json', { cache: 'no-store' }).catch(() => null),
          fetch('/caddy-grupo.json', { cache: 'no-store' }).catch(() => null),
          fetch('/caddy-golfos.json', { cache: 'no-store' }).catch(() => null),
        ]);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        if (rc && rc.ok) { try { campos = (await rc.json()).courses || []; } catch (e) { campos = []; } }
        // Sin el archivo del grupo el Caddy sigue igual que antes, con tu par personal de Garmin
        if (rg && rg.ok) { try { grupo = await rg.json(); } catch (e) { grupo = null; } }
        // Sin las tarjetas del jueves no sale la tarjeta de ventajas; lo demás sigue igual
        if (rv && rv.ok) { try { golfos = await rv.json(); } catch (e) { golfos = null; } }
        gpCache = null;
        data = d;
        loadBag();
        return data;
      })().catch((e) => { loading = null; throw e; });
    }
    return loading;
  }

  async function show() {
    const root = document.getElementById('tab-caddy');
    if (!root) return;
    if (!data) root.innerHTML = '<div class="cd-card text-center text-sm cd-muted">⛳ El Caddy está leyendo tus datos de Garmin…</div>';
    try {
      await ensureData();
    } catch (err) {
      root.innerHTML = `<div class="cd-card text-center text-sm text-rose-300">No pude cargar los datos del Caddy (${String(err.message || err)}). Revisa la conexión y vuelve a entrar.</div>`;
      return;
    }
    // Se repinta siempre: En vivo pudo cambiar el campo y la bolsa se comparte
    paint();
    rendered = true;
  }

  // ---------- lo que usa la pantalla «En vivo» (caddy-vivo.js) ----------
  const withScale = (f, fn) => {
    const prev = distScale;
    distScale = f || 1;
    try { return fn(); } finally { distScale = prev; }
  };
  const scaled = (c, f) => (c ? { name: c.name, m: c.m * (f || 1) } : null);
  const shortName = (name) => name.split(' · ')[0].replace('Club ', '').replace(' Golf & Country Club', '');
  const vivo = {
    ready: ensureData,
    courseKey: () => courseKey,
    setCourse(key) {
      courseKey = key;
      selectedHole = 1;
      try { localStorage.setItem(COURSE_KEY, key); } catch (e) { /* nada */ }
    },
    summary() {
      const best = bestLaps()[0];
      return { handicap: fmt1(data.handicap), ch18: ch18Huerta(), best9: best ? best.strokes : null, miss: teeMiss() };
    },
    courses() {
      const huerta = { key: 'huerta', name: data.course.name, short: 'La Huerta', factor: 1,
        holes: data.plan.map((h) => ({ n: h.n, par: h.par, len: h.len, index: h.index, personalPar: h.personalPar, avg: h.avg, group: groupHole(h.n) })) };
      return [huerta].concat(campos.map((c) => ({
        key: c.key, name: c.name, short: shortName(c.name), factor: c.distFactor || 1, tee: pickTee(c).es, reach: fullReach(),
        holes: withScale(c.distFactor, () => coursePlan(c, pickTee(c))).map((h) => ({ n: h.n, par: h.par, len: h.len, index: h.index, personalPar: h.personalPar, avg: null, cuida: h.flags.cuida, long: h.flags.long, land: h.land, over: h.over })),
      })));
    },
    driver: () => withScale(1, driverTee),
    sand: (hole) => sandInfo(hole),
    // Consejo de salida en par 3; con hoyo de La Huerta, cuántas se quedaron abajo ahí
    teeTip(hole) {
      if (!data.tee3 || !data.tee3.low) return '';
      const h = teeLow(hole);
      return `${h ? `Aquí ${h.low.length} de tus últimas ${h.times} salidas se ${h.low.length === 1 ? 'quedó' : 'quedaron'} abajo. ` : ''}${LIFT}`;
    },
    bestTip(hole) {
      const b = bestHere(hole);
      return b ? `El ${shortDate(b.date)} hiciste ${bestScore(b)} aquí desde ${b.tee}: ${enLista(bestSteps(b))}.` : '';
    },
    shortDate,
    club(name, f) {
      const c = bag.find((x) => x.name === name);
      if (!c) return null;
      return { ...scaled(c, f), range: c.dictated && c.dictated.range };
    },
    exact: (d, f) => withScale(f, () => scaled(clubExact(d), f)),
    plusOne: (d, f) => withScale(f, () => scaled(clubFor(d), f)),
    clock: (d, f) => scaled(clockPick(d / (f || 1)), f),
    shots: (f) => shotLadder().slice().reverse().map((c) => scaled(c, f)),
    // Juego del grupo: puntos de cada logro y la línea corta del modo de cada hoyo
    rules: pointRules,
    modes: MODES,
    groupLine,
    groupHc: () => (groupPlan() ? hc18() : null),
  };

  window.CaddyPTC = { show, vivo };
})();
