(() => {
  // === НАСТРОЙКИ ===
  const SUPABASE_URL = 'https://qucuhhrnlmdgpknyhqci.supabase.co';  // пусто = демо-режим
  const SUPABASE_KEY = 'sb_publishable_VyjNh6QnsACtRRzZjY74xg_J3E7NGCk';  // только anon / publishable ключ!
  const APPLY_END  = new Date('2030-01-01T00:00:00+03:00');
  const VOTE_START = new Date('2020-01-01T00:00:00+03:00');
  const VOTE_END   = new Date('2030-01-01T00:00:00+03:00');

  const DEMO = !SUPABASE_URL;
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const noms = [
    ['Best Build', 'Карты, модели и атмосфера.'],
    ['Best Script', 'Механики и чистый код на Lua.'],
    ['Most Original', 'Самая свежая идея.'],
    ['Best Experience', 'Удобство и впечатления игрока.']
  ];
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const read = (k, def) => JSON.parse(localStorage.getItem(k)) ?? def;
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const voted = i => read('blox-voted', {})[i] !== undefined;
  const pad = n => String(n).padStart(2, '0');
  let projects = [], current = 0, filter = -1;

  let device = read('blox-device', null);
  if (!device) {
    device = '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
    save('blox-device', device);
  }

  // === ДАННЫЕ ===
  async function api(path, body) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: body && JSON.stringify(body)
    });
    if (!res.ok) {
      if (res.status !== 409) alert(res.status + ': ' + await res.text());
      throw new Error(res.status);
    }
    return body ? null : res.json();
  }

  async function loadProjects() {
    try {
      projects = DEMO ? read('blox-projects', []) : await api('projects?select=*&order=id');
      renderProjects();
      await renderResults();
    } catch {
      $('#projectList').innerHTML = '<p class="lead">Не удалось загрузить данные. Обновите страницу.</p>';
    }
  }

  // === ОТРИСОВКА ===
  function renderNoms() {
    $('#nomGrid').innerHTML = noms.map(([t, d], i) => `
      <article class="card">
        <div class="card-media" style="--a:${45 + i * 30}deg"><span class="card-num">${pad(i + 1)}</span></div>
        <div class="card-content">
          <div><h3>${t}</h3><p>${d}</p></div>
          <button class="vote-btn ${voted(i) ? 'voted' : ''}" data-vote="${i}">${voted(i) ? 'Вы проголосовали' : 'Голосовать →'}</button>
        </div>
      </article>`).join('');
  }

  function renderProjects() {
    const list = projects.filter(p => filter < 0 || p.nom === filter);
    $('#projectList').innerHTML = list.length ? list.map(p => `
      <article class="project">
        <small>${noms[p.nom][0]}</small>
        <h3>${esc(p.title)}</h3>
        <p class="by">Автор: ${esc(p.author)}</p>
        <p>${esc(p.about)}</p>
        <a class="cta" href="${esc(p.url)}" target="_blank" rel="noopener">Открыть игру</a>
      </article>`).join('') : '<p class="lead">Пока нет проектов. Станьте первым!</p>';
  }

  async function renderResults() {
    const box = $('#resultList');
    if (DEMO || Date.now() < VOTE_END) {
      box.innerHTML = '<p class="lead">Победители появятся после окончания голосования.</p>';
      return;
    }
    const totals = await api('rpc/results', {}).then(() => null).catch(() => null);
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/results`, { headers: { apikey: SUPABASE_KEY } });
    const rows = totals || await res.json();
    box.innerHTML = noms.map(([name], i) => {
      const top = projects.filter(p => p.nom === i)
        .map(p => ({ ...p, total: rows.find(r => r.project_id === p.id)?.total || 0 }))
        .sort((a, b) => b.total - a.total)[0];
      return `<article class="project"><small>${name}</small><h3>${top?.total ? esc(top.title) : 'Нет победителя'}</h3><p>${top?.total ? `${esc(top.author)} · голосов: ${top.total}` : ''}</p></article>`;
    }).join('');
  }

  function show(i) {
    current = (i + 4) % 4;
    $('#heroTitle').innerHTML = `<span>${noms[current][0]}</span>`;
    $('#heroNum').textContent = $('#heroCount').textContent = pad(current + 1);
    $('#heroTotal').textContent = '/ 04';
    $('#heroVote').textContent = voted(current) ? 'Вы проголосовали' : 'Голосовать';
    $$('.dot').forEach((d, j) => d.classList.toggle('active', j === current));
  }

  function tick() {
    const now = Date.now();
    const [label, date] = now < VOTE_START ? ['До голосования', VOTE_START]
      : now < VOTE_END ? ['До конца голосования', VOTE_END] : ['Голосование завершено', null];
    const s = date ? Math.floor((date - now) / 1000) : 0;
    $('#timerLabel').textContent = label;
    $('#timer').textContent = date
      ? `${Math.floor(s / 86400)}д ${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : '🏆';
  }

  // === ОКНА ===
  function openModal(title, html) {
    $('#modalBody').innerHTML = `<div class="modal-header"><h2 id="modalTitle">${title}</h2></div>${html}`;
    $('#modal').hidden = false;
    document.body.classList.add('no-scroll');
    $('#modalClose').focus();
  }
  function closeModal() {
    $('#modal').hidden = true;
    document.body.classList.remove('no-scroll');
  }
  const message = (title, text) => openModal(title, `<div class="info-content"><p>${text}</p></div>`);

  function openApply() {
    if (!DEMO && Date.now() >= APPLY_END) return message('Приём закрыт', 'Ждём вас в следующем сезоне.');
    openModal('Подать проект', `
      <form class="vote-form" id="applyForm">
        <div class="form-group"><label>Номинация</label><select name="nom">${noms.map((n, i) => `<option value="${i}">${n[0]}</option>`).join('')}</select></div>
        <div class="form-group"><label>Название игры</label><input name="title" minlength="2" maxlength="50" required></div>
        <div class="form-group"><label>Ваш ник в Roblox</label><input name="author" minlength="3" maxlength="20" required></div>
        <div class="form-group"><label>Ссылка на игру</label><input name="url" type="url" placeholder="https://www.roblox.com/games/..." pattern="https://(www\\.)?roblox\\.com/.*" required></div>
        <div class="form-group"><label>Описание</label><textarea name="about" maxlength="300" rows="3" required></textarea></div>
        <p class="vote-error" hidden></p>
        <button class="submit-btn">Отправить</button>
      </form>`);
  }

  function openVote(nom) {
    if (voted(nom)) return message('Голос уже принят', 'В этой номинации можно голосовать один раз.');
    if (!DEMO && (Date.now() < VOTE_START || Date.now() >= VOTE_END)) return message('Голосование закрыто', 'Следите за таймером на сайте.');
    const list = projects.filter(p => p.nom === nom);
    if (!list.length) return message(noms[nom][0], 'В этой номинации пока нет участников.');
    openModal(noms[nom][0], `
      <form class="vote-form" id="voteForm" data-nom="${nom}">
        ${list.map(p => `<label class="choice"><input type="radio" name="project" value="${p.id}" required><span><b>${esc(p.title)}</b> · ${esc(p.author)}</span></label>`).join('')}
        <p class="vote-error" hidden></p>
        <button class="submit-btn">Проголосовать</button>
      </form>`);
  }

  async function submit(form) {
    const data = Object.fromEntries(new FormData(form));
    const button = form.querySelector('.submit-btn');
    const error = form.querySelector('.vote-error');
    button.disabled = true;
    error.hidden = true;
    try {
      if (form.id === 'applyForm') {
        for (const k in data) data[k] = data[k].trim();
        data.nom = Number(data.nom);
        if (DEMO) save('blox-projects', [...read('blox-projects', []), { ...data, id: Date.now() }]);
        else await api('projects', data);
        message('Заявка принята', DEMO ? 'Демо-режим: проект сразу добавлен на сайт.' : 'Проект появится после проверки.');
        await loadProjects();
      } else {
        const nom = Number(form.dataset.nom);
        if (!DEMO) {
          await api('votes', { nom, project_id: Number(data.project), device })
            .catch(e => { if (e.message !== '409') throw e; });
        }
        save('blox-voted', { ...read('blox-voted', {}), [nom]: data.project });
        renderNoms();
        show(current);
        message('Голос принят', 'Спасибо за участие!');
      }
    } catch {
      error.textContent = 'Не удалось отправить. Проверьте данные и интернет.';
      error.hidden = false;
      button.disabled = false;
    }
  }

  // === СОБЫТИЯ ===
  const CONTACT = '@venux14567 - Discord'; // впишите свой контакт
  const section = (title, text) => `<h3>${title}</h3><p>${text}</p>`;
  const info = {
    rules: ['Правила', [
      section('1. Общие положения', 'B.L.O.X. Awards — фанатская премия для разработчиков Roblox Studio. Она не связана с Roblox Corporation и не одобрена ею. Участие и голосование бесплатны.'),
      section('2. Участники', 'Подать проект может автор игры или представитель команды с согласия всех её участников. Участники младше 13 лет участвуют с разрешения родителей или законных представителей.'),
      section('3. Требования к проекту', 'Игра должна быть опубликована в Roblox, открываться по указанной ссылке и соответствовать правилам платформы. Чужие работы, копии игр и использование материалов без разрешения запрещены.'),
      section('4. Подача заявки', 'Нужно указать номинацию, название, ник автора, ссылку и описание. Организаторы проверяют заявку перед публикацией и могут её отклонить.'),
      section('5. Голосование', 'В каждой номинации можно отдать один голос. Отменить или изменить его нельзя. Накрутка, боты и покупка голосов запрещены.'),
      section('6. Победители', 'Побеждает проект с наибольшим числом голосов в номинации. При равенстве побеждает поданный раньше. Результаты публикуются после окончания голосования.'),
      section('7. Нарушения', 'За нарушение правил организаторы могут удалить проект, аннулировать голоса или лишить победы.'),
      section('8. Изменения', 'Организаторы могут изменить сроки и правила, сообщив об этом на сайте.'),
      section('9. Контакты', CONTACT)
    ].join('')],

    privacy: ['Политика конфиденциальности', [
      section('1. Какие данные мы получаем', 'Из заявки: ник, название игры, ссылку, описание и номинацию. При голосовании: выбранный проект и случайный идентификатор браузера.'),
      section('2. Зачем они нужны', 'Чтобы публиковать проекты, считать голоса и защищаться от повторного голосования.'),
      section('3. Что видят другие', 'Данные одобренных заявок доступны всем посетителям. Отдельные голоса на сайте не публикуются.'),
      section('4. Где хранятся данные', 'В базе сервиса Supabase. В вашем браузере (localStorage) сохраняются идентификатор и отметки о голосовании.'),
      section('5. Сторонние сервисы', 'Сайт использует Supabase и Google Fonts. Они могут получать технические данные, например IP-адрес и сведения о браузере.'),
      section('6. Передача и реклама', 'Мы не продаём данные и не используем их для рекламы.'),
      section('7. Срок хранения', 'До окончания сезона и подведения итогов. Сведения о победителях могут оставаться в зале славы.'),
      section('8. Ваши права', 'Вы можете попросить показать, исправить или удалить ваши данные. Напишите нам: ' + CONTACT),
      section('9. Дети', 'Не указывайте в заявке настоящее имя, адрес, телефон и другие личные сведения. Младшим участникам нужно разрешение родителей.')
    ].join('')]
  };
  $('#dots').innerHTML = noms.map((n, i) => `<button class="dot" data-slide="${i}" aria-label="${n[0]}"></button>`).join('');
  $('#prev').textContent = '←';
  $('#prev').style.transform = 'none';
  $('#filters').innerHTML = ['Все', ...noms.map(n => n[0])]
    .map((t, i) => `<button class="cta ${i ? '' : 'cta--fill'}" data-filter="${i - 1}">${t}</button>`).join('');

  document.addEventListener('click', e => {
    if (e.target.id === 'modal') return closeModal();
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (b.id === 'prev') show(current - 1);
    if (b.id === 'next') show(current + 1);
    if (b.id === 'heroVote') openVote(current);
    if (b.id === 'modalClose') closeModal();
    if (d.slide) show(Number(d.slide));
    if (d.vote) openVote(Number(d.vote));
    if (d.info === 'apply') openApply();
    else if (d.info) message(...info[d.info]);
    if (d.filter) {
      filter = Number(d.filter);
      $$('[data-filter]').forEach(x => x.classList.toggle('cta--fill', x === b));
      renderProjects();
    }
  });
  document.addEventListener('submit', e => { e.preventDefault(); submit(e.target); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

  renderNoms();
  show(0);
  tick();
  setInterval(tick, 1000);
  loadProjects();

  document.documentElement.classList.add('js');
  const io = new IntersectionObserver(list => list.forEach(x => {
    if (!x.isIntersecting) return;
    x.target.classList.add(x.target.dataset.reveal || 'in');
    io.unobserve(x.target);
  }), { threshold: 0.1 });
  $$('.rv, [data-reveal]').forEach(el => io.observe(el));
})();