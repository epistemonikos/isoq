import { shallowMount, createLocalVue } from '@vue/test-utils'
import crudTables from '@/components/project/crudTables.vue'
import BootstrapVue from 'bootstrap-vue'
import Api from '@/utils/Api'
import LockService from '@/services/lockService'

const flushPromises = () => new Promise(resolve => process.nextTick(resolve))

jest.mock('@/utils/Api', () => ({
  get: jest.fn(() => Promise.resolve({ data: [] })),
  post: jest.fn(() => Promise.resolve({ data: {} })),
  patch: jest.fn(() => Promise.resolve({ data: {} })),
  delete: jest.fn(() => Promise.resolve({ data: {} }))
}))

jest.mock('@/services/lockService', () => ({
  acquireRef: jest.fn().mockResolvedValue({ success: true }),
  releaseRef: jest.fn(),
  refLocks: new Map()
}))

jest.mock('@/utils/xlsxExporter', () => ({
  exportTableToXLSX: jest.fn().mockResolvedValue(undefined),
  exportAOAToXLSX: jest.fn().mockResolvedValue(undefined)
}))
jest.mock('@/utils/csvImporter', () => ({ parseTableRows: jest.fn(), parseCSVData: jest.fn() }))
jest.mock('@/utils/xlsxImporter', () => ({ parseXLSXData: jest.fn() }))
jest.mock('@/utils/tableDataUtils', () => ({
  loadFileAsText: jest.fn(),
  sortByAuthors: jest.fn(items => items),
  // El real excluye ref_id/authors/actions (tableDataUtils.js:1). Un mock identidad
  // hace pasar tests que dependen de esas claves quedando fuera.
  filterDisplayFields: jest.fn(fields =>
    fields.filter(f => !['ref_id', 'authors', 'actions'].includes(f.key)))
}))

const localVue = createLocalVue()
localVue.use(BootstrapVue)

const ROWS = [
  { ref_id: 'R1', authors: 'Autor 1', column_0: 'dato 1' },
  { ref_id: 'R2', authors: 'Autor 2', column_0: 'dato 2' }
]

// shallowMount replaces every child component with a stub, and a stub never renders
// its default slot — so nothing inside <b-row>/<b-modal> reaches the DOM. Tests that
// need to look inside the content modal pass renderModals: true, which swaps the
// layout wrappers for slot-rendering stubs (b-form-textarea stays a stub, so its
// props remain assertable as attributes).
const SLOT_STUB = { template: '<div><slot /></div>' }
const LAYOUT_STUBS = {
  'b-row': SLOT_STUB, 'b-col': SLOT_STUB, 'b-modal': SLOT_STUB, 'b-form-group': SLOT_STUB,
  'b-alert': SLOT_STUB
}

function createWrapper ({ renderModals = false, ...props } = {}) {
  const $notify = { success: jest.fn(), error: jest.fn(), warning: jest.fn() }
  const wrapper = shallowMount(crudTables, {
    localVue,
    propsData: {
      type: 'isoqf_characteristics',
      prefix: 'ch',
      canEdit: true,
      project: { is_public: false },
      references: [],
      refs: [],
      lists: [],
      ...props
    },
    mocks: {
      $t: (key) => key,
      $route: { params: { id: 'proj1', org_id: 'org1' } },
      $notify
    },
    stubs: {
      'font-awesome-icon': true, 'videoHelp': true, 'BackToTop': true, 'draggable': true,
      ...(renderModals ? LAYOUT_STUBS : {})
    }
  })
  return { wrapper, $notify }
}

async function openRow (wrapper, index = 0, rows = ROWS, fields = []) {
  // mounted() runs updateMyDataTables(), whose getData() replaces this.dataTable.
  // Let it settle first or it wipes the id we set and every write silently no-ops.
  await flushPromises()
  await wrapper.setData({ dataTable: { id: 'tbl1', fields, items: rows } })
  // The content modal is opened through a $refs call; stub it after the render
  // that setData triggers, since Vue rebuilds $refs on every re-render.
  wrapper.vm.$refs['edit-content-dataTable'] = { show: jest.fn(), hide: jest.fn() }
  wrapper.vm.addContentDataTable(index)
  await flushPromises()
}

