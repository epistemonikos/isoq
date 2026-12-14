import { shallowMount } from '@vue/test-utils'
import deniedLockRetryMixin, { DENIED_LOCK_RETRY_MS } from '@/mixins/deniedLockRetryMixin'

/**
 * #428: el cartel de «otra persona trabaja en este estudio» promete que desaparece solo.
 * La promesa la cumple este mixin: vuelve a pedir el lock mientras el motivo sea uno que
 * se destraba solo, y nunca para otro motivo.
 */
const Host = {
  mixins: [deniedLockRetryMixin],
  render: h => h('div')
}

describe('deniedLockRetryMixin', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('reintenta una negativa por otra granularidad pasado el intervalo', () => {
    const wrapper = shallowMount(Host)
    const attempt = jest.fn()

    expect(wrapper.vm.scheduleDeniedLockRetry('locked_at_another_granularity', attempt)).toBe(true)
    jest.advanceTimersByTime(DENIED_LOCK_RETRY_MS - 1)
    expect(attempt).not.toHaveBeenCalled()
    jest.advanceTimersByTime(1)
    expect(attempt).toHaveBeenCalledTimes(1)
    wrapper.destroy()
  })

  it.each([
    ['locked_by_other_user'],
    ['lock_expired'],
    ['reference_deleted'],
    [null],
    ['lo_que_inventen_manana']
  ])('no reintenta con motivo %s', (reason) => {
    const wrapper = shallowMount(Host)
    const attempt = jest.fn()

    expect(wrapper.vm.scheduleDeniedLockRetry(reason, attempt)).toBe(false)
    jest.advanceTimersByTime(DENIED_LOCK_RETRY_MS * 3)
    expect(attempt).not.toHaveBeenCalled()
    wrapper.destroy()
  })

  it('cancelar deja sin efecto el reintento pendiente', () => {
    const wrapper = shallowMount(Host)
    const attempt = jest.fn()

    wrapper.vm.scheduleDeniedLockRetry('locked_at_another_granularity', attempt)
    wrapper.vm.cancelDeniedLockRetry()
    jest.advanceTimersByTime(DENIED_LOCK_RETRY_MS * 3)
    expect(attempt).not.toHaveBeenCalled()
    wrapper.destroy()
  })

  it('programar de nuevo reemplaza el anterior: nunca hay dos en vuelo', () => {
    const wrapper = shallowMount(Host)
    const first = jest.fn()
    const second = jest.fn()

    wrapper.vm.scheduleDeniedLockRetry('locked_at_another_granularity', first)
    wrapper.vm.scheduleDeniedLockRetry('locked_at_another_granularity', second)
    jest.advanceTimersByTime(DENIED_LOCK_RETRY_MS)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
    wrapper.destroy()
  })

  it('una negativa con otro motivo cancela el reintento que quedaba', () => {
    const wrapper = shallowMount(Host)
    const attempt = jest.fn()

    wrapper.vm.scheduleDeniedLockRetry('locked_at_another_granularity', attempt)
    wrapper.vm.scheduleDeniedLockRetry('locked_by_other_user', attempt)
    jest.advanceTimersByTime(DENIED_LOCK_RETRY_MS * 3)
    expect(attempt).not.toHaveBeenCalled()
    wrapper.destroy()
  })

  it('destruir el componente cancela el reintento', () => {
    const wrapper = shallowMount(Host)
    const attempt = jest.fn()

    wrapper.vm.scheduleDeniedLockRetry('locked_at_another_granularity', attempt)
    wrapper.destroy()
    jest.advanceTimersByTime(DENIED_LOCK_RETRY_MS * 3)
    expect(attempt).not.toHaveBeenCalled()
  })
})
