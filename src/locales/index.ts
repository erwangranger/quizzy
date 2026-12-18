import { ref } from 'vue'
import { customBankName } from '../customBank'

export type Locale = 'en' | 'fr'
export type LocaleKey = keyof typeof en

// Exported for the runtime dictionary-parity test (locales.test.ts); the
// app itself only ever reads through t()/categoryLabel().
export const en = {
  'app.title': 'Quizzy 🥴',
  'about.menu': 'Menu',
  'about.contentUpdated': 'questions updated {date}',
  'about.newsHorizon': 'news through {date}',
  'about.questionCount': '{n} questions',
  'about.source': 'Source on GitHub',
  'about.creditLead': 'Quizzy started life as a fork of',
  'about.issues': 'Report an issue',
  'about.resetSeen': 'Reset question history',
  'about.schemeLead': 'Colour scheme',
  'scheme.default': 'Quizzy classic',
  'scheme.dark': 'Dark',
  'scheme.contrast': 'High contrast',
  'scheme.ocean': 'Ocean',
  'scheme.sunset': 'Sunset',
  'scheme.grape': 'Grape',
  'about.creditName': "Christopher Murphy's open-source quiz app",
  'about.installLead':
    'Quizzy is a progressive web app: add it to your home screen or desktop for full-screen play, even offline. How to install it:',
  'about.installChrome':
    'Chrome/Edge (Android/Desktop): a banner appears when you visit the site — tap "Add to Quizzy".',
  'about.installSafari': 'Safari (iOS): tap the Share button → "Add to Home Screen".',
  'about.installFirefox': 'Firefox (Android): tap the menu (⋮) → "Add to Home Screen" or "Install".',
  'about.installAfter': 'Once installed, Quizzy launches full screen like any other app, with no browser bars.',
  'about.howtoLead': 'How to play',
  'instructions.body': 'Symptoms may include knowledge vertigo.',
  'instructions.quizmaster':
    'Quizmaster: one phone for the whole group. One person reads each question aloud and everyone answers out loud; tap Reveal, then mark who was right.',
  'instructions.passPlay':
    'Pass and Play: the phone goes around the table, and each player answers their turn in private.',
  'instructions.hideChoices':
    'Quizmaster tip: turn on Hide Choices for open answers. The options stay hidden until the reveal.',
  'starter.start': 'Start',
  'starter.noMatch': 'No questions match this filter.',
  'starter.noMatchHint': 'Adjust or clear your category and difficulty choices to start a game.',
  'starter.bankLoading': 'Loading questions…',
  'starter.bankError': "Couldn't load the questions for this language.",
  'starter.bankRetry': 'Try again',
  'starter.resume': 'Resume game',
  'starter.resumeHint': 'Question {round} of {total}',
  'starter.language': 'Language',
  'starter.lang.en': 'English',
  'starter.lang.fr': 'Français',
  'starter.difficulty': 'Difficulty',
  'difficulty.any': 'Any',
  'starter.questionCount': 'Number of Questions',
  'starter.customDeck': 'Custom banks',
  'starter.customFile': 'Choose a .json file',
  'starter.customPaste': '…or paste deck JSON here',
  'starter.customLoad': 'Load deck',
  'starter.customShipped': 'Pre-made banks',
  'starter.customOwn': 'Your own deck',
  'starter.customLoading': 'Loading bank…',
  'starter.customLoaded': 'Loaded {n} questions',
  'starter.customLoadedOne': 'Loaded 1 question',
  'starter.customFailed': 'No questions loaded',
  'starter.linksTitle': 'Share links (shipped quizzes open by file name; your own deck travels inside its link)',
  'starter.linkPreparing': 'Preparing link…',
  'starter.linkUnavailable': 'Link unavailable',
  'starter.linkCopy': 'Copy link',
  'starter.linkCopied': 'Link copied!',
  'starter.linkCopyFailed': 'Could not copy: select the link and copy it by hand',
  'starter.linkLong': 'Long link ({n} characters): some chat apps may cut it off. Shorter decks make safer links.',
  'starter.linkOwn': 'Your loaded deck',
  'starter.chooseCategory': 'Choose Category',
  'starter.allCategories': 'All Categories',
  'starter.categoriesSelected': 'selected',
  'category.geography': 'Geography',
  'category.history': 'History',
  'category.science': 'Science',
  'category.arts-literature': 'Arts & Literature',
  'category.entertainment': 'Entertainment',
  'category.sports-leisure': 'Sports & Leisure',
  'category.music': 'Music',
  'category.food-drink': 'Food & Drink',
  'category.technology': 'Technology',
  'category.recent-news': 'Recent News',
  'category.course-materials': 'Course materials',
  'category.custom': 'Custom',
  'questions.next': 'Next',
  'questions.reveal': 'Reveal',
  'questions.skip': 'Skip',
  'questions.menu': 'Main Menu',
  'questions.flag': 'Flag this question',
  'flag.lead': "What's wrong?",
  'flag.wrongAnswer': 'Wrong answer',
  'flag.badExplanation': 'Wrong or unclear explanation',
  'flag.stale': 'Outdated — things have changed',
  'flag.deadSource': 'Dead source link',
  'flag.copied': 'Report copied — paste it where you like',
  'flag.opened': 'Opening a GitHub report in a new tab.',
  'flag.openedCopied':
    'Opening a GitHub report in a new tab. If nothing opens, the report is already copied — paste it where you like.',
  'questions.poolReset': "Some of these questions you've seen before — repeating the least recent ones!",
  'gameboard.turn': "{name}'s Turn",
  'scoredots.correct': 'Correct',
  'scoredots.incorrect': 'Incorrect',
  'scoredots.pending': 'Not answered yet',
  'player.default': 'Player {n}',
  'gameover.title': 'Game Over!',
  'gameover.score': 'Score: {score}/{total}',
  'gameover.points': '{points} pts',
  'gameover.correct': '{correct}/{total} correct',
  'gameover.breakdown': 'Category breakdown',
  'gameover.newGame': 'New Game',
  'gameover.rematch': 'Rematch!',
  'gameover.night.standings': 'Night standings',
  'gameover.night.afterOne': 'Totals after 1 game',
  'gameover.night.after': 'Totals after {games} games',
  'gameover.night.end': 'End Night',
  'gameover.night.champion': 'Night champion: {names}',
  'gameover.tiebreak.title': 'Tie-break!',
  'gameover.tiebreak.lead': '{names} are tied on {points} points. One extra question decides the winner.',
  'gameover.tiebreak.call': 'Read it aloud, let the tied teams answer on paper, then call the winner.',
  'share.title': 'Share your result',
  'share.button': 'Share',
  'share.copied': 'Copied!',
  'share.cta': 'Play at {url}',
  'share.fallbackHint': 'Copy blocked: select the text below and copy it by hand.',
  'share.tiePending': 'Tie-break pending: one extra question decides the winner.',
  'share.tieTied': 'Tied game',
  'interstitial.passTo': 'Pass to {name}',
  'interstitial.ready': "I'm ready",
  'reveal.correctAnswer': 'Correct answer: {answer}',
  'reveal.explanation': 'Explanation',
  'reveal.source': 'Source',
  'reveal.asOf': 'As of {date}',
  'reveal.whoWasRight': 'Who was right?',
  'bank.gate.title': 'Custom deck from {host}',
  'bank.gate.body':
    'You opened a link to this deck. Quizzy did not write its questions. The host is shown beside each Source link.',
  'bank.gate.acknowledge': 'Play this deck',
  'bank.error.title': 'This custom deck could not be loaded',
  'bank.error.source': 'Link: {source}',
  'bank.error.leave': 'Open Quizzy without this deck',
  'starter.players': 'Players',
  'starter.mode': 'Multiplayer Mode',
  'starter.playerName': 'Name of player {n}',
  'starter.quizmaster': 'Quizmaster',
  'starter.passPlay': 'Pass and Play',
  'starter.passPlayCapped': 'Pass and Play plays on this phone: up to 4 players. For more teams, use Quizmaster.',
  'starter.hideChoices': 'Hide Choices',
  'starter.weightByDifficulty': 'Weight by Difficulty',
  'difficulty.1': 'Easy',
  'difficulty.2': 'Medium',
  'difficulty.3': 'Hard',
  'message.0': "Ouch. Well, at least you can't go down from here.",
  'message.1': 'Time to brush up on your knowledge.',
  'message.2': 'Were you just guessing?',
  'message.4': "Don't worry — that's an average score.",
  'message.6': 'You may one day be a wealth of knowledge. Just not today.',
  'message.8': "You're on your way to becoming a quiz master.",
  'message.10': 'Holy snikes!! A perfect score! Excellent work.',
  'update.prompt': 'New version available — tap to refresh',
  'update.refresh': 'Refresh',
  'consent.label': 'Analytics consent',
  'consent.text':
    'Quizzy uses Google Analytics to count games and questions. It loads only if you accept; declining keeps it off.',
  'consent.accept': 'Accept',
  'consent.decline': 'Decline',
} as const

