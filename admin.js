(() => {
  const URL_ = 'https://qucuhhrnlmdgpknyhqci.supabase.co';
  const KEY  = 'sb_publishable_VyjNh6QnsACtRRzZjY74xg_J3E7NGCk';
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const noms = ['Best Build', 'Best Script', 'Most Original', 'Best Experience'];

  let token = '';
  let projects = [];
  let counts = [];
  const state = { search: '', status: 'all', nom: -1, sort: 'pending' };

  async function api(path, method = 'GET', body) {
    const res = await fetch(URL_ + path, {
      method,
      headers: { apikey: KEY, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body)
    });
    const text = await res.text();
    if (!res.ok) throw new Error(res.status === 401 ? 'Сессия истекла, обновите страницу' : text);
    return text ? JSON.parse(text) : null;
  }
  const rpc = (name, args = {}) => api('/rest/v1/rpc/' + name, 'POST', args);
  const votesOf = id => counts.find(c => String(c.project_id) === String(id))?.total || 0;

  // === ОТРИСОВКА ===
  function renderStats() {
    const total = projects.length;
    const approved = projects.filter(p => p.approved).length;
    const pending = total - approved;
    const votes = counts.reduce((s, c) => s + (Number(c.total) || 0), 0);
    $('#stats').innerHTML = [
      ['Всего проектов', total],
      ['Опубликовано', approved],
      ['На проверке', pending],
      ['Всего голосов', votes]
    ].map(([label, value]) => `
      <div class="admin-stat"><b>${value}</b><small>${label}</small></div>
    `).join('');
  }

  function renderNomFilter() {
    const sel = $('#nomFilter');
    if (sel.options.length > 1) return; // уже заполнен
    sel.innerHTML = '<option value="-1">Все номинации</option>' +
      noms.map((n, i) => `<option value="${i}">${n}</option>`).join('');
  }

  function filteredProjects() {
    const q = state.search.trim().toLowerCase();
    let list = projects.filter(p => {
      if (state.status === 'pending' && p.approved) return false;
      if (state.status === 'approved' && !p.approved) return false;
      if (state.nom >= 0 && Number(p.nom) !== state.nom) return false;
      if (q && !(`${p.title} ${p.author}`.toLowerCase().includes(q))) return false;
      return true;
    });
    list = [...list].sort((a, b) => {
      switch (state.sort) {
        case 'pending':
          if (a.approved !== b.approved) return a.approved ? 1 : -1;
          return b.id - a.id;
        case 'votes': return votesOf(b.id) - votesOf(a.id);
        case 'title': return String(a.title).localeCompare(String(b.title), 'ru');
        case 'old':   return a.id - b.id;
        default:      return b.id - a.id;
      }
    });
    return list;
  }

  function renderProjects() {
    const list = filteredProjects();
    $('#countLabel').textContent = `${list.length} из ${projects.length}`;
    if (!list.length) {
      $('#list').innerHTML = '<p class="admin-empty">Ничего не найдено.</p>';
      return;
    }
    $('#list').innerHTML = list.map(p => `
      <article class="project">
        <div class="project-meta">
          <span>${noms[p.nom] ?? '—'}</span>
          <span class="badge ${p.approved ? 'badge--ok' : 'badge--wait'}">${p.approved ? 'Опубликован' : 'На проверке'}</span>
        </div>
        <h3>${esc(p.title)}</h3>
        <p class="by">${esc(p.author)} · голосов: ${votesOf(p.id)}</p>
        <p>${esc(p.about)}</p>
        <a class="footer-link" href="${esc(p.url)}" target="_blank" rel="noopener">Открыть игру</a>
        <div class="project-actions">
          <button class="cta cta--fill" data-act="toggle" data-id="${p.id}" data-on="${p.approved}">${p.approved ? 'Скрыть' : 'Одобрить'}</button>
          <button class="cta" data-act="delete" data-id="${p.id}">Удалить</button>
        </div>
      </article>`).join('');
  }

  function renderLeaderboard() {
    const top = [...projects]
      .filter(p => p.approved)
      .map(p => ({ ...p, total: votesOf(p.id) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
    if (!top.length) {
      $('#leaderboard').innerHTML = '<p class="admin-empty">Пока нет опубликованных проектов.</p>';
      return;
    }
    $('#leaderboard').innerHTML = top.map((p, i) => `
      <article class="project">
        <span class="badge">#${i + 1}</span>
        <h3>${esc(p.title)}</h3>
        <p class="by">${esc(p.author)}</p>
        <div class="project-meta">
          <span>${noms[p.nom] ?? '—'}</span>
          <span>голосов: ${p.total}</span>
        </div>
      </article>`).join('');
  }

  async function load() {
    const role = await rpc('my_role');
    if (!role) throw new Error('У этого аккаунта нет доступа');
    $('#login').hidden = true;
    $('#panel').hidden = false;
    $('#who').textContent = role === 'owner' ? 'Вы создатель' : 'Вы админ';

    const [p, c] = await Promise.all([
      api('/rest/v1/projects?select=*&order=id'),
      rpc('admin_counts')
    ]);
    projects = p || [];
    counts = Array.isArray(c) ? c : [];

    renderNomFilter();
    renderStats();
    renderProjects();
    renderLeaderboard();

    $('#team').hidden = role !== 'owner';
    if (role === 'owner') {
      const admins = await rpc('list_admins');
      $('#admins').innerHTML = (admins || []).map(a => `
        <article class="project">
          <div class="project-meta">
            <span class="badge ${a.role === 'owner' ? 'badge--ok' : ''}">${a.role === 'owner' ? 'Создатель' : 'Админ'}</span>
          </div>
          <h3>${esc(a.email)}</h3>
          ${a.role === 'admin' ? `<div class="project-actions"><button class="cta" data-act="remove" data-id="${a.user_id}">Убрать</button></div>` : ''}
        </article>`).join('') || '<p class="admin-empty">Админов пока нет.</p>';
    }
  }

  async function run(task) {
    $('#error').hidden = true;
    try { await task(); }
    catch (e) { $('#error').textContent = e.message; $('#error').hidden = false; }
  }

  document.addEventListener('submit', e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    run(async () => {
      if (e.target.id === 'login') token = (await api('/auth/v1/token?grant_type=password', 'POST', data)).access_token;
      else await rpc('add_admin', data);
      e.target.reset();
      await load();
    });
  });

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { act, id, on } = b.dataset;
    if (act === 'logout') return location.reload();
    if (act === 'delete' && !confirm('Удалить проект и его голоса?')) return;
    run(async () => {
      if (act === 'toggle') await api('/rest/v1/projects?id=eq.' + id, 'PATCH', { approved: on !== 'true' });
      if (act === 'delete') await api('/rest/v1/projects?id=eq.' + id, 'DELETE');
      if (act === 'remove') await rpc('remove_admin', { uid: id });
      await load();
    });
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'search') { state.search = e.target.value; renderProjects(); }
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'statusFilter') { state.status = e.target.value; renderProjects(); }
    if (e.target.id === 'nomFilter')    { state.nom = Number(e.target.value); renderProjects(); }
    if (e.target.id === 'sortBy')       { state.sort = e.target.value; renderProjects(); }
  });
})();
