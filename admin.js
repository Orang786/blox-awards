(() => {
  const URL_ = 'NEXT_PUBLIC_SUPABASE_URL=https://qucuhhrnlmdgpknyhqci.supabase.co';
  const KEY = 'sb_publishable_VyjNh6QnsACtRRzZjY74xg_J3E7NGCkL';
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const noms = ['Best Build', 'Best Script', 'Most Original', 'Best Experience'];
  let token = '';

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

  async function load() {
    const role = await rpc('my_role');
    if (!role) throw new Error('У этого аккаунта нет доступа');
    $('#login').hidden = true;
    $('#panel').hidden = false;
    $('#who').textContent = role === 'owner' ? 'Вы создатель' : 'Вы админ';

    const [projects, counts] = await Promise.all([api('/rest/v1/projects?select=*&order=approved,id'), rpc('admin_counts')]);
    $('#list').innerHTML = projects.map(p => `
      <article class="project">
        <small>${noms[p.nom]} · ${p.approved ? 'опубликован' : 'на проверке'}</small>
        <h3>${esc(p.title)}</h3>
        <p class="by">${esc(p.author)} · голосов: ${counts.find(c => c.project_id === p.id)?.total || 0}</p>
        <p>${esc(p.about)}</p>
        <a class="footer-link" href="${esc(p.url)}" target="_blank" rel="noopener">Открыть игру</a>
        <button class="cta cta--fill" data-act="toggle" data-id="${p.id}" data-on="${p.approved}">${p.approved ? 'Скрыть' : 'Одобрить'}</button>
        <button class="cta" data-act="delete" data-id="${p.id}">Удалить</button>
      </article>`).join('') || '<p class="lead">Заявок пока нет.</p>';

    $('#team').hidden = role !== 'owner';
    if (role === 'owner') {
      $('#admins').innerHTML = (await rpc('list_admins')).map(a => `
        <article class="project">
          <h3>${esc(a.email)}</h3><small>${a.role === 'owner' ? 'Создатель' : 'Админ'}</small>
          ${a.role === 'admin' ? `<button class="cta" data-act="remove" data-id="${a.user_id}">Убрать</button>` : ''}
        </article>`).join('');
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
})();
