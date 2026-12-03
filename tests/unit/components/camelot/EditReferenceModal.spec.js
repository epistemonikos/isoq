import { shallowMount } from '@vue/test-utils'
import EditReferenceModal from '@/components/camelot/EditReferenceModal.vue'
import Api from '@/utils/Api'
import LockService from '@/services/lockService'

// Mock Api
jest.mock('@/utils/Api', () => ({
  get: jest.fn(() => Promise.resolve({ data: [] })),
  patch: jest.fn(() => Promise.resolve({ data: {} })),
  post: jest.fn(() => Promise.resolve({ data: {} }))
}))

jest.mock('@/services/lockService', () => ({
  acquireRef: jest.fn().mockResolvedValue({ success: true }),
  releaseRef: jest.fn()
}))

const $t = (key) => key
const flushPromises = () => new Promise(resolve => process.nextTick(resolve))

describe('EditReferenceModal.vue', () => {
  let wrapper
  const mockCamelot = {
    fields: [{ key: 'field1', label: 'Field 1' }],
    categories: [
      {
        key: 'cat1',
        label: 'Category 1',
        options: [{ key: 'field1', label: 'Field 1' }]
      }
    ]
  }
  const mockCharsData = {
    id: 'char1',
    fields: [
      { key: 'authors', label: 'Authors' },
      { key: 'column_1', label: 'Custom Field 1' },
      { key: 'design_extractedData', label: 'Study Design' },
      { key: 'design_comments', label: 'Concerns' }
    ],
    items: []
  }
  const mockReference = {
    id: 'ref1',
    authors: ['Smith, J'],
    publication_year: '2020',
    column_1: 'Custom Value',
    design_extractedData: 'Data Value',
    design_comments: 'Concern Value'
  }

  beforeEach(() => {
    jest.clearAllMocks()
    wrapper = shallowMount(EditReferenceModal, {
      propsData: {
        reference: mockReference,
        charsData: mockCharsData,
        camelot: mockCamelot
      },
      mocks: {
        $t,
        $route: { params: { org_id: 'org1', id: 'proj1' } },
        $bvModal: {
          show: jest.fn(),
          hide: jest.fn()
        },
        $notify: { success: jest.fn(), error: jest.fn(), warning: jest.fn() }
      },
      stubs: {
        'b-modal': true,
        'b-row': true,
        'b-col': true,
        'b-card': true,
        'b-card-body': true,
        'b-form-textarea': true,
        'CustomFieldsManager': true
      }
    })
  })

  afterEach(() => {
    wrapper.destroy()
  })

  it('renders correctly', () => {
    expect(wrapper.exists()).toBe(true)
  })

  it('initializes editForm and localReference from reference prop', () => {
    expect(wrapper.vm.localReference.id).toBe('ref1')
    expect(wrapper.vm.editForm.id).toBe('ref1')
  })

  it('calls Api.patch (partial /item/{refId}) when handleModalOk is triggered', async () => {
    await wrapper.vm.handleModalOk()
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(Api.patch).toHaveBeenCalledWith(
      '/isoqf_characteristics/char1/item/ref1',
      expect.objectContaining({
        ref_id: 'ref1',
        authors: 'Smith 2020',
        column_1: 'Custom Value',
        design_extractedData: 'Data Value',
        design_comments: 'Concern Value'
      })
    )
    expect(wrapper.emitted('saved')).toBeTruthy()
  })

  describe('hasInvalidCustomFields', () => {
    it('returns false when all non-Camelot fields have labels', async () => {
      await wrapper.setData({
        customFields: [
          { isCamelot: false, locked: false, label: 'My column' },
          { isCamelot: true, locked: true, label: 'Camelot field' }
        ]
      })
      expect(wrapper.vm.hasInvalidCustomFields).toBe(false)
    })

    it('returns true when a non-Camelot field has an empty label', async () => {
      await wrapper.setData({
        customFields: [
          { isCamelot: false, locked: false, label: '' }
        ]
      })
      expect(wrapper.vm.hasInvalidCustomFields).toBe(true)
    })

    it('returns true when a non-Camelot field has a whitespace-only label', async () => {
      await wrapper.setData({
        customFields: [
          { isCamelot: false, locked: false, label: '   ' }
        ]
      })
      expect(wrapper.vm.hasInvalidCustomFields).toBe(true)
    })

    it('ignores Camelot fields with empty labels', async () => {
      await wrapper.setData({
        customFields: [
          { isCamelot: true, locked: true, label: '' }
        ]
      })
      expect(wrapper.vm.hasInvalidCustomFields).toBe(false)
    })

    it('returns false when there are no custom fields', async () => {
      await wrapper.setData({ customFields: [] })
      expect(wrapper.vm.hasInvalidCustomFields).toBe(false)
    })
  })

  describe('performSave()', () => {
    const fullCharsDoc = {
      id: 'char1',
      _id: 'char1-db',
      project_id: 'proj1',
      fields: [
        { key: 'authors', label: 'Authors' },
        { key: 'column_1', label: 'Custom Field 1' }
      ],
      items: [
        { ref_id: 'ref1', authors: 'Smith 2020', column_1: 'Value A' },
        { ref_id: 'ref2', authors: 'Doe 2021', column_1: 'Value B' }
      ]
    }

    it('usa PATCH parcial /item/{refId} y emite saved con el doc completo del backend', async () => {
      // El backend del PATCH parcial devuelve el documento completo actualizado.
      Api.patch.mockResolvedValue({ data: fullCharsDoc })

      await wrapper.vm.handleModalOk()
      await new Promise(resolve => setTimeout(resolve, 0))

      expect(Api.patch).toHaveBeenCalledWith(
        '/isoqf_characteristics/char1/item/ref1',
        expect.objectContaining({ ref_id: 'ref1' })
      )
      // Ya NO se llama al endpoint del documento completo.
      expect(Api.patch).not.toHaveBeenCalledWith(
        expect.stringMatching(/\/isoqf_characteristics\/char1\/$/),
        expect.any(Object)
      )

      expect(wrapper.emitted('saved')).toBeTruthy()
      const emittedData = wrapper.emitted('saved')[0][0]
      expect(emittedData.items).toBeDefined()
      expect(emittedData.items.find(i => i.ref_id === 'ref2')).toBeDefined()
    })

    it('emits saved using _id from server response when available', async () => {
      const serverResponse = { ...fullCharsDoc, _id: 'char1-db-updated' }
      Api.patch.mockResolvedValue({ data: serverResponse })

      await wrapper.vm.handleModalOk()
      await new Promise(resolve => setTimeout(resolve, 0))

      const emittedData = wrapper.emitted('saved')[0][0]
      expect(emittedData._id).toBe('char1-db-updated')
    })
  })

  describe('EditReferenceModal.vue — lock granular', () => {
    beforeEach(() => jest.clearAllMocks())

    it('llama acquireRef con projectId y refId cuando el modal se muestra', async () => {
      LockService.acquireRef.mockResolvedValue({ success: true })
      await wrapper.vm.onModalShown()
      await flushPromises()
      expect(LockService.acquireRef).toHaveBeenCalledWith('proj1', 'ref1')
      expect(wrapper.vm.isReadOnly).toBe(false)
    })

    it('deshabilita edición (isReadOnly=true) cuando acquireRef retorna 409', async () => {
      LockService.acquireRef.mockResolvedValue({ success: false, lockedBy: 'Ana López' })
      await wrapper.vm.onModalShown()
      await flushPromises()
      expect(wrapper.vm.isReadOnly).toBe(true)
      expect(wrapper.vm.lockedByUser).toBe('Ana López')
      // Un evento, un canal: lo dice el cartel del editor, sin toast encima.
      expect(wrapper.find('[data-testid="reference-readonly-notice"]').text()).toContain('lock.ref_locked_by')
      expect(wrapper.vm.$notify.warning).not.toHaveBeenCalled()
    })

    it('con permissionDenied (403) el cartel dice «permisos revocados», sin nombre ni toast', async () => {
      LockService.acquireRef.mockResolvedValue({ success: false, permissionDenied: true })
      await wrapper.vm.onModalShown()
      await flushPromises()
      expect(wrapper.vm.isReadOnly).toBe(true)
      expect(wrapper.vm.lockedByUser).toBeNull()
      expect(wrapper.find('[data-testid="reference-readonly-notice"]').text()).toContain('lock.permissions_revoked')
      expect(wrapper.vm.$notify.warning).not.toHaveBeenCalled()
    })

    it('el cartel explica la granularidad del acquire', async () => {
      LockService.acquireRef.mockResolvedValue({
        success: false, lockedBy: 'Ana López', reason: 'locked_at_another_granularity'
      })
      await wrapper.vm.onModalShown()
      await flushPromises()
      expect(wrapper.find('[data-testid="reference-readonly-notice"]').text())
        .toContain('lock.locked_at_another_granularity')
    })

    it('el cartel explica el motivo del latido cuando se pierde el lock', async () => {
      LockService.acquireRef.mockResolvedValue({ success: true })
      await wrapper.vm.onModalShown()
      await flushPromises()
      window.dispatchEvent(new CustomEvent('ref-lock-lost', {
        detail: { refId: 'ref1', lockedBy: 'Ana López', reason: 'evicted_granularity_conflict' }
      }))
      await flushPromises()
      expect(wrapper.find('[data-testid="reference-readonly-notice"]').text())
        .toContain('lock.evicted_granularity')
    })

    it('llama releaseRef en resetModal', () => {
      wrapper.vm.resetModal()
      expect(LockService.releaseRef).toHaveBeenCalled()
    })

    it('no guarda (no llama Api.patch) cuando isReadOnly es true', async () => {
      await wrapper.setData({ isReadOnly: true })
      await wrapper.vm.performSave(false)
      await flushPromises()
      expect(Api.patch).not.toHaveBeenCalled()
    })
  })

  // Third editor with the same double message: the conflict toast plus a generic
  // "could not save, please try again" that cannot be acted on.
  describe('rechazo por lock al guardar', () => {
    const rejection = (status) => Object.assign(new Error('rejected'), {
      config: { url: '/isoqf_characteristics/char1/item/ref1' },
      response: { status, data: {} }
    })

    it('no agrega el error genérico cuando el guardado se rechaza por el lock', async () => {
      Api.patch.mockRejectedValue(rejection(409))

      await wrapper.vm.performSave(true)
      await flushPromises()

      expect(wrapper.vm.$notify.error).not.toHaveBeenCalled()
    })

    it('sí avisa cuando el guardado falla por el servidor', async () => {
      Api.patch.mockRejectedValue(rejection(500))

      await wrapper.vm.performSave(true)
      await flushPromises()

      expect(wrapper.vm.$notify.error).toHaveBeenCalledWith('notifications.save_error')
    })

    // El estudio lo borró otra persona: avisa OfflineIndicator y el editor se cierra.
    it('un estudio borrado no suma «no se pudo guardar»', async () => {
      Api.patch.mockRejectedValue(Object.assign(rejection(409), {
        response: { status: 409, data: { reason: 'reference_deleted' } }
      }))

      await wrapper.vm.performSave(true)
      await flushPromises()

      expect(wrapper.vm.$notify.error).not.toHaveBeenCalled()
    })

    // El estado 'error' existía pero el pie no lo dibujaba: el auto-guardado fallido era
    // mudo y la persona creía que lo escrito estaba a salvo.
    it('un auto-guardado fallido se ve en el pie del modal', async () => {
      const footerStub = {
        template: '<div><slot /><slot name="modal-footer" :ok="() => {}" :cancel="() => {}" /></div>'
      }
      const conPie = shallowMount(EditReferenceModal, {
        propsData: { reference: mockReference, charsData: mockCharsData, camelot: mockCamelot },
        mocks: {
          $t,
          $route: { params: { org_id: 'org1', id: 'proj1' } },
          $bvModal: { show: jest.fn(), hide: jest.fn() },
          $notify: { success: jest.fn(), error: jest.fn(), warning: jest.fn() }
        },
        stubs: {
          'b-modal': footerStub, 'b-row': true, 'b-col': true, 'b-card': true,
          'b-card-body': true, 'b-form-textarea': true, 'CustomFieldsManager': true
        }
      })
      Api.patch.mockRejectedValue(rejection(500))

      await conPie.vm.performSave(false)
      await flushPromises()

      expect(conPie.find('[data-testid="reference-autosave-error"]').text()).toContain('common.auto_save_error')
      expect(conPie.vm.$notify.error).not.toHaveBeenCalled()
      conPie.destroy()
    })
  })

  // Step 3's editor had the same hole as Step 4's: it listened for the conflict on
  // save but not for the lock going away, so a study taken over mid-edit stayed fully
  // writable on screen.
  describe('pérdida del lock con el editor abierto', () => {
    it('pasa a solo lectura cuando pierde el lock del estudio abierto', async () => {
      window.dispatchEvent(new CustomEvent('ref-lock-lost', {
        detail: { refId: 'ref1', lockedBy: 'Ana Pérez' }
      }))
      await flushPromises()

      expect(wrapper.vm.isReadOnly).toBe(true)
      expect(wrapper.vm.lockedByUser).toBe('Ana Pérez')
    })

    it('ignora la pérdida del lock de otro estudio', async () => {
      window.dispatchEvent(new CustomEvent('ref-lock-lost', {
        detail: { refId: 'ref9', lockedBy: 'Ana Pérez' }
      }))
      await flushPromises()

      expect(wrapper.vm.isReadOnly).toBe(false)
    })

    it('deja de escuchar el aviso al destruirse', () => {
      const removeSpy = jest.spyOn(window, 'removeEventListener')
      wrapper.destroy()
      expect(removeSpy).toHaveBeenCalledWith('ref-lock-lost', expect.any(Function))
      removeSpy.mockRestore()
    })
  })
})

