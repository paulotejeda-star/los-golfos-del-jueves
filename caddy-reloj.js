/* Mi reloj: manual de la actividad Golf del Fenix 7 de Paulo, con un reloj simulado
   que responde a sus 5 botones y recorridos guiados («Pruébalo en el reloj»).
   Fuente de los pasos: manual oficial del fēnix 7 (Garmin). Las distancias del reloj
   simulado salen del largo medio de cada hoyo de La Huerta en caddy-data.json. */
(function () {
  const root = document.getElementById('view-reloj');
  if (!root) return;

  // Respaldo (vuelta del 1-dic) por si caddy-data.json no carga
  let holes = [214, 73, 109, 69, 97, 206, 95, 94, 113].map((len, i) => ({ n: i + 1, par: i === 0 || i === 5 ? 4 : 3, len }));
  let driver = 152;
  let clubs = ['Driver', 'Madera 3', 'Híbrido 4', 'Híbrido 5', 'Hierro 6', 'Hierro 7', 'Hierro 8', 'Hierro 9', 'PW', 'AW', 'Wedge 52°', 'Sand 56°', 'Lob 60°', 'Putter'];

  const ACTS = ['Correr', 'Golf', 'Bici', 'Fuerza'];
  const COURSES = ['La Huerta', 'Campestre', 'El Cristo'];
  const SET0 = ['Activid. y apps', 'Sistema', 'Sensores y accesorios'];
  const SET1 = ['Golf', 'Correr', 'Bici'];
  const SET2 = ['Configuración de golf', 'Pantallas de datos', 'Alertas'];
  const SET3 = [['score', 'Puntuación'], ['club', 'Indicación de palo'], ['stats', 'Registrar estadísticas'], ['big', 'Números grandes']];
  const LISTS = { acts: ACTS, courses: COURSES, set0: SET0, set1: SET1, set2: SET2, set3: SET3, shot: ['Añadir golpe'], end: ['Guardar', 'Reanudar', 'Descartar'] };

  let S;
  function fresh(screen, extra) {
    S = Object.assign({ screen, sel: 0, hole: 1, flag: { x: 50, y: 48 }, card: { strokes: 4, putts: 2, field: 'strokes' },
      last: null, plays: false, light: false, set: { score: true, club: false, stats: false, big: false }, ret: 'face' }, extra || {});
  }
  fresh('face');

  const menuGolf = () => ['Ver green', 'Medir golpe', 'Tarjeta', 'Cambiar hoyo', ...(S.set.club ? ['Estadísticas de palos'] : []), 'Cuentakilómetros', 'Finalizar ronda'];
  const listOf = (sc) => sc === 'menu' ? menuGolf() : sc === 'change' ? holes.map((h) => `Hoyo ${h.n}`) : sc === 'prompt' ? clubs : LISTS[sc];
  const H = () => holes[S.hole - 1] || holes[0];

  // ---------- Pantallas ----------
  const li = (items, sel, em) => `<ul class="rw-list">${items.map((t, i) => {
    const label = Array.isArray(t) ? t[1] : t;
    const tag = em ? em(t, i) : '';
    return `<li class="${i === sel ? 'on' : ''}">${label}${tag ? `<em>${tag}</em>` : ''}</li>`;
  }).join('')}</ul>`;
  const win = (items) => { // muestra 5 renglones alrededor de la selección
    const start = Math.max(0, Math.min(S.sel - 2, items.length - 5));
    return { items: items.slice(start, start + 5), sel: S.sel - start };
  };
  const listScreen = (title, sc, em) => { const w = win(listOf(sc)); return `<div class="rw-s"><div class="rw-ttl">${title}</div>${li(w.items, w.sel, em)}</div>`; };

  const SCREENS = {
    face: () => { const d = new Date(); return `<div class="rw-s"><div class="rw-sub">${d.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' })}</div><div class="rw-time">${d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })}</div><div class="rw-sub">START para actividades</div></div>`; },
    acts: () => listScreen('Actividades', 'acts'),
    gps: () => `<div class="rw-s"><div class="rw-gps"></div><div class="rw-ttl">Golf</div><div class="rw-sub">Buscando GPS…</div></div>`,
    courses: () => listScreen('Campos cercanos', 'courses'),
    hole: () => {
      const h = H(); const mid = S.plays ? Math.round(h.len * 1.04) : h.len;
      return `<div class="rw-hole ${S.set.big ? 'is-big' : ''}">${S.plays ? '<em class="rw-plays">PLAYSLIKE</em>' : ''}
        <div class="rw-hole-side"><b>${h.n}</b><span>PAR ${h.par}</span></div>
        <div class="rw-dists"><span class="rw-back">${mid + 12}</span><span class="rw-mid">${mid}</span><span class="rw-front">${Math.max(mid - 12, 1)}</span></div>
        ${h.par >= 4 ? `<div class="rw-drv">Driver ${driver} m</div>` : ''}</div>`;
    },
    hazards: () => {
      const h = H(); const rows = h.par >= 4 ? [['Dejarla a 100', h.len - 100], ['Dejarla a 50', h.len - 50], ['Frente green', h.len - 12]] : [['Frente green', h.len - 12], ['Fondo green', h.len + 12]];
      return `<div class="rw-s"><div class="rw-ttl">Hoyo ${h.n} · obstáculos</div>${rows.map(([a, b]) => `<div class="rw-row"><span>${a}</span><b>${b}</b></div>`).join('')}<div class="rw-sub">UP o DOWN: volver</div></div>`;
    },
    menu: () => listScreen('Golf', 'menu'),
    green: () => {
      const d = Math.round(H().len + (S.flag.y - 48) * 0.5);
      return `<div class="rw-green"><div class="rw-gd">${d}</div><span class="rw-flag" style="left:${S.flag.x}%;top:${S.flag.y}%">⛳</span><div class="rw-gh">Toca donde está la bandera</div></div>`;
    },
    shot: () => `<div class="rw-s"><div class="rw-ttl">Medir golpe</div>${S.last ? `<div class="rw-big">${S.last.m} m</div><div class="rw-sub">${S.last.club || 'Último golpe'}</div>` : '<div class="rw-sub">Aún sin golpes</div>'}${li(LISTS.shot, S.sel)}</div>`,
    card: () => {
      const c = S.card; const row = (k, t) => `<div class="rw-row ${c.field === k ? 'on' : ''}"><span>${t}</span><b>${c[k]}</b></div>`;
      return `<div class="rw-s"><div class="rw-ttl">Tarjeta · hoyo ${S.hole}</div>${row('strokes', 'Golpes')}${S.set.stats ? row('putts', 'Putts') : '<div class="rw-sub">Putts: activa Registrar estadísticas</div>'}<div class="rw-sub">UP/DOWN cambia · START sigue</div></div>`;
    },
    change: () => listScreen('Cambiar hoyo', 'change'),
    clubs: () => `<div class="rw-s"><div class="rw-ttl">Estadísticas de palos</div><div class="rw-row"><span>Driver</span><b>${driver} m</b></div><div class="rw-sub">Se llena sola con cada palo que eliges</div></div>`,
    odo: () => `<div class="rw-s"><div class="rw-ttl">Cuentakilómetros</div><div class="rw-row"><span>Tiempo</span><b>1:42</b></div><div class="rw-row"><span>Distancia</span><b>3.1 km</b></div><div class="rw-row"><span>Pasos</span><b>4,820</b></div><div class="rw-sub">Ejemplo</div></div>`,
    end: () => listScreen('¿Finalizar ronda?', 'end'),
    saved: () => `<div class="rw-s"><div class="rw-big">✓</div><div class="rw-ttl">Ronda guardada</div><div class="rw-sub">Abre Garmin Golf en tu cel para que suba</div></div>`,
    prompt: () => listScreen('Golpe detectado · ¿palo?', 'prompt'),
    set0: () => listScreen('Configuración', 'set0'),
    set1: () => listScreen('Activid. y apps', 'set1'),
    set2: () => listScreen('Golf', 'set2'),
    set3: () => listScreen('Configuración de golf', 'set3', (t) => (S.set[t[0]] ? 'Sí' : 'No')),
  };

  // ---------- Botones ----------
  const go = (screen, sel) => { S.screen = screen; S.sel = sel || 0; };
  let toastTimer;
  function toast(msg) { S.toast = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => { S.toast = ''; paint(); }, 1700); }
  function moveSel(d) { const n = listOf(S.screen).length; S.sel = (S.sel + d + n) % n; }

  function press(key, ev) {
    const sc = S.screen;
    if (key === 'light') { S.light = !S.light; return done(key); }
    if (key === 'menu') { if (!sc.startsWith('set')) { S.ret = sc; go('set0'); } return done(key); }
    if (key === 'shot') {
      if (!['hole', 'hazards'].includes(sc)) { toast('Primero arranca la ronda'); return done(key); }
      buzz(); const m = 120 + Math.round(Math.random() * 60);
      if (S.set.club) { S.pending = m; S.ret = sc; go('prompt'); } else { S.last = { m }; toast(`Golpe detectado · ${m} m`); }
      return done(key);
    }
    const list = listOf(sc);
    if (list && (key === 'up' || key === 'down') && sc !== 'card') { moveSel(key === 'up' ? -1 : 1); return done(key); }
    switch (sc) {
      case 'face': if (key === 'start') go('acts'); break;
      case 'acts': if (key === 'start') { if (ACTS[S.sel] === 'Golf') { go('gps'); setTimeout(() => { if (S.screen === 'gps') { go('courses'); paint(); } }, 1500); } else toast('Aquí solo practicamos Golf'); } if (key === 'back') go('face'); break;
      case 'gps': if (key === 'back') go('acts', 1); break;
      case 'courses': if (key === 'start') { S.hole = 1; go('hole'); toast(`${COURSES[S.sel]} · hoyo 1`); } if (key === 'back') go('acts', 1); break;
      case 'hole': if (key === 'up' || key === 'down') go('hazards'); if (key === 'start') go('menu'); if (key === 'touch') S.plays = !S.plays; break;
      case 'hazards': if (key === 'up' || key === 'down' || key === 'back') go('hole'); if (key === 'start') go('menu'); break;
      case 'menu': if (key === 'back') go('hole'); if (key === 'start') openMenu(menuGolf()[S.sel]); break;
      case 'green': if (key === 'back') go('menu'); if (key === 'touch' && ev) { const r = ev.currentTarget.getBoundingClientRect(); S.flag = { x: Math.round(((ev.clientX - r.left) / r.width) * 100), y: Math.round(((ev.clientY - r.top) / r.height) * 100) }; } break;
      case 'shot': if (key === 'back') go('menu', 1); if (key === 'start') { S.last = { m: 85, club: 'Añadido a mano' }; toast('Golpe añadido desde aquí'); } break;
      case 'card': {
        const c = S.card;
        if (key === 'up' || key === 'down') c[c.field] = Math.max(c.field === 'putts' ? 0 : 1, c[c.field] + (key === 'up' ? 1 : -1));
        if (key === 'start') { if (c.field === 'strokes' && S.set.stats) c.field = 'putts'; else { c.field = 'strokes'; go('hole'); toast(`Hoyo ${S.hole}: ${c.strokes} golpes${S.set.stats ? `, ${c.putts} putts` : ''}`); } }
        if (key === 'back') { c.field = 'strokes'; go('menu', 2); }
        break;
      }
      case 'change': if (key === 'start') { S.hole = S.sel + 1; go('hole'); toast(`Ahora en el hoyo ${S.hole}`); } if (key === 'back') go('menu', 3); break;
      case 'clubs': case 'odo': if (key === 'back') go('menu'); break;
      case 'end': if (key === 'back') go('menu'); if (key === 'start') { const o = LISTS.end[S.sel]; if (o === 'Guardar') go('saved'); else if (o === 'Reanudar') go('hole'); else { go('face'); toast('Ronda descartada'); } } break;
      case 'saved': if (key === 'start' || key === 'back') go('face'); break;
      case 'prompt': if (key === 'start' || key === 'back') { const club = key === 'start' ? clubs[S.sel] : null; S.last = { m: S.pending, club: club || 'Sin palo' }; go(S.ret); toast(club ? `${club} · ${S.pending} m guardado` : 'Palo omitido'); } break;
      case 'set0': if (key === 'start') go('set1'); if (key === 'back') go(S.ret); break;
      case 'set1': if (key === 'start') go('set2'); if (key === 'back') go('set0'); break;
      case 'set2': if (key === 'start') go('set3'); if (key === 'back') go('set1'); break;
      case 'set3': if (key === 'start') { const k = SET3[S.sel][0]; S.set[k] = !S.set[k]; } if (key === 'back') go('set2'); break;
      default: break;
    }
    return done(key);
  }
  function openMenu(item) {
    const map = { 'Ver green': 'green', 'Medir golpe': 'shot', 'Tarjeta': 'card', 'Cambiar hoyo': 'change', 'Estadísticas de palos': 'clubs', 'Cuentakilómetros': 'odo', 'Finalizar ronda': 'end' };
    go(map[item], item === 'Cambiar hoyo' ? S.hole - 1 : 0);
  }
  function buzz() { const w = root.querySelector('.rw-watch'); w.classList.remove('is-buzz'); void w.offsetWidth; w.classList.add('is-buzz'); }

  // ---------- Recorridos guiados ----------
  const k = (key, t, until) => ({ k: key, t, until });
  const TOURS = {
    arrancar: { title: 'Arrancar la ronda', setup: () => fresh('face'), steps: [
      k('start', 'Aprieta START·STOP (arriba a la derecha) para ver tus actividades.'),
      k('down', 'Baja con DOWN hasta Golf.', () => ACTS[S.sel] === 'Golf'),
      k('start', 'START para elegir Golf.'),
      { wait: 'courses', t: 'Espera a que agarre el GPS (sistema de posicionamiento por satélite). Hazlo parado en la salida del primer hoyo, no en la práctica.' },
      k('start', 'START para elegir La Huerta.'),
    ] },
    ajustes: { title: 'Encender lo que te falta', setup: () => fresh('face'), steps: [
      k('menu', 'Deja apretado UP·MENU (el de en medio a la izquierda) un segundo.'),
      k('start', 'START para entrar a Activid. y apps.'),
      k('start', 'START para elegir Golf.'),
      k('start', 'START para entrar a Configuración de golf.'),
      k('down', 'Baja con DOWN a Indicación de palo.', () => S.sel === 1),
      k('start', 'START para encenderla (que diga Sí).', () => S.set.club),
      k('down', 'Baja a Registrar estadísticas.', () => S.sel === 2),
      k('start', 'START para encenderla.', () => S.set.stats),
    ], end: 'Listo: ya te pregunta el palo y te deja anotar putts. Sal con BACK·LAP (abajo a la derecha).' },
    hoyo: { title: 'Leer la pantalla del hoyo', setup: () => fresh('hole'), steps: [
      k('touch', 'Toca el número grande: cambia a la distancia PlaysLike (ajustada por subida, bajada y viento).'),
      k('down', 'Aprieta DOWN: ves obstáculos y puntos para dejarla antes (layup).'),
      k('up', 'UP te regresa al hoyo.'),
    ] },
    green: { title: 'Mover la bandera', setup: () => fresh('hole'), steps: [
      k('start', 'START abre el menú de golf.'),
      k('start', 'Ver green ya está marcado: START.'),
      k('touch', 'Toca el green donde ves la bandera hoy. El número de arriba se ajusta.'),
    ] },
    golpe: { title: 'Decirle qué palo usaste', setup: () => fresh('hole', { set: { score: true, club: true, stats: true, big: false } }), steps: [
      k('shot', 'Aprieta «Simular un golpe» (abajo del reloj): vibra y te pregunta el palo.'),
      k('down', 'Baja hasta el palo que usaste.'),
      k('start', 'START para guardarlo. Hazlo antes de pegar el siguiente golpe.'),
    ] },
    perdido: { title: 'Golpe que el reloj no vio', setup: () => fresh('hole'), steps: [
      k('start', 'START abre el menú.'),
      k('down', 'DOWN a Medir golpe.', () => menuGolf()[S.sel] === 'Medir golpe'),
      k('start', 'START para entrar.'),
      k('start', 'Parado donde le pegaste, START en Añadir golpe.'),
    ] },
    tarjeta: { title: 'Anotar golpes y putts', setup: () => fresh('hole', { set: { score: true, club: false, stats: true, big: false } }), steps: [
      k('start', 'Ya en el green, START abre el menú.'),
      k('down', 'Baja con DOWN hasta Tarjeta.', () => menuGolf()[S.sel] === 'Tarjeta'),
      k('start', 'START para abrirla.'),
      k('up', 'UP sube un golpe (DOWN lo baja).'),
      k('start', 'START para pasar a los putts.'),
      k('start', 'START guarda el hoyo.'),
    ] },
    cambiar: { title: 'Salir de otro hoyo', setup: () => fresh('hole'), steps: [
      k('start', 'START abre el menú.'),
      k('down', 'Baja con DOWN hasta Cambiar hoyo.', () => menuGolf()[S.sel] === 'Cambiar hoyo'),
      k('start', 'START para entrar.'),
      k('down', 'Baja hasta el Hoyo 7.', () => S.sel === 6),
      k('start', 'START: el reloj ya está en el 7.'),
    ] },
    final: { title: 'Terminar y guardar', setup: () => fresh('hole'), steps: [
      k('start', 'START abre el menú.'),
      k('up', 'UP te lleva directo al final: Finalizar ronda.'),
      k('start', 'START para finalizar.'),
      k('start', 'Guardar con START.'),
    ], end: 'Guardada. Abre Garmin Golf en el cel para que suba, y luego me dices «actualiza el Caddy».' },
  };
  let tour = null;
  function startTour(name) {
    const t = TOURS[name]; if (!t) return;
    t.setup(); tour = { name, i: 0 };
    sim.classList.remove('is-collapsed');
    sim.scrollIntoView({ behavior: 'smooth', block: 'start' });
    paint();
  }
  function done(key) {
    if (tour) {
      const t = TOURS[tour.name]; const st = t.steps[tour.i];
      if (st && st.k === key && (!st.until || st.until())) tour.i++;
    }
    paint();
  }
  function checkWait() {
    if (!tour) return;
    const st = TOURS[tour.name].steps[tour.i];
    if (st && st.wait && S.screen === st.wait) { tour.i++; }
  }

  // ---------- Pintar ----------
  let sim, screenEl, hintEl;
  function paint() {
    checkWait();
    screenEl.innerHTML = SCREENS[S.screen]() + (S.toast ? `<div class="rw-toast">${S.toast}</div>` : '');
    root.querySelector('.rw-watch').classList.toggle('is-lit', S.light);
    root.querySelectorAll('[data-k]').forEach((b) => b.classList.remove('is-hint'));
    screenEl.classList.remove('is-hint');
    if (!tour) { hintEl.className = 'rw-hint is-idle'; hintEl.innerHTML = 'Pícale a los botones como si fuera tu reloj, o elige abajo un «Pruébalo en el reloj» y te voy diciendo qué apretar.'; return; }
    const t = TOURS[tour.name]; const st = t.steps[tour.i];
    if (!st) { hintEl.className = 'rw-hint'; hintEl.innerHTML = `<small>${t.title} · completo</small>✓ ${t.end || '¡Eso es! Así se hace en tu reloj.'}`; tour = null; return; }
    hintEl.className = 'rw-hint';
    hintEl.innerHTML = `<small>${t.title} · paso ${tour.i + 1} de ${t.steps.length}</small>${st.t}`;
    const target = st.k === 'touch' ? screenEl : st.k === 'menu' ? root.querySelector('[data-k="up"]') : st.k ? root.querySelector(`[data-k="${st.k}"]`) : null;
    if (target) target.classList.add('is-hint');
    if (st.k === 'menu') root.querySelector('[data-k="menu"]').classList.add('is-hint');
  }

  // ---------- Manual ----------
  const key = (t) => `<span class="rw-key">${t}</span>`;
  const tryBtn = (name) => `<button type="button" class="rw-try" data-tour="${name}">▶ Pruébalo en el reloj</button>`;
  const card = (n, title, body) => `<section class="rw-card"><h3><span class="rw-num">${n}</span>${title}</h3>${body}</section>`;

  root.innerHTML = `
  <div class="rw-hero"><img src="/img/reloj-portada.jpg" alt="Golfista revisando su reloj en la salida al amanecer" loading="lazy" />
    <div class="rw-hero-txt"><h2>Tu Fenix 7 en la cancha</h2><p>Manual de la actividad Golf, hecho con lo que tu reloj hizo en tus vueltas</p></div></div>

  <div class="rw-sim" id="rwSim">
    <div class="rw-sim-head"><span>⌚ Tu reloj (simulado)</span><button type="button" id="rwFold">Ocultar</button></div>
    <div class="rw-stage"><div class="rw-watch">
      <div class="rw-bezel"></div>
      <span class="rw-lbl" style="left:22px;top:44px">LIGHT</span><span class="rw-lbl" style="left:26px;top:96px">UP·MENU</span><span class="rw-lbl" style="left:22px;top:186px">DOWN</span>
      <span class="rw-lbl" style="right:16px;top:44px">START·STOP</span><span class="rw-lbl" style="right:18px;top:186px">BACK·LAP</span>
      <button type="button" class="rw-btn rw-b-light" data-k="light" aria-label="LIGHT"></button>
      <button type="button" class="rw-btn rw-b-up" data-k="up" aria-label="UP o MENU (déjalo apretado para MENU)"></button>
      <button type="button" class="rw-btn rw-b-down" data-k="down" aria-label="DOWN"></button>
      <button type="button" class="rw-btn rw-b-start" data-k="start" aria-label="START STOP"></button>
      <button type="button" class="rw-btn rw-b-back" data-k="back" aria-label="BACK LAP"></button>
      <div class="rw-screen" id="rwScreen" role="button" aria-label="Pantalla táctil del reloj"></div>
    </div></div>
    <div class="rw-ctrls"><button type="button" data-k="shot">🏌️ Simular un golpe</button><button type="button" data-k="menu">⏱ Dejar apretado MENU</button><button type="button" id="rwReset">↺ Reiniciar</button></div>
    <div class="rw-hint is-idle" id="rwHint"></div>
  </div>

  ${card('★', 'Lo que más te va a servir', `<div class="rw-top3">
    <div><span>🏷️</span><p><b>Enciende «Indicación de palo».</b> Después de cada golpe el reloj te pregunta con qué le pegaste. Se acaba dictarme si saliste con Driver o con Híbrido, y tras 5 rondas con palos se abre el Caddie virtual del reloj.</p></div>
    <div><span>⛳</span><p><b>Anota tus putts.</b> El reloj no los detecta solo, y hoy tu Caddy dice «Putt: sin dato». Con «Registrar estadísticas» los apuntas en la tarjeta y la app ya puede decirte dónde se te van los golpes en el green.</p></div>
    <div><span>⌚</span><p><b>Ponte el reloj en la muñeca guía:</b> la de la mano que va adelante en el swing (la izquierda si le pegas como diestro). Así detecta mejor los golpes.</p></div></div>
    ${tryBtn('ajustes')}`)}

  ${card(1, 'Ajustes que se hacen una sola vez', `<p>Ruta: deja apretado ${key('UP·MENU')} → <span class="rw-path">Activid. y apps → Golf → Configuración de golf</span>. Ahí revisa:</p>
    <ul><li><b>Puntuación</b>: encendida. Sin ella el reloj no detecta golpes.</li>
    <li><b>Indicación de palo</b>: encendida. Te pregunta el palo tras cada golpe y llena tus Estadísticas de palos.</li>
    <li><b>Registrar estadísticas</b>: encendida. Te deja anotar putts, calles y greens.</li>
    <li><b>Números grandes</b>: opcional, si con el sol no ves bien.</li>
    <li><b>Distancia del driver</b>: pon 152 m, tu mediana real.</li></ul>
    <p class="rw-src">Los nombres pueden variar un poco según la versión de software de tu reloj.</p>`)}

  ${card(2, 'Arrancar la ronda', `<ol><li>Parado en la salida del primer hoyo, aprieta ${key('START·STOP')}.</li><li>Elige <b>Golf</b> y espera el GPS (sistema de posicionamiento por satélite).</li><li>Elige <b>La Huerta</b>. El reloj vibra y te pone en el hoyo.</li></ol>
    <p>Arráncala en la salida y no en la práctica: el 22-nov el reloj guardó columpios de calentamiento como golpes del hoyo 7.</p>${tryBtn('arrancar')}`)}

  ${card(3, 'La pantalla del hoyo', `<svg viewBox="0 0 300 120" width="100%" role="img" aria-label="Distancias al frente, centro y fondo del green">
      <rect width="300" height="120" rx="12" fill="#052e16"/><path d="M20 95 C70 90 120 70 180 62" stroke="#a7f3d0" stroke-dasharray="4 5" fill="none"/>
      <circle cx="20" cy="95" r="6" fill="#fbbf24"/><text x="10" y="114" fill="#fde68a" font-size="10">Tú</text>
      <ellipse cx="225" cy="58" rx="48" ry="32" fill="#15803d"/><text x="268" y="20" fill="#fff" font-size="11">⛳</text>
      <line x1="180" y1="58" x2="180" y2="92" stroke="#fff"/><text x="160" y="106" fill="#e2e8f0" font-size="10">Frente</text>
      <line x1="225" y1="26" x2="225" y2="92" stroke="#fbbf24"/><text x="212" y="106" fill="#fbbf24" font-size="10">Centro</text>
      <line x1="270" y1="58" x2="270" y2="92" stroke="#fff"/><text x="256" y="106" fill="#e2e8f0" font-size="10">Fondo</text></svg>
    <p>Arriba ves la distancia al <b>fondo</b> del green, en grande al <b>centro</b> y abajo al <b>frente</b>. El reloj no sabe dónde pusieron la bandera hoy; por eso te da las tres.</p>
    <ul><li>Toca el número y cambia a <b>PlaysLike</b> (la distancia «como se juega»: ajustada por subida, bajada, viento y aire).</li>
    <li>${key('UP')} o ${key('DOWN')}: obstáculos y puntos de <b>layup</b> (dónde dejar la bola antes de un problema). Puedes guardar hasta 5 objetivos tuyos por hoyo.</li></ul>${tryBtn('hoyo')}`)}

  ${card(4, 'Mover la bandera', `<img src="/img/reloj-green.jpg" alt="Green con la bandera y un golfista con reloj" loading="lazy" />
    <p>${key('START')} → <span class="rw-path">Ver green</span> → toca donde está la bandera. El número pasa de «centro del green» a «hasta la bandera». En La Huerta, con greens chicos, sirve más en el 1 y el 6.</p>${tryBtn('green')}`)}

  ${card(5, 'Golpes: que el reloj los vea', `<img src="/img/reloj-muneca.jpg" alt="Reloj en la muñeca izquierda de un golfista diestro" loading="lazy" />
    <ul><li>El reloj detecta el golpe por el movimiento de tu muñeca: vibra y te da la distancia del anterior en <span class="rw-path">Medir golpe</span>.</li>
    <li>Con <b>Indicación de palo</b> te sale la lista de palos: elige el palo <b>antes</b> de pegar el siguiente golpe.</li>
    <li>Los putts no los detecta: van en la tarjeta.</li></ul>${tryBtn('golpe')}
    <p><b>¿No vibró después de tu salida?</b> No camines todavía: ${key('START')} → <span class="rw-path">Medir golpe → Añadir golpe</span>, parado donde le pegaste. Hoy en la 2ª vuelta el reloj no vio tu salida del 5 y el hoyo quedó medido en 26 m.</p>${tryBtn('perdido')}`)}

  ${card(6, 'La tarjeta: golpes y putts', `<p>Ya en el green: ${key('START')} → <span class="rw-path">Tarjeta</span>. Pon tus golpes con ${key('UP')}/${key('DOWN')}, ${key('START')}, luego los putts y ${key('START')} para guardar.</p>${tryBtn('tarjeta')}`)}

  ${card(7, 'Si sales de otro hoyo', `<p>Si arrancas en el 7 como hoy, el reloj suele ubicarse solo. Si no, ${key('START')} → <span class="rw-path">Cambiar hoyo</span>. Ojo: cuando das la vuelta al 1, el reloj lo graba como hoyo 10 (cree que sigues en la segunda mitad de 18). <b>No tienes que hacer nada:</b> tu Caddy ya lo acomoda.</p>${tryBtn('cambiar')}`)}

  ${card(8, 'Terminar y guardar', `<p>${key('START')} → <span class="rw-path">Finalizar ronda → Guardar</span>. Abre Garmin Golf en el cel para que suba y me dices «actualiza el Caddy».</p>${tryBtn('final')}`)}

  ${card('!', 'Lo que tu reloj hizo mal (y cómo evitarlo)', `<table class="rw-table"><thead><tr><th>Qué pasó</th><th>Cuándo</th><th>En el reloj</th></tr></thead><tbody>
    <tr><td>No sabe con qué palo le pegaste</td><td>22-nov, 26-nov, 1-dic, 2-dic y 5-dic: me lo dictaste</td><td>Indicación de palo</td></tr>
    <tr><td>Putts sin dato</td><td>Todas tus vueltas</td><td>Registrar estadísticas y anotarlos en la Tarjeta</td></tr>
    <tr><td>No vio la salida</td><td>1-dic, 2ª vuelta, hoyo 5 (midió 26 m); 5-dic, hoyo 1 en las dos vueltas</td><td>Medir golpe → Añadir golpe</td></tr>
    <tr><td>Columpios de calentamiento como golpes</td><td>22-nov, hoyo 7</td><td>Arrancar la ronda ya en la salida</td></tr>
    <tr><td>Del 1 al 6 grabados como 10 al 15</td><td>1-dic, 1ª vuelta (saliste del 7)</td><td>Nada: el Caddy lo corrige</td></tr>
    <tr><td>Salidas mal pegadas bajan la distancia del Driver</td><td>1-dic: 52, 67 y 72 m</td><td>Dime vuelta y hoyo y las saco</td></tr>
    <tr><td>Arena sin registrar</td><td>26-nov; 5-dic, hoyos 2 y 5 (me lo dictaste)</td><td>Dime en qué hoyo caíste, con qué palo y cuántos golpes tardaste en salir</td></tr></tbody></table>`)}

  ${card('+', 'Extras que trae tu reloj', `<ul><li><b>Estadísticas de palos</b>: tu distancia promedio por palo. Aparece al encender Indicación de palo.</li>
    <li><b>Caddie virtual</b>: te sugiere palo según tus distancias. Pide 5 rondas con Indicación de palo (o sensores CT10, que se enroscan en los palos).</li>
    <li><b>Cuentakilómetros</b>: tiempo, distancia y pasos de la ronda.</li>
    <li>${key('LIGHT')}: luz de la pantalla, por si juegas al atardecer.</li></ul>`)}

  <p class="rw-src">Fuentes: <a href="https://www8.garmin.com/manuals/webhelp/GUID-C001C335-A8EC-4A41-AB0E-BAC434259F92/ES-XM/GUID-9BA52518-D2B2-410A-B94C-80AB2EABE8A3.html" target="_blank" rel="noopener">Manual del fēnix 7 · Menú de golf</a> ·
  <a href="https://www8.garmin.com/manuals/webhelp/GUID-C001C335-A8EC-4A41-AB0E-BAC434259F92/ES-XM/GUID-E03FFCFD-15AD-401E-A15D-715629C6DBF0.html" target="_blank" rel="noopener">Configurar actividades</a> ·
  <a href="https://www8.garmin.com/manuals/webhelp/GUID-C001C335-A8EC-4A41-AB0E-BAC434259F92/EN-US/GUID-D47C2615-3F06-4B1A-BAB4-CE1B15039CF7.html" target="_blank" rel="noopener">Caddie virtual</a>. El reloj de arriba es una simulación para practicar; las distancias son el largo medio de cada hoyo de La Huerta según tu GPS.</p>`;

  sim = root.querySelector('#rwSim');
  screenEl = root.querySelector('#rwScreen');
  hintEl = root.querySelector('#rwHint');

  // UP: clic = UP; dejarlo apretado = MENU
  root.querySelectorAll('[data-k]').forEach((b) => {
    const kk = b.dataset.k;
    if (kk === 'up') {
      let timer = null; let long = false;
      b.addEventListener('pointerdown', () => { long = false; timer = setTimeout(() => { long = true; press('menu'); }, 650); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((e) => b.addEventListener(e, () => clearTimeout(timer)));
      b.addEventListener('click', () => { if (long) { long = false; return; } press('up'); });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    } else {
      b.addEventListener('click', () => press(kk));
    }
  });
  screenEl.addEventListener('click', (ev) => press('touch', ev));
  root.querySelector('#rwReset').addEventListener('click', () => { tour = null; fresh('face'); paint(); });
  root.querySelector('#rwFold').addEventListener('click', (e) => { const c = sim.classList.toggle('is-collapsed'); e.currentTarget.textContent = c ? 'Mostrar' : 'Ocultar'; });
  root.querySelectorAll('[data-tour]').forEach((b) => b.addEventListener('click', () => startTour(b.dataset.tour)));
  paint();

  fetch('/caddy-data.json').then((r) => r.json()).then((d) => {
    if (Array.isArray(d.plan) && d.plan.length) holes = d.plan.map((p) => ({ n: p.n, par: p.par, len: Math.round(p.len) }));
    const dr = (d.clubs || []).find((c) => c.name === 'Driver');
    if (dr && dr.dictated && dr.dictated.median) driver = dr.dictated.median;
    const names = (d.clubs || []).map((c) => c.name).filter(Boolean);
    // El 60° no está en la tabla de distancias (solo arena), pero sí en la bolsa
    const sandOnly = ((d.sand || {}).byClub || []).map((c) => c.club).filter((n) => !names.includes(n));
    if (names.length) clubs = [...names, ...sandOnly, 'Putter'];
    paint();
  }).catch(() => {});

  window.CaddyReloj = { show() { paint(); } };
})();
