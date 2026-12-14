import { mount, createLocalVue } from '@vue/test-utils'
import editListExtractedData from '@/components/list/editListExtractedData.vue'
import Filters from '@/components/tableActions/Filters.vue'

jest.mock('@/utils/Api', () => ({
  get: jest.fn().mockResolvedValue({ data: [] }),
  post: jest.fn().mockResolvedValue({ data: {} }),
  patch: jest.fn().mockResolvedValue({ data: {} }),
  delete: jest.fn().mockResolvedValue({ data: {} })
}))
jest.mock('@/utils/xlsxExporter', () => ({ exportTableToXLSX: jest.fn() }))

const localVue = createLocalVue()
const passthrough = { template: '<div><slot /></div>' }

// The Worksheet mounts this table without passing showFilters (editList.vue): the search box has
// to show there, and stay hidden only where a parent turns it off (the evidence profile).
const mountTable = (extra = {}) => mount(editListExtractedData, {
  localVue,
  propsData: {
    ui: {},
    show: { selected: ['ed'] }, // la Worksheet sólo muestra la sección si el lector la tiene marcada
    mode: 'edit',
    list: { id: 'list1', organization: 'org1' },
    permission: true,
    extractedData: {
      id: 'ed1',
      fields: [{ key: 'authors', label: 'Authors' }, { key: 'column_0', label: 'Col' }],
      fieldsObj: [],
      items: [{ ref_id: 'ref1', authors: 'Smith 2020', column_0: 'x' }]
    },
    modePrintFieldObject: [],
    refsWithTitle: [],
    ...extra
  },
  mocks: { $t: key => key, $route: { params: { org_id: 'org1', id: 'list1' } } },
  stubs: {
    'bc-filters': Filters,
    'b-form-input': { props: ['value'], template: '<input class="search-box" :value="value">' },
    'b-row': passthrough, 'b-col': passthrough, 'b-card': passthrough, 'b-form-group': passthrough,
    'b-input-group': passthrough, 'b-input-group-append': passthrough, 'b-button': passthrough,
    videoHelp: true, 'back-to-top': true, 'b-table': true, 'b-modal': true, 'font-awesome-icon': true,
    'b-alert': true, 'b-link': true, 'b-form-textarea': true
  }
})

describe('editListExtractedData — search box', () => {
  it('shows the search box when the parent does not say otherwise (the Worksheet)', async () => {
    const wrapper = mountTable()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('input.search-box').exists()).toBe(true)
    wrapper.destroy()
  })

  it('hides it when the parent turns it off (the evidence profile)', async () => {
    const wrapper = mountTable({ showFilters: false })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('a[name="extracted-data"]').exists()).toBe(true) // la tabla sí se dibujó
    expect(wrapper.find('input.search-box').exists()).toBe(false)
    wrapper.destroy()
  })
})