// #428: el cartel de otra granularidad promete que desaparece solo cuando la otra persona
// termina; el modal vuelve a pedir el lock mientras siga abierto en ese estudio.
describe('EditReferenceModal.vue — reintento tras negativa por otra granularidad (#428)', () => {
  const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }
  const DENIED = { success: false, lockedBy: 'Ana López', reason: 'locked_at_another_granularity' }
  const notice = w => w.find('[data-testid="reference-readonly-notice"]')
  let wrapper

  function mountModal () {
    return shallowMount(EditReferenceModal, {
      propsData: {
        reference: { id: 'ref1', authors: ['Smith, J'], publication_year: '2020' },
        charsData: { id: 'char1', fields: [{ key: 'authors', label: 'Authors' }], items: [] },
        camelot: { fields: [], categories: [] }
      },
      mocks: {
        $t,
        $route: { params: { org_id: 'org1', id: 'proj1' } },
        $bvModal: { show: jest.fn(), hide: jest.fn() },
        $notify: { success: jest.fn(), error: jest.fn(), warning: jest.fn() }
      },
      stubs: {
        'b-modal': true, 'b-row': true, 'b-col': true, 'b-card': true, 'b-card-body': true,
        'b-form-textarea': true, 'CustomFieldsManager': true
      }
    })
  }

  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
    wrapper = mountModal()
  })
  afterEach(() => {
    wrapper.destroy()
    jest.useRealTimers()
  })

  it('cuando la otra persona suelta, el cartel desaparece y se puede editar', async () => {
    LockService.acquireRef.mockResolvedValueOnce(DENIED).mockResolvedValueOnce(DENIED)
    wrapper.vm.onModalShown()
    await settle()
    expect(notice(wrapper).text()).toContain('lock.locked_at_another_granularity')

    jest.advanceTimersByTime(15000)
    await settle()
    expect(notice(wrapper).text()).toContain('lock.locked_at_another_granularity')

    LockService.acquireRef.mockResolvedValueOnce({ success: true })
    jest.advanceTimersByTime(15000)
    await settle()

    expect(LockService.acquireRef).toHaveBeenCalledTimes(3)
    expect(LockService.acquireRef).toHaveBeenLastCalledWith('proj1', 'ref1')
    expect(notice(wrapper).exists()).toBe(false)
    expect(wrapper.vm.isReadOnly).toBe(false)
  })

  it('cerrar el modal corta el reintento', async () => {
    LockService.acquireRef.mockResolvedValueOnce(DENIED)
    wrapper.vm.onModalShown()
    await settle()

    wrapper.vm.resetModal()
    jest.advanceTimersByTime(60000)
    await settle()

    expect(LockService.acquireRef).toHaveBeenCalledTimes(1)
  })

  it('con otro motivo no reintenta', async () => {
    LockService.acquireRef.mockResolvedValueOnce({ success: false, lockedBy: 'Ana López', reason: 'locked_by_other_user' })
    wrapper.vm.onModalShown()
    await settle()

    jest.advanceTimersByTime(60000)
    await settle()

    expect(LockService.acquireRef).toHaveBeenCalledTimes(1)
  })
})