export const fr: Record<keyof typeof en, string> = {
  'app.title': 'Quizzy 🥴',
  'about.menu': 'Menu',
  'about.contentUpdated': 'questions mises à jour le {date}',
  'about.newsHorizon': "actualités jusqu'au {date}",
  'about.questionCount': '{n} questions',
  'about.source': 'Source sur GitHub',
  'about.issues': 'Signaler un problème',
  'about.resetSeen': "Réinitialiser l'historique des questions",
  'about.schemeLead': 'Thème de couleurs',
  'scheme.default': 'Quizzy classique',
  'scheme.dark': 'Sombre',
  'scheme.contrast': 'Contraste élevé',
  'scheme.ocean': 'Océan',
  'scheme.sunset': 'Coucher de soleil',
  'scheme.grape': 'Raisin',
  'about.creditLead': 'Quizzy a commencé comme un fork de',
  'about.creditName': "l'app quiz open source de Christopher Murphy",
  'about.installLead':
    "Quizzy est une application web progressive (PWA) : ajoutez-la à votre écran d'accueil ou à votre bureau pour jouer en plein écran, même hors ligne. Voici comment l'installer :",
  'about.installChrome':
    'Chrome/Edge (Android/Bureau) : une bannière apparaît sur le site — touchez « Ajouter à Quizzy ».',
  'about.installSafari': "Safari (iOS) : touchez le bouton Partager → « Sur l'écran d'accueil ».",
  'about.installFirefox': "Firefox (Android) : touchez le menu (⋮) → « Ajouter à l'écran d'accueil » ou « Installer ».",
  'about.installAfter':
    "Une fois installée, Quizzy s'ouvre en plein écran comme n'importe quelle app, sans barres de navigateur.",
  'about.howtoLead': 'Comment jouer',
  'instructions.body': 'Peut provoquer un savoir vertigineux',
  'instructions.quizmaster':
    'Meneur de jeu : un seul téléphone pour tout le groupe. Une personne lit chaque question à voix haute et tout le monde répond oralement ; touchez Révéler, puis marquez qui avait raison.',
  'instructions.passPlay':
    'De main en main : le téléphone passe autour de la table et chaque joueur répond à son tour en privé.',
  'instructions.hideChoices':
    'Astuce Meneur de jeu : activez Masquer les choix pour jouer en questions ouvertes. Les options restent invisibles jusqu’à la révélation.',
  'starter.start': 'Commencer',
  'starter.noMatch': 'Aucune question ne correspond à ce filtre.',
  'starter.noMatchHint': 'Modifiez ou effacez vos choix de catégorie et de difficulté pour lancer une partie.',
  'starter.bankLoading': 'Chargement des questions…',
  'starter.bankError': 'Impossible de charger les questions de cette langue.',
  'starter.bankRetry': 'Réessayer',
  'starter.resume': 'Reprendre la partie',
  'starter.resumeHint': 'Question {round} sur {total}',
  'starter.language': 'Langue',
  'starter.lang.en': 'English',
  'starter.lang.fr': 'Français',
  'starter.difficulty': 'Difficulté',
  'difficulty.any': 'Toutes',
  'starter.questionCount': 'Nombre de questions',
  'starter.customDeck': 'Quiz personnalisés',
  'starter.customFile': 'Choisir un fichier .json',
  'starter.customPaste': '… ou collez le JSON du quiz ici',
  'starter.customLoad': 'Charger le quiz',
  'starter.customShipped': "Quiz prêts à l'emploi",
  'starter.customOwn': 'Votre propre quiz',
  'starter.customLoading': 'Chargement du quiz…',
  'starter.customLoaded': '{n} questions chargées',
  'starter.customLoadedOne': '1 question chargée',
  'starter.customFailed': 'Aucune question chargée',
  'starter.linksTitle':
    'Liens de partage (les quiz fournis s’ouvrent par nom de fichier ; votre propre quiz voyage dans son lien)',
  'starter.linkPreparing': 'Préparation du lien…',
  'starter.linkUnavailable': 'Lien indisponible',
  'starter.linkCopy': 'Copier le lien',
  'starter.linkCopied': 'Lien copié !',
  'starter.linkCopyFailed': 'Copie impossible : sélectionnez le lien et copiez-le à la main',
  'starter.linkLong':
    'Lien long ({n} caractères) : certaines applis de messagerie peuvent le couper. Un quiz plus court donne un lien plus sûr.',
  'starter.linkOwn': 'Votre quiz chargé',
  'starter.chooseCategory': 'Choisir une catégorie',
  'starter.allCategories': 'Toutes les catégories',
  'starter.categoriesSelected': 'sélectionnées',
  'category.geography': 'Géographie',
  'category.history': 'Histoire',
  'category.science': 'Science',
  'category.arts-literature': 'Arts et littérature',
  'category.entertainment': 'Divertissement',
  'category.sports-leisure': 'Sports et loisirs',
  'category.music': 'Musique',
  'category.food-drink': 'Cuisine et boissons',
  'category.technology': 'Technologie',
  'category.recent-news': 'Actualités récentes',
  'category.course-materials': 'Supports de cours',
  'questions.next': 'Suivant',
  'questions.reveal': 'Révéler',
  'questions.skip': 'Passer',
  'questions.menu': 'Menu principal',
  'questions.flag': 'Signaler cette question',
  'flag.lead': "Qu'est-ce qui ne va pas ?",
  'flag.wrongAnswer': 'Mauvaise réponse',
  'flag.badExplanation': 'Explication fausse ou peu claire',
  'flag.stale': 'Périmée — les choses ont changé',
  'flag.deadSource': 'Lien source cassé',
  'flag.copied': 'Signalement copié — collez-le où vous voulez',
  'flag.opened': 'Ouverture d’un signalement GitHub dans un nouvel onglet.',
  'flag.openedCopied':
    'Ouverture d’un signalement GitHub dans un nouvel onglet. Si rien ne s’ouvre, le signalement est déjà copié — collez-le où vous voulez.',
  'questions.poolReset': 'Certaines de ces questions ont déjà été vues — on remet les moins récentes !',
  'gameboard.turn': 'Au tour de {name}',
  'scoredots.correct': 'Correct',
  'scoredots.incorrect': 'Incorrect',
  'scoredots.pending': 'Pas encore répondu',
  'player.default': 'Joueur {n}',
  'gameover.title': 'Partie terminée !',
  'gameover.score': 'Score : {score}/{total}',
  'gameover.points': '{points} pts',
  'category.custom': 'Personnalisé',
  'gameover.correct': '{correct}/{total} bonnes réponses',
  'gameover.breakdown': 'Détail par catégorie',
  'gameover.newGame': 'Nouvelle partie',
  'gameover.rematch': 'Revanche !',
  'gameover.night.standings': 'Classement de la soirée',
  'gameover.night.afterOne': 'Totaux après 1 partie',
  'gameover.night.after': 'Totaux après {games} parties',
  'gameover.night.end': 'Terminer la soirée',
  'gameover.night.champion': 'Champion de la soirée : {names}',
  'gameover.tiebreak.title': 'Départage !',
  'gameover.tiebreak.lead':
    '{names} sont à égalité avec {points} points. Une question supplémentaire désigne le vainqueur.',
  'gameover.tiebreak.call':
    'Lisez la question à voix haute, laissez les équipes à égalité répondre sur papier, puis désignez le vainqueur.',
  'share.title': 'Partage ton résultat',
  'share.button': 'Partager',
  'share.copied': 'Copié !',
  'share.cta': 'Joue sur {url}',
  'share.fallbackHint': 'Copie bloquée : sélectionne le texte ci-dessous et copie-le à la main.',
  'share.tiePending': 'Départage en cours : une question supplémentaire désigne le vainqueur.',
  'share.tieTied': 'Égalité',
  'interstitial.passTo': 'Passe à {name}',
  'interstitial.ready': 'Je suis prêt',
  'reveal.correctAnswer': 'Bonne réponse : {answer}',
  'reveal.explanation': 'Explication',
  'reveal.source': 'Source',
  'reveal.asOf': 'Le {date}',
  'reveal.whoWasRight': 'Qui a eu bon ?',
  'bank.gate.title': 'Quiz personnalisé depuis {host}',
  'bank.gate.body':
    "Vous avez ouvert un lien vers ce quiz. Quizzy n'a pas écrit ses questions. Le domaine est affiché à côté de chaque lien Source.",
  'bank.gate.acknowledge': 'Jouer ce quiz',
  'bank.error.title': "Ce quiz personnalisé n'a pas pu être chargé",
  'bank.error.source': 'Lien : {source}',
  'bank.error.leave': 'Ouvrir Quizzy sans ce quiz',
  'starter.players': 'Joueurs',
  'starter.quizmaster': 'Meneur de jeu',
  'starter.mode': 'Mode multijoueur',
  'starter.playerName': 'Nom du joueur {n}',
  'starter.passPlay': 'De main en main',
  'starter.passPlayCapped':
    "De main en main se joue sur ce téléphone : jusqu'à 4 joueurs. Au-delà, utilisez Meneur de jeu.",
  'starter.hideChoices': 'Masquer les choix',
  'starter.weightByDifficulty': 'Points selon la difficulté',
  'difficulty.1': 'Facile',
  'difficulty.2': 'Moyenne',
  'difficulty.3': 'Difficile',
  'message.0': 'Aïe. Au moins, on ne peut pas descendre plus bas.',
  'message.1': 'Il est temps de réviser vos connaissances.',
  'message.2': "Vous deviniez, n'est-ce pas ?",
  'message.4': "Ne vous inquiétez pas — c'est un score moyen.",
  'message.6': "Vous serez peut-être un jour une mine de connaissances. Mais pas aujourd'hui.",
  'message.8': 'Vous êtes en bonne voie de devenir un maître du quiz.',
  'message.10': 'Saperlipopette !! Un score parfait ! Excellent travail.',
  'update.prompt': 'Nouvelle version disponible — actualisez',
  'update.refresh': 'Actualiser',
  'consent.label': 'Consentement aux statistiques',
  'consent.text':
    'Quizzy utilise Google Analytics pour compter les parties et les questions. Il ne se charge que si vous acceptez; si vous refusez, il reste désactivé.',
  'consent.accept': 'Accepter',
  'consent.decline': 'Refuser',
}

