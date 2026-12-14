jest.mock('@/utils/Api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(() => Promise.resolve({ data: {} })),
    post: jest.fn(() => Promise.resolve({ data: {} })),
    patch: jest.fn(() => Promise.resolve({ data: {} })),
    delete: jest.fn(() => Promise.resolve({ data: {} })),
    put: jest.fn(() => Promise.resolve({ data: {} }))
  }
}))

jest.mock('@sentry/vue', () => ({ setUser: jest.fn() }))


import { store, parseUserFromResponse } from '@/store'
import Api from '@/utils/Api'
import * as Sentry from '@sentry/vue'

const flushPromises = () => new Promise(resolve => process.nextTick(resolve))

const loggedInState = (overrides = {}) => ({
  status: 'success',
  token: 'valid-token',
  user: { status: 'active' },
  isOnline: true,
  ...overrides
})

const emptyState = (overrides = {}) => ({
  status: '',
  token: null,
  user: {},
  isOnline: true,
  ...overrides
})

describe('parseUserFromResponse', () => {
  it('returns data directly when data.user is absent', () => {
    const data = { status: 'active', access_token: 'tok' }
    expect(parseUserFromResponse(data)).toMatchObject({ status: 'active', access_token: 'tok' })
  })

  it('returns data.user when present', () => {
    const data = { user: { status: 'active' }, access_token: 'tok' }
    const result = parseUserFromResponse(data)
    expect(result.status).toBe('active')
  })

  it('promotes access_token from root to userObject', () => {
    const data = { user: { status: 'active' }, access_token: 'root-token' }
    expect(parseUserFromResponse(data).access_token).toBe('root-token')
  })

  it('preserves access_token already in userObject', () => {
    const data = { user: { status: 'active', access_token: 'user-token' }, access_token: 'root-token' }
    expect(parseUserFromResponse(data).access_token).toBe('user-token')
  })

  it('promotes status from root when userObject has none', () => {
    const data = { user: { access_token: 'tok' }, status: 'active' }
    expect(parseUserFromResponse(data).status).toBe('active')
  })

  it('preserves status already in userObject', () => {
    const data = { user: { status: 'active', access_token: 'tok' }, status: 'other' }
    expect(parseUserFromResponse(data).status).toBe('active')
  })
})

