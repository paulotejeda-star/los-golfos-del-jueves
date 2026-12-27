/* Trainer de swing. El catálogo y los registros no dependen de la ronda ni de Garmin. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById('ct-' + id);
  const root = document.getElementById('view-trainer');
  if (!root) return;
  let draw, loading;
  async function show() {
    if (draw) {
      draw();
      return;
    }
    if (loading) return;
    loading = true;
    try {
      const r = await fetch('/caddy-trainer.json');
      if (!r.ok) throw new Error('Catálogo no disponible');
      const content = await r.json();
      if (!content.exercises?.length || !content.routines?.length)
        throw new Error('Catálogo incompleto');
      draw = setup(content);
      if (!root.hidden) draw();
    } catch {
      $('app').innerHTML =
        '<div class="panel"><p>No se pudo abrir la práctica. Verifica la conexión y vuelve a intentarlo.</p><button type="button" class="action">Reintentar</button></div>';
      $('app').querySelector('button').onclick = show;
    } finally {
      loading = false;
    }
  }
  window.CaddyTrainer = { show };
  function setup(data) {
    const list = data.exercises;
    const ex = (id) => list.find((e) => e.id === id),
      plan = (l) => data.routines.find((r) => r.level === l);
    const key = 'golf.swing.senseidelswing.v1',
      app = $('app');
    const icons = { yes: '✓', no: '×', unsure: '?' },
      names = data.policy.outcomes;
    const pad = (n) => String(n).padStart(2, '0');
    const safe = (t) =>
      String(t)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
    const day = (d) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
    const localDate = (d) =>
      new Date(d + 'T12:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
    const next =
      '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20"><path d="M7 3l7 7-7 7" stroke="currentColor" stroke-width="2" fill="none"/></svg>';
    const play =
      '<svg aria-hidden="true" width="15" height="16" viewBox="0 0 15 16"><path d="M1 1l13 7-13 7z" fill="currentColor"/></svg>';
    const fresh = () => ({
      version: data.version,
      playerId: 'local',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      level: 1,
      draft: null,
      sessions: [],
    });
    let db = fresh(),
      readOnly = false;

    function warn(text) {
      $('notice').hidden = false;
      $('notice').textContent = text;
    }
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const value = JSON.parse(raw);
        const valid = (s) =>
          s &&
          typeof s.note === 'string' &&
          Array.isArray(s.items) &&
          s.items.length &&
          s.items.every(
            (i) =>
              ex(i.exerciseId) &&
              i.sets === ex(i.exerciseId).proposal.sets &&
              i.reps === ex(i.exerciseId).proposal.reps &&
              typeof i.checkText === 'string' &&
              Array.isArray(i.marks) &&
              i.marks.length <= i.sets * i.reps &&
              i.marks.every((m) => Object.hasOwn(icons, m)),
          );
        if (
          value.draft &&
          (!Number.isInteger(value.draft.cursor) || !value.draft.items?.[value.draft.cursor])
        )
          throw Error('sesión');
        if (
          value.version !== data.version ||
          !plan(value.level) ||
          !Array.isArray(value.sessions) ||
          !value.sessions.every(valid) ||
          (value.draft && !valid(value.draft))
        )
          throw Error('formato');
        db = value;
      }
    } catch {
      readOnly = true;
      warn(
        'No pude leer el historial. Este registro será temporal. Descárgalo desde Progreso antes de cerrar.',
      );
    }
    function store() {
      if (!readOnly) {
        try {
          localStorage.setItem(key, JSON.stringify(db));
        } catch {
          warn(
            'El navegador no pudo guardar los cambios. Descarga el registro en Progreso antes de cerrar.',
          );
        }
      }
      $('pending').hidden = !db.draft;
    }
    function go(hash) {
      if (location.hash === hash) render();
      else location.hash = hash;
    }
    function nMarks(s) {
      return s.items.reduce((n, i) => n + i.marks.length, 0);
    }
    function target(s) {
      return s.items.reduce((n, i) => n + i.sets * i.reps, 0);
    }
    function score(marks) {
      const yes = marks.filter((m) => m === 'yes').length,
        unsure = marks.filter((m) => m === 'unsure').length;
      const n = marks.length - unsure;
      return { yes, n, unsure, rate: n ? Math.round((100 * yes) / n) : null };
    }
    function summary(marks) {
      const v = score(marks);
      return (
        (v.n ? v.yes + ' de ' + v.n + (v.n === 1 ? ' evaluado' : ' evaluados') : 'Sin evaluar') +
        ' · ' +
        v.unsure +
        (v.unsure === 1 ? ' duda' : ' dudas')
      );
    }
    function sessionName(s) {
      return s.routineId
        ? data.routines.find((r) => r.id === s.routineId)?.name || 'Sesión'
        : ex(s.items[0].exerciseId).name;
    }
    function pickLevel() {
      return (
        '<select aria-label="Nivel de práctica" id="ct-level">' +
        data.routines
          .map(
            (r) =>
              '<option value="' +
              r.level +
              '" ' +
              (r.level === db.level ? 'selected' : '') +
              '>Nivel ' +
              r.level +
              ' · ' +
              r.name +
              '</option>',
          )
          .join('') +
        '</select>'
      );
    }
    function feature() {
      const d = db.draft,
        r = plan(db.level);
      const title = d ? sessionName(d) : 'Práctica semanal';
      const sub = (d ? d.items.map((i) => i.exerciseId) : r.exerciseIds)
        .map((id) => ex(id).name)
        .join(' · ');
      return (
        '<section class="feature"><div class="feature-copy"><div class="meta">' +
        (d ? '<span class="kicker">Práctica en curso</span>' : pickLevel()) +
        '</div><h3>' +
        title +
        '</h3><p>' +
        (d && d.items.length === 1 ? 'Sesión individual' : sub) +
        '</p><div class="meta"><button type="button" class="action" data-do="start">' +
        play +
        (d ? 'Continuar' : 'Empezar práctica') +
        '</button><span class="subtle">' +
        (d
          ? nMarks(d) + ' de ' + target(d) + ' intentos'
          : data.policy.suggestedMinutes.join('–') +
            ' min · ' +
            r.exerciseIds.reduce((sum, id) => sum + ex(id).proposal.sets * ex(id).proposal.reps, 0) +
            ' intentos') +
        '</span></div></div></section>'
      );
    }
    // Cada repetición empieza al terminar la primera demostración.
    const movies = {
      'swing-de-paulo': { time: '1:22' },
      'jon-rahm': { chapter: 0, time: '18 s', replay: 5.5 },
      pausa: { chapter: 18.2, time: '15 s', replay: 5.5 },
      checkpoint: { chapter: 32.7, time: '18 s', replay: 5.7 },
      pasito: { chapter: 50.8, time: '15 s', replay: 5.2 },
      columpio: { chapter: 65.9, time: '16 s', replay: 5.55 },
    };
    function watchButton(e, compact = false) {
      const id = e ? e.id : 'swing-de-paulo';
      const movie = movies[id];
      if (!movie) return '';
      const label = compact ? '' : (e ? 'Ver demostración' : 'Ver los cinco') + ' · ';
      const accessible = (compact ? 'Ver video de ' + e.name + ' · ' : label) + movie.time;
      return '<button type="button" class="' + (compact ? 'ct-clip' : 'ct-watch') +
        '" aria-label="' + safe(accessible) + '" aria-haspopup="dialog" aria-controls="ct-player" data-video="' +
        id + '">' + play + '<span>' + label + movie.time + '</span></button>';
    }

    // Un solo reproductor para la biblioteca, las fichas y la práctica.
    const viewer = document.createElement('dialog');
    viewer.id = 'ct-player';
    viewer.setAttribute('aria-labelledby', 'ct-movie-name');
    viewer.innerHTML =
      '<div class="ct-stage"><div class="ct-stage-head"><h4 id="ct-movie-name"></h4>' +
      '<button type="button" id="ct-dismiss" autofocus>Cerrar ×</button></div>' +
      '<video id="ct-film" controls playsinline preload="none" aria-labelledby="ct-movie-name"></video>' +
      '<div id="ct-context"></div>' +
      '<div class="ct-stage-tools"><button type="button" id="ct-restart">Desde el inicio</button>' +
      '<button type="button" id="ct-replay">Repetición guiada</button>' +
      '<p id="ct-video-error" role="alert" hidden>No se pudo reproducir. Revisa tu conexión o abre el MP4.</p>' +
      '<a id="ct-mp4" target="_blank" rel="noopener noreferrer">Abrir MP4 ↗</a></div></div>';
    root.append(viewer);
    const film = $('film');
    function playFrom(seconds) {
      if (film.error) film.load();
      film.currentTime = seconds;
      film.play().catch(() => {}); // Quedan disponibles los controles nativos si el navegador bloquea el inicio.
    }

    // El video conserva su posición al girar, plegar o cambiar de ventana.
    // El espacio disponible determina si al lado caben los pasos o el índice.
    const context = $('context');
    function videoGuide(exercise) {
      if (exercise) {
        context.innerHTML = '<div class="kicker">' + safe(exercise.focus) + '</div>' +
          '<ol class="steps">' + exercise.steps.map((step) => '<li>' + safe(step) + '</li>').join('') + '</ol>';
        return;
      }
      context.innerHTML = '<div class="kicker">Ir al ejercicio</div>' +
        list.map((item) => {
          const t = movies[item.id].chapter;
          return '<button type="button" data-chapter="' + t + '">' +
            '<span>' + safe(item.name) + '</span><span>' + Math.floor(t / 60) + ':' +
            pad(Math.floor(t % 60)) + '</span></button>';
        }).join('');
    }
    context.addEventListener('click', (event) => {
      const target = event.target.closest('[data-chapter]');
      if (target) playFrom(Number(target.dataset.chapter));
    });
    film.addEventListener('timeupdate', () => {
      if (!viewer.open || !$('replay').hidden) return;
      const chapters = context.querySelectorAll('[data-chapter]');
      chapters.forEach((button, index) => {
        const next = chapters[index + 1];
        const current = film.currentTime >= Number(button.dataset.chapter) &&
          (!next || film.currentTime < Number(next.dataset.chapter));
        if (current) button.setAttribute('aria-current', 'time');
        else button.removeAttribute('aria-current');
      });
    });
    function watch(id) {
      if (!Object.hasOwn(movies, id)) return;
      const movie = movies[id];
      $('movie-name').textContent = ex(id)?.name || 'Los cinco ejercicios';
      videoGuide(ex(id));
      $('video-error').hidden = true;
      $('replay').hidden = movie.replay == null;
      $('replay').onclick = () => playFrom(movie.replay);
      const url = '/videos/trainer/' + id + '.mp4?v=20';
      $('mp4').href = url;
      film.src = url;
      viewer.showModal();
      context.scrollTop = 0;
      film.play().catch(() => {});
    }
    $('restart').onclick = () => playFrom(0);
    $('dismiss').onclick = () => viewer.close();
    film.onerror = () => {
      if (viewer.open && film.hasAttribute('src')) $('video-error').hidden = false;
    };
    film.onplaying = () => { $('video-error').hidden = true; };
    viewer.addEventListener('click', (e) => {
      if (e.target === viewer) viewer.close();
    });
    viewer.addEventListener('close', () => {
      if (viewer.open) return;
      film.pause();
      film.removeAttribute('src');
      film.load();
    });
    function closeVideo() {
      if (viewer.open) viewer.close();
    }
    window.addEventListener('hashchange', closeVideo);
    window.addEventListener('pagehide', closeVideo);

    // Las clases se pueden consultar sin sumar intentos a la sesión.
    function clubLesson(slug, title) {
      return (
        '<a class="ct-driver" href="/videos/trainer/' + slug + '/">' +
        '<img src="/img/trainer-' + slug + '.jpg" width="416" height="288" alt="">' +
        '<span><span class="kicker">Clase · 3:56</span><strong>' + title + '</strong>' +
        '<span class="subtle">8 fases en cámara lenta</span></span>' +
        '<span class="ct-driver-play" aria-hidden="true">' + play + '</span></a>'
      );
    }

    function library() {
      return (
        '<div class="ct-library">' + feature() +
        '<section class="ct-catalog">' +
        clubLesson('m4', 'Driver M4') + clubLesson('qi4d-max', 'Madera 3 · Qi4D Max') +
        '<div class="head ct-videos"><h4>Los cinco ejercicios</h4>' + watchButton() + '</div><div class="sheet">' +
        list
          .map(
            (e) =>
              '<div class="ct-exercise">' + watchButton(e, true) +
              '<a class="row" href="#trainer/ficha/' +
              e.id +
              '"><span class="num">' +
              pad(e.order) +
              '</span><strong>' +
              e.name +
              '</strong><span class="ct-focus">' +
              e.focus +
              '</span><span class="level"><i aria-hidden="true" class="' +
              (e.proposal.difficulty === 'Inicial' ? '' : 'high') +
              '"></i>' +
              e.proposal.difficulty +
              '</span><span class="stat">' +
              e.proposal.sets +
              ' × ' +
              e.proposal.reps +
              '</span>' +
              next +
              '</a></div>',
          )
          .join('') +
        '</div></section>' +
        '<details><summary>Cómo usar los tres niveles</summary><p>Elige una práctica por semana antes de tu ronda o entre rondas. Haz una serie por ejercicio, por separado. También puedes elegir solo una ficha.</p>' +
        data.routines
          .map((r) => '<p><b>Nivel ' + r.level + ' · ' + r.name + '</b><br>' + r.intent + '</p>')
          .join('') +
        '<p>Si marcas al menos cuatro «Sí» en cada serie de cinco, puedes probar el siguiente nivel. El cambio es opcional. Los ejercicios siempre están disponibles.</p></details></div>'
      );
    }
    function steps(e) {
      return (
        watchButton(e) +
        '<h4>Pasos</h4><ol class="steps">' + e.steps.map((t) => '<li>' + t + '</li>').join('') + '</ol>'
      );
    }
    function doubt(e) {
      return '<p class="doubt"><b>Qué falta aclarar</b><br>' + e.proposal.uncertainty + '</p>';
    }
    function title(e) {
      return (
        '<div class="title"><div class="kicker">Ejercicio ' +
        pad(e.order) +
        ' de 05 · ' +
        e.proposal.difficulty +
        '</div><h3>' +
        e.name +
        '</h3><p class="lead">' +
        e.objective[0].toUpperCase() +
        e.objective.slice(1) +
        '</p></div>'
      );
    }
    function detail(e) {
      const p = e.proposal;
      return (
        '<a class="link" href="#trainer">← Biblioteca</a>' +
        title(e) +
        '<div class="boxes"><div class="stack"><section class="panel">' +
        steps(e) +
        '<details><summary>Instrucción original</summary><p>' +
        safe(e.instruction) +
        '</p></details></section>' +
        '<section class="panel"><h3>En el reel · <span class="time">00:' +
        pad(e.referenceSecond) +
        '</span></h3><p>' +
        e.observation +
        '</p><a href="' +
        data.source.url +
        '" target="_blank" rel="noopener noreferrer">Abrir el reel completo ↗</a></section></div>' +
        '<div class="stack"><section class="panel check"><div class="kicker">Práctica sugerida · ' +
        p.sets +
        ' × ' +
        p.reps +
        '</div><p class="ask">' +
        p.check +
        '</p>' +
        (db.draft
          ? '<a class="action" href="#trainer/sesion">Retomar sesión pendiente</a><p class="subtle">Guarda o descarta la sesión abierta para iniciar otra.</p>'
          : '<button type="button" class="action" data-do="single" data-id="' +
            e.id +
            '">' +
            play +
            'Practicar este ejercicio</button>') +
        doubt(e) +
        '</section><section class="panel"><dl><dt>Equipo de la demostración</dt><dd>' +
        e.equipment[0] +
        ' y ' +
        e.equipment[1].toLowerCase() +
        '. Sin número de palo indicado.</dd><dt>Falla que busca corregir</dt><dd>' +
        p.fault +
        '</dd><dt>Errores a evitar</dt></dl><ul>' +
        p.errors.map((t) => '<li>' + t + '</li>').join('') +
        '</ul></section></div></div>'
      );
    }
    function start(id) {
      if (!db.draft) {
        const r = plan(db.level);
        const itemIds = id ? [id] : r.exerciseIds;
        db.draft = {
          id: crypto.randomUUID(),
          playerId: db.playerId,
          routineId: id ? null : r.id,
          startedAt: new Date().toISOString(),
          localDay: day(new Date()),
          endedAt: null,
          status: 'draft',
          note: '',
          cursor: 0,
          items: itemIds.map((eid, j) => {
            const p = ex(eid).proposal;
            return {
              id: crypto.randomUUID(),
              position: j + 1,
              exerciseId: eid,
              sets: p.sets,
              reps: p.reps,
              checkText: p.check,
              version: data.version,
              marks: [],
            };
          }),
        };
        store();
      }
      go('#trainer/sesion');
    }
    function session() {
      const d = db.draft;
      if (!d)
        return (
          feature() +
          '<section class="panel ct-intro"><h4>Una práctica semanal</h4><p>' +
          plan(db.level).intent +
          '</p><p>Marca «Sí», «No» o «Tengo duda» después de cada intento. Puedes salir y volver a esta pestaña para continuar.</p><a href="#trainer" class="link">Elegir un solo ejercicio ' +
          next +
          '</a></section>'
        );
      const item = d.items[d.cursor],
        e = ex(item.exerciseId);
      const n = item.marks.length,
        limit = item.sets * item.reps,
        done = n === limit,
        more = d.cursor < d.items.length - 1;
      const question =
        '<div class="kicker">' +
        (done ? 'Serie completa' : 'Intento ' + (n + 1) + ' de ' + limit) +
        '</div><p class="ask">' +
        safe(item.checkText) +
        '</p>';
      const boxes = Array.from({ length: limit }, (_, j) => {
        const m = item.marks[j];
        return (
          '<span class="mark ' +
          (m || (j === n ? 'current' : '')) +
          '" aria-label="Intento ' +
          (j + 1) +
          ' · ' +
          (names[m] || 'pendiente') +
          '">' +
          (icons[m] || j + 1) +
          '</span>'
        );
      }).join('');
      const buttons = done
        ? '<button type="button" class="action" data-do="' +
          (more ? 'next' : 'save') +
          '">' +
          (more ? 'Siguiente · ' + ex(d.items[d.cursor + 1].exerciseId).name : 'Guardar sesión') +
          '</button>'
        : '<div class="answers">' +
          Object.entries(names)
            .map(
              ([k, v]) =>
                '<button type="button" data-do="mark" data-value="' +
                k +
                '" class="' +
                k +
                '">' +
                v +
                '</button>',
            )
            .join('') +
          '</div>';
      return (
        '<div class="line"><span class="kicker">Ejercicio ' +
        (d.cursor + 1) +
        ' de ' +
        d.items.length +
        '</span><a class="link" href="#trainer">Pausar y salir</a></div><h3>' +
        e.name +
        '</h3>' +
        '<div class="boxes play"><section class="panel">' +
        steps(e) +
        doubt(e) +
        '</section>' +
        '<div class="stack"><section class="panel check">' +
        question +
        '<div class="rail">' +
        boxes +
        '</div>' +
        buttons +
        '<div class="controls"><button type="button" class="link" data-do="undo" ' +
        (!n && !d.cursor ? 'disabled' : '') +
        '>↶ Deshacer</button><span class="subtle">' +
        summary(item.marks) +
        '</span></div></section>' +
        '<section class="panel"><label for="ct-memo">Nota de la sesión</label><textarea rows="2" id="ct-memo" maxlength="240" placeholder="¿Qué sentiste?">' +
        safe(d.note) +
        '</textarea><div class="controls">' +
        (nMarks(d) < target(d) && nMarks(d) > 0
          ? '<button type="button" class="link" data-do="save">Guardar parcial · ' +
            nMarks(d) +
            '/' +
            target(d) +
            '</button>'
          : '') +
        '<button type="button" class="link" data-do="discard">Descartar sesión</button></div></section></div></div>'
      );
    }
    function save() {
      const d = db.draft;
      if (!d || !nMarks(d)) return;
      d.status = nMarks(d) === target(d) ? 'complete' : 'partial';
      d.endedAt = new Date().toISOString();
      d.localDay = day(new Date());
      delete d.cursor;
      if (!db.sessions.some((s) => s.id === d.id)) db.sessions.push(d);
      db.draft = null;
      store();
      go('#trainer/progreso');
    }
    function weeks() {
      const monday = new Date();
      monday.setHours(12, 0, 0, 0);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 21);
      return (
        '<div class="weeks">' +
        Array.from({ length: 4 }, () => {
          const start = day(monday);
          monday.setDate(monday.getDate() + 7);
          const end = day(monday),
            active = db.sessions.some((s) => s.localDay >= start && s.localDay < end);
          return (
            '<div class="week ' +
            (active ? 'active' : '') +
            '">' +
            localDate(start) +
            '<br>' +
            (active ? '✓ Práctica' : '—') +
            '</div>'
          );
        }).join('') +
        '</div>'
      );
    }
    function progress() {
      const history = db.sessions.slice().reverse(),
        last = history[0];
      const header =
        '<div class="progress-head"><h3>Mi progreso</h3>' +
        (last || db.draft
          ? '<button type="button" class="link" data-do="export">Descargar registro ↓</button>'
          : '') +
        '</div>';
      if (!last)
        return (
          header +
          '<div class="panel"><h4>Tu primera práctica</h4><p>Guarda una serie o una sesión parcial para ver tus resultados por ejercicio.</p><a class="action" href="' +
          (db.draft ? '#trainer/sesion' : '#trainer') +
          '">' +
          (db.draft ? 'Continuar sesión' : 'Elegir práctica') +
          '</a></div>'
        );
      const first = last.routineId ? data.routines.find((r) => r.id === last.routineId) : null;
      const ready =
        first &&
        last.status === 'complete' &&
        last.items.every((i) => score(i.marks).yes >= data.policy.minYesPerExercise);
      const uncertain = last.items
        .filter((i) => score(i.marks).unsure > 0)
        .sort((a, b) => score(b.marks).unsure - score(a.marks).unsure)[0];
      const fallback = uncertain
        ? 'La próxima vez, vuelve a ' +
          ex(uncertain.exerciseId).name +
          ' y revisa el segundo ' +
          ex(uncertain.exerciseId).referenceSecond +
          ' del reel.'
        : last.status === 'partial'
          ? 'Tu práctica parcial ya cuenta. La próxima vez puedes elegir una sola ficha.'
          : first
            ? 'Repite el nivel cuando quieras. La meta sugerida es marcar cuatro «Sí» en cada serie.'
            : 'Ya guardaste una serie individual. La próxima vez puedes repetirla o probar una práctica de dos ejercicios.';
      const suggestion = ready
        ? first.level < 3
          ? 'Ya marcaste al menos cuatro «Sí» por ejercicio. Puedes elegir el nivel ' +
            (first.level + 1) +
            ' en la biblioteca.'
          : 'Completaste el nivel 3 con al menos cuatro «Sí» por serie. Elige qué quieres repetir la próxima semana.'
        : fallback;
      const measures = list
        .map((e) => {
          const rows = history.flatMap((s) =>
            s.items.filter((i) => i.exerciseId === e.id && i.version === data.version && i.marks.length),
          );
          if (!rows.length) return '';
          const marks = rows.flatMap((i) => i.marks),
            v = score(marks);
          return (
            '<div class="measure"><div class="line"><strong>' +
            e.name +
            '</strong><span class="stat">' +
            (v.rate === null ? 'Sin evaluar' : v.rate + ' %') +
            '</span></div><div class="meter"><div style="width:' +
            (v.rate || 0) +
            '%"></div></div><p class="subtle">' +
            marks.length +
            (marks.length === 1 ? ' intento · ' : ' intentos · ') +
            summary(marks) +
            '</p>' +
            (rows.length >= 2
              ? '<p class="subtle">Última serie · ' +
                summary(rows[0].marks) +
                '<br>Anterior · ' +
                summary(rows[1].marks) +
                '</p>'
              : '') +
            '</div>'
          );
        })
        .join('');
      const log = history
        .map(
          (s, j) =>
            '<details ' +
            (j ? '' : 'open') +
            '><summary>' +
            localDate(s.localDay) +
            ' · ' +
            sessionName(s) +
            ' · ' +
            nMarks(s) +
            '/' +
            target(s) +
            (s.status === 'partial' ? ' · parcial' : '') +
            '</summary>' +
            s.items
              .filter((i) => i.marks.length)
              .map(
                (i) =>
                  '<p><b>' +
                  ex(i.exerciseId).name +
                  '</b><br><span class="stat">' +
                  i.marks.map((m) => icons[m]).join(' ') +
                  '</span> · ' +
                  summary(i.marks) +
                  '</p>',
              )
              .join('') +
            (s.note ? '<p class="note">' + safe(s.note) + '</p>' : '') +
            '</details>',
        )
        .join('');
      return (
        header +
        '<div class="boxes"><div class="stack"><section class="panel check"><h4>Últimas cuatro semanas</h4>' +
        weeks() +
        '<p>' +
        suggestion +
        '</p><a href="#trainer" class="link">Elegir práctica ' +
        next +
        '</a></section><section class="panel"><h4>Historial</h4>' +
        log +
        '</section></div><section class="panel"><h4>Por ejercicio</h4><p class="subtle">Porcentaje de «Sí» entre tus respuestas «Sí» y «No». Las dudas cuentan como intentos. Son tus sensaciones, sin medición automática del swing.</p>' +
        measures +
        '</section></div>'
      );
    }
    function render(reset = true) {
      const [, route, slug] = location.hash.split('/');
      const tab = route === 'sesion' || route === 'progreso' ? route : 'biblioteca';
      root.querySelectorAll('.ct-tabs a').forEach((a) => {
        if (a.hash === (tab === 'biblioteca' ? '#trainer' : '#trainer/' + tab))
          a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      });
      $('pending').hidden = !db.draft;
      app.innerHTML =
        tab === 'sesion'
          ? session()
          : tab === 'progreso'
            ? progress()
            : route === 'ficha' && ex(slug)
              ? detail(ex(slug))
              : library();
      if (reset) {
        app.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
    }
    window.addEventListener('online', () => {
      app.querySelectorAll('.ct-driver .subtle').forEach((label) => {
        label.textContent = '8 fases en cámara lenta';
      });
    });
    app.addEventListener('change', (ev) => {
      if (ev.target.id === 'ct-level') {
        db.level = Number(ev.target.value);
        store();
        render(false);
        $('level').focus({ preventScroll: true });
      }
    });
    app.addEventListener('input', (ev) => {
      if (ev.target.id === 'ct-memo' && db.draft) {
        db.draft.note = ev.target.value;
        store();
      }
    });
    app.addEventListener('click', (ev) => {
      if (ev.target.closest('.ct-driver') && navigator.onLine === false) {
        ev.preventDefault();
        const label = ev.target.closest('.ct-driver').querySelector('.subtle');
        label.textContent = 'Conéctate a internet para ver la clase';
        $('live').textContent = label.textContent;
        return;
      }
      const button = ev.target.closest('[data-video]');
      if (button) return watch(button.dataset.video);
      const b = ev.target.closest('[data-do]');
      if (!b) return;
      const op = b.dataset.do;
      if (op === 'start' || op === 'single') {
        start(b.dataset.id);
        return;
      }
      if (op === 'export') {
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' }),
        );
        const a = document.createElement('a');
        a.href = url;
        a.download = 'practica-de-swing-' + day(new Date()) + '.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
        return;
      }
      const d = db.draft;
      if (!d) return;
      const i = d.items[d.cursor];
      if (op === 'discard') {
        if (
          (!nMarks(d) && !d.note.trim()) ||
          confirm('¿Descartar la sesión en curso y su nota? Tus sesiones guardadas se conservan.')
        ) {
          db.draft = null;
          store();
          go('#trainer');
        }
        return;
      }
      if (op === 'save') {
        save();
        return;
      }
      if (op === 'mark' && i.marks.length < i.sets * i.reps && Object.hasOwn(icons, b.dataset.value)) {
        i.marks.push(b.dataset.value);
      }
      if (op === 'undo') {
        if (!i.marks.length && d.cursor) d.cursor--;
        d.items[d.cursor].marks.pop();
      }
      if (op === 'next' && d.cursor < d.items.length - 1) d.cursor++;
      store();
      render(op === 'next' || i !== d.items[d.cursor]);
      if (op === 'mark' || op === 'undo') {
        $('live').textContent = nMarks(d) + ' de ' + target(d) + ' intentos registrados.';
        if (ev.detail === 0)
          (
            app.querySelector('[data-value="' + b.dataset.value + '"]') ||
            app.querySelector('[data-do="mark"],[data-do="next"],[data-do="save"]')
          )?.focus({ preventScroll: true });
      }
    });
    return render;
  }
})();