const messages: Record<Locale, Record<keyof typeof en, string>> = { en, fr }

// Active locale, kept in a Vue ref so every t() call site re-renders on change.
// The store sets it when the language selection changes; defaults to 'en'.
export const activeLocale = ref<Locale>('en')

// A11y (UX review F2): keep the document's language metadata in step with the
// active locale. Screen readers switch pronunciation rules on <html lang>, so
// a French session must never keep lang="en", and the tab title must carry
// the localized app title. main.ts wires this onto activeLocale with an
// immediate, sync watch: immediate applies the boot locale before first
// render, sync lands every later switch in the same tick as the click.
// index.html keeps lang="en" as the static pre-JS default.
export function syncDocumentLocale(): void {
  document.documentElement.lang = activeLocale.value
  document.title = t('app.title')
}

export function setLocale(locale: Locale): void {
  activeLocale.value = locale
  try {
    window.localStorage.setItem(LANG_KEY, locale)
  } catch {
    // Storage unavailable (private mode, quota): the choice just won't
    // survive a reload. The game keeps working in the chosen language.
  }
}

// Language persistence (UX review F13): the chosen language survives a
// reload. Same pattern as the colour scheme in theme.ts: one localStorage
// key, guarded writes, validated reads that fall back to 'en'. Only the
// language persists — players, categories and count stay session state.
export const LANG_KEY = 'quizzy.lang'