describe('Vuex store', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    store.replaceState(emptyState())
  })

  // ─── State initialization ────────────────────────────────────────────────────

  describe('state initialization', () => {
    it('reads token from localStorage l_s when present', () => {
      localStorage.setItem('l_s', 'stored-token')
      jest.isolateModules(() => {
        const { store: freshStore } = require('@/store')
        expect(freshStore.state.token).toBe('stored-token')
      })
    })

    it('initializes token as null when l_s is absent', () => {
      localStorage.removeItem('l_s')
      jest.isolateModules(() => {
        const { store: freshStore } = require('@/store')
        expect(freshStore.state.token).toBeNull()
      })
    })
  })

  // ─── Mutations ───────────────────────────────────────────────────────────────

  describe('mutation: auth_success', () => {
    it('sets state.token from user.access_token', () => {
      store.commit('auth_success', { access_token: 'new-token', status: 'active' })
      expect(store.state.token).toBe('new-token')
    })

    it('writes l_s to localStorage', () => {
      store.commit('auth_success', { access_token: 'new-token', status: 'active' })
      expect(localStorage.getItem('l_s')).toBe('new-token')
    })

    it('keeps access_token in state.user', () => {
      store.commit('auth_success', { access_token: 'new-token', status: 'active' })
      expect(store.state.user.access_token).toBe('new-token')
    })

    it('sets state.status to success', () => {
      store.commit('auth_success', { access_token: 'new-token', status: 'active' })
      expect(store.state.status).toBe('success')
    })

    it('saves user to localStorage user-data', () => {
      store.commit('auth_success', { access_token: 'new-token', status: 'active', email: 'test@example.com' })
      const saved = JSON.parse(localStorage.getItem('user-data'))
      expect(saved.email).toBe('test@example.com')
    })

    it('falls back to existing state.token when user has no access_token', () => {
      store.replaceState(emptyState({ token: 'existing-token' }))
      store.commit('auth_success', { status: 'active' })
      expect(store.state.token).toBe('existing-token')
      expect(localStorage.getItem('l_s')).toBe('existing-token')
    })

    it('does not overwrite a valid token with null', () => {
      store.replaceState(emptyState({ token: 'existing-token' }))
      store.commit('auth_success', { access_token: null, status: 'active' })
      expect(store.state.token).toBe('existing-token')
    })

    it('does not overwrite a valid token with the string "null"', () => {
      store.replaceState(emptyState({ token: 'existing-token' }))
      store.commit('auth_success', { access_token: 'null', status: 'active' })
      expect(store.state.token).toBe('existing-token')
    })

    it('does not write l_s when neither user nor state has a token', () => {
      const setItemSpy = jest.spyOn(Storage.prototype, 'setItem')
      store.commit('auth_success', { status: 'active' })
      const lsWrites = setItemSpy.mock.calls.filter(([key]) => key === 'l_s')
      expect(lsWrites).toHaveLength(0)
    })

    it('identifies the person to Sentry by id only, never by email', () => {
      store.commit('auth_success', { id: 'u1', access_token: 'new-token', status: 'active', email: 'test@example.com' })
      expect(Sentry.setUser).toHaveBeenLastCalledWith({ id: 'u1' })
    })

    it('writes l_s exactly once per auth_success call', () => {
      const setItemSpy = jest.spyOn(Storage.prototype, 'setItem')
      store.commit('auth_success', { access_token: 'new-token', status: 'active' })
      const lsWrites = setItemSpy.mock.calls.filter(([key]) => key === 'l_s')
      expect(lsWrites).toHaveLength(1)
    })
  })

  // ─── Mutations: logout ───────────────────────────────────────────────────────

  describe('mutation: logout', () => {
    beforeEach(() => {
      store.replaceState(loggedInState())
      localStorage.setItem('l_s', 'some-token')
      localStorage.setItem('user-data', JSON.stringify({ status: 'active' }))
    })

    it('clears state.token to null', () => {
      store.commit('logout')
      expect(store.state.token).toBeNull()
    })

    it('clears state.user', () => {
      store.commit('logout')
      expect(store.state.user).toEqual({})
    })

    it('clears state.status', () => {
      store.commit('logout')
      expect(store.state.status).toBe('')
    })

    it('removes l_s from localStorage', () => {
      store.commit('logout')
      expect(localStorage.getItem('l_s')).toBeNull()
    })

    it('removes user-data from localStorage', () => {
      store.commit('logout')
      expect(localStorage.getItem('user-data')).toBeNull()
    })
  })

  // ─── Action: logout ────────────────────────────────────────────────────────

  describe('action: logout', () => {
    beforeEach(() => {
      jest.clearAllMocks()
      store.replaceState(loggedInState())
      localStorage.setItem('l_s', 'some-token')
      Api.get.mockResolvedValue({ data: {} })
    })

    it('cierra sesión directo: ya no hay lock de proyecto que soltar antes', async () => {
      await store.dispatch('logout')

      expect(Api.get).toHaveBeenCalledWith('/auth/logout')
      expect(store.state.token).toBeNull()
      expect(localStorage.getItem('l_s')).toBeNull()
    })
  })

  // ─── Getters ─────────────────────────────────────────────────────────────────

  describe('getter: isLoggedIn', () => {
    it('returns true when user.status and valid token are present', () => {
      store.replaceState(loggedInState())
      expect(store.getters.isLoggedIn).toBe(true)
    })

    it('returns false when token is null', () => {
      store.replaceState(loggedInState({ token: null }))
      expect(store.getters.isLoggedIn).toBe(false)
    })

    it('returns false when token is the string "null"', () => {
      store.replaceState(loggedInState({ token: 'null' }))
      expect(store.getters.isLoggedIn).toBe(false)
    })

    it('returns false when user.status is falsy', () => {
      store.replaceState(loggedInState({ user: {} }))
      expect(store.getters.isLoggedIn).toBe(false)
    })

    it('returns false when both token and user.status are absent', () => {
      store.replaceState(emptyState())
      expect(store.getters.isLoggedIn).toBe(false)
    })

    it('does not read l_s from localStorage', () => {
      // This is the core invariant: the getter must derive from state.token, not localStorage.
      // If localStorage is empty but state.token is valid, isLoggedIn must still be true.
      localStorage.removeItem('l_s')
      store.replaceState(loggedInState())
      expect(store.getters.isLoggedIn).toBe(true)
    })

    it('returns false even when l_s is present but state.token is null', () => {
      // State is the source of truth; stale localStorage should not grant access.
      localStorage.setItem('l_s', 'stale-token')
      store.replaceState(loggedInState({ token: null }))
      expect(store.getters.isLoggedIn).toBe(false)
    })
  })

  // ─── Actions ─────────────────────────────────────────────────────────────────

  describe('action: getLogginInfo', () => {
    it('skips API call and saves resolved promise when already logged in with token', async () => {
      store.replaceState(loggedInState())
      await store.dispatch('getLogginInfo')
      expect(Api.post).not.toHaveBeenCalled()
      await expect(store.state.promise).resolves.toBeUndefined()
    })

    it('calls /auth/user when status is empty', () => {
      Api.post.mockResolvedValueOnce({ data: { status: 'active', access_token: 'server-token' } })
      store.replaceState(emptyState())
      store.dispatch('getLogginInfo')
      expect(Api.post).toHaveBeenCalledWith('/auth/user', null)
    })

    it('commits auth_success and sets token on valid server response', async () => {
      Api.post.mockResolvedValueOnce({ data: { status: 'active', access_token: 'server-token' } })
      store.replaceState(emptyState())
      store.dispatch('getLogginInfo')
      await flushPromises()
      expect(store.state.token).toBe('server-token')
      expect(store.state.status).toBe('success')
    })

    it('commits logout on not_logged response', async () => {
      Api.post.mockResolvedValueOnce({ data: { status: 'not_logged' } })
      store.replaceState(emptyState())
      store.dispatch('getLogginInfo')
      await flushPromises()
      expect(store.state.token).toBeNull()
      expect(store.state.status).toBe('')
    })

    it('uses state.token (not localStorage) to check for existing token', async () => {
      // state.token is set but localStorage l_s is absent — must still skip the API call
      localStorage.removeItem('l_s')
      store.replaceState(loggedInState())
      await store.dispatch('getLogginInfo')
      expect(Api.post).not.toHaveBeenCalled()
    })

    describe('offline recovery', () => {
      const offlineError = () => {
        const err = new Error('Network Error')
        err.isOfflineError = true
        return err
      }

      it('restores session from user-data when offline', async () => {
        const savedUser = { status: 'active', access_token: 'offline-token' }
        localStorage.setItem('user-data', JSON.stringify(savedUser))
        Api.post.mockRejectedValueOnce(offlineError())

        store.replaceState(emptyState({ isOnline: false }))
        store.dispatch('getLogginInfo')
        await flushPromises()

        expect(store.state.token).toBe('offline-token')
        expect(store.state.status).toBe('success')
        expect(store.getters.isLoggedIn).toBe(true)
      })

      it('writes l_s exactly once during offline recovery (via auth_success, not duplicated)', async () => {
        const savedUser = { status: 'active', access_token: 'offline-token' }
        localStorage.setItem('user-data', JSON.stringify(savedUser))
        Api.post.mockRejectedValueOnce(offlineError())

        store.replaceState(emptyState({ isOnline: false }))
        const setItemSpy = jest.spyOn(Storage.prototype, 'setItem')

        store.dispatch('getLogginInfo')
        await flushPromises()

        const lsWrites = setItemSpy.mock.calls.filter(([key]) => key === 'l_s')
        expect(lsWrites).toHaveLength(1)
        expect(lsWrites[0][1]).toBe('offline-token')
      })

      it('commits logout when offline and no user-data is stored', async () => {
        localStorage.removeItem('user-data')
        Api.post.mockRejectedValueOnce(offlineError())

        store.replaceState(emptyState({ isOnline: false }))
        store.dispatch('getLogginInfo')
        // The internal promise rejects when offline with no cache; suppress the unhandled rejection.
        if (store.state.promise) store.state.promise.catch(() => {})
        await flushPromises()

        expect(store.state.token).toBeNull()
        expect(store.state.status).toBe('')
      })
    })
  })

  describe('action: login', () => {
    it('sets token and status on successful login', async () => {
      Api.post.mockResolvedValueOnce({ data: { status: 'active', access_token: 'login-token' } })
      await store.dispatch('login', { username: 'user@test.com', password: 'pass' })
      expect(store.state.token).toBe('login-token')
      expect(store.state.status).toBe('success')
    })

    it('rejects and sets error status on email_not_verified', async () => {
      Api.post.mockResolvedValueOnce({ data: { status: 'email_not_verified' } })
      await expect(
        store.dispatch('login', { username: 'user@test.com', password: 'pass' })
      ).rejects.toBeDefined()
      expect(store.state.status).toBe('error')
    })

    it('rejects and sets error status on network error', async () => {
      Api.post.mockRejectedValueOnce(new Error('Network Error'))
      await expect(
        store.dispatch('login', { username: 'user@test.com', password: 'pass' })
      ).rejects.toBeDefined()
      expect(store.state.status).toBe('error')
    })

    it('does not set token on failed login', async () => {
      Api.post.mockRejectedValueOnce(new Error('Network Error'))
      await store.dispatch('login', { username: 'user@test.com', password: 'pass' }).catch(() => {})
      expect(store.state.token).toBeNull()
    })
  })
})

