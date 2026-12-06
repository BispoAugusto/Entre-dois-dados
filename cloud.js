// Client for the project's Supabase Auth and PostgREST endpoints.
export function initCloud(url, key) {
  const base = new URL(url).origin;
  const sessionKey = 'dh:session:' + base;

  function session() {
    try { return JSON.parse(localStorage.getItem(sessionKey)); }
    catch { return null; }
  }

  function remember(result) {
    if (result.access_token) {
      const expiresAt = result.expires_at ?? Math.floor(Date.now() / 1000) + result.expires_in;
      localStorage.setItem(sessionKey, JSON.stringify({
        access_token: result.access_token, refresh_token: result.refresh_token,
        expires_at: expiresAt, user: result.user
      }));
    }
    return result;
  }

  async function request(path, method = 'GET', body, token, headers = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {apikey: key, ...(body === undefined ? {} : {'Content-Type': 'application/json'}),
        ...(token ? {Authorization: 'Bearer ' + token} : {}), ...headers},
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const raw = await response.text();
    let value;
    try { value = raw ? JSON.parse(raw) : null; } catch { value = null; }
    if (!response.ok) {
      const message = value?.msg || value?.message || value?.error_description || 'Falha na comunicação com o Supabase.';
      const translated = {
        'Invalid login credentials': 'E-mail ou senha incorretos.',
        'Email not confirmed': 'Confirme seu e-mail para entrar.',
        'User already registered': 'Este e-mail já está cadastrado.'
      };
      const error = new Error(translated[message] || message);
      error.status = response.status;
      throw error;
    }
    return value;
  }

  async function refresh() {
    const current = session();
    if (!current) throw new Error('Entre na sua conta para abrir a mesa.');
    if (current.expires_at * 1000 > Date.now() + 30000) return current.access_token;
    try {
      const next = await request('/auth/v1/token?grant_type=refresh_token', 'POST', {refresh_token: current.refresh_token});
      if (session()?.refresh_token !== current.refresh_token) {
        const active = session();
        if (!active) throw new Error('Entre novamente na sua conta.');
        return active.access_token;
      }
      return remember(next).access_token;
    } catch (error) {
      if ((error.status === 400 || error.status === 401) && session()?.refresh_token === current.refresh_token) {
        localStorage.removeItem(sessionKey);
        throw new Error('Sua sessão expirou. Entre novamente.');
      }
      throw error;
    }
  }

  let refreshing;
  async function access() {
    const current = session();
    if (current?.expires_at * 1000 > Date.now() + 30000) return current.access_token;
    if (!refreshing) {
      refreshing = (navigator.locks ? navigator.locks.request(sessionKey, refresh) : refresh())
        .finally(() => { refreshing = undefined; });
    }
    return refreshing;
  }

  async function rest(path, method, body, headers) {
    return request('/rest/v1/' + path, method, body, await access(), headers);
  }
  function rpc(name, args) { return rest('rpc/dh_' + name, 'POST', args); }
  function one(value) { return Array.isArray(value) ? value[0] : value; }
  const returning = {Prefer: 'return=representation'};

  async function save(table, field, id, data, version) {
    if (!Number.isInteger(version) || version < 1) throw new Error('Reabra a ficha para conferir a versão atual.');
    const row = one(await rest(table + '?' + field + '=eq.' + encodeURIComponent(id) + '&version=eq.' + version,
      'PATCH', {data}, returning));
    if (!row) {
      const error = new Error('A versão mudou ou você perdeu acesso. Reabra os dados antes de salvar.');
      error.code = 'CONFLICT';
      throw error;
    }
    return row;
  }

  return {
    user: () => session()?.user ?? null,
    signUp: async (email, password) => remember(await request('/auth/v1/signup', 'POST', {email, password})),
    signIn: async (email, password) => remember(await request('/auth/v1/token?grant_type=password', 'POST', {email, password})),
    async signOut() {
      const current = session();
      try { if (current) await request('/auth/v1/logout?scope=local', 'POST', undefined, await access()); }
      finally { localStorage.removeItem(sessionKey); }
    },
    listRooms: () => rest('dh_rooms?select=*&order=created_at.desc'),
    createRoom: async name => one(await rpc('create_room', {room_name: name})),
    joinRoom: async code => one(await rpc('join_room', {invite_code: String(code).trim()})),
    invite: id => rpc('invite', {target: id}),
    async loadRoom(id) {
      const filter = '=eq.' + encodeURIComponent(id);
      const [rooms, sheets, rolls, privateRows] = await Promise.all([
        rest('dh_rooms?id' + filter), rest('dh_sheets?room_id' + filter + '&order=created_at.asc'),
        rest('dh_rolls?room_id' + filter + '&order=created_at.desc,id.desc&limit=100'), rest('dh_gm?room_id' + filter)
      ]);
      if (!rooms.length) throw new Error('Mesa indisponível para esta conta.');
      return {room: rooms[0], sheets, rolls, gm: privateRows[0] ?? null};
    },
    saveRoom: (id, data, version) => save('dh_rooms', 'id', id, data, version),
    saveGM: (id, data, version) => save('dh_gm', 'room_id', id, data, version),
    createSheet: async (id, data) => one(await rest('dh_sheets', 'POST', {room_id: id, data}, returning)),
    saveSheet: (id, data, version) => save('dh_sheets', 'id', id, data, version),
    addRoll: async (id, data, sheetId = null, apply = false, eventId = crypto.randomUUID()) =>
      one(await rpc('add_roll', {target: id, payload: data, sheet: sheetId, apply_effect: apply, event_id: eventId}))
  };
}
