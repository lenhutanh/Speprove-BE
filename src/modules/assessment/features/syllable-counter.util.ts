const CMUDICT_SYLLABLES: Readonly<Record<string, number>> = {
  actually: 4,
  advantage: 3,
  ancient: 2,
  area: 3,
  areas: 3,
  average: 3,
  basically: 3,
  beautiful: 3,
  business: 2,
  businesses: 3,
  cafe: 2,
  camera: 2,
  cameras: 2,
  career: 2,
  chaos: 2,
  chocolate: 2,
  client: 2,
  clothes: 1,
  college: 2,
  comfortable: 3,
  communication: 5,
  countries: 2,
  country: 2,
  create: 2,
  created: 3,
  cruel: 2,
  curious: 3,
  dangerous: 3,
  definitely: 4,
  delicious: 3,
  dial: 2,
  dictionary: 4,
  diet: 2,
  different: 2,
  disadvantage: 4,
  duel: 2,
  education: 4,
  engineer: 3,
  enough: 2,
  environment: 4,
  environmental: 5,
  especially: 4,
  evening: 2,
  every: 2,
  everyone: 3,
  everything: 3,
  experience: 4,
  experiences: 5,
  family: 2,
  families: 2,
  favorite: 3,
  favourite: 3,
  february: 4,
  finally: 3,
  fire: 2,
  flower: 2,
  fuel: 2,
  general: 3,
  generally: 4,
  giant: 2,
  history: 3,
  hour: 1,
  hours: 2,
  idea: 3,
  ideas: 3,
  information: 4,
  interesting: 3,
  international: 5,
  jewel: 2,
  knowledge: 2,
  language: 2,
  languages: 3,
  layer: 2,
  lawyer: 2,
  library: 3,
  lion: 2,
  literally: 4,
  loyal: 2,
  medium: 3,
  memory: 3,
  message: 2,
  messages: 3,
  minute: 2,
  months: 1,
  movie: 2,
  movies: 2,
  museum: 3,
  naive: 2,
  national: 3,
  natural: 3,
  necessary: 4,
  obvious: 3,
  opportunity: 5,
  opportunities: 5,
  orange: 2,
  oranges: 3,
  our: 1,
  patient: 2,
  people: 2,
  personal: 3,
  photography: 4,
  pioneer: 3,
  player: 2,
  poem: 2,
  poet: 2,
  power: 2,
  prayer: 1,
  previous: 3,
  probably: 3,
  pronunciation: 5,
  queue: 1,
  quiet: 2,
  radio: 3,
  really: 2,
  recipe: 3,
  restaurant: 3,
  restaurants: 3,
  royal: 2,
  science: 2,
  serious: 3,
  several: 3,
  shower: 2,
  society: 4,
  stadium: 3,
  stories: 2,
  story: 2,
  studied: 2,
  studies: 2,
  studio: 3,
  study: 2,
  theater: 3,
  theatre: 3,
  though: 1,
  thought: 1,
  through: 1,
  tired: 2,
  towel: 2,
  tower: 2,
  traditional: 4,
  traveled: 2,
  traveling: 3,
  travelled: 2,
  travelling: 3,
  trial: 2,
  university: 5,
  usually: 4,
  variety: 4,
  various: 3,
  vegetable: 3,
  vegetables: 3,
  video: 3,
  videos: 3,
  village: 2,
  volunteer: 3,
  vowel: 2,
  wednesday: 2
}

const VOWEL_GROUP_PATTERN = /[aeiouy]+/g
const SILENT_E_PATTERN = /[^laeiouy]e$/
const CONSONANT_LE_PATTERN = /[^aeiouy]le$/
const EXTRA_SYLLABLE_ED_PATTERN = /[td]ed$/
const SILENT_ED_PATTERN = /[^td]ed$/
const SILENT_ES_PATTERN = /[^sxzchjg]es$/
const HIATUS_PATTERN = /(ia|io|iu|eo|ua|uo)/g

const countByHeuristic = (cleaned: string): number => {
  if (cleaned.length <= 3) return 1

  const matches = cleaned.match(VOWEL_GROUP_PATTERN)
  let count = matches ? matches.length : 1

  if (SILENT_E_PATTERN.test(cleaned) && !CONSONANT_LE_PATTERN.test(cleaned)) {
    count -= 1
  }
  if (SILENT_ED_PATTERN.test(cleaned) && !EXTRA_SYLLABLE_ED_PATTERN.test(cleaned)) {
    count -= 1
  }
  if (SILENT_ES_PATTERN.test(cleaned)) {
    count -= 1
  }

  const hiatusMatches = cleaned.match(HIATUS_PATTERN)
  if (hiatusMatches) {
    count += hiatusMatches.length
  }

  return Math.max(1, count)
}

export const countWordSyllables = (rawWord: string): number => {
  const cleaned = rawWord.toLowerCase().replace(/[^a-z]/g, '')
  if (!cleaned) return 0

  const known = CMUDICT_SYLLABLES[cleaned]
  if (known !== undefined) return known

  return countByHeuristic(cleaned)
}