describe('update_user (GDPR: aceptación de términos)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    store.replaceState(emptyState())
  })

  it('mezcla los campos nuevos sin borrar los existentes', () => {
    store.commit('auth_success', { id: 'u1', first_name: 'Ana', access_token: 'tok' })
    store.commit('update_user', { terms_accepted: true, terms_version: 1 })

    expect(store.state.user.first_name).toBe('Ana')
    expect(store.state.user.terms_accepted).toBe(true)
    expect(store.state.user.terms_version).toBe(1)
  })

  it('la acción updateUser delega en la mutación', async () => {
    store.commit('auth_success', { id: 'u1', access_token: 'tok' })
    await store.dispatch('updateUser', { newsletter: true })

    expect(store.state.user.newsletter).toBe(true)
    expect(store.state.user.id).toBe('u1')
  })

  it('no rompe cuando state.user está vacío', () => {
    store.commit('update_user', { terms_accepted: true })
    expect(store.state.user.terms_accepted).toBe(true)
  })

  it('no pisa el access_token que auth_success dejó puesto', () => {
    store.commit('auth_success', { id: 'u1', access_token: 'tok' })
    store.commit('update_user', { terms_accepted: true })

    expect(store.state.user.access_token).toBe('tok')
  })
})

// Con credenciales incorrectas la acción hacía el commit y NUNCA resolvía ni rechazaba su
// promesa: Login no podía enterarse por la vía normal y dependía del estado global, que el
// store pone igual para un servidor caído. Por eso el aviso de credenciales destellaba antes
// del de conexión. Ahora rechaza con su `status`, como los otros dos rechazos.
describe('action: login — cada rechazo dice cuál es', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    store.replaceState(emptyState())
  })

  it('credenciales incorrectas: rechaza con status invalid_credentials', async () => {
    Api.post.mockResolvedValueOnce({ data: { status: 'invalid_credentials' } })
    const error = await store.dispatch('login', { username: 'a@example.test', password: 'x' }).catch(e => e)
    expect(error && error.response && error.response.data.status).toBe('invalid_credentials')
    // El estado global no cambia de semántica: `getLogginInfo` lo sigue leyendo igual.
    expect(store.state.status).toBe('error')
  })

  it('correo sin verificar: rechaza con su status, como antes', async () => {
    Api.post.mockResolvedValueOnce({ data: { status: 'email_not_verified' } })
    const error = await store.dispatch('login', { username: 'a@example.test', password: 'x' }).catch(e => e)
    expect(error.response.data.status).toBe('email_not_verified')
  })

  it('sin respuesta: rechaza con el error tal cual, sin status', async () => {
    const netErr = Object.assign(new Error('Network Error'), { isOfflineError: true })
    Api.post.mockRejectedValueOnce(netErr)
    const error = await store.dispatch('login', { username: 'a@example.test', password: 'x' }).catch(e => e)
    expect(error).toBe(netErr)
    expect(store.state.status).toBe('error')
  })
})