// The persisted language, or 'en' when storage is unavailable, empty, or
// holds anything that is not a shipped locale. Corrupt values are ignored,
// never thrown on: the game must always boot.
export function storedLang(): Locale {
  try {
    const raw = window.localStorage.getItem(LANG_KEY)
    return raw === 'en' || raw === 'fr' ? raw : 'en'
  } catch {
    return 'en'
  }
}

// Boot restore (main.ts, before any store state is built): reactivate the
// persisted locale so localized defaults (player names) and the first render
// use it. Read-only by design: the persisted key is written by setLocale,
// never here. Returns the restored locale; 'en' means nothing to restore.
export function restoreLang(): Locale {
  const lang = storedLang()
  if (lang !== 'en') activeLocale.value = lang
  return lang
}

export function t(key: keyof typeof en, params?: Record<string, string | number>): string {
  let text = messages[activeLocale.value][key]
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.split(`{${name}}`).join(String(value))
    }
  }
  return text
}

// starter.customLoaded has a singular form ("Loaded 1 question" / "1 question
// chargée"); t() does plain placeholder substitution with no plural support,
// so the count check lives here (issue #51).
export function customLoadedStatus(n: number): string {
  return n === 1 ? t('starter.customLoadedOne') : t('starter.customLoaded', { n })
}

// Category display name: localized when a key exists, raw slug otherwise
// (every category has keys in both dictionaries). When a custom bank is
// loaded, the custom category reads "Custom: {bank}" in both languages.
export function categoryLabel(category: string): string {
  const key = `category.${category}` as keyof typeof en
  const localized = (messages[activeLocale.value] as Record<string, string | undefined>)[key]
  if (category === 'custom' && customBankName()) return `${localized ?? category}: ${customBankName()}`
  return localized ?? category
}