// Endpoint B (`PATCH /<coll>/<id>/item/<ref_id>`) is guarded by @verify_ref_lock,
// which demands the caller HOLDS the lock — a write without one is a 409
// `lock_not_held` even when nobody else is editing. Pattern mirrors
// StepFour.vue's ensureStudyLock (the proven camelot flow).
describe('crudTables.vue — ref-lock de la fila (endpoint B)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    LockService.acquireRef.mockResolvedValue({ success: true })
  })

  describe('al abrir el modal de contenido', () => {
    it('adquiere el lock del ref_id de esa fila', async () => {
      const { wrapper } = createWrapper()
      await openRow(wrapper, 1)
      expect(LockService.acquireRef).toHaveBeenCalledWith('proj1', 'R2')
      wrapper.destroy()
    })

    it('deja la fila editable cuando el lock se concede', async () => {
      const { wrapper } = createWrapper()
      await openRow(wrapper)
      expect(wrapper.vm.isRowReadOnly).toBe(false)
      expect(wrapper.vm.rowLockedBy).toBeNull()
      wrapper.destroy()
    })

    // Un evento, un canal: el cartel del modal ya lo dice y se queda mientras dure.
    it('marca la fila read-only y lo dice SÓLO en el cartel cuando el lock está tomado', async () => {
      LockService.acquireRef.mockResolvedValue({ success: false, lockedBy: 'Ana Pérez' })
      const { wrapper, $notify } = createWrapper({ renderModals: true })
      await openRow(wrapper, 0, ROWS, [{ key: 'column_0', label: 'Col 0' }])
      expect(wrapper.vm.isRowReadOnly).toBe(true)
      expect(wrapper.vm.rowLockedBy).toBe('Ana Pérez')
      expect(wrapper.text()).toContain('lock.ref_locked_by')
      expect($notify.warning).not.toHaveBeenCalled()
      wrapper.destroy()
    })

    it('con permisos revocados el cartel dice eso, sin toast', async () => {
      LockService.acquireRef.mockResolvedValue({ success: false, permissionDenied: true })
      const { wrapper, $notify } = createWrapper({ renderModals: true })
      await openRow(wrapper, 0, ROWS, [{ key: 'column_0', label: 'Col 0' }])
      expect(wrapper.vm.isRowReadOnly).toBe(true)
      expect(wrapper.vm.rowLockedBy).toBeNull()
      expect(wrapper.text()).toContain('lock.permissions_revoked')
      expect($notify.warning).not.toHaveBeenCalled()
      wrapper.destroy()
    })

    it('no pide lock cuando el usuario no tiene permiso de escritura', async () => {
      const { wrapper } = createWrapper({ canEdit: false })
      await openRow(wrapper)
      expect(LockService.acquireRef).not.toHaveBeenCalled()
      expect(wrapper.vm.isRowReadOnly).toBe(true)
      wrapper.destroy()
    })

    it('no pide lock cuando la fila no tiene ref_id', async () => {
      const { wrapper } = createWrapper()
      await openRow(wrapper, 0, [{ authors: 'Sin ref', column_0: '' }])
      expect(LockService.acquireRef).not.toHaveBeenCalled()
      wrapper.destroy()
    })
  })

  describe('al cerrar el modal', () => {
    it('libera sólo el lock de esa fila, no todos los que sostiene la pestaña', async () => {
      const { wrapper } = createWrapper()
      await openRow(wrapper)
      wrapper.vm.onEditModalHidden()
      expect(LockService.releaseRef).toHaveBeenCalledWith('R1')
      wrapper.destroy()
    })

    it('resetea el estado de lock para la próxima fila', async () => {
      LockService.acquireRef.mockResolvedValue({ success: false, lockedBy: 'Ana Pérez' })
      const { wrapper } = createWrapper()
      await openRow(wrapper)
      wrapper.vm.onEditModalHidden()
      expect(wrapper.vm.isRowReadOnly).toBe(false)
      expect(wrapper.vm.rowLockedBy).toBeNull()
      wrapper.destroy()
    })
  })

  // The three bugs found in the live two-session run. All of them come from tying the
  // lock's lifetime to BootstrapVue's modal events, which are not guaranteed: `hidden`
  // is asynchronous (~300ms animation) and is not emitted at all if the modal never
  // finished opening.
  describe('ciclo de vida del lock frente a los eventos del modal', () => {
    it('libera el lock de la fila abierta al destruirse el componente', async () => {
      const { wrapper } = createWrapper()
      await openRow(wrapper)

      wrapper.destroy()

      // Verified live: navigating out of the project left the lock held until the TTL.
      expect(LockService.releaseRef).toHaveBeenCalledWith('R1')
    })

    it('no libera nada al destruirse si no había editor abierto', async () => {
      const { wrapper } = createWrapper()
      await flushPromises()
      wrapper.destroy()
      expect(LockService.releaseRef).not.toHaveBeenCalled()
    })

    it('un hidden que llega después de reabrir el editor no suelta el lock vigente', async () => {
      const { wrapper } = createWrapper()
      await openRow(wrapper)
      LockService.releaseRef.mockClear()

      // Real sequence when the user closes and reopens the same row quickly:
      // hide() → addContentDataTable() → [async] hidden of the previous session.
      wrapper.vm.onEditModalHide({ defaultPrevented: false })
      wrapper.vm.addContentDataTable(0)
      await flushPromises()
      wrapper.vm.onEditModalHidden()

      expect(LockService.releaseRef).not.toHaveBeenCalled()
      expect(wrapper.vm.dataTableFieldsModal.editingRefId).toBe('R1')
      wrapper.destroy()
    })

    it('abrir dos veces sin cerrar y después cerrar una vez sí libera el lock', async () => {
      // Un doble clic en «editar»: el segundo `show()` sobre un modal que ya se está
      // abriendo es un no-op de BootstrapVue, así que no hay un `hidden` viejo en
      // camino. Tomar el único `hidden` por viejo dejaba el lock colgado hasta salir.
      const { wrapper } = createWrapper()
      await openRow(wrapper)
      wrapper.vm.addContentDataTable(0)
      await flushPromises()
      LockService.releaseRef.mockClear()

      wrapper.vm.onEditModalHide({ defaultPrevented: false })
      wrapper.vm.onEditModalHidden()

      expect(LockService.releaseRef).toHaveBeenCalledWith('R1')
      wrapper.destroy()
    })

    it('un cierre cancelado no deja armada la guarda', async () => {
      // Un `hide` cancelado no emite `hidden`: si marcara «cierre en curso», la próxima
      // apertura se comería el `hidden` real.
      const { wrapper } = createWrapper()
      await openRow(wrapper)
      wrapper.vm.onEditModalHide({ defaultPrevented: true })
      wrapper.vm.addContentDataTable(0)
      await flushPromises()
      LockService.releaseRef.mockClear()

      wrapper.vm.onEditModalHide({ defaultPrevented: false })
      wrapper.vm.onEditModalHidden()

      expect(LockService.releaseRef).toHaveBeenCalledWith('R1')
      wrapper.destroy()
    })

    it('un cierre real sí libera el lock', async () => {
      const { wrapper } = createWrapper()
      await openRow(wrapper)
      LockService.releaseRef.mockClear()

      wrapper.vm.onEditModalHidden()

      expect(LockService.releaseRef).toHaveBeenCalledWith('R1')
      wrapper.destroy()
    })

    it('abrir otra fila libera el lock de la anterior aunque su modal nunca se cerrara', async () => {
      const { wrapper } = createWrapper()
      await openRow(wrapper, 0)
      LockService.releaseRef.mockClear()

      // The modal never emitted hidden (it may not even have finished opening), and
      // the user goes straight to another row.
      wrapper.vm.addContentDataTable(1)
      await flushPromises()

      expect(LockService.releaseRef).toHaveBeenCalledWith('R1')
      expect(LockService.acquireRef).toHaveBeenLastCalledWith('proj1', 'R2')
      wrapper.destroy()
    })
  })

  describe('la fila read-only se ve en el modal', () => {
    it('deshabilita los textarea de las columnas', async () => {
      LockService.acquireRef.mockResolvedValue({ success: false, lockedBy: 'Ana Pérez' })
      const { wrapper } = createWrapper({ renderModals: true })
      await openRow(wrapper, 0, ROWS, [{ key: 'column_0', label: 'Col 0' }])

      const textareas = wrapper.findAll('b-form-textarea-stub')
      expect(textareas.length).toBeGreaterThan(0)
      expect(textareas.at(0).attributes('disabled')).toBeTruthy()
      wrapper.destroy()
    })

    it('deja los textarea habilitados cuando el lock se concede', async () => {
      const { wrapper } = createWrapper({ renderModals: true })
      await openRow(wrapper, 0, ROWS, [{ key: 'column_0', label: 'Col 0' }])

      const textareas = wrapper.findAll('b-form-textarea-stub')
      expect(textareas.length).toBeGreaterThan(0)
      expect(textareas.at(0).attributes('disabled')).toBeFalsy()
      expect(wrapper.text()).not.toContain('lock.ref_locked_by')
      wrapper.destroy()
    })

    it('muestra quién tiene la fila tomada', async () => {
      LockService.acquireRef.mockResolvedValue({ success: false, lockedBy: 'Ana Pérez' })
      const { wrapper } = createWrapper({ renderModals: true })
      await openRow(wrapper, 0, ROWS, [{ key: 'column_0', label: 'Col 0' }])

      expect(wrapper.text()).toContain('lock.ref_locked_by')
      wrapper.destroy()
    })
  })

  // The lock can vanish mid-edit: a failed heartbeat, or an offline grant that lost
  // the race on reconnect. LockService announces it with `ref-lock-lost`; before this,
  // nobody listened and the user kept typing into a save that would 409.
  describe('cuando se pierde el lock con el editor abierto', () => {
    it('pasa la fila a read-only e informa quién la tiene', async () => {
      const { wrapper } = createWrapper()
      await openRow(wrapper)

      window.dispatchEvent(new CustomEvent('ref-lock-lost', {
        detail: { refId: 'R1', lockedBy: 'Ana Pérez' }
      }))
      await flushPromises()

      expect(wrapper.vm.isRowReadOnly).toBe(true)
      expect(wrapper.vm.rowLockedBy).toBe('Ana Pérez')
      wrapper.destroy()
    })

    // Los tres motivos del latido no se explican igual, y la diferencia que le importa a la
    // persona es si va a poder seguir: el desalojo por granularidad se destraba en cuanto la
    // otra suelte la hoja, los otros dos no.
    it.each([
      ['evicted_granularity_conflict', 'Ana', 'lock.evicted_granularity'],
      ['locked_by_other_user', 'Ana', 'lock.ref_locked_by'],
      ['lock_expired', null, 'lock.lock_expired'],
      [null, 'Ana', 'lock.ref_locked_by'],
      [null, null, 'lock.permissions_revoked']
    ])('con motivo %s elige el cartel %s', async (reason, lockedBy, expected) => {
      const { wrapper } = createWrapper()
      await openRow(wrapper)

      window.dispatchEvent(new CustomEvent('ref-lock-lost', {
        detail: { refId: 'R1', lockedBy, reason }
      }))
      await flushPromises()

      expect(wrapper.vm.rowLockMessageKey).toBe(expected)
      wrapper.destroy()
    })

    // El acquire tiene su propio motivo, y su propio texto: acá la persona todavía no tenía
    // el lock, así que el cartel no explica una pérdida — le dice si vale esperar.
    it.each([
      ['locked_at_another_granularity', 'lock.locked_at_another_granularity'],
      ['locked_by_other_user', 'lock.ref_locked_by'],
      [null, 'lock.ref_locked_by']
    ])('al abrir con el lock negado por %s elige el cartel %s', async (reason, expected) => {
      LockService.acquireRef.mockResolvedValue({ success: false, lockedBy: 'Ana', reason })
      const { wrapper } = createWrapper()

      await openRow(wrapper)

      expect(wrapper.vm.isRowReadOnly).toBe(true)
      expect(wrapper.vm.rowLockMessageKey).toBe(expected)
      wrapper.destroy()
    })

    it('ignora el aviso de otra fila', async () => {
      const { wrapper } = createWrapper()
      await openRow(wrapper)

      window.dispatchEvent(new CustomEvent('ref-lock-lost', {
        detail: { refId: 'R2', lockedBy: 'Ana Pérez' }
      }))
      await flushPromises()

      expect(wrapper.vm.isRowReadOnly).toBe(false)
      wrapper.destroy()
    })

    it('deja de escuchar al destruirse', async () => {
      const removeSpy = jest.spyOn(window, 'removeEventListener')
      const { wrapper } = createWrapper()
      wrapper.destroy()
      expect(removeSpy).toHaveBeenCalledWith('ref-lock-lost', expect.any(Function))
      removeSpy.mockRestore()
    })
  })

  // El estado 'error' del auto-guardado existía pero no se dibujaba en ninguna rama.
  describe('auto-guardado fallido', () => {
    it('se ve en el modal cuando falla el servidor', async () => {
      const { wrapper } = createWrapper({ renderModals: true })
      await openRow(wrapper, 0, ROWS, [{ key: 'column_0', label: 'Col 0' }])
      Api.patch.mockRejectedValueOnce(Object.assign(new Error('500'), {
        config: { url: '/isoqf_characteristics/tbl1/item/R1' }, response: { status: 500, data: {} }
      }))

      await wrapper.vm.performAutoSave()
      await flushPromises()

      expect(wrapper.text()).toContain('common.auto_save_error')
      wrapper.destroy()
    })

    // El 409 del lock ya lo avisó OfflineIndicator (`ref-lock-conflict`).
    it('no suma su indicador a un rechazo por lock', async () => {
      const { wrapper } = createWrapper({ renderModals: true })
      await openRow(wrapper, 0, ROWS, [{ key: 'column_0', label: 'Col 0' }])
      Api.patch.mockRejectedValueOnce(Object.assign(new Error('409'), {
        config: { url: '/isoqf_characteristics/tbl1/item/R1' }, response: { status: 409, data: {} }
      }))

      await wrapper.vm.performAutoSave()
      await flushPromises()

      expect(wrapper.text()).not.toContain('common.auto_save_error')
      wrapper.destroy()
    })
  })

  describe('escrituras con la fila read-only', () => {
    it('el autosave no PATCHea', async () => {
      LockService.acquireRef.mockResolvedValue({ success: false, lockedBy: 'Ana Pérez' })
      const { wrapper } = createWrapper()
      await openRow(wrapper)
      Api.patch.mockClear()

      await wrapper.vm.performAutoSave()

      expect(Api.patch).not.toHaveBeenCalled()
      wrapper.destroy()
    })

    it('el guardado explícito no PATCHea', async () => {
      LockService.acquireRef.mockResolvedValue({ success: false, lockedBy: 'Ana Pérez' })
      const { wrapper } = createWrapper()
      await openRow(wrapper)
      Api.patch.mockClear()

      await wrapper.vm.saveContentDataTable()

      expect(Api.patch).not.toHaveBeenCalled()
      wrapper.destroy()
    })
  })
})

