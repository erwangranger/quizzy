// Direct unit coverage for the PWA update composable. Until now the SW
// update lifecycle was only ever exercised through the app-mount mock, so a
// regression in the composable's own wiring (callback -> promptShow, prompt()
// delegation, dismiss, failure isolation) kept players on a stale bundle
// while every gate stayed green. Only virtual:pwa-register's registerSW is
// mocked: everything below runs the real composable inside a real component
// setup, driven through the callbacks the plugin would fire.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import { usePwaUpdate } from './usePwaUpdate'

const { registerSWMock, pluginUpdateSW } = vi.hoisted(() => ({
  registerSWMock: vi.fn(),
  pluginUpdateSW: vi.fn(() => Promise.resolve()),
}))

vi.mock('virtual:pwa-register', () => ({
  registerSW: registerSWMock,
}))

// The callbacks the composable hands to registerSW: structural, so the test
// contract is exactly what usePwaUpdate consumes, not the plugin's full type.
interface SwRegisterOptions {
  onNeedRefresh: () => void
  onRegisterError: () => void
}

// The plugin options captured by the latest mount (one host per test).
function swOptions(): SwRegisterOptions {
  const call = registerSWMock.mock.calls.at(-1)
  if (!call) throw new Error('registerSW was not called during mount')
  return call[0] as unknown as SwRegisterOptions
}

// jsdom implements no navigator.serviceWorker: define the minimum the
// composable's support guard checks, or it would skip registration entirely.
function fakeServiceWorkerSupport() {
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { controller: null },
  })
}

function stubVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state,
  })
}

// Mounts a throwaway host that runs the real composable in a real component
// setup (registration happens in onMounted) and surfaces its return values.
// The direct ref handle keeps working after unmount, which the vm proxy does
// not guarantee.
function mountPwaHost() {
  let pwa: ReturnType<typeof usePwaUpdate> | undefined
  const Host = defineComponent({
    setup() {
      const bindings = usePwaUpdate()
      pwa = bindings
      return { ...bindings }
    },
    render: () => null,
  })
  const wrapper = mount(Host)
  if (!pwa) throw new Error('host setup did not run')
  return { wrapper, pwa }
}

enableAutoUnmount(afterEach)

describe('usePwaUpdate', () => {
  beforeEach(() => {
    registerSWMock.mockReset()
    registerSWMock.mockImplementation(() => pluginUpdateSW)
    pluginUpdateSW.mockClear()
    fakeServiceWorkerSupport()
  })

  afterEach(() => {
    delete (navigator as { serviceWorker?: unknown }).serviceWorker
    delete (document as { visibilityState?: unknown }).visibilityState
  })

  it('registers on mount and flips promptShow when onNeedRefresh fires', () => {
    const { wrapper, pwa } = mountPwaHost()
    expect(registerSWMock).toHaveBeenCalledTimes(1)
    expect(pwa.promptShow.value).toBe(false)

    swOptions().onNeedRefresh()
    expect(pwa.promptShow.value).toBe(true)
    expect(wrapper.vm.promptShow).toBe(true)
  })

  it('updateSW delegates to the plugin callback (SKIP_WAITING path)', async () => {
    const { pwa } = mountPwaHost()

    await pwa.updateSW(true)
    expect(pluginUpdateSW).toHaveBeenCalledWith(true)

    await pwa.updateSW()
    expect(pluginUpdateSW).toHaveBeenCalledWith(undefined)
  })

  it('promptDismiss hides the banner without touching the plugin callback', () => {
    const { pwa } = mountPwaHost()
    swOptions().onNeedRefresh()
    expect(pwa.promptShow.value).toBe(true)

    pwa.promptDismiss()
    expect(pwa.promptShow.value).toBe(false)
    expect(pluginUpdateSW).not.toHaveBeenCalled()
  })

  it('hides the banner when the page is hidden mid-prompt, not when visible', () => {
    const { pwa } = mountPwaHost()
    const options = swOptions()
    options.onNeedRefresh()
    expect(pwa.promptShow.value).toBe(true)

    document.dispatchEvent(new Event('visibilitychange'))
    expect(pwa.promptShow.value).toBe(true)

    stubVisibility('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(pwa.promptShow.value).toBe(false)
  })

  it('onRegisterError retracts the prompt instead of surfacing an error', () => {
    const { pwa } = mountPwaHost()
    const options = swOptions()
    options.onNeedRefresh()
    expect(pwa.promptShow.value).toBe(true)

    expect(() => options.onRegisterError()).not.toThrow()
    expect(pwa.promptShow.value).toBe(false)
  })

  it('a synchronous registerSW failure leaves the UI inert instead of throwing', async () => {
    registerSWMock.mockImplementationOnce(() => {
      throw new Error('registration unavailable')
    })

    // mount() itself must survive: the composable catches the throw, keeps
    // no plugin callback, and the banner never appears.
    const { pwa } = mountPwaHost()
    expect(pwa.promptShow.value).toBe(false)
    await expect(pwa.updateSW(true)).resolves.toBeUndefined()
    expect(pluginUpdateSW).not.toHaveBeenCalled()
  })

  it('without serviceWorker support the composable is a full no-op', async () => {
    delete (navigator as { serviceWorker?: unknown }).serviceWorker
    const { pwa } = mountPwaHost()

    expect(registerSWMock).not.toHaveBeenCalled()
    expect(pwa.promptShow.value).toBe(false)
    await expect(pwa.updateSW(true)).resolves.toBeUndefined()
    expect(pluginUpdateSW).not.toHaveBeenCalled()
  })

  it('unmount removes the visibilitychange listener', () => {
    const { wrapper, pwa } = mountPwaHost()
    swOptions().onNeedRefresh()
    expect(pwa.promptShow.value).toBe(true)

    wrapper.unmount()
    stubVisibility('hidden')
    document.dispatchEvent(new Event('visibilitychange'))

    // The listener is gone: the hidden event no longer dismisses.
    expect(pwa.promptShow.value).toBe(true)
  })
})
