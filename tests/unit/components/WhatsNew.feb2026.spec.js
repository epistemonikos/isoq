import { mount, createLocalVue } from '@vue/test-utils'
import VueI18n from 'vue-i18n'
import WhatsNew from '@/components/WhatsNew'
import en from '@/lang/en.json'
import es from '@/lang/es.json'
import pt from '@/lang/pt.json'

const localVue = createLocalVue()
localVue.use(VueI18n)

const mountIn = (locale) => mount(WhatsNew, {
  localVue,
  i18n: new VueI18n({ locale, messages: { en, es, pt } }),
  stubs: { 'b-container': { template: '<div><slot /></div>' } }
})

// The February 2026 entry lived only on master (113e6ff4, 30fa3b3d); develop must carry it.
describe('WhatsNew: February 2026 publishing requirements', () => {
  for (const [locale, messages] of Object.entries({ en, es, pt })) {
    it(`${locale}: renders the entry above February 2025`, () => {
      const text = mountIn(locale).text()
      const feb2026 = text.indexOf(messages.updates.feb_2026)
      expect(messages.updates.feb_2026).toBeTruthy()
      expect(feb2026).toBeGreaterThan(-1)
      expect(text).toContain(messages.updates.publish_requirements_title)
      expect(text).toContain(messages.updates.publish_requirements_desc)
      expect(feb2026).toBeLessThan(text.indexOf(messages.updates.feb_2025))
    })
  }

  it('en: keeps the wording published on master', () => {
    expect(en.updates.publish_requirements_desc).toContain('Interactive Summary of Qualitative Findings (iSoQ)')
    expect(en.updates.publish_requirements_desc).toContain('iSoQs on the database have a minimum level')
  })
})