/**
 * #428: «When they finish, this message will automatically disappear and you will be able
 * to edit.» El cartel de otra granularidad promete eso, así que el editor vuelve a pedir el
 * lock solo mientras sigue abierto en esa fila.
 */
describe('crudTables.vue — reintento tras negativa por otra granularidad (#428)', () => {
  // Las promesas no se falsean: alcanzan unas vueltas de microtareas para que asiente el
  // acquire que dispara el temporizador.
  const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }
  const DENIED = { success: false, lockedBy: 'Ana', reason: 'locked_at_another_granularity' }
  const FIELDS = [{ key: 'column_0', label: 'Col 0' }]

  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
  })
  afterEach(() => jest.useRealTimers())

  async function openDenied (first = DENIED) {
    LockService.acquireRef.mockResolvedValueOnce(first)
    const { wrapper } = createWrapper({ renderModals: true })
    await settle()
    await wrapper.setData({ dataTable: { id: 'tbl1', fields: FIELDS, items: ROWS } })
    wrapper.vm.$refs['edit-content-dataTable'] = { show: jest.fn(), hide: jest.fn() }
    wrapper.vm.addContentDataTable(0)
    await settle()
    return wrapper
  }

  it('cuando la otra persona suelta, el cartel desaparece y la fila queda editable', async () => {
    const wrapper = await openDenied()
    expect(wrapper.text()).toContain('lock.locked_at_another_granularity')

    LockService.acquireRef.mockResolvedValueOnce({ success: true })
    jest.advanceTimersByTime(15000)
    await settle()

    expect(LockService.acquireRef).toHaveBeenCalledTimes(2)
    expect(LockService.acquireRef).toHaveBeenLastCalledWith('proj1', 'R1')
    expect(wrapper.text()).not.toContain('lock.locked_at_another_granularity')
    expect(wrapper.vm.isRowReadOnly).toBe(false)
    wrapper.destroy()
  })

  it('mientras siga tomado, sigue intentando y el cartel se queda', async () => {
    const wrapper = await openDenied()

    LockService.acquireRef.mockResolvedValueOnce(DENIED)
    jest.advanceTimersByTime(15000)
    await settle()
    LockService.acquireRef.mockResolvedValueOnce({ success: true })
    jest.advanceTimersByTime(15000)
    await settle()

    expect(LockService.acquireRef).toHaveBeenCalledTimes(3)
    expect(wrapper.text()).not.toContain('lock.locked_at_another_granularity')
    wrapper.destroy()
  })

  it('con otro motivo no reintenta: ese cartel no promete nada', async () => {
    const wrapper = await openDenied({ success: false, lockedBy: 'Ana', reason: 'locked_by_other_user' })

    jest.advanceTimersByTime(60000)
    await settle()

    expect(LockService.acquireRef).toHaveBeenCalledTimes(1)
    wrapper.destroy()
  })

  it('cerrar el editor corta el reintento', async () => {
    const wrapper = await openDenied()

    wrapper.vm.onEditModalHidden()
    jest.advanceTimersByTime(60000)
    await settle()

    expect(LockService.acquireRef).toHaveBeenCalledTimes(1)
    wrapper.destroy()
  })

  it('pasar a otra fila corta el reintento de la anterior', async () => {
    const wrapper = await openDenied()

    LockService.acquireRef.mockResolvedValueOnce({ success: true })
    wrapper.vm.addContentDataTable(1)
    await settle()
    jest.advanceTimersByTime(60000)
    await settle()

    expect(LockService.acquireRef).toHaveBeenCalledTimes(2)
    expect(LockService.acquireRef).toHaveBeenLastCalledWith('proj1', 'R2')
    wrapper.destroy()
  })
})
