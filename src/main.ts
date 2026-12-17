// App bootstrap. When the URL carries a ?bank= parameter, the custom bank is
// loaded and normalized before mount: the game renders with the custom
// category preselected and a fitting default count. A broken or invalid bank
// never blocks the app — errors land in the console and the game simply plays
// without the custom questions. One pinia instance is created here and reused
// for both the preset and the mount: a second createPinia() would install the
// preset into a store the mounted app never sees.
import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import './main.scss'
import './styles/themes.css'
import './analytics' // side effects only; the binding was unused
import App from './App.vue'
import { bankGate, gateForBank, loadCustomBankParam, setCustomBank, presetSetup } from './customBank'
import { parseUrlSetup } from './urlSetup'
import { activeLocale, restoreLang, syncDocumentLocale } from './locales'
import { useGameStore } from './store/store'
import { revealIconsWhenReady } from './fontGate'

// Icon-font gate (design reviews t_6e958c63, t_a3e7cab0): index.html holds
// .material-icons at size 0 until html carries .icons-ready (inline there:
// a main.scss rule would sit inside the render-blocking Google @import
// chain and never apply on a cold visit). Start lifting the gate as early
// as possible; the module reveals only once an enumerated Material Icons
// face reports status "loaded", so the raw ligature words never paint on a
// first visit.
void revealIconsWhenReady(document)

const pinia = createPinia()

// Language persistence (UX review F13): put the saved choice back before any
// store state is built, so localized defaults (player names) and the first
// render come up in the restored locale, and mirror it into setup.lang so the
// Starter reflects it. A ?lang= in the URL wins over the saved choice; a ?bank=
// preset below may still override the session language with the deck's own.
const urlSetup = parseUrlSetup()
const restoredLang = restoreLang()
const lang = urlSetup.lang ?? restoredLang
if (lang !== 'en' || restoredLang !== 'en') useGameStore(pinia).setSetup({ lang })

const bankResult = await loadCustomBankParam()
// A remote deck is gated before anything plays (BankGate in App.vue): the
// host must be acknowledged, or the load error shown with no game offered.
bankGate.value = gateForBank(bankResult)
if (bankResult && bankResult.questions.length > 0) {
  setCustomBank(bankResult.questions, bankResult.name)
  const preset = presetSetup(bankResult.questions)
  useGameStore(pinia).setSetup(preset)
} else if (bankResult && bankResult.errors.length > 0) {
  console.warn(`Custom bank failed to load (${bankResult.source}): ${bankResult.errors.join('; ')}`)
}
// ?players= is applied after the bank preset (which sets language, category
// and count only). Two or more players default to pass-and-play in setSetup.
if (urlSetup.players !== undefined) useGameStore(pinia).setSetup({ players: urlSetup.players })

// Mount only once the selected language's question bank is in memory: the
// first Starter render must already see its pool. A failed fetch does not
// block the app; the Starter shows the error with a retry.
const store = useGameStore(pinia)
await store.loadBank(store.setup.lang)

// A11y (UX review F2): <html lang> and the tab title follow the active locale
// from boot on — screen readers switch pronunciation rules on lang, so a
// French session must never keep lang="en". immediate applies the boot locale
// before first render; sync keeps every later switch in the same tick as the
// click. index.html keeps lang="en" as the static pre-JS default.
watch(activeLocale, syncDocumentLocale, { immediate: true, flush: 'sync' })

createApp(App).use(pinia).mount('#app')
