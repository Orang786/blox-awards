(() => {
  const URL_ = 'https://qucuhhrnlmdgpknyhqci.supabase.co';
  const KEY  = 'sb_publishable_VyjNh6QnsACtRRzZjY74xg_J3E7NGCk';
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const noms = ['Best Build', 'Best Script', 'Most Original', 'Best Experience'];
  const SESSION_KEY = 'blox-admin-session';

  // ==== STATE ====
  let token = '', refreshToken = '', expiresAt = 0, refreshTimer = null;
  let projects = [], counts = [];
  const state = { search: '', status: 'all', nom: -1, sort: 'pending' };

  // realtime
  let ws = null, wsHeartbeat = null, wsReconnectTimer = null, wsRef = 0;
  let reloadTimer = null;

  // ============ SESSION ============
  function saveSession(data) {
    token = data.access_token;
    refreshToken = data.refresh_token;
    expiresAt = Date.now() + (data.expires_in || 3600) * 1000;
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      access_token: token, refresh_token: refreshToken, expires_at: expiresAt
    }));
  }
  function clearSession() {
    token = ''; refreshToken = ''; expiresAt = 0;
    localStorage.removeItem(SESSION_KEY);
    clearInterval(refreshTimer);
    closeRealtime();
  }
  function scheduleRefresh() {
    clearInterval(refreshTimer);
    refreshTimer = setInterval(() => { refreshSession(); }, 45 * 60 * 1000);
  }
  async function refreshSession() {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    const rt = saved?.refresh_token;
    if (!rt) return false;
    try {
      const res = await fetch(URL_ + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { apikey: KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: rt })
      });
      if (!res.ok) return false;
      const data = await res.json();
      saveSession(data);
      scheduleRefresh();
      // переподключаем realtime с новым токеном
      if (ws && ws.readyState === WebSocket.OPEN) { closeRealtime(); connectRealtime(); }
      return true;
    } catch { return false; }
  }
  async function restoreSession() {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!saved) return false;
    if (await refreshSession()) return true;
    // fallback: токен ещё жив
    if (saved.expires_at > Date.now() + 60000) {
      token = saved.access_token;
      refreshToken = saved.refresh_token;
      expiresAt = saved.expires_at;
      scheduleRefresh();
      return true;
    }
    clearSession();
    return false;
  }

  // ============ API ============
  async function api(path, method = 'GET', body, _retried = false) {
    const isAuthToken = path.startsWith('/auth/v1/token');
    const res = await fetch(URL_ + path, {
      method,
      headers: { apikey: KEY, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body)
    });
    const text = await res.text();
    if (!res.ok) {
      if (res.status === 401 && !isAuthToken && !_retried) {
        if (await refreshSession()) return api(path, method, body, true);
      }
      let msg = text || ('Ошибка ' + res.status);
      if (res.status === 401) msg = isAuthToken ? 'Неверная почта или пароль' : 'Сессия истекла, войдите заново';
      const err = new Error(msg); err.status = res.status;
      throw err;
    }
    return text ? JSON.parse(text) : null;
  }
  const rpc = (name, args = {}) => api('/rest/v1/rpc/' + name, 'POST', args);
  const votesOf = id => counts.find(c => String(c.project_id) === String(id))?.total || 0;

  // ============ REALTIME ============
  function setRealtimeStatus(ok) {
    const el = $('#rtStatus'); if (!el) return;
    el.textContent = ok ? '● Realtime активен' : '○ Realtime offline';
    el.style.color = ok ? 'var(--success, #4caf50)' : 'var(--muted, #888)';
  }
  function closeRealtime() {
    clearInterval(wsHeartbeat);
    clearTimeout(wsReconnectTimer);
    if (ws) { try { ws.close(); } catch {} ws = null; }
    setRealtimeStatus(false);
  }
  function connectRealtime() {
    if (!token) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    closeRealtime();

    const wsUrl = URL_.replace('https://', 'wss://') +
      `/realtime/v1/websocket?apikey=${encodeURIComponent(KEY)}&vsn=1.0.0`;
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      const joinRef = String(++wsRef);
      ws.send(JSON.stringify({
        topic: 'realtime:public:projects',
        event: 'phx_join',
        payload: {
          config: { postgres_changes: [{ event: '*', schema: 'public', table: 'projects' }] },
          access_token: token
        },
        ref: joinRef, join_ref: joinRef
      }));
      wsHeartbeat = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++wsRef) }));
        }
      }, 25000);
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.event === 'phx_reply' && msg.topic === 'realtime:public:projects') {
          if (msg.payload?.status === 'ok') setRealtimeStatus(true);
          else { setRealtimeStatus(false); console.error('Realtime join failed:', msg.payload); }
        } else if (msg.event === 'postgres_changes') {
          const type = msg.payload?.data?.type || msg.payload?.data?.eventType;
          if (['INSERT', 'UPDATE', 'DELETE'].includes(type)) {
            if (type === 'INSERT') {
              const rec = msg.payload?.data?.record;
              showToast('Новая заявка' + (rec?.title ? ': ' + rec.title : '!'));
            }
            debouncedReload();
          }
        }
      } catch {}
    };

    ws.onclose = () => {
      clearInterval(wsHeartbeat);
      setRealtimeStatus(false);
      if (token) wsReconnectTimer = setTimeout(connectRealtime, 5000);
    };
    ws.onerror = () => { try { ws?.close(); } catch {} };
  }

  let toastEl = null;
  function showToast(text) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);padding:12px 22px;background:#fff;color:#000;border-radius:999px;font-weight:600;font-size:14px;z-index:9999;opacity:0;transition:opacity .3s;box-shadow:0 10px 30px rgba(0,0,0,.4)';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.style.opacity = '1';
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => { toastEl.style.opacity = '0'; }, 3000);
  }

  function debouncedReload() {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(reloadProjects, 300);
  }
  async function reloadProjects() {
    try {
      const [p, c] = await Promise.all([
        api('/rest/v1/projects?select=*&order=id'),
        rpc('admin_counts')
      ]);
      projects = p || [];
      counts = Array.isArray(c) ? c : [];
      renderStats();
      renderProjects();
      renderLeaderboard();
    } catch {}
  }

  // ============ RENDER ============
  function renderStats() {
    const total = projects.length;
    const approved = projects.filter(p => p.approved).length;
    const pending = total - approved;
    const votes = counts.reduce((s, c) => s + (Number(c.total) || 0), 0);
    $('#stats').innerHTML = [
      ['Всего проектов', total], ['Опубликовано', approved],
      ['На проверке', pending], ['Всего голосов', votes]
    ].map(([label, value]) =>
      `<div class="admin-stat"><b>${value}</b><small>${label}</small></div>`
    ).join('');
  }
  function renderNomFilter() {
    const sel = $('#nomFilter');
    if (sel.options.length > 1) return;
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
    return [...list].sort((a, b) => {
      switch (state.sort) {
        case 'pending': return a.approved !== b.approved ? (a.approved ? 1 : -1) : b.id - a.id;
        case 'votes': return votesOf(b.id) - votesOf(a.id);
        case 'title': return String(a.title).localeCompare(String(b.title), 'ru');
        case 'old': return a.id - b.id;
        default: return b.id - a.id;
      }
    });
  }
  function renderProjects() {
    const list = filteredProjects();
    $('#countLabel').textContent = `${list.length} из ${projects.length}`;
    if (!list.length) { $('#list').innerHTML = '<p class="admin-empty">Ничего не найдено.</p>'; return; }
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
    const top = [...projects].filter(p => p.approved)
      .map(p => ({ ...p, total: votesOf(p.id) }))
      .sort((a, b) => b.total - a.total).slice(0, 6);
    if (!top.length) { $('#leaderboard').innerHTML = '<p class="admin-empty">Пока нет опубликованных проектов.</p>'; return; }
    $('#leaderboard').innerHTML = top.map((p, i) => `
      <article class="project">
        <span class="badge">#${i + 1}</span>
        <h3>${esc(p.title)}</h3>
        <p class="by">${esc(p.author)}</p>
        <div class="project-meta"><span>${noms[p.nom] ?? '—'}</span><span>голосов: ${p.total}</span></div>
      </article>`).join('');
  }

  // ============ LOAD ============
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

  // ============ EVENTS ============
  document.addEventListener('submit', e => {
    e.preventDefault();
    const form = e.target;
    const data = Object.fromEntries(new FormData(form));
    run(async () => {
      if (form.id === 'login') {
        const session = await api('/auth/v1/token?grant_type=password', 'POST', data);
        saveSession(session);
        scheduleRefresh();
      } else {
        await rpc('add_admin', data);
      }
      form.reset();
      await load();
      connectRealtime();
    });
  });

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { act, id, on } = b.dataset;
    if (act === 'logout') { clearSession(); location.reload(); return; }
    if (act === 'delete' && !confirm('Удалить проект и его голоса?')) return;
    run(async () => {
      if (act === 'toggle') await api('/rest/v1/projects?id=eq.' + id, 'PATCH', { approved: on !== 'true' });
      if (act === 'delete') await api('/rest/v1/projects?id=eq.' + id, 'DELETE');
      if (act === 'remove') await rpc('remove_admin', { uid: id });
      await reloadProjects();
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

  // ============ INIT ============
  (async function init() {
    if (!localStorage.getItem(SESSION_KEY)) return; // покажем форму логина
    $('#login').hidden = true;
    $('#loading').hidden = false;
    try {
      const ok = await restoreSession();
      if (!ok) throw new Error('Сессия истекла — войдите заново');
      await load();
      connectRealtime();
    } catch (e) {
      $('#login').hidden = false;
      $('#panel').hidden = true;
      clearSession();
      $('#error').textContent = e.message;
      $('#error').hidden = false;
    } finally {
      $('#loading').hidden = true;
    }
  })();
})();