/**
 * El login no trae los flags de privilegio a propósito (backend a5570f7, `_LOGIN_SAFE_FIELDS`
 * en auth_server/controllers/core.py): `superadmin` y `support` sólo llegan por /auth/user.
 * Guardar la respuesta del login tal cual dejaba a un admin sin flags hasta recargar: la
 * guarda de main.js rebotaba /admin («Redirected when going from /login?redirect=/admin
 * to /admin via a navigation guard») y el menú no mostraba Admin.
 */
describe('action: login — completa el usuario con /auth/user', () => {
  // Formas reales: /auth/login → {status, user, access_token} con sólo los campos seguros;
  // /auth/user → el usuario entero en la raíz con status 'logged'.
  const LOGIN_RESPONSE = {
    data: {
      status: 'logged',
      user: { id: 'u1', first_name: 'Ada', personal_organization: 'org1', status: 'logged' },
      access_token: 'login-token'
    }
  }
  const FULL_USER = {
    data: { id: 'u1', first_name: 'Ada', personal_organization: 'org1', superadmin: true, support: false, status: 'logged' }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    store.replaceState(emptyState())
  })

  it('al resolver, state.user ya trae los flags de admin', async () => {
    Api.post.mockImplementation(url => Promise.resolve(url === '/auth/login' ? LOGIN_RESPONSE : FULL_USER))

    await store.dispatch('login', { username: 'ada@example.org', password: 'x' })

    expect(Api.post).toHaveBeenCalledWith('/auth/user', null)
    expect(store.state.user.superadmin).toBe(true)
    expect(store.state.user.support).toBe(false)
  })

  it('conserva el token del login y el correo tipeado', async () => {
    Api.post.mockImplementation(url => Promise.resolve(url === '/auth/login' ? LOGIN_RESPONSE : FULL_USER))

    await store.dispatch('login', { username: 'ada@example.org', password: 'x' })

    expect(store.state.token).toBe('login-token')
    expect(store.state.user.access_token).toBe('login-token')
    expect(store.state.user.username).toBe('ada@example.org')
    expect(store.getters.isLoggedIn).toBe(true)
  })

  it('si /auth/user falla, el login igual entra con lo que trajo', async () => {
    Api.post.mockImplementation(url => url === '/auth/login'
      ? Promise.resolve(LOGIN_RESPONSE)
      : Promise.reject(Object.assign(new Error('Network Error'), { response: { data: { status: 'error' } } })))

    await store.dispatch('login', { username: 'ada@example.org', password: 'x' })

    expect(store.getters.isLoggedIn).toBe(true)
    expect(store.state.user.id).toBe('u1')
    expect(store.state.user.superadmin).toBeUndefined()
  })

  it('si /auth/user dice not_logged, no pisa al usuario recién logueado', async () => {
    Api.post.mockImplementation(url => Promise.resolve(url === '/auth/login'
      ? LOGIN_RESPONSE
      : { data: { status: 'not_logged' } }))

    await store.dispatch('login', { username: 'ada@example.org', password: 'x' })

    expect(store.getters.isLoggedIn).toBe(true)
    expect(store.state.user.id).toBe('u1')
  })

  it('con credenciales rechazadas no pregunta por el usuario', async () => {
    Api.post.mockImplementation(() => Promise.resolve({ data: { status: 'invalid_credentials' } }))

    await expect(store.dispatch('login', { username: 'ada@example.org', password: 'x' })).rejects.toBeTruthy()

    expect(Api.post).not.toHaveBeenCalledWith('/auth/user', null)
  })
})
