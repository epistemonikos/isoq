import { shallowMount } from '@vue/test-utils'
import Filters from '@/components/tableActions/Filters.vue'

jest.mock('@/utils/xlsxExporter', () => ({
  exportTableToXLSX: jest.fn().mockResolvedValue(undefined)
}))

jest.mock('@/utils/commons.js', () => ({
  orderKeys: jest.fn(obj => obj)
}))

// Import after mocks so we get the mocked version
const { exportTableToXLSX } = require('@/utils/xlsxExporter')

const defaultProps = {
  tableSettings: { filter: '' },
  idname: 'test-table',
  type: 'chars_of_studies',
  fields: [{ key: 'title', label: 'Title' }],
  items: [{ title: 'Item 1', ref_id: 42 }]
}

function createWrapper (propsData = {}) {
  return shallowMount(Filters, {
    propsData: { ...defaultProps, ...propsData },
    mocks: {
      $t: key => key
    }
  })
}

describe('Filters.vue — toCSV', () => {
  beforeEach(() => {
    exportTableToXLSX.mockClear()
  })

  it('calls exportTableToXLSX with filename "Characteristics of studies" for chars_of_studies', async () => {
    const wrapper = createWrapper()
    await wrapper.vm.toCSV('chars_of_studies')
    expect(exportTableToXLSX).toHaveBeenCalledTimes(1)
    expect(exportTableToXLSX).toHaveBeenCalledWith(
      expect.objectContaining({ filename: 'Characteristics of studies' })
    )
  })

  it('calls exportTableToXLSX with filename "Methodological assessments" for meth_assessments', async () => {
    const wrapper = createWrapper()
    await wrapper.vm.toCSV('meth_assessments')
    expect(exportTableToXLSX).toHaveBeenCalledTimes(1)
    expect(exportTableToXLSX).toHaveBeenCalledWith(
      expect.objectContaining({ filename: 'Methodological assessments' })
    )
  })

  it('calls exportTableToXLSX with filename "Extracted data" for extracted_data', async () => {
    const wrapper = createWrapper()
    await wrapper.vm.toCSV('extracted_data')
    expect(exportTableToXLSX).toHaveBeenCalledTimes(1)
    expect(exportTableToXLSX).toHaveBeenCalledWith(
      expect.objectContaining({ filename: 'Extracted data' })
    )
  })

  it('calls exportTableToXLSX with filename "exportable_table" for unknown type', async () => {
    const wrapper = createWrapper()
    await wrapper.vm.toCSV('unknown')
    expect(exportTableToXLSX).toHaveBeenCalledTimes(1)
    expect(exportTableToXLSX).toHaveBeenCalledWith(
      expect.objectContaining({ filename: 'exportable_table' })
    )
  })

  it('calls exportTableToXLSX with excludeKeys: ["ref_id"]', async () => {
    const wrapper = createWrapper()
    await wrapper.vm.toCSV('chars_of_studies')
    expect(exportTableToXLSX).toHaveBeenCalledWith(
      expect.objectContaining({ excludeKeys: ['ref_id'] })
    )
  })
})

describe('Filters.vue — export button label (#373)', () => {
  it('shows the shared «Export to Excel» label', () => {
    const text = createWrapper().text()
    expect(text).toContain('common.export_to_excel')
    expect(text).not.toContain('characteristics.export_xls')
  })
})

// #416: el Excel de una tabla con la búsqueda activa lleva las filas que la tabla muestra.
describe('Filters.vue — toCSV follows the search', () => {
  beforeEach(() => exportTableToXLSX.mockClear())

  it('with the rows on screen, exports only those', async () => {
    const shown = [{ title: 'Item 1', ref_id: 42 }]
    const wrapper = createWrapper({ items: [...shown, { title: 'Other', ref_id: 7 }], shownItems: shown })
    await wrapper.vm.toCSV('chars_of_studies')
    expect(exportTableToXLSX.mock.calls[0][0].items).toEqual(shown)
  })

  it('without them (no search), exports every row', async () => {
    const items = [{ title: 'Item 1' }, { title: 'Other' }]
    const wrapper = createWrapper({ items, shownItems: null })
    await wrapper.vm.toCSV('chars_of_studies')
    expect(exportTableToXLSX.mock.calls[0][0].items).toEqual(items)
  })
})

describe('Filters.vue — search box (no prop mutation)', () => {
  const mountFull = (tableSettings) => require('@vue/test-utils').mount(Filters, {
    propsData: { ...defaultProps, tableSettings },
    mocks: { $t: key => key },
    stubs: ['b-row', 'b-col', 'b-card', 'b-form-group', 'b-input-group', 'b-input-group-append'].reduce((s, n) => ({ ...s, [n]: { template: '<div><slot /></div>' } }), {})
  })

  it('typing emits update:filter and leaves the parent object untouched', async () => {
    const settings = { filter: '' }
    const wrapper = mountFull(settings)
    wrapper.vm.onFilterInput('smith')
    expect(wrapper.emitted('update:filter')).toEqual([['smith']])
    expect(settings.filter).toBe('')
  })

  it('clear emits an empty filter and leaves the parent object untouched', async () => {
    const settings = { filter: 'smith' }
    const wrapper = mountFull(settings)
    wrapper.vm.clearFilter()
    expect(wrapper.emitted('update:filter')).toEqual([['']])
    expect(settings.filter).toBe('smith')
  })
})
