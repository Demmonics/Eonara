import { artConcepts, normalizeArtAlias } from '../illustrations/registry'

export type SemanticCategory =
  | 'celestial'
  | 'weather'
  | 'emotion'
  | 'body'
  | 'sound'
  | 'motion'
  | 'nature'
  | 'urban'
  | 'time'
  | 'object'
  | 'school'
  | 'sport'
  | 'food'
  | 'animal'
  | 'tech'
  | 'fashion'
  | 'sacred'

export type VisualTone = 'architectural' | 'expressive'

export interface SemanticConcept {
  readonly id: string
  readonly category: SemanticCategory
  readonly weight: number
  readonly tone: VisualTone
  readonly lemmas: readonly string[]
  readonly emoji?: string
}

export interface DisambiguationRule {
  readonly target: string
  readonly companion: string
  readonly position: 'before' | 'after' | 'either'
  /** Resolved concept ID, or null to suppress false-positive literal icon match. */
  readonly resolveTo: string | null
}

export interface PhraseRule {
  /** Content/pattern tokens matched in order; stops may be skipped between pattern tokens when allowGap = true. */
  readonly sequence: readonly string[]
  /** Index inside `sequence` that receives the override (or `'all'` to apply map). */
  readonly overrides: Readonly<Record<number, string | null>>
  readonly allowStopGap?: boolean
}

const c = (
  id: string,
  category: SemanticCategory,
  weight: number,
  tone: VisualTone,
  emoji: string,
  lemmas: readonly string[],
): SemanticConcept => ({ id, category, weight, tone, emoji, lemmas })

/** Language-agnostic grammatical filler suppressed even under loose matching. */
export const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'so', 'yet', 'nor', 'as', 'at', 'by', 'for', 'from',
  'in', 'into', 'of', 'on', 'onto', 'out', 'over', 'under', 'across', 'between', 'around', 'until', 'to', 'up', 'with', 'without', 'through', 'about',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'do', 'does', 'did', 'has', 'have', 'had',
  'can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must', 'i', 'me', 'my', 'mine',
  'you', 'your', 'yours', 'he', 'him', 'his', 'she', 'her', 'hers', 'it', 'its', 'we', 'us', 'our',
  'they', 'them', 'their', 'this', 'that', 'these', 'those', 'what', 'which', 'who', 'whom', 'when',
  'where', 'why', 'how', 'all', 'each', 'every', 'some', 'any', 'no', 'not', 'only', 'just', 'very',
  'too', 'even', 'also', 'here', 'there', 'then', 'than', 'now', 'still', 'back', 'down', 'off',
  'goes', 'going', 'went', 'get', 'got', 'getting', 'make', 'makes', 'made',
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'o', 'pero', 'de', 'del', 'en', 'con',
  'por', 'para', 'sin', 'sobre', 'que', 'quien', 'como', 'cuando', 'donde', 'muy', 'yo', 'tu', 'su',
  'le', 'les', 'des', 'une', 'et', 'ou', 'mais', 'dans', 'avec', 'sans', 'sur', 'pour', 'par', 'qui',
  'der', 'die', 'das', 'ein', 'eine', 'und', 'oder', 'aber', 'mit', 'von', 'zu', 'auf', 'ich', 'du',
  'mein', 'meine', 'se', 'ko', 'ka', 'ki', 'ke', 'hai', 'hain', 'aur', 'par', 'bhi', 'ab', 'yeh', 'woh',
  'में', 'से', 'को', 'का', 'की', 'के', 'है', 'हैं', 'और', 'भी', 'यह', 'वह', 'एक', 'तो',
  'في', 'من', 'على', 'إلى', 'عن', 'مع', 'و', 'أو', 'لكن', 'هذا', 'هذه', 'أن', 'ما',
  'の', 'に', 'は', 'が', 'を', 'で', 'と', 'も', 'へ', 'から', 'まで',
  '은', '는', '이', '가', '을', '를', '에', '의', '와', '과', '도', '로',
])

/** Full-phrase collocation disambiguation checked across line tokens BEFORE isolated keyword matching. */
export const PHRASE_RULES: readonly PhraseRule[] = [
  // "The sun goes down" / "sun going down" / "sun sets" -> sunset (suppress generic sun)
  { sequence: ['sun', 'goes', 'down'], overrides: { 0: 'sunset', 2: null }, allowStopGap: false },
  { sequence: ['sun', 'going', 'down'], overrides: { 0: 'sunset', 2: null }, allowStopGap: false },
  { sequence: ['sun', 'went', 'down'], overrides: { 0: 'sunset', 2: null }, allowStopGap: false },
  { sequence: ['sun', 'go', 'down'], overrides: { 0: 'sunset', 2: null }, allowStopGap: false },
  { sequence: ['sun', 'sets'], overrides: { 0: 'sunset', 1: null }, allowStopGap: false },
  { sequence: ['sun', 'set'], overrides: { 0: 'sunset', 1: null }, allowStopGap: false },
  { sequence: ['sun', 'setting'], overrides: { 0: 'sunset', 1: null }, allowStopGap: false },
  // "Sun comes up" / "sun rising" -> sunrise
  { sequence: ['sun', 'comes', 'up'], overrides: { 0: 'sunrise', 2: null }, allowStopGap: false },
  { sequence: ['sun', 'coming', 'up'], overrides: { 0: 'sunrise', 2: null }, allowStopGap: false },
  { sequence: ['sun', 'rises'], overrides: { 0: 'sunrise', 1: null }, allowStopGap: false },
  { sequence: ['sun', 'rising'], overrides: { 0: 'sunrise', 1: null }, allowStopGap: false },
  // "Lost the fight" / "lost the battle" -> fighter / combat, NEVER compass on "lost"
  { sequence: ['lost', 'fight'], overrides: { 0: null, 1: 'fighter' }, allowStopGap: true },
  { sequence: ['lost', 'battle'], overrides: { 0: null, 1: 'fighter' }, allowStopGap: true },
  { sequence: ['lost', 'war'], overrides: { 0: null, 1: 'sword' }, allowStopGap: true },
  { sequence: ['lost', 'match'], overrides: { 0: null, 1: 'boxing_glove' }, allowStopGap: true },
  { sequence: ['lost', 'game'], overrides: { 0: null, 1: 'trophy' }, allowStopGap: true },
  { sequence: ['lose', 'fight'], overrides: { 0: null, 1: 'fighter' }, allowStopGap: true },
  { sequence: ['lost', 'mind'], overrides: { 0: null, 1: 'brain' }, allowStopGap: true },
  { sequence: ['losing', 'mind'], overrides: { 0: null, 1: 'dizzy' }, allowStopGap: true },
  { sequence: ['lost', 'control'], overrides: { 0: null }, allowStopGap: true },
  { sequence: ['lost', 'hope'], overrides: { 0: null, 1: 'hope' }, allowStopGap: true },
  { sequence: ['lost', 'sleep'], overrides: { 0: null, 1: 'sleep' }, allowStopGap: true },
  { sequence: ['lost', 'breath'], overrides: { 0: null, 1: 'breath' }, allowStopGap: true },
  { sequence: ['lost', 'touch'], overrides: { 0: null, 1: 'hand' }, allowStopGap: true },
  // "Writing on the blackboard" / "chalk on the board" -> chalkboard (focused classroom motif)
  { sequence: ['writing', 'blackboard'], overrides: { 0: null, 1: 'chalkboard' }, allowStopGap: true },
  { sequence: ['write', 'blackboard'], overrides: { 0: null, 1: 'chalkboard' }, allowStopGap: true },
  { sequence: ['writing', 'chalkboard'], overrides: { 0: null, 1: 'chalkboard' }, allowStopGap: true },
  { sequence: ['write', 'chalkboard'], overrides: { 0: null, 1: 'chalkboard' }, allowStopGap: true },
  { sequence: ['chalk', 'board'], overrides: { 0: 'chalk', 1: 'chalkboard' }, allowStopGap: true },
  // "Walking on a wire" / "high wire" -> tightrope (focused wire motif, suppress footsteps)
  { sequence: ['walking', 'wire'], overrides: { 0: null, 1: 'tightrope' }, allowStopGap: true },
  { sequence: ['walk', 'wire'], overrides: { 0: null, 1: 'tightrope' }, allowStopGap: true },
  { sequence: ['walks', 'wire'], overrides: { 0: null, 1: 'tightrope' }, allowStopGap: true },
  { sequence: ['walked', 'wire'], overrides: { 0: null, 1: 'tightrope' }, allowStopGap: true },
  { sequence: ['high', 'wire'], overrides: { 0: null, 1: 'tightrope' }, allowStopGap: false },
  { sequence: ['electric', 'wire'], overrides: { 0: 'lightning', 1: 'cable' }, allowStopGap: false },
  { sequence: ['barbed', 'wire'], overrides: { 0: null, 1: 'wire' }, allowStopGap: false },
  // "Falling in love" / "fell in love" -> heart on love, never water drop on falling
  { sequence: ['falling', 'love'], overrides: { 0: null, 1: 'heart' }, allowStopGap: true },
  { sequence: ['fell', 'love'], overrides: { 0: null, 1: 'heart' }, allowStopGap: true },
  { sequence: ['fall', 'love'], overrides: { 0: null, 1: 'heart' }, allowStopGap: true },
  { sequence: ['falling', 'rain'], overrides: { 0: null, 1: 'rain' }, allowStopGap: true },
  { sequence: ['falling', 'tears'], overrides: { 0: null, 1: 'tears' }, allowStopGap: true },
  { sequence: ['falling', 'snow'], overrides: { 0: null, 1: 'snow' }, allowStopGap: true },
  { sequence: ['falling', 'leaves'], overrides: { 0: null, 1: 'autumn_leaf' }, allowStopGap: true },
  // Emotional idioms
  { sequence: ['broken', 'heart'], overrides: { 0: null, 1: 'broken_heart' }, allowStopGap: true },
  { sequence: ['broke', 'heart'], overrides: { 0: null, 1: 'broken_heart' }, allowStopGap: true },
  { sequence: ['cold', 'sweat'], overrides: { 0: null, 1: 'sweat' }, allowStopGap: true },
  { sequence: ['dripping', 'sweat'], overrides: { 0: null, 1: 'sweat' }, allowStopGap: true },
  { sequence: ['turn', 'gold'], overrides: { 0: null, 1: 'sparkle' }, allowStopGap: true },
  { sequence: ['turns', 'gold'], overrides: { 0: null, 1: 'sparkle' }, allowStopGap: true },
  { sequence: ['turning', 'gold'], overrides: { 0: null, 1: 'sparkle' }, allowStopGap: true },
  { sequence: ['runs', 'dry'], overrides: { 0: 'desert', 1: null }, allowStopGap: true },
  { sequence: ['run', 'dry'], overrides: { 0: 'desert', 1: null }, allowStopGap: true },
  // "Sweating in the ring" / "fight in the ring" -> sweat + boxing_ring (never wedding ring)
  { sequence: ['sweating', 'ring'], overrides: { 0: 'sweat', 1: 'boxing_ring' }, allowStopGap: true },
  { sequence: ['sweat', 'ring'], overrides: { 0: 'sweat', 1: 'boxing_ring' }, allowStopGap: true },
  { sequence: ['fight', 'ring'], overrides: { 0: 'fighter', 1: 'boxing_ring' }, allowStopGap: true },
  { sequence: ['fighting', 'ring'], overrides: { 0: 'fighter', 1: 'boxing_ring' }, allowStopGap: true },
  { sequence: ['boxer', 'ring'], overrides: { 0: 'boxing_glove', 1: 'boxing_ring' }, allowStopGap: true },
  { sequence: ['stepped', 'ring'], overrides: { 0: null, 1: 'boxing_ring' }, allowStopGap: true },
  { sequence: ['step', 'ring'], overrides: { 0: null, 1: 'boxing_ring' }, allowStopGap: true },
]

/** 2-word neighbor rules checked BEFORE single-lemma lookup to prevent literal puns. */
export const DISAMBIGUATION_RULES: readonly DisambiguationRule[] = [
  { target: 'falling', companion: 'in', position: 'after', resolveTo: null },
  { target: 'falling', companion: 'for', position: 'after', resolveTo: null },
  { target: 'falling', companion: 'apart', position: 'after', resolveTo: null },
  { target: 'falling', companion: 'down', position: 'after', resolveTo: null },
  { target: 'falling', companion: 'away', position: 'after', resolveTo: null },
  { target: 'falling', companion: 'asleep', position: 'after', resolveTo: null },
  { target: 'falling', companion: 'behind', position: 'after', resolveTo: null },
  { target: 'falling', companion: 'star', position: 'after', resolveTo: null },
  { target: 'falling', companion: 'stars', position: 'after', resolveTo: null },
  { target: 'fall', companion: 'in', position: 'after', resolveTo: null },
  { target: 'fall', companion: 'apart', position: 'after', resolveTo: null },
  { target: 'fall', companion: 'down', position: 'after', resolveTo: null },
  { target: 'fall', companion: 'asleep', position: 'after', resolveTo: null },
  { target: 'star', companion: 'falling', position: 'before', resolveTo: 'shooting_star' },
  { target: 'stars', companion: 'falling', position: 'before', resolveTo: 'shooting_star' },
  { target: 'star', companion: 'shooting', position: 'before', resolveTo: 'shooting_star' },

  { target: 'blue', companion: 'hour', position: 'after', resolveTo: 'twilight' },
  { target: 'blue', companion: 'hours', position: 'after', resolveTo: 'twilight' },
  { target: 'blue', companion: 'sky', position: 'after', resolveTo: null },
  { target: 'blue', companion: 'skies', position: 'after', resolveTo: null },
  { target: 'blue', companion: 'eyes', position: 'after', resolveTo: null },
  { target: 'blue', companion: 'moon', position: 'after', resolveTo: null },
  { target: 'blue', companion: 'jeans', position: 'after', resolveTo: null },
  { target: 'blue', companion: 'velvet', position: 'after', resolveTo: null },
  { target: 'blue', companion: 'light', position: 'after', resolveTo: null },

  { target: 'turn', companion: 'into', position: 'after', resolveTo: null },
  { target: 'turns', companion: 'into', position: 'after', resolveTo: null },
  { target: 'turning', companion: 'into', position: 'after', resolveTo: null },
  { target: 'turn', companion: 'around', position: 'after', resolveTo: null },
  { target: 'turn', companion: 'away', position: 'after', resolveTo: null },
  { target: 'turn', companion: 'back', position: 'after', resolveTo: null },
  { target: 'turn', companion: 'out', position: 'after', resolveTo: null },
  { target: 'turn', companion: 'up', position: 'after', resolveTo: null },
  { target: 'turn', companion: 'down', position: 'after', resolveTo: null },
  { target: 'turn', companion: 'gold', position: 'after', resolveTo: null },
  { target: 'turn', companion: 'red', position: 'after', resolveTo: null },
  { target: 'gold', companion: 'into', position: 'before', resolveTo: 'sparkle' },

  { target: 'runs', companion: 'dry', position: 'after', resolveTo: 'desert' },
  { target: 'run', companion: 'dry', position: 'after', resolveTo: 'desert' },
  { target: 'dry', companion: 'runs', position: 'before', resolveTo: null },
  { target: 'runs', companion: 'out', position: 'after', resolveTo: null },
  { target: 'run', companion: 'out', position: 'after', resolveTo: null },
  { target: 'run', companion: 'away', position: 'after', resolveTo: 'run' },

  { target: 'heart', companion: 'broken', position: 'before', resolveTo: 'broken_heart' },
  { target: 'broken', companion: 'heart', position: 'after', resolveTo: null },
  { target: 'sun', companion: 'morning', position: 'before', resolveTo: 'sunrise' },
  { target: 'morning', companion: 'sun', position: 'after', resolveTo: null },
  { target: 'silent', companion: 'night', position: 'after', resolveTo: null },
  { target: 'silence', companion: 'golden', position: 'either', resolveTo: 'peace' },
  { target: 'hold', companion: 'on', position: 'after', resolveTo: null },
  { target: 'hold', companion: 'me', position: 'after', resolveTo: 'hug' },
  { target: 'silver', companion: 'lining', position: 'after', resolveTo: 'cloud' },
  { target: 'silver', companion: 'moon', position: 'after', resolveTo: 'moon' },
  { target: 'high', companion: 'wire', position: 'after', resolveTo: null },
  { target: 'wire', companion: 'high', position: 'before', resolveTo: 'tightrope' },
]

/**
 * 540 distinct semantic concepts spanning celestial, weather, emotions, school, electricity,
 * athletics/combat, sacred spaces, nature, animals, sound, travel, urban, food, fashion, tech,
 * time, and objects — each paired with multilingual lemmas and crisp pictogram mapping.
 */
export const SEMANTIC_CONCEPTS: readonly SemanticConcept[] = [
  // 1. Celestial & Light (32)
  c('sun', 'celestial', 1.0, 'expressive', '☀️', ['sun', 'sunlight', 'sunshine', 'solar', 'sol', 'soleil', 'sonne', 'suraj', 'dhoop', 'सूरज', 'धूप', '太陽', '日差し', '태양', '해', 'شمس']),
  c('sunrise', 'celestial', 1.2, 'expressive', '🌅', ['sunrise', 'daybreak', 'sunup', 'amanecer', 'aube', 'lever', 'morgenrot', 'subah', 'savera', 'सुबह', 'सवेरा', 'भोर', '日の出', '朝焼け', '일출', 'فجر', 'شروق']),
  c('sunset', 'celestial', 1.25, 'expressive', '🌇', ['sunset', 'sundown', 'dusk', 'atardecer', 'crepuscule', 'crépuscule', 'sonnenuntergang', 'shaam', 'dhalta', 'शाम', '夕焼け', '日暮れ', '노을', '석양', 'غروب']),
  c('noon', 'celestial', 1.0, 'expressive', '🌞', ['noon', 'midday', 'highnoon', 'noontime', 'mediodia', 'midi', 'mittag', 'दोपहर', '正午', '정오', 'ظهر']),
  c('moon', 'celestial', 1.05, 'architectural', '🌙', ['moon', 'moonlight', 'moonbeam', 'lunar', 'luna', 'lune', 'mond', 'chaand', 'chand', 'chandni', 'चाँद', 'चांद', 'चांदनी', '月', '달', '달빛', 'قمر']),
  c('full_moon', 'celestial', 1.1, 'expressive', '🌕', ['fullmoon', 'supermoon', 'bloodmoon', 'harvestmoon', 'purnima', 'पूर्णिमा', '満月', '보름달', 'بدر']),
  c('crescent', 'celestial', 1.05, 'architectural', '🌒', ['crescent', 'newmoon', 'eid', 'hilal', 'menguante', 'croissant', 'sichel', 'हिलाल', '三日月', '초승달', 'هلال']),
  c('moon_face', 'celestial', 1.0, 'expressive', '🌝', ['maninthemoon', 'glowmoon', 'moonshine', 'चंद्रमुख', 'お月様']),
  c('star', 'celestial', 1.0, 'architectural', '⭐', ['star', 'stars', 'starlight', 'starry', 'constellation', 'estrella', 'estrellas', 'etoile', 'étoile', 'stern', 'sterne', 'taara', 'taare', 'sitare', 'तारा', 'तारे', 'सितारे', '星', '星空', '별', '별빛', 'نجم', 'نجوم']),
  c('shooting_star', 'celestial', 1.25, 'expressive', '🌠', ['shootingstar', 'wishingstar', 'fugaz', 'toota', '流れ星', '流星', '별똥별', 'شهاب']),
  c('comet', 'celestial', 1.1, 'expressive', '☄️', ['comet', 'meteor', 'meteorite', 'asteroid', 'cometa', 'comete', 'komet', 'धूमकेतु', '彗星', '혜성', 'مذنب']),
  c('planet', 'celestial', 1.1, 'expressive', '🪐', ['planet', 'planets', 'saturn', 'jupiter', 'rings_planet', 'planeta', 'planete', 'graha', 'ग्रह', '惑星', '행성', 'كوكب']),
  c('earth_globe', 'celestial', 1.1, 'expressive', '🌍', ['earth', 'world', 'planet_earth', 'mankind', 'tierra', 'terre', 'erde', 'duniya', 'dharti', 'पृथ्वी', 'धरती', 'दुनिया', '地球', '世界', '지구', 'أرض']),
  c('galaxy', 'celestial', 1.1, 'expressive', '🌌', ['galaxy', 'cosmos', 'universe', 'space', 'milkyway', 'galaxia', 'universo', 'kosmos', 'antariksh', 'brahmand', 'अंतरिक्ष', 'ब्रह्मांड', '銀河', '宇宙', '은하', '우주', 'مجرة', 'كون']),
  c('nebula', 'celestial', 1.1, 'expressive', '✨', ['nebula', 'stardust', 'cosmic', 'nova', 'supernova', 'pulsar', 'निहारिका', '星雲', '성운']),
  c('orbit', 'celestial', 1.05, 'architectural', '🛸', ['orbit', 'orbital', 'revolve', 'gravity', 'zero_g', 'orbita', 'orbite', 'umlauf', 'कक्षा', '軌道', '궤도', 'مدار']),
  c('sparkle', 'celestial', 1.0, 'expressive', '✨', ['sparkle', 'sparkles', 'spark', 'sparks', 'glitter', 'shimmer', 'gleam', 'glow', 'glowing', 'gold', 'golden', 'radiance', 'brillo', 'destello', 'étincelle', 'chamak', 'chamke', 'sona', 'सुनहरा', 'चमक', '輝き', 'きらめき', '반짝', 'بريق', 'توهج']),
  c('prism', 'celestial', 1.05, 'architectural', '🔺', ['prism', 'refraction', 'spectrum', 'wavelength', 'प्रिज्म', 'プリズム', '프리즘', 'منشور']),
  c('laser', 'celestial', 1.05, 'expressive', '🔦', ['laser', 'beam', 'rays', 'searchlight', 'strobe', 'kiran', 'किरण', '光線', 'レーザー', '레이저', 'شعاع']),
  c('candle', 'celestial', 1.05, 'expressive', '🕯️', ['candle', 'candles', 'candlelight', 'wax', 'wick', 'taper', 'vela', 'bougie', 'kerze', 'diya', 'mombatti', 'दीया', 'मोमबत्ती', 'ろうそく', 'キャンドル', '촛불', 'شمعة']),
  c('lantern', 'celestial', 1.0, 'expressive', '🏮', ['lantern', 'lanterns', 'paperlantern', 'skylantern', 'farol', 'lanterne', 'laterne', 'fanoos', 'लालटेन', '提灯', 'ランタン', '등불', 'فانوس']),
  c('bulb', 'celestial', 1.05, 'expressive', '💡', ['bulb', 'lightbulb', 'idea', 'brightidea', 'filament', 'watt', 'bombilla', 'ampoule', 'glühbirne', 'बल्ब', '電球', '전구', 'مصباح']),
  c('flashlight', 'celestial', 1.0, 'architectural', '🔦', ['flashlight', 'torchlight', 'headlamp', 'beacon_hand', 'linterna', 'lampe', 'taschenlampe', 'टॉर्च', '懐中電灯', '손전등']),
  c('neon', 'celestial', 1.05, 'architectural', '🪩', ['neon', 'signage', 'marquee', 'fluorescent', 'neón', 'néon', 'roshan', 'ネオン', '네온', 'نيون']),
  c('halo', 'celestial', 1.05, 'architectural', '😇', ['halo', 'aura', 'nimbus', 'divine', 'auréole', 'heiligenschein', 'noor', 'नूर', 'आभा', '後光', '후광', 'هالة']),
  c('eclipse', 'celestial', 1.18, 'architectural', '🌑', ['eclipse', 'umbra', 'totality', 'grahan', 'éclipse', 'finsternis', 'ग्रहण', '日食', '月食', '일식', 'كسوف', 'خسوف']),
  c('shadow', 'celestial', 0.9, 'architectural', '👤', ['shadow', 'shadows', 'shade', 'silhouette', 'darkness', 'sombra', 'ombre', 'schatten', 'parchhai', 'saaya', 'परछाई', 'साया', 'अंधेरा', '影', '闇', '그림자', 'أظل', 'ظل', 'ظلام']),
  c('dawn', 'celestial', 1.0, 'expressive', '🌄', ['dawn', 'morning', 'daylight', 'matin', 'morgen', 'madrugada', 'roshni', 'prabhat', 'प्रभात', 'सवेरे', '朝', '夜明け', '새벽', '아침', 'نور']),
  c('twilight', 'celestial', 1.05, 'architectural', '🌆', ['twilight', 'evening', 'nightfall', 'velvet', 'noche', 'nuit', 'nacht', 'raat', 'raatein', 'रात', 'संध्या', '黄昏', '夕暮れ', '황혼', 'غسق']),
  c('aurora', 'celestial', 1.15, 'expressive', '🌌', ['aurora', 'borealis', 'northernlights', 'polarlights', 'ऑरोरा', 'オーロラ', '오로라', 'شفق']),
  c('constellation_star', 'celestial', 1.1, 'architectural', '✨', ['orion', 'ursa', 'bigdipper', 'zodiac', 'northstar', 'polaris', 'नक्षत्र', '星座', '별자리']),
  c('black_hole', 'celestial', 1.1, 'architectural', '🕳️', ['blackhole', 'void', 'abyss', 'singularity', 'eventhorizon', 'vacio', 'abismo', 'रसातल', 'ブラックホール', '블랙홀']),

  // 2. Weather, Storms & Water (32)
  c('cloud', 'weather', 1.0, 'architectural', '☁️', ['cloud', 'clouds', 'cloudy', 'overcast', 'sky', 'skies', 'nube', 'nuage', 'wolke', 'baadal', 'badal', 'aasman', 'बादल', 'आसमान', '雲', '空', '구름', '하늘', 'سحاب', 'غيم', 'سماء']),
  c('partly_cloudy', 'weather', 1.0, 'expressive', '⛅', ['partly', 'sunbreak', 'clearing', 'cloudbreak', '曇り時々晴れ']),
  c('rain', 'weather', 1.1, 'architectural', '🌧️', ['rain', 'raining', 'rainy', 'rainfall', 'downpour', 'shower', 'lluvia', 'pluie', 'regen', 'baarish', 'barish', 'barsaat', 'बारिश', 'बरसात', '雨', '비', '장마', 'مطر']),
  c('drizzle', 'weather', 1.0, 'architectural', '🌦️', ['drizzle', 'sprinkle', 'spitting', 'lightrain', 'llovizna', 'bruine', 'nieseln', 'फुहार', '小雨', '이슬비', 'رذاذ']),
  c('umbrella', 'weather', 1.1, 'expressive', '☂️', ['umbrella', 'parasol', 'raincoat', 'shelter_rain', 'paraguas', 'parapluie', 'schirm', 'chhata', 'छाता', '傘', '우산', 'مظلة']),
  c('drop', 'weather', 0.85, 'architectural', '💧', ['drop', 'drops', 'droplet', 'dew', 'dewdrop', 'drip', 'dripping', 'gota', 'goutte', 'tropfen', 'boond', 'boondein', 'बूंद', 'ओस', '雫', '露', '방울', 'قطرة']),
  c('puddle', 'weather', 0.95, 'architectural', '💦', ['puddle', 'splash', 'splashing', 'mud', 'charco', 'flaque', 'pfütze', 'कीचड़', '水たまり', '웅덩이']),
  c('storm', 'weather', 1.15, 'expressive', '⛈️', ['storm', 'storms', 'stormy', 'tempest', 'thunderstorm', 'monsoon', 'squall', 'tormenta', 'orage', 'sturm', 'toofan', 'तूफ़ान', '嵐', '暴風', '폭풍', 'عاصفة']),
  c('lightning', 'weather', 1.2, 'expressive', '⚡', ['lightning', 'thunder', 'bolt', 'thunderbolt', 'shock', 'rayo', 'relampago', 'éclair', 'blitz', 'bijli', 'बिजली', 'गरज', '稲妻', '雷', '번개', '천둥', 'برق', 'رعد']),
  c('tornado', 'weather', 1.15, 'architectural', '🌪️', ['tornado', 'twister', 'whirlwind', 'cyclone', 'vortex', 'aandhi', 'आंधी', 'बवंडर', '竜巻', '토네이도', 'إعصار']),
  c('hurricane', 'weather', 1.15, 'architectural', '🌀', ['hurricane', 'typhoon', 'spiral_storm', 'maelstrom', 'huracan', 'ouragan', 'चक्रवात', '台風', '태풍']),
  c('rainbow', 'weather', 1.2, 'expressive', '🌈', ['rainbow', 'prism_sky', 'multicolor', 'arcoiris', 'arc-en-ciel', 'regenbogen', 'indradhanush', 'इंद्रधनुष', '虹', '무지개', 'قزح']),
  c('snow', 'weather', 1.05, 'architectural', '❄️', ['snow', 'snowing', 'snowflake', 'snowflakes', 'snowfall', 'nieve', 'neige', 'schnee', 'barf', 'बर्फ़', 'बर्फ', '雪', '눈', '눈꽃', 'ثلج']),
  c('blizzard', 'weather', 1.1, 'architectural', '🌨️', ['blizzard', 'snowstorm', 'whiteout', 'flurry', 'ventisca', 'schneesturm', '吹雪', '눈보라']),
  c('snowman', 'weather', 1.05, 'expressive', '☃️', ['snowman', 'snowball', 'snowangel', 'muñeco', 'bonhomme', 'schneemann', '雪だるま', '눈사람']),
  c('ice', 'weather', 1.0, 'architectural', '🧊', ['ice', 'icy', 'frozen', 'freeze', 'icecube', 'icicle', 'glacier', 'hielo', 'glace', 'eis', 'jamna', 'बर्फीला', '氷', '凍る', '얼음', 'جليد']),
  c('frost', 'weather', 0.95, 'architectural', '🥶', ['frost', 'chill', 'cold', 'wintery', 'shiver', 'freezing', 'escarcha', 'givre', 'thand', 'sardi', 'ठंड', 'सर्द', '霜', '서리', 'صقيع']),
  c('wind', 'weather', 1.0, 'architectural', '💨', ['wind', 'winds', 'windy', 'gust', 'gale', 'zephyr', 'viento', 'vent', 'hawa', 'pawan', 'हवा', 'पवन', 'वायु', '風', '바람', 'رياح', 'هواء']),
  c('breeze', 'weather', 0.95, 'architectural', '🌬️', ['breeze', 'air', 'airflow', 'drift', 'drifting', 'brisa', 'brise', 'jhonka', 'झोंका', 'そよ風', '산들바람', 'نسيم']),
  c('fog', 'weather', 0.95, 'architectural', '🌫️', ['fog', 'foggy', 'mist', 'misty', 'haze', 'hazy', 'vapor', 'vapour', 'niebla', 'brume', 'nebel', 'kohra', 'dhund', 'कोहरा', 'धुंध', '霧', '霞', '안개', 'ضباب']),
  c('heatwave', 'weather', 1.1, 'expressive', '🥵', ['heatwave', 'scorching', 'swelter', 'blistering', 'hot', 'heat', 'loo', 'calor', 'chaleur', 'hitze', 'गरमी', '猛暑', '폭염']),
  c('thermometer', 'weather', 1.0, 'architectural', '🌡️', ['thermometer', 'temperature', 'fever', 'degree', 'degrees', 'celsius', 'fahrenheit', 'बुखार', 'तापमान', '温度計', '온도계']),
  c('water', 'weather', 0.95, 'architectural', '🌊', ['water', 'river', 'rivers', 'stream', 'creek', 'brook', 'lake', 'pond', 'aqua', 'agua', 'eau', 'wasser', 'paani', 'pani', 'nadi', 'dariya', 'नदी', 'पानी', 'दरिया', '水', '川', '湖', '물', '강', 'ماء', 'نهر']),
  c('waterfall', 'weather', 1.1, 'expressive', '🏞️', ['waterfall', 'cascade', 'falls_water', 'rapids', 'cascada', 'chute', 'wasserfall', 'jharna', 'झरना', '滝', '폭포', 'شلال']),
  c('wave', 'weather', 1.05, 'architectural', '🌊', ['wave', 'waves', 'tide', 'tides', 'ripple', 'ripples', 'surf', 'surge', 'swell', 'ola', 'olas', 'vague', 'vagues', 'welle', 'wellen', 'laher', 'laherein', 'लहर', 'लहरें', '波', 'さざ波', '파도', '물결', 'موج', 'أمواج']),
  c('ocean', 'weather', 1.05, 'expressive', '🌊', ['ocean', 'sea', 'seas', 'deep', 'depths', 'harbor', 'harbour', 'shore', 'coast', 'bay', 'swim', 'oceano', 'océano', 'mar', 'mer', 'meer', 'samundar', 'sagar', 'समुद्र', 'सागर', '海', '大海', '바다', 'بحر', 'محيط']),
  c('fire', 'weather', 1.15, 'expressive', '🔥', ['fire', 'flame', 'flames', 'burn', 'burning', 'burned', 'burnt', 'blaze', 'blazing', 'inferno', 'fuego', 'llama', 'feu', 'flamme', 'feuer', 'aag', 'shola', 'आग', 'ज्वाला', '炎', '火', '불', '불꽃', 'نار', 'لهب']),
  c('campfire', 'weather', 1.1, 'expressive', '🏕️', ['campfire', 'bonfire', 'hearth', 'fireplace', 'firewood', 'hoguera', 'feu_camp', 'lagerfeuer', '焚き火', '모닥불']),
  c('ember', 'weather', 1.05, 'expressive', '💥', ['ember', 'embers', 'coal', 'coals', 'charcoal', 'cinder', 'chispas', 'braise', 'glut', 'अंगारा', 'चिंगारी', '残り火', '잉걸불']),
  c('smoke', 'weather', 0.95, 'architectural', '💨', ['smoke', 'smoking', 'ash', 'ashes', 'steam', 'haze_smoke', 'humo', 'fumée', 'rauch', 'dhuan', 'raakh', 'धुआं', 'राख', '煙', '灰', '연기', '재', 'دخان', 'رماد']),
  c('explosion', 'weather', 1.15, 'expressive', '💥', ['explosion', 'explode', 'blast', 'detonate', 'boom', 'bang', 'burst', 'शोरधमाका', 'विस्फोट', '爆発', '폭발', 'انفجار']),
  c('fireworks', 'weather', 1.2, 'expressive', '🎆', ['fireworks', 'sparkler', 'pyro', 'rocket_fire', 'fuegos', 'feux', 'feuerwerk', 'पटाखे', 'आतिशबाजी', '花火', '불꽃놀이']),

  // 3. Electricity, Wires & Power (20)
  c('wire', 'object', 1.1, 'architectural', '〰️', ['wire', 'wires', 'barbed', 'copper', 'tripwire', 'alambre', 'fil', 'draht', 'taar', 'तार', 'ワイヤー', '철사', 'سلك']),
  c('tightrope', 'motion', 1.2, 'architectural', '🎪', ['tightrope', 'highwire', 'slackline', 'balance_rope', 'cuerda', 'funambule', 'seiltanz', 'रस्सी', '綱渡り', '외줄타기']),
  c('cable', 'tech', 1.05, 'architectural', '🔌', ['cable', 'cables', 'cord', 'powercord', 'extension', 'line_wire', 'cable_elec', 'केबल', 'ケーブル', '케이블']),
  c('powerline', 'urban', 1.05, 'architectural', '🗼', ['powerline', 'pylon', 'grid', 'transmission', 'highvoltage', 'बिजलीखंभा', '鉄塔', '송전탑']),
  c('plug', 'tech', 1.05, 'architectural', '🔌', ['plug', 'unplug', 'socket', 'outlet', 'enchufe', 'prise', 'stecker', 'प्लग', 'プラグ', '플러그']),
  c('battery', 'tech', 1.05, 'expressive', '🔋', ['battery', 'charge', 'charging', 'charged', 'powerbank', 'fullcharge', 'bateria', 'batterie', 'akku', 'बैटरी', 'バッテリー', '배터리']),
  c('battery_low', 'tech', 1.1, 'expressive', '🪫', ['lowbattery', 'drained', 'deadbattery', 'recharge', 'depleted', 'लोबैटरी', '充電切れ']),
  c('volt', 'tech', 1.15, 'expressive', '⚡', ['volt', 'voltage', 'wattage', 'amp', 'current', 'surge_elec', 'shortcircuit', 'static_elec', 'voltaje', 'वोल्ट', '電圧', '전압']),
  c('circuit', 'tech', 1.05, 'architectural', '🎛️', ['circuit', 'wireframe', 'board', 'trace_pcb', 'motherboard', 'microcircuit', 'सर्किट', '回路', '회로']),
  c('switch_power', 'tech', 1.0, 'architectural', '🎚️', ['switch', 'breaker', 'toggle', 'dimmer', 'flipswitch', 'interruptor', 'schalter', 'स्विच', 'スイッチ', '스위치']),
  c('signal_tower', 'tech', 1.05, 'architectural', '📡', ['signal', 'tower_radio', 'celltower', 'reception', 'bars_signal', 'transmiter', 'टावर', 'सिग्नल', '電波塔', '신호']),
  c('antenna', 'tech', 1.0, 'architectural', '📡', ['antenna', 'dish', 'radar', 'aerial', 'receptor', 'antenne', 'ऐन्टेना', 'アンテナ', '안테나']),
  c('magnet', 'object', 1.1, 'expressive', '🧲', ['magnet', 'magnetic', 'attract', 'pull', 'attraction', 'iman', 'aimant', 'चुंबक', 'आकर्षण', '磁石', '자석', 'مغناطيس']),
  c('fuse', 'object', 1.0, 'architectural', '🧨', ['fuse', 'dynamite', 'powderkeg', 'spark_fuse', 'mecha', 'फ्यूज', '導火線', '도화선']),
  c('spark_plug', 'tech', 1.0, 'architectural', '⚙️', ['ignition', 'starter', 'igniter', 'alternator', 'sparkplug', 'इग्निशन', '点火']),
  c('streetlamp', 'urban', 1.05, 'architectural', '🏮', ['streetlamp', 'streetlight', 'lampost', 'alleyway', 'farola', 'réverbère', 'laterne', 'सड़कलैंप', '街灯', '가로등', 'عمود']),
  c('lighthouse', 'urban', 1.15, 'architectural', '🗼', ['lighthouse', 'beacon', 'foghorn', 'coastguard', 'faro', 'phare', 'leuchtturm', 'प्रकाशस्तंभ', '灯台', '등대', 'منارة']),
  c('spotlight', 'urban', 1.05, 'architectural', '🔦', ['spotlight', 'limelight', 'light', 'lights', 'bright', 'luz', 'luces', 'lumière', 'licht', 'ujala', 'रोशनी', 'उजाला', '光', '빛', 'نور', 'ضوء']),
  c('torch', 'object', 1.05, 'expressive', '🔥', ['torch', 'olympicflame', 'flambeau', 'fackel', 'mashaal', 'मशाल', '松明', '횃불']),
  c('generator', 'tech', 1.0, 'architectural', '⚡', ['generator', 'turbine', 'dynamo', 'windmill_power', 'पावर', 'जनरेटर', '発電機']),

  // 4. School, Classroom & Writing (26)
  c('school', 'school', 1.1, 'architectural', '🏫', ['school', 'academy', 'campus', 'highschool', 'college', 'university', 'escuela', 'colegio', 'école', 'schule', 'pathshala', 'विद्यालय', 'स्कूल', 'कॉलेज', '学校', '학교', 'مدرسة']),
  c('chalkboard', 'school', 1.35, 'architectural', '🧑‍🏫', ['blackboard', 'chalkboard', 'whiteboard', 'board_school', 'pizarra', 'pizarron', 'tableau', 'tafel', 'ब्लैकबोर्ड', 'तख्ता', '黒板', '칠판', 'سبورة']),
  c('chalk', 'school', 1.2, 'architectural', '✏️', ['chalk', 'chalkdust', 'sidewalkchalk', 'tiza', 'craie', 'kreide', 'khadiya', 'चॉक', 'खड़िया', 'チョーク', '분필', 'طباشير']),
  c('classroom', 'school', 1.05, 'architectural', '🪑', ['classroom', 'lecture', 'homeroom', 'seminar', 'class', 'aula', 'salle', 'klassenzimmer', 'कक्षा', 'कमरा_स्कूल', '教室', '교실']),
  c('pencil', 'school', 1.1, 'expressive', '✏️', ['pencil', 'pencils', 'graphite', 'leadpencil', 'sketchpencil', 'lapiz', 'lápiz', 'crayon', 'bleistift', 'पेंसिल', '鉛筆', '연필', 'قلم_رصاص']),
  c('eraser', 'school', 1.05, 'expressive', '🧽', ['eraser', 'erase', 'rubber', 'wipeout', 'whiteout_erase', 'borrador', 'gomme', 'radierer', 'रबड़', 'मिटाना', '消しゴム', '지우개']),
  c('notebook', 'school', 1.1, 'expressive', '📓', ['notebook', 'notebooks', 'spiral', 'composition', 'journal', 'diary', 'cuaderno', 'cahier', 'heft', 'कॉपी', 'नोटबुक', 'नोट्स', 'ノート', '공책', 'دفتر']),
  c('pen', 'school', 1.05, 'architectural', '🖋️', ['pen', 'fountainpen', 'ballpoint', 'ink', 'write', 'writing', 'wrote', 'written', 'signature', 'pluma', 'stylo', 'stift', 'tinte', 'kalam', 'syahi', 'क़लम', 'कलम', 'स्याही', 'लिखना', 'ペン', 'インク', '書く', '펜', '글씨', 'قلم', 'حبر']),
  c('backpack', 'school', 1.05, 'expressive', '🎒', ['backpack', 'knapsack', 'satchel', 'schoolbag', 'rucksack', 'mochila', 'sac', 'बस्ता', 'बैग', 'リュック', '책가방', 'حقيبة']),
  c('ruler', 'school', 1.0, 'architectural', '📏', ['ruler', 'measure', 'straightedge', 'yardstick', 'inch', 'centimeter', 'regla', 'règle', 'lineal', 'स्केल', 'नाप', '定規', '자']),
  c('protractor', 'school', 1.0, 'architectural', '📐', ['protractor', 'setsquare', 'triangle_math', 'geometry', 'angle', 'रेखागणित', '分度器', '각도기']),
  c('graduation', 'school', 1.15, 'expressive', '🎓', ['graduation', 'graduate', 'graduated', 'capandgown', 'mortarboard', 'scholar', 'graduacion', 'दीक्षांत', 'स्नातक', '卒業', '졸업', 'تخرج']),
  c('diploma', 'school', 1.1, 'expressive', '📜', ['diploma', 'degree', 'certificate', 'scroll', 'honorroll', 'titulo', 'diplôme', 'प्रमाणपत्र', 'डिग्री', '証書', '졸업장', 'شهادة']),
  c('desk', 'school', 1.0, 'architectural', '🪑', ['desk', 'study_desk', 'table_study', 'workbench', 'escritorio', 'bureau', 'schreibtisch', 'मेज़', 'डेस्क', '机', '책상']),
  c('locker', 'school', 1.0, 'architectural', '🗄️', ['locker', 'hallway', 'padlock_school', 'combination', 'casillero', 'casier', 'लॉकर', 'ロッカー', '사물함']),
  c('bell_school', 'school', 1.05, 'expressive', '🔔', ['recess', 'schoolbell', 'dismissal', 'period_bell', 'timbre', 'घंटी_स्कूल', 'チャイム', '종소리']),
  c('bookmark', 'school', 1.0, 'expressive', '🔖', ['bookmark', 'dogear', 'placeholder', 'tab', 'marcador', 'marque-page', 'बुकमार्क', 'しおり', '책갈피']),
  c('library', 'school', 1.05, 'architectural', '📚', ['library', 'bookshelf', 'archive', 'stacks', 'encyclopedia', 'textbook', 'biblioteca', 'bibliothèque', 'पुस्तकालय', 'किताबें', '図書館', '도서관', 'مكتبة']),
  c('book', 'school', 1.05, 'architectural', '📖', ['book', 'books', 'chapter', 'novel', 'read', 'reading', 'story', 'stories', 'libro', 'livre', 'buch', 'kitaab', 'kitab', 'किताब', 'पुस्तक', 'कहानी', '本', '책', 'كتاب']),
  c('paper', 'school', 1.0, 'architectural', '📄', ['paper', 'page', 'pages', 'sheet', 'poem', 'poems', 'poetry', 'word', 'words', 'line', 'lines', 'name', 'names', 'papel', 'pagina', 'papier', 'seite', 'kagaz', 'panna', 'naam', 'कागज़', 'पन्ना', 'नाम', '紙', '物語', '言葉', '종이', '이야기', 'اسم', 'ورق']),
  c('crayon', 'school', 1.0, 'expressive', '🖍️', ['crayon', 'pastel', 'waxcrayon', 'sketch', 'coloring', 'क्रेयॉन', 'クレヨン', '크레용']),
  c('scissors', 'school', 1.0, 'architectural', '✂️', ['scissors', 'snip', 'cutout', 'shear', 'tijeras', 'ciseaux', 'schere', 'कैंची', 'はさみ', '가위', 'مقص']),
  c('paperclip', 'school', 0.95, 'architectural', '📎', ['paperclip', 'clip', 'fastener', 'staple', 'binder', 'क्लिप', 'クリップ', '클립']),
  c('pushpin', 'school', 0.95, 'expressive', '📌', ['pin', 'pushpin', 'thumbtack', 'bulletin', 'पिन', '画鋲', '압정']),
  c('abacus', 'school', 1.0, 'architectural', '🧮', ['math', 'mathematics', 'calculus', 'algebra', 'equation', 'abacus', 'गणित', 'समीकरण', '数学', '수학']),
  c('microscope', 'school', 1.05, 'architectural', '🔬', ['science', 'microscope', 'biology', 'chemistry', 'experiment', 'विज्ञान', 'प्रयोग', '顕微鏡', '현미경']),

  // 5. Athletics, Sweat, Fight & Strength (26)
  c('sweat', 'sport', 1.2, 'expressive', '💦', ['sweat', 'sweating', 'sweaty', 'perspire', 'perspiration', 'sweatdrop', 'sweatdrops', 'sudor', 'sueur', 'schweiß', 'paseena', 'pasina', 'पसीना', '汗', '땀', 'عرق']),
  c('sweating_face', 'sport', 1.15, 'expressive', '😅', ['exhausted', 'exhaustion', 'overworked', 'weariness', 'drained_body', 'tired', 'fatigue', 'thakan', 'थकान', '疲れ', '피곤']),
  c('fighter', 'sport', 1.2, 'expressive', '🥊', ['fight', 'fighting', 'fought', 'fighter', 'combat', 'brawl', 'battle', 'duel', 'opponent', 'rival', 'pelea', 'lucha', 'lutter', 'kampf', 'ladai', 'लड़ाई', 'जंग', '戦い', '싸움', 'قتال']),
  c('boxing_glove', 'sport', 1.2, 'expressive', '🥊', ['boxing', 'glove', 'boxer', 'knockout', 'ko', 'punch', 'punches', 'punching', 'jab', 'uppercut', 'sparring', 'boxeo', 'boxe', 'बॉक्सिंग', 'मुक्का', 'ボクシング', '권투', 'ملاكمة']),
  c('fist', 'body', 1.05, 'architectural', '✊', ['fist', 'power', 'strength', 'rebel', 'defiant', 'clench', 'puño', 'poing', 'faust', 'mutthi', 'ताकत', 'मुट्ठी', '拳', '주먹', 'قبضة']),
  c('muscle', 'body', 1.05, 'expressive', '💪', ['muscle', 'muscles', 'strong', 'stronger', 'tough', 'grit', 'flex', 'bicep', 'fuerza', 'force', 'kraft', 'ताक़त', 'बाहु', '筋肉', '근육', 'قوة']),
  c('run', 'motion', 1.05, 'expressive', '🏃', ['run', 'running', 'runner', 'jog', 'jogging', 'dash', 'chase', 'chasing', 'escape', 'flee', 'correr', 'courir', 'laufen', 'bhaag', 'daud', 'दौड़', 'भागना', '走る', '달리다', 'ركض']),
  c('sprint', 'sport', 1.1, 'expressive', '💨', ['sprint', 'sprinter', 'finishline', 'lap', 'trackfield', 'relay', 'फिनिश', 'स्प्रिंट', '疾走', '전력질주']),
  c('dumbbell', 'sport', 1.05, 'architectural', '🏋️', ['gym', 'workout', 'exercise', 'training', 'weights', 'dumbbell', 'barbell', 'lift_weights', 'कसरत', 'जिम', '筋トレ', '운동']),
  c('trophy', 'sport', 1.15, 'expressive', '🏆', ['trophy', 'victory', 'win', 'winner', 'champion', 'glory', 'triumph', 'championship', 'trofeo', 'trophée', 'pokal', 'जीत', 'ट्रॉफी', 'トロフィー', '우승', 'كأس']),
  c('medal', 'sport', 1.1, 'expressive', '🏅', ['medal', 'goldmedal', 'podium', 'firstplace', 'laurel', 'medalla', 'médaille', 'मेडल', 'पदक', 'メダル', '메달']),
  c('soccer', 'sport', 1.05, 'architectural', '⚽', ['soccer', 'football_euro', 'goal', 'pitch', 'striker', 'futbol', 'फ़ुटबॉल', 'サッカー', '축구']),
  c('basketball', 'sport', 1.05, 'expressive', '🏀', ['basketball', 'hoop', 'dunk', 'court', 'dribble', 'स्लैमडंक', 'バスケ', '농구']),
  c('baseball', 'sport', 1.05, 'expressive', '⚾', ['baseball', 'homerun', 'pitcher', 'diamond_field', 'bat', 'बेसबॉल', '野球', '야구']),
  c('tennis', 'sport', 1.05, 'expressive', '🎾', ['tennis', 'racket', 'serve', 'rally_sport', 'टेनिस', 'テニス', '테니스']),
  c('football', 'sport', 1.05, 'expressive', '🏈', ['touchdown', 'quarterback', 'gridiron', 'tackle', 'kickoff', 'アメフト']),
  c('bowling', 'sport', 1.05, 'expressive', '🎳', ['bowling', 'strike_pins', 'alley_bowl', 'ボウリング', '볼링']),
  c('golf', 'sport', 1.0, 'expressive', '⛳', ['golf', 'fairway', 'caddy', 'putt', 'tee', 'गोल्फ़', 'ゴルフ', '골프']),
  c('billiards', 'sport', 1.05, 'architectural', '🎱', ['eightball', 'pooltable', 'billiards', 'snooker', 'cueball', 'बिलियर्ड्स', 'ビリヤード', '당구']),
  c('surfboard', 'sport', 1.1, 'expressive', '🏄', ['surfboard', 'surfer', 'surfing', 'wipeout', 'swell_surf', 'सर्फिंग', 'サーフィン', '서핑']),
  c('ski', 'sport', 1.05, 'expressive', '⛷️', ['ski', 'skiing', 'slopes', 'alpine', 'chairlift', 'स्की', 'スキー', '스키']),
  c('ice_skate', 'sport', 1.05, 'architectural', '⛸️', ['iceskate', 'skating', 'rink', 'figureeight', 'स्केटिंग', 'スケート', '피겨']),
  c('archery', 'sport', 1.1, 'expressive', '🎯', ['target', 'bullseye', 'aim', 'aiming', 'archery', 'arrow_hit', 'लक्ष्य', 'निशाना', '的', '과녁']),
  c('chess', 'sport', 1.05, 'architectural', '♟️', ['chess', 'checkmate', 'pawn', 'knight_chess', 'gambit', 'strategy', 'शतरंज', 'मात', 'チェス', '체스', 'شطرنج']),
  c('whistle', 'sport', 1.0, 'architectural', '📣', ['whistle', 'referee', 'foul', 'halftime', 'timeout', 'सीटी', '笛', '호루라기']),
  c('boxing_ring', 'sport', 1.1, 'architectural', '🏟️', ['arena', 'colosseum', 'stadium', 'ring_fight', 'ropes_ring', 'अखाड़ा', 'स्टेडियम', 'スタジアム', '경기장']),

  // 6. Sacred Spaces, Temples & Faith (20)
  c('church', 'sacred', 1.2, 'architectural', '⛪', ['church', 'churches', 'chapel', 'steeple', 'sanctuary', 'pew', 'parish', 'choir', 'iglesia', 'église', 'kirche', 'girja', 'चर्च', 'गिरजाघर', '教会', '교회', 'كنيسة']),
  c('cathedral', 'sacred', 1.2, 'architectural', '⛪', ['cathedral', 'basilica', 'abbey', 'gothic', 'catedral', 'cathédrale', 'kathedrale', 'महागिरजाघर', '大聖堂', '성당']),
  c('stained_glass', 'sacred', 1.1, 'expressive', '🪟', ['stainedglass', 'rosette', 'mullion', 'mosaic_window', 'रंगीनशीशा', 'ステンドグラス', '스테인드글라스']),
  c('temple', 'sacred', 1.15, 'architectural', '🛕', ['temple', 'mandir', 'monastery', 'sacred_hall', 'sanctum', 'templo', 'tempel', 'मंदिर', 'देवालय', '寺院', '사찰', 'معبد']),
  c('pagoda', 'sacred', 1.1, 'expressive', '🏯', ['pagoda', 'zen_temple', 'shrine_tower', 'पैगोडा', '五重塔', '탑']),
  c('torii', 'sacred', 1.15, 'expressive', '⛩️', ['shrine', 'torii', 'shinto', 'sanctum_gate', 'तीर्थ', '鳥居', '神社', '신사']),
  c('mosque', 'sacred', 1.15, 'architectural', '🕌', ['mosque', 'masjid', 'minaret', 'dome_sacred', 'adhan', 'mezquita', 'mosquée', 'moschee', 'मस्जिद', 'モスク', '모스크', 'مسجد']),
  c('synagogue', 'sacred', 1.1, 'architectural', '🕍', ['synagogue', 'menorah', 'tabernacle', 'sinagoga', 'синагога', 'सिनेगॉग', 'シナゴーグ', 'كنيس']),
  c('belltower', 'sacred', 1.05, 'architectural', '🗼', ['belltower', 'belfry', 'campanile', 'tower_bell', 'clocktower', 'घंटाघर', '鐘楼', '종탑']),
  c('prayer', 'sacred', 1.05, 'architectural', '🙏', ['pray', 'praying', 'prayer', 'amen', 'bless', 'blessing', 'plead', 'kneel', 'oracion', 'priere', 'gebet', 'namaste', 'duaa', 'dua', 'इबादत', 'प्रार्थना', 'दुआ', '祈り', '기도', 'صلاة', 'دعاء']),
  c('prayer_beads', 'sacred', 1.0, 'architectural', '📿', ['rosary', 'beads', 'mala', 'tasbih', 'mantra', 'rosario', 'chapelet', 'माला', 'तस्बीह', '数珠', '염주']),
  c('cross_faith', 'sacred', 1.05, 'architectural', '✝️', ['cross', 'crucifix', 'salvation', 'redemption', 'faith', 'gospel', 'cruz', 'croix', 'kreuz', 'क्रॉस', 'विश्वास', '十字架', '십자가', 'صليب']),
  c('angel', 'sacred', 1.15, 'expressive', '👼', ['angel', 'angels', 'cherub', 'seraph', 'guardian', 'angelic', 'ángel', 'ange', 'engel', 'farishta', 'फ़रिश्ता', 'देवदूत', '天使', '천사', 'ملاك']),
  c('dove_peace', 'sacred', 1.1, 'architectural', '🕊️', ['dove', 'whitedove', 'olivebranch', 'pacifist', 'paloma', 'colombe', 'taube', 'कबूतर', 'शांतिदूत', '鳩', '비둘기', 'حمامة']),
  c('chalice', 'sacred', 1.0, 'expressive', '🏆', ['chalice', 'grail', 'communion', 'sacrament', 'गोबलेट', '聖杯', '성배']),
  c('altar', 'sacred', 1.05, 'architectural', '🕯️', ['altar', 'vow_altar', 'sacred_table', 'confessional', 'वेदी', '祭壇', '제단']),
  c('incense', 'sacred', 1.0, 'architectural', '🪔', ['incense', 'agarbatti', 'frankincense', 'myrrh', 'diya_lamp', 'धूपबत्ती', 'अगरबत्ती', 'お香', '향']),
  c('hymn', 'sacred', 1.05, 'architectural', '🎶', ['hymn', 'psalm', 'hallelujah', 'gloria', 'canticle', 'carol', 'bhajan', 'भजन', 'स्तुति', '賛美歌', '찬송가']),
  c('graveyard', 'sacred', 1.05, 'architectural', '🪦', ['grave', 'graveyard', 'cemetery', 'tomb', 'tombstone', 'headstone', 'crypt', 'कब्र', 'क़ब्रिस्तान', '墓地', '무덤', 'قبر']),
  c('yin_yang', 'sacred', 1.05, 'architectural', '☯️', ['yinyang', 'balance', 'duality', 'zen', 'tao', 'karma', 'संतुलन', '陰陽', '음양']),

  // 7. Emotion, Love & Mood (34)
  c('heart', 'emotion', 1.15, 'expressive', '❤️', ['heart', 'hearts', 'love', 'loved', 'loving', 'lover', 'romance', 'beloved', 'darling', 'affection', 'adore', 'corazon', 'corazón', 'amor', 'coeur', 'cœur', 'amour', 'herz', 'liebe', 'dil', 'pyaar', 'pyar', 'ishq', 'mohabbat', 'दिल', 'प्यार', 'इश्क़', 'मोहब्बत', '心', '愛', '恋', '마음', '사랑', 'قلب', 'حب']),
  c('broken_heart', 'emotion', 1.25, 'expressive', '💔', ['heartbreak', 'heartache', 'heartbroken', 'shattered', 'ache', 'aching', 'betrayal', 'desamor', 'brisé', 'dard', 'tadap', 'दर्द', 'टूटादिल', '失恋', '痛み', '이별', '아픔', 'وجع']),
  c('beating_heart', 'emotion', 1.15, 'expressive', '💓', ['heartbeat', 'thump', 'flutter', 'infatuation', 'crush', 'धड़कन_दिल', 'ときめき', '두근']),
  c('sparkling_heart', 'emotion', 1.15, 'expressive', '💖', ['cherish', 'devotion', 'enchanted_love', 'precious', 'प्रिय', 'きらめく心']),
  c('fire_heart', 'emotion', 1.2, 'expressive', '❤️‍🔥', ['passion', 'passionate', 'lust', 'burninglove', 'ardor', 'desire_fire', 'junoon', 'जुनून', '情熱', '열정']),
  c('bandaged_heart', 'emotion', 1.15, 'expressive', '❤️‍🩹', ['healing', 'heal', 'mend', 'recovery', 'scars', 'recovering', 'मरहम', 'ठीक', '癒やし', '치유']),
  c('blue_heart', 'emotion', 1.05, 'expressive', '💙', ['loyal', 'loyalty', 'faithful', 'devoted', 'deepblue_heart', 'वफ़ादार']),
  c('love_letter', 'emotion', 1.1, 'expressive', '💌', ['loveletter', 'valentine', 'confession', 'secretadmirer', 'प्रेमपत्र', 'ラブレター', '러브레터']),
  c('kiss', 'emotion', 1.05, 'expressive', '💋', ['kiss', 'kisses', 'kissed', 'kissing', 'smooch', 'beso', 'baiser', 'kuss', 'chumma', 'बोस', 'किस', 'キス', '입맞춤', 'قبلة']),
  c('hug', 'emotion', 1.05, 'expressive', '🫂', ['hug', 'embrace', 'holding', 'cuddle', 'closeness', 'console', 'abrazo', 'étreinte', 'umarmung', 'gale', 'आलिंगन', '抱擁', '포옹', 'حضن', 'عناق']),
  c('tears', 'emotion', 1.15, 'expressive', '😢', ['tear', 'tears', 'teardrop', 'cry', 'crying', 'cried', 'weep', 'weeping', 'sob', 'sobbing', 'weepy', 'lagrima', 'lágrimas', 'larme', 'larmes', 'träne', 'tränen', 'aansu', 'aansoo', 'rona', 'आंसू', 'रोया', '涙', '泣く', '눈물', '울음', 'دموع', 'بكاء']),
  c('crying_face', 'emotion', 1.15, 'expressive', '😭', ['bawling', 'wailing', 'heartbreak_cry', 'teardrops_flood', 'बहाना', '号泣', '오열']),
  c('holding_tears', 'emotion', 1.1, 'expressive', '🥹', ['bittersweet', 'moved', 'touched', 'emotional', 'proud_tears', 'भावुक', '感動', '감동']),
  c('smile', 'emotion', 1.0, 'expressive', '😊', ['smile', 'smiling', 'smiled', 'grin', 'happy', 'joy', 'joyful', 'glad', 'cheer', 'happiness', 'sonrisa', 'sourire', 'lächeln', 'muskaan', 'muskurahat', 'khushi', 'मुस्कान', 'खुशी', '笑顔', '微笑み', '미소', '웃음', 'ابتسامة', 'فرح']),
  c('laugh', 'emotion', 1.05, 'expressive', '😂', ['laugh', 'laughing', 'laughter', 'giggle', 'chuckle', 'hilarious', 'risa', 'rire', 'lachen', 'hansi', 'हंसी', '笑い', '웃다', 'ضحك']),
  c('bliss', 'emotion', 1.05, 'expressive', '😌', ['bliss', 'relieved', 'relief', 'content', 'tranquil', 'peaceful_mind', 'चैन', 'आराम', '安堵', '안도']),
  c('loneliness', 'emotion', 1.1, 'architectural', '😔', ['lonely', 'loneliness', 'alone', 'solitude', 'isolated', 'abandoned', 'forsaken', 'soledad', 'solitude', 'einsam', 'akela', 'tanha', 'अकेला', 'तन्हा', 'तन्हाई', '孤独', '외로움', 'وحيد']),
  c('sadness', 'emotion', 1.05, 'architectural', '😞', ['sad', 'sadness', 'unhappy', 'melancholy', 'gloom', 'gloomy', 'sorrow', 'grief', 'mourning', 'triste', 'udaas', 'gham', 'उदास', 'ग़म', '悲しい', '슬픔', 'حزن']),
  c('fear', 'emotion', 1.0, 'architectural', '😨', ['fear', 'afraid', 'scared', 'terror', 'panic', 'anxiety', 'anxious', 'dread', 'tremble', 'miedo', 'peur', 'angst', 'dar', 'khauf', 'डर', 'खौफ', 'घबराहट', '恐怖', '恐れ', '두려움', 'خوف']),
  c('anger', 'emotion', 1.05, 'expressive', '😠', ['anger', 'angry', 'rage', 'fury', 'mad', 'wrath', 'temper', 'furious', 'ira', 'colère', 'wut', 'gussa', 'गुस्सा', 'क्रोध', '怒り', '분노', 'غضب']),
  c('rage', 'emotion', 1.15, 'expressive', '🤬', ['livid', 'outrage', 'scream_mad', 'resentment', 'bitter_rage', 'आक्रोश', '激怒', '격노']),
  c('shy', 'emotion', 1.0, 'expressive', '😳', ['shy', 'blush', 'blushing', 'bashful', 'flustered', 'embarrassed', 'sharma', 'शर्म', 'लज्जा', '照れる', '부끄러움']),
  c('sleep', 'emotion', 1.0, 'architectural', '😴', ['sleep', 'sleeping', 'asleep', 'slumber', 'nap', 'drowsy', 'insomnia', 'dormir', 'schlafen', 'neend', 'नींद', 'सोना', '眠り', '잠', 'نوم']),
  c('dream', 'emotion', 1.1, 'expressive', '💭', ['dream', 'dreams', 'dreaming', 'dreamer', 'daydream', 'fantasy', 'sueno', 'sueño', 'rêve', 'traum', 'träume', 'khwab', 'sapna', 'sapne', 'ख़्वाब', 'सपना', 'सपने', '夢', '꿈', 'حلم', 'أحلام']),
  c('nightmare', 'emotion', 1.1, 'architectural', '😱', ['nightmare', 'nightmares', 'screaming_fear', 'horror', 'haunted', 'bura_sapna', 'बुरासपना', '悪夢', '악몽', 'كابوس']),
  c('dizzy', 'emotion', 1.05, 'expressive', '😵', ['dizzy', 'spinning_head', 'vertigo', 'woozy', 'confused', 'delirium', 'चक्कर', 'भ्रम', 'めまい', '어지러움']),
  c('mindblown', 'emotion', 1.15, 'expressive', '🤯', ['mindblown', 'astonished', 'overwhelmed', 'shattering', 'dazed', 'हैरान', '衝撃', '충격']),
  c('peace', 'emotion', 1.0, 'architectural', '🕊️', ['peace', 'peaceful', 'calm', 'serene', 'serenity', 'stillness', 'grace', 'harmony', 'paz', 'paix', 'frieden', 'sukoon', 'shanti', 'सुकून', 'शांति', '平和', '静寂', '평화', '고요', 'سلام', 'هدوء']),
  c('memory', 'emotion', 1.0, 'architectural', '🎞️', ['memory', 'memories', 'remember', 'remembered', 'nostalgia', 'reminisce', 'flashback', 'recuerdo', 'souvenir', 'erinnerung', 'yaad', 'yaadein', 'याद', 'यादें', '記憶', '思い出', '기억', '추억', 'ذكرى']),
  c('thought', 'emotion', 0.9, 'architectural', '💭', ['thought', 'thoughts', 'think', 'thinking', 'wonder', 'wondering', 'ponder', 'idea_thought', 'pensamiento', 'pensée', 'gedanke', 'khayal', 'soch', 'सोच', 'खयाल', 'मन', '思い', '考え', '생각', 'فكر', 'خيال']),
  c('hope', 'emotion', 1.0, 'architectural', '🌟', ['hope', 'hoping', 'believe', 'trust', 'promise', 'optimism', 'esperanza', 'espoir', 'hoffnung', 'umeed', 'aas', 'उम्मीद', 'आस', 'विश्वास', '希望', '희망', '믿음', 'أمل']),
  c('wish', 'emotion', 1.05, 'expressive', '🌠', ['wish', 'wishes', 'wishing', 'desire', 'longing', 'yearn', 'yearning', 'deseo', 'voeu', 'wunsch', 'tamanna', 'तमन्ना', '願い', '소원', 'أمنية']),
  c('soul', 'emotion', 1.0, 'architectural', '👻', ['soul', 'spirit', 'ghost', 'phantom', 'wraith', 'alma', 'âme', 'seele', 'rooh', 'aatma', 'रूह', 'आत्मा', 'भूत', '魂', '霊', '영혼', 'روح']),
  c('jealousy', 'emotion', 1.0, 'expressive', '😒', ['jealous', 'jealousy', 'envy', 'envious', 'bitter', 'celos', 'jalousie', 'ईर्ष्या', 'जलन', '嫉妬', '질투']),

  // 8. Body, Gestures & Expressions (26)
  c('eye', 'body', 1.05, 'architectural', '👁️', ['eye', 'eyes', 'see', 'seeing', 'look', 'looking', 'watch', 'watching', 'gaze', 'stare', 'vision', 'sight', 'blink', 'glance', 'ojo', 'ojos', 'yeux', 'auge', 'augen', 'aankh', 'aankhein', 'nazar', 'आँख', 'आँखें', 'नज़र', '目', '瞳', '눈', '눈빛', 'عين', 'عيون']),
  c('wink', 'body', 0.95, 'expressive', '😉', ['wink', 'winking', 'flirt', 'guiño', 'clin', 'zwinkern', 'आंखमारना', 'ウインク', '윙크', 'غمزة']),
  c('closed_eye', 'body', 0.95, 'architectural', '😑', ['eyelid', 'eyelids', 'shuteye', 'blind', 'unseen', 'बंदआंख', '눈감다']),
  c('ear', 'body', 1.05, 'expressive', '👂', ['ear', 'ears', 'hear', 'hearing', 'listen', 'listening', 'overhear', 'oreja', 'oreille', 'ohr', 'kaan', 'sun', 'सुनना', 'कान', '耳', '聴く', '귀', '듣다', 'أذن', 'اسمع']),
  c('lips', 'body', 1.0, 'expressive', '👄', ['lip', 'lips', 'mouth', 'tongue', 'taste', 'sweet', 'say', 'speak', 'spoken', 'labios', 'lèvres', 'lippen', 'hoth', 'honth', 'लब', 'होंठ', '唇', '口', '입술', '입', 'شفاه']),
  c('tongue', 'body', 0.95, 'expressive', '👅', ['lick', 'taste_tongue', 'bitter_taste', 'sour', 'जीभ', 'स्वाद', '舌', '혀']),
  c('tooth', 'body', 0.95, 'architectural', '🦷', ['tooth', 'teeth', 'bite', 'bitten', 'fang', 'fangs', 'jaw', 'clench_jaw', 'दांत', '歯', '이빨']),
  c('hand', 'body', 1.0, 'expressive', '✋', ['hand', 'hands', 'palm', 'palms', 'finger', 'fingers', 'touch', 'touching', 'reach', 'reaching', 'grip', 'hold', 'catch', 'mano', 'manos', 'main', 'mains', 'hände', 'haath', 'haathon', 'हाथ', 'हाथों', 'छूना', '手', '指', '손', '손길', 'يد']),
  c('open_palm', 'body', 1.0, 'expressive', '🖐️', ['reachout', 'letgo', 'surrender_hand', 'five_fingers', 'हथेली', '手のひら', '손바닥']),
  c('waving', 'body', 1.0, 'expressive', '👋', ['wave_hand', 'goodbye', 'farewell', 'bye', 'hello_wave', 'अलविदा', 'バイバイ', '안녕']),
  c('clapping', 'body', 1.05, 'expressive', '👏', ['clap', 'clapping', 'applause', 'encore', 'ovation', 'taali', 'ताली', '拍手', '박수']),
  c('handshake', 'body', 1.05, 'expressive', '🤝', ['handshake', 'deal', 'pact', 'truce', 'reconcile', 'समझौता', '握手', '악수']),
  c('pointing', 'body', 0.95, 'expressive', '☝️', ['point', 'pointing', 'blame', 'direction_finger', 'इशारा', '指差し', '가리키다']),
  c('rock_on', 'body', 1.05, 'expressive', '🤘', ['rockon', 'punk', 'rebellion', 'metal_sign', 'रॉक', 'ロック']),
  c('peace_fingers', 'body', 1.0, 'expressive', '✌️', ['peace_sign', 'twos', 'v_sign', 'पीस', 'ピース', '브이']),
  c('fingers_crossed', 'body', 1.0, 'expressive', '🤞', ['wishful', 'fate_fingers', 'crossfingers', 'किस्मत_उंगली']),
  c('writing_hand', 'body', 1.0, 'expressive', '✍️', ['scribble', 'autograph', 'sign_name', 'signing', 'हस्ताक्षर', '署名', '서명']),
  c('wings', 'body', 1.1, 'architectural', '🪽', ['wing', 'wings', 'angelwing', 'soar', 'soaring', 'flight', 'alas', 'ailes', 'flügel', 'pankh', 'par', 'पंख', 'पर', '翼', '羽', '날개', 'أجنحة', 'جناح']),
  c('pulse', 'body', 1.05, 'architectural', '🫀', ['pulse', 'ecg', 'rhythm_heart', 'throb', 'adrenaline', 'latido', 'pouls', 'puls', 'dhadkan', 'धड़कन', '鼓動', '脈', '맥박', 'نبض']),
  c('blood', 'body', 1.05, 'expressive', '🩸', ['blood', 'vein', 'veins', 'bleed', 'bleeding', 'scarlet', 'crimson', 'wound', 'sangre', 'sang', 'blut', 'khoon', 'lahu', 'खून', 'लहू', '血', '피', 'دم']),
  c('lungs', 'body', 1.0, 'expressive', '🫁', ['lungs', 'chest_breath', 'oxygen', 'suffocate', 'gasp', 'फेफड़े', '肺', '폐']),
  c('breath', 'body', 1.0, 'architectural', '😮‍💨', ['breath', 'breathe', 'breathing', 'inhale', 'exhale', 'sigh', 'respirar', 'souffle', 'atem', 'saans', 'saansein', 'साँस', 'सांसें', '息', '呼吸', '숨', '호흡', 'نفس']),
  c('brain', 'body', 1.05, 'expressive', '🧠', ['mind', 'brain', 'memory_mind', 'sanity', 'conscious', 'subconscious', 'dimaag', 'दिमाग़', 'दिमाग', '脳', '뇌', 'عقل']),
  c('bone', 'body', 0.95, 'architectural', '🦴', ['bone', 'bones', 'skin', 'chest', 'ribs', 'spine', 'shoulder', 'shoulders', 'hueso', 'os', 'knochen', 'haddi', 'सीना', 'हड्डी', '骨', '뼈', 'عظم']),
  c('skull', 'body', 1.1, 'architectural', '💀', ['skull', 'skeleton', 'mortal', 'death', 'dead', 'perish', 'calavera', 'crâne', 'schädel', 'खोपड़ी', 'मौत', '骸骨', '해골', 'جمجمة']),
  c('footsteps', 'body', 0.95, 'architectural', '👣', ['footsteps', 'footprint', 'footprints', 'step', 'steps', 'walk', 'walking', 'stride', 'pace', 'paso', 'pas', 'schritt', 'qadam', 'kadam', 'क़दम', 'कदम', 'चाल', '足音', '一歩', '발걸음', 'خطوات']),

  // 9. Sound, Music & Performance (32)
  c('sound', 'sound', 1.1, 'architectural', '🎵', ['sound', 'sounds', 'music', 'musical', 'melody', 'tune', 'chord', 'chords', 'harmony', 'lyrics', 'note', 'notes', 'hum', 'humming', 'sonido', 'musica', 'música', 'musique', 'musik', 'klang', 'sangeet', 'sur', 'taal', 'dhun', 'संगीत', 'धुन', 'सुर', '音', '音楽', 'メロディ', '음악', '소리', 'موسيقى', 'لحن', 'صوت']),
  c('double_note', 'sound', 1.1, 'expressive', '🎶', ['symphony', 'sonata', 'arpeggio', 'octave', 'cadence', 'serenade', 'लय', 'राग', '旋律', '가락']),
  c('song', 'sound', 1.1, 'expressive', '🎤', ['song', 'songs', 'sing', 'singing', 'sang', 'sung', 'chorus', 'verse', 'ballad', 'anthem', 'lullaby', 'cancion', 'canción', 'chanson', 'lied', 'gaana', 'geet', 'गीत', 'गाना', 'गाओ', '歌', '歌う', '노래', 'أغنية', 'غناء']),
  c('microphone', 'sound', 1.15, 'architectural', '🎙️', ['voice', 'voices', 'vocal', 'microphone', 'mic', 'karaoke', 'speak', 'shouting', 'scream', 'screaming', 'voz', 'voix', 'stimme', 'awaaz', 'aawaz', 'आवाज़', 'शोर', '声', 'マイク', '목소리', '마이크', 'ميكروفون']),
  c('headphones', 'sound', 1.1, 'architectural', '🎧', ['headphones', 'earphones', 'earbuds', 'stereo', 'playback', 'remix', 'playlist', 'audifonos', 'casque', 'kopfhörer', 'हेडफ़ोन', 'ヘッドホン', '헤드폰', 'سماعات']),
  c('speaker', 'sound', 1.05, 'architectural', '🔊', ['speaker', 'speakers', 'bass', 'volume', 'loud', 'louder', 'amp', 'amplifier', 'noise', 'roar', 'ruido', 'bruit', 'laut', 'shor', 'बूम', 'धमाका', 'スピーカー', '爆音', '스피커', 'سماعة']),
  c('mute_sound', 'sound', 1.0, 'architectural', '🔇', ['mute', 'muted', 'silence', 'silent', 'hushed', 'unsaid', 'speechless', 'खामोशी', 'चुप', '無音', '침묵']),
  c('megaphone', 'sound', 1.05, 'expressive', '📢', ['megaphone', 'announce', 'broadcast_voice', 'chant', 'protest', 'लाउडस्पीकर', 'メガホン', '확성기']),
  c('piano', 'sound', 1.1, 'architectural', '🎹', ['piano', 'keyboard_music', 'ivory', 'grandpiano', 'synth', 'synthesizer', 'teclas', 'klavier', 'पियानो', 'ピアノ', '피아노', 'بيانو']),
  c('guitar', 'sound', 1.15, 'expressive', '🎸', ['guitar', 'strings', 'acoustic', 'strum', 'riff', 'solo', 'electricguitar', 'bassguitar', 'guitarra', 'guitare', 'gitarre', 'sitar', 'गिटार', 'सितार', 'ギター', '기타', 'جيتار']),
  c('violin', 'sound', 1.1, 'expressive', '🎻', ['violin', 'cello', 'fiddle', 'orchestra', 'violín', 'violon', 'geige', 'वायलिन', 'バイオリン', '바이올린', 'كمان']),
  c('saxophone', 'sound', 1.1, 'expressive', '🎷', ['saxophone', 'sax', 'jazz', 'blues_music', 'brass', 'सैक्सोफोन', 'サックス', '색소폰']),
  c('trumpet', 'sound', 1.1, 'expressive', '🎺', ['trumpet', 'horn', 'bugle', 'fanfare', 'trombone', 'trompeta', 'trompette', 'तुरही', 'トランペット', '트럼펫']),
  c('flute', 'sound', 1.05, 'architectural', '🪈', ['flute', 'piccolo', 'reed', 'bamboo_flute', 'bansuri', 'बांसुरी', 'मुरली', 'フルート', '플루트']),
  c('accordion', 'sound', 1.05, 'expressive', '🪗', ['accordion', 'tango_music', 'polka', 'harmonium', 'हारमोनियम', 'アコーディオン', '아코디언']),
  c('banjo', 'sound', 1.05, 'expressive', '🪕', ['banjo', 'folk', 'bluegrass', 'mandolin', 'ukulele', 'बैंजो', 'バンジョー']),
  c('drum', 'sound', 1.1, 'expressive', '🥁', ['drum', 'drums', 'drumming', 'beat', 'beats', 'snare', 'kick_drum', 'percussion', 'tambor', 'batterie', 'trommel', 'dhol', 'tabla', 'ढोल', 'तबला', 'ドラム', '太鼓', '드럼', '북', 'طبل']),
  c('maracas', 'sound', 1.0, 'expressive', '🪇', ['maracas', 'shaker', 'tambourine', 'rhythm_shaker', 'झुनझुना', 'マラカス']),
  c('vinyl', 'sound', 1.15, 'architectural', '💿', ['vinyl', 'record', 'records', 'turntable', 'album', 'disc', 'lp', 'groove', 'spin', 'spinning', 'vinyle', 'schallplatte', 'रिकॉर्ड', 'レコード', '바이닐', 'أسطوانة']),
  c('cassette', 'sound', 1.05, 'architectural', '📼', ['cassette', 'tape', 'mixtape', 'rewind', 'fastforward', 'cinta', 'kassette', 'कैसेट', 'カセット', '카세트', 'شريط']),
  c('radio', 'sound', 1.05, 'architectural', '📻', ['radio', 'frequency', 'static', 'channel', 'fm', 'am', 'stereo_radio', 'रेडियो', 'ラジオ', '라디오', 'راديو']),
  c('bell', 'sound', 1.05, 'expressive', '🔔', ['bell', 'bells', 'chime', 'chimes', 'ringing', 'toll', 'campana', 'cloche', 'glocke', 'ghanti', 'घंटी', '鐘', '鈴', '종', '방울', 'جرس']),
  c('echo', 'sound', 0.95, 'architectural', '〰️', ['echo', 'echoes', 'echoing', 'reverb', 'resonate', 'eco', 'écho', 'hall', 'goonj', 'गूँज', 'गूंज', 'こだま', '響き', '메아리', 'صدى']),
  c('whisper', 'sound', 0.95, 'architectural', '🤫', ['whisper', 'whispers', 'whispered', 'whispering', 'murmur', 'hush', 'softly', 'susurro', 'chuchoter', 'flüstern', 'sargoshi', 'फुसफुसाहट', 'ささやき', '속삭임', 'همس']),
  c('stage', 'urban', 1.05, 'architectural', '🎭', ['stage', 'curtain', 'theater', 'theatre', 'concert', 'crowd', 'escenario', 'scène', 'bühne', 'मंच', '舞台', 'ステージ', '무대', 'مسرح']),
  c('disco_ball', 'sound', 1.15, 'expressive', '🪩', ['disco', 'discoball', 'mirrorball', 'dancefloor', 'nightclub', 'डिस्को', 'ミラーボール', '미러볼']),
  c('equalizer', 'sound', 1.05, 'architectural', '🎚️', ['equalizer', 'decibel', 'waveform', 'tracklist', 'fader', 'mix', 'मिक्स', 'イコライザー', '이퀄라이저']),
  c('metronome', 'sound', 1.0, 'architectural', '⏱️', ['metronome', 'tempo', 'bpm', 'cadence_time', 'ताल_समय', 'メトロノーム', '메트로놈']),
  c('singing_notes', 'sound', 1.05, 'expressive', '🎼', ['sheetmusic', 'treble', 'clef', 'score_music', 'stave', 'स्वरलिपि', '楽譜', '악보']),
  c('cd_disc', 'sound', 1.0, 'expressive', '💿', ['cd', 'dvd', 'compactdisc', 'silverdisc', 'सीडी', 'ディスク']),
  c('siren', 'sound', 1.1, 'expressive', '🚨', ['siren', 'alarm_red', 'emergency', 'flashing_lights', 'सायरन', 'サイレン', '사이렌']),
  c('harp', 'sound', 1.05, 'expressive', '🪕', ['harp', 'lyre', 'angelic_strings', 'वीणा', 'ハープ', '하프']),

  // 10. Nature, Landscapes, Flora (40)
  c('flower', 'nature', 1.05, 'architectural', '🌸', ['flower', 'flowers', 'flora', 'petal', 'petals', 'garden', 'flor', 'flores', 'fleur', 'fleurs', 'blume', 'phool', 'बगीचा', 'फूल', '花', '花園', '꽃', '정원', 'زهرة', 'أزهار']),
  c('rose', 'nature', 1.15, 'expressive', '🌹', ['rose', 'roses', 'thorns', 'thorn', 'rosa', 'rosas', 'gulaab', 'gulab', 'गुलाब', 'कांटा', '薔薇', 'バラ', '장미', 'وردة']),
  c('wilted_flower', 'nature', 1.15, 'expressive', '🥀', ['wilted', 'wither', 'withered', 'fading_flower', 'deadrose', 'मुरझाया', '枯れる', '시든꽃']),
  c('blossom', 'nature', 1.15, 'expressive', '🌸', ['blossom', 'bloom', 'blooming', 'sakura', 'cherryblossom', 'brote', 'floraison', 'blüte', 'खिलना', '桜', '満開', '벚꽃', '꽃피다', 'تفتح']),
  c('sunflower', 'nature', 1.1, 'expressive', '🌻', ['sunflower', 'daisy', 'marigold', 'girasol', 'tournesol', 'sonnenblume', 'सूरजमुखी', 'ひまわり', '해바라기', 'عبادالشمس']),
  c('tulip', 'nature', 1.05, 'expressive', '🌷', ['tulip', 'tulips', 'bud', 'flowerbud', 'ट्यूलिप', 'チューリップ', '튤립']),
  c('lotus', 'nature', 1.15, 'expressive', '🪷', ['lotus', 'waterlily', 'kamal', 'padma', 'कमल', 'नीरज', '蓮', '연꽃', 'لوتس']),
  c('hibiscus', 'nature', 1.1, 'expressive', '🌺', ['hibiscus', 'tropical_flower', 'lei', 'गुड़हल', 'ハイビスカス']),
  c('bouquet', 'nature', 1.1, 'expressive', '💐', ['bouquet', 'corsage', 'garland', 'floral', 'गुलदस्ता', '花束', '꽃다발']),
  c('lavender', 'nature', 1.05, 'expressive', '🪻', ['lavender', 'lilac', 'hyacinth', 'violet_flower', 'लैवेंडर', 'ラベンダー', '라벤더']),
  c('leaf', 'nature', 0.95, 'architectural', '🌿', ['leaf', 'leaves', 'green', 'greenery', 'sprout', 'branch', 'branches', 'bough', 'hoja', 'feuille', 'blatt', 'patta', 'patte', 'पत्ता', 'पत्ते', 'हरा', '葉', '新緑', '잎', '나뭇잎', 'ورقة']),
  c('autumn_leaf', 'nature', 1.1, 'expressive', '🍁', ['maple', 'amberleaf', 'otoño', 'automne', 'herbstblatt', 'patjhad', 'पतझड़', '紅葉', '落葉', '단풍', '낙엽']),
  c('clover', 'nature', 1.05, 'expressive', '🍀', ['clover', 'fourleaf', 'shamrock', 'lucky_leaf', 'तिपतिया', 'クローバー', '네잎클로버']),
  c('seedling', 'nature', 1.0, 'expressive', '🌱', ['seedling', 'seed', 'seeds', 'grow', 'growing', 'bloom_start', 'sprouting', 'अंकुर', 'बीज', '芽', '새싹']),
  c('tree', 'nature', 1.0, 'architectural', '🌳', ['tree', 'trees', 'oak', 'willow', 'roots', 'root', 'trunk', 'arbol', 'árbol', 'arbre', 'baum', 'ped', 'पेड़', 'दरख्त', '木', '樹', '나무', 'شجرة']),
  c('pine', 'nature', 1.0, 'architectural', '🌲', ['pine', 'evergreen', 'cedar', 'cypress', 'redwood', 'pino', 'sapin', 'tanne', 'चीड़', 'देवदार', '松', '소나무', 'صنوبر']),
  c('palm_tree', 'nature', 1.1, 'expressive', '🌴', ['palm', 'palmtree', 'coconut', 'oasis', 'tropics', 'ताड़', 'नारियल', 'ヤシの木', '야자수']),
  c('cactus', 'nature', 1.05, 'expressive', '🌵', ['cactus', 'succulent', 'thorny_desert', 'saguaro', 'नागफनी', 'サボテン', '선인장']),
  c('bamboo', 'nature', 1.0, 'expressive', '🎍', ['bamboo', 'reeds', 'cane', 'बांस', '竹', '대나무']),
  c('mushroom', 'nature', 1.05, 'expressive', '🍄', ['mushroom', 'fungi', 'toadstool', 'spores', 'मशरूम', 'कुकुरमुत्ता', 'キノコ', '버섯']),
  c('forest', 'nature', 1.05, 'architectural', '🌲', ['forest', 'woods', 'jungle', 'wild', 'wilderness', 'canopy', 'bosque', 'forêt', 'wald', 'जंगल', 'वन', '森', '林', '숲', 'غابة']),
  c('meadow', 'nature', 1.0, 'expressive', '🌾', ['meadow', 'prairie', 'pasture', 'lawn', 'grass', 'grassland', 'घास', 'मैदान', '草原', '초원']),
  c('wheat', 'nature', 0.95, 'architectural', '🌾', ['wheat', 'field', 'fields', 'harvest', 'grain', 'barley', 'trigo', 'blé', 'weizen', 'khet', 'खेत', 'फसल', '麦', '들판', '밀', 'حقل']),
  c('vine', 'nature', 0.95, 'architectural', '🌿', ['vine', 'vines', 'ivy', 'tangle', 'entwine', 'enredadera', 'lierre', 'बेल', 'लता', '蔓', '덩굴', 'لبلاب']),
  c('mountain', 'nature', 1.05, 'architectural', '⛰️', ['mountain', 'mountains', 'hill', 'hills', 'peak', 'summit', 'ridge', 'montana', 'montaña', 'montagne', 'berg', 'pahaad', 'pahad', 'पहाड़', 'पर्वत', 'शिखर', '山', '山頂', '산', '봉우리', 'جبل']),
  c('snow_peak', 'nature', 1.1, 'expressive', '🏔️', ['everest', 'alps', 'summit_snow', 'glacier_peak', 'हिमालय', '雪山', '설산']),
  c('volcano', 'nature', 1.15, 'expressive', '🌋', ['volcano', 'lava', 'magma', 'erupt', 'eruption', 'caldera', 'volcan', 'vulkan', 'ज्वालामुखी', '火山', '화산', 'بركان']),
  c('canyon', 'nature', 1.05, 'expressive', '🏜️', ['canyon', 'cliff', 'cliffs', 'valley', 'gorge', 'ravine', 'precipice', 'घाटी', 'खाई', '峡谷', '계곡']),
  c('desert', 'nature', 1.0, 'expressive', '🏜️', ['desert', 'sand', 'dune', 'dunes', 'dry', 'dust', 'dusty', 'arid', 'drought', 'desierto', 'désert', 'wüste', 'registan', 'ret', 'रेगिस्तान', 'रेत', 'धूल', '砂漠', '砂', '사막', '모래', 'صحراء', 'رمال']),
  c('island', 'nature', 1.1, 'expressive', '🏝️', ['island', 'isle', 'lagoon', 'atoll', 'castaway', 'paradise', 'isla', 'île', 'insel', 'द्वीप', 'टापू', '島', '섬', 'جزيرة']),
  c('beach', 'nature', 1.1, 'expressive', '🏖️', ['beach', 'coastline', 'sandcastle', 'boardwalk', 'shoreline', 'playa', 'plage', 'strand', 'तट', 'समुद्रतट', '海岸', '해변']),
  c('coral', 'nature', 1.05, 'expressive', '🪸', ['coral', 'reef', 'anemone', 'underwater', 'मूंगा', 'प्रवाल', 'サンゴ', '산호']),
  c('seashell', 'nature', 1.05, 'expressive', '🐚', ['shell', 'seashell', 'conch', 'pearl_shell', 'शंख', 'सीप', '貝殻', '조개']),
  c('rock', 'nature', 0.95, 'architectural', '🪨', ['rock', 'stone', 'boulder', 'pebble', 'gravel', 'marble_stone', 'piedra', 'pierre', 'stein', 'patthar', 'पत्थर', 'चट्टान', '岩', '石', '돌', '바위']),
  c('crystal', 'nature', 1.1, 'expressive', '🔮', ['crystal', 'quartz', 'prism_stone', 'mineral', 'amethyst', 'स्फटिक', 'बिल्लौर', '水晶', '수정']),
  c('cave', 'nature', 1.0, 'architectural', '🕳️', ['cave', 'cavern', 'grotto', 'underground', 'subterranean', 'गुफा', '洞窟', '동굴']),
  c('river_bend', 'nature', 1.0, 'expressive', '🏞️', ['riverbank', 'estuary', 'delta', 'bayou', 'currents', 'नदीतट', '川辺', '강변']),
  c('comet_dust', 'nature', 1.0, 'architectural', '✨', ['pollen', 'dustmote', 'glint', 'sparkdust', 'पराग', 'पंखुड़ी']),
  c('bouquet_wild', 'nature', 1.0, 'expressive', '🌼', ['wildflower', 'buttercup', 'chamomile', 'daffodil', 'गुलबहार', 'タンポポ', '민들레']),
  c('feather', 'motion', 0.95, 'architectural', '🪶', ['feather', 'feathers', 'plume', 'quill', 'weightless', 'floating', 'float', 'pluma', 'feder', 'पंखुड़ी', '羽毛', '깃털', 'ريشة']),

  // 11. Animals & Creatures (32)
  c('bird', 'animal', 1.05, 'architectural', '🐦', ['bird', 'birds', 'sparrow', 'songbird', 'fly', 'flying', 'flew', 'pajaro', 'pájaro', 'oiseau', 'vogel', 'panchhi', 'parinda', 'पक्षी', 'पंछी', 'परिंदा', 'उड़ना', '鳥', '飛ぶ', '새', '날다', 'طائر', 'طيور']),
  c('eagle', 'animal', 1.1, 'expressive', '🦅', ['eagle', 'hawk', 'falcon', 'raptor', 'soar_bird', 'aguila', 'aigle', 'adler', 'बाज़', 'चील', 'गरुड़', '鷲', '독수리', 'نسر']),
  c('owl', 'animal', 1.1, 'expressive', '🦉', ['owl', 'nightowl', 'hoot', 'barn_owl', 'buho', 'hibou', 'eule', 'उल्लू', 'フクロウ', '부엉이', 'بومة']),
  c('swan', 'animal', 1.1, 'expressive', '🦢', ['swan', 'graceful_bird', 'cygnet', 'cisne', 'cygne', 'schwan', 'हंस', '白鳥', '백조']),
  c('raven', 'animal', 1.1, 'architectural', '🐦‍⬛', ['crow', 'raven', 'blackbird', 'magpie', 'cuervo', 'corbeau', 'rabe', 'कौवा', 'カラス', '까마귀', 'غراب']),
  c('peacock', 'animal', 1.15, 'expressive', '🦚', ['peacock', 'plumage', 'peafowl', 'mor', 'मयूर', 'मोर', '孔雀', '공작']),
  c('flamingo', 'animal', 1.1, 'expressive', '🦩', ['flamingo', 'pinkbird', 'फ्लेमिंगो', 'フラミンゴ', '홍학']),
  c('butterfly', 'animal', 1.15, 'expressive', '🦋', ['butterfly', 'butterflies', 'moth', 'monarch', 'cocoon', 'chrysalis', 'mariposa', 'papillon', 'schmetterling', 'titli', 'तितली', '蝶', '蝶々', '나비', 'فراشة']),
  c('bee', 'animal', 1.05, 'expressive', '🐝', ['bee', 'honeybee', 'bumblebee', 'hive', 'sting', 'nectar', 'abeja', 'abeille', 'biene', 'मधुमक्खी', 'भौंरा', '蜂', '꿀벌', 'نحلة']),
  c('firefly', 'animal', 1.15, 'expressive', '🪲', ['firefly', 'fireflies', 'glowworm', 'lightningbug', 'jugnu', 'जुगनू', '蛍', '반딧불이']),
  c('ladybug', 'animal', 1.05, 'expressive', '🐞', ['ladybug', 'ladybird', 'beetle', 'कछुआकीड़ा', 'てんとう虫', '무당벌레']),
  c('spider', 'animal', 1.05, 'architectural', '🕷️', ['spider', 'tarantula', 'arachnid', 'widow', 'araña', 'araignée', 'spinne', 'मकड़ी', '蜘蛛', '거미', 'عنكبوت']),
  c('web_silk', 'animal', 1.0, 'architectural', '🕸️', ['cobweb', 'spiderweb', 'web_trap', 'tangled_web', 'जाला', '蜘蛛の巣', '거미줄']),
  c('cat', 'animal', 1.0, 'expressive', '🐱', ['cat', 'cats', 'kitten', 'kitty', 'feline', 'purr', 'gato', 'chat', 'katze', 'billi', 'बिल्ली', '猫', '고양이', 'قطة']),
  c('black_cat', 'animal', 1.05, 'architectural', '🐈‍⬛', ['blackcat', 'panther', 'straycat', 'shadowcat', 'कालीबिल्ली', '黒猫', '검은고양이']),
  c('dog', 'animal', 1.0, 'expressive', '🐶', ['dog', 'dogs', 'puppy', 'hound', 'bark', 'perro', 'chien', 'hund', 'kutta', 'कुत्ता', 'पिल्ला', '犬', '강아지', 'كلب']),
  c('wolf', 'animal', 1.05, 'architectural', '🐺', ['wolf', 'wolves', 'howl', 'howling', 'pack', 'coyote', 'lobo', 'loup', 'bhediya', 'भेड़िया', '狼', '늑대', 'ذئب']),
  c('fox', 'animal', 1.1, 'expressive', '🦊', ['fox', 'vixen', 'sly', 'zorro', 'renard', 'fuchs', 'lomdi', 'लोमड़ी', '狐', '여우', 'ثعلب']),
  c('deer', 'animal', 1.0, 'architectural', '🦌', ['deer', 'stag', 'fawn', 'antlers', 'reindeer', 'ciervo', 'cerf', 'hirsch', 'hiran', 'हिरण', 'मृग', '鹿', '사슴', 'غزال']),
  c('horse', 'animal', 1.05, 'expressive', '🐎', ['horse', 'stallion', 'mustang', 'gallop', 'mane', 'caballo', 'cheval', 'pferd', 'ghoda', 'घोड़ा', 'अश्व', '馬', '말', 'حصان']),
  c('unicorn', 'animal', 1.1, 'expressive', '🦄', ['unicorn', 'pegasus', 'mythic', 'यूनिकॉर्न', 'ユニコーン', '유니콘']),
  c('lion', 'animal', 1.1, 'expressive', '🦁', ['lion', 'lioness', 'mane_lion', 'leo', 'sher', 'singh', 'शेर', 'सिंह', 'ライオン', '사자', 'أسد']),
  c('tiger', 'animal', 1.1, 'expressive', '🐯', ['tiger', 'tigress', 'stripes_tiger', 'tigre', 'बाघ', '虎', '호랑이', 'نمر']),
  c('bear', 'animal', 1.05, 'expressive', '🐻', ['bear', 'grizzly', 'teddy', 'hibernate', 'oso', 'ours', 'bär', 'bhalu', 'भालू', '熊', '곰', 'دب']),
  c('rabbit', 'animal', 1.05, 'expressive', '🐇', ['rabbit', 'bunny', 'hare', 'whiterabbit', 'conejo', 'lapin', 'hase', 'khargosh', 'खरगोश', 'うさぎ', '토끼']),
  c('bat', 'animal', 1.05, 'architectural', '🦇', ['bat', 'bats', 'nocturnal', 'vampire', 'चमगादड़', 'コウモリ', '박쥐']),
  c('whale', 'animal', 1.1, 'expressive', '🐋', ['whale', 'humpback', 'leviathan', 'ballena', 'baleine', 'व्हेल', 'クジラ', '고래', 'حوت']),
  c('dolphin', 'animal', 1.1, 'expressive', '🐬', ['dolphin', 'porpoise', 'delfin', 'dauphin', 'डॉल्फ़िन', 'イルカ', '돌고래']),
  c('fish', 'animal', 0.95, 'expressive', '🐠', ['fish', 'koi', 'goldfish', 'minnow', 'pez', 'poisson', 'fisch', 'machli', 'मछली', '魚', '물고기', 'سمكة']),
  c('shark', 'animal', 1.1, 'architectural', '🦈', ['shark', 'jaws', 'fin', 'predator_sea', 'tiburon', 'requin', 'शार्क', 'サメ', '상어']),
  c('octopus', 'animal', 1.1, 'expressive', '🐙', ['octopus', 'squid', 'tentacles', 'kraken', 'ऑक्टोपस', 'タコ', '문어']),
  c('snake', 'animal', 1.05, 'expressive', '🐍', ['snake', 'serpent', 'viper', 'cobra', 'venom', 'fangs_snake', 'serpiente', 'serpent_fr', 'saanp', 'साँप', 'नाग', '蛇', '뱀', 'ثعبان']),

  // 12. Vehicles, Travel & Bridges (28)
  c('plane', 'motion', 1.05, 'architectural', '✈️', ['plane', 'airplane', 'airport', 'runway', 'pilot', 'boarding', 'takeoff', 'avion', 'avión', 'flugzeug', 'jahaz', 'हवाईजहाज', 'विमान', '飛行機', '비행기', 'طائرة']),
  c('paper_plane', 'motion', 1.05, 'architectural', '🛩️', ['paperplane', 'glider', 'foldplane', 'कागज़काजहाज़', '紙飛行機', '종이비행기']),
  c('jet', 'motion', 1.1, 'architectural', '🛫', ['jet', 'supersonic', 'jetlag', 'red_eye', 'departure', 'contrail', 'जेट', 'उड़ान', 'ジェット機', '제트기']),
  c('helicopter', 'motion', 1.05, 'architectural', '🚁', ['helicopter', 'chopper', 'rotor', 'हेलीकॉप्टर', 'ヘリコプター', '헬리콥터']),
  c('rocket', 'motion', 1.15, 'expressive', '🚀', ['rocket', 'launch', 'blastoff', 'spaceship', 'starship', 'astronaut', 'cohete', 'fusée', 'rakete', 'रॉकेट', 'ロケット', '로켓', 'صاروخ']),
  c('parachute', 'motion', 1.05, 'expressive', '🪂', ['parachute', 'skydive', 'freefall', 'paraglider', 'पैराशूट', 'パラシュート', '낙하산']),
  c('hot_air_balloon', 'motion', 1.1, 'expressive', '🎈', ['airballoon', 'drift_sky', 'hotair', 'बैलून', '気球', '열기구']),
  c('car', 'motion', 1.05, 'expressive', '🚗', ['car', 'cars', 'drive', 'driving', 'drove', 'sedan', 'cadillac', 'coupe', 'dashboard', 'coche', 'auto', 'voiture', 'gaadi', 'गाड़ी', 'कार', '車', 'ドライブ', '자동차', '운전', 'سيارة']),
  c('racing_car', 'motion', 1.15, 'expressive', '🏎️', ['racecar', 'racing', 'speeding', 'turbo', 'nitro', 'grandprix', 'fastlane', 'रेसिंग', 'रफ़्तार', 'レーシングカー']),
  c('taxi', 'motion', 1.05, 'expressive', '🚕', ['taxi', 'cab', 'yellowcab', 'rideshare', 'uber', 'टैक्सी', 'タクシー', '택시']),
  c('police_car', 'motion', 1.05, 'expressive', '🚓', ['police', 'cop', 'copcar', 'patrol', 'chase_police', 'पुलिस', 'パトカー', '경찰차']),
  c('bus', 'motion', 1.0, 'expressive', '🚌', ['bus', 'greyhound', 'coach_bus', 'shuttle', 'schoolbus', 'बस', 'バス', '버스']),
  c('motorcycle', 'motion', 1.1, 'expressive', '🏍️', ['motorcycle', 'motorbike', 'chopper_bike', 'harley', 'moped', 'बाइक_मोटर', 'मोटरसाइकिल', 'バイク', '오토바이']),
  c('bicycle', 'motion', 1.0, 'architectural', '🚲', ['bicycle', 'bike', 'cycling', 'pedal', 'handlebars', 'bicicleta', 'vélo', 'fahrrad', 'साइकिल', '自転車', '자전거', 'دراجة']),
  c('skateboard', 'motion', 1.05, 'expressive', '🛹', ['skateboard', 'skate', 'skater', 'kickflip', 'halfpipe', 'स्केटबोर्ड', 'スケボー', '스케이트보드']),
  c('train', 'motion', 1.05, 'architectural', '🚆', ['train', 'trains', 'rail', 'railway', 'locomotive', 'boxcar', 'freight', 'tren', 'zug', 'ट्रेन', 'रेल', 'रेलगाड़ी', '電車', '列車', '기차', 'قطار']),
  c('subway', 'motion', 1.05, 'architectural', '🚇', ['subway', 'metro', 'underground_train', 'tube', 'commute', 'मेट्रो', 'भूमिगत', '地下鉄', '지하철']),
  c('tram', 'motion', 1.0, 'expressive', '🚋', ['tram', 'streetcar', 'trolley', 'cablecar', 'ट्राम', '路面電車', '전차']),
  c('ship', 'motion', 1.05, 'architectural', '🚢', ['ship', 'ships', 'vessel', 'cruise', 'titanic', 'ferry', 'voyage', 'barco', 'navire', 'schiff', 'जहाज़', 'जलयान', '船', '배', '항해', 'سفينة']),
  c('sailboat', 'motion', 1.1, 'expressive', '⛵', ['boat', 'boats', 'sail', 'sailing', 'yacht', 'sailboat', 'canoe', 'rowboat', 'naav', 'नाव', 'कश्ती', '帆船', 'ヨット', '돛단배']),
  c('anchor', 'motion', 1.0, 'architectural', '⚓', ['anchor', 'anchored', 'steady', 'grounded', 'harbor_anchor', 'port', 'ancla', 'ancre', 'anker', 'लंगर', '碇', '닻', 'مرساة']),
  c('tire', 'motion', 1.0, 'architectural', '🛞', ['wheel', 'wheels', 'tire', 'tires', 'steering', 'headlight', 'headlights', 'टायर', 'पहिया', 'タイヤ', '바퀴']),
  c('traffic_light', 'motion', 1.1, 'expressive', '🚦', ['trafficlight', 'redlight', 'greenlight', 'stoplight', 'intersection', 'ट्रैफिकलाइट', '信号', '신호등']),
  c('compass', 'motion', 1.1, 'architectural', '🧭', ['compass', 'north', 'south', 'east', 'west', 'direction', 'navigate', 'wander', 'brujula', 'boussole', 'kompass', 'disha', 'दिशा', 'कुतुबनुमा', '羅針盤', 'コンパス', '나침반', 'بوصلة']),
  c('map_pin', 'motion', 1.05, 'expressive', '📍', ['map', 'maps', 'place', 'destination', 'pinpoint', 'location', 'border', 'miles', 'mapa', 'carte', 'naksha', 'मंज़िल', 'नक्शा', '地図', '場所', '지도', 'خريطة']),
  c('road', 'motion', 1.0, 'architectural', '🛣️', ['road', 'roads', 'street', 'streets', 'avenue', 'lane', 'path', 'pathway', 'trail', 'highway', 'freeway', 'boulevard', 'camino', 'calle', 'rue', 'straße', 'raasta', 'raaste', 'rasta', 'sadak', 'safar', 'रास्ता', 'रास्ते', 'सड़क', 'सफ़र', '道', '通り', '길', '거리', 'طريق', 'شارع']),
  c('bridge', 'motion', 1.0, 'architectural', '🌉', ['bridge', 'bridges', 'overpass', 'crossing', 'viaduct', 'puente', 'pont', 'brücke', 'pul', 'पुल', '橋', '다리', 'جسر']),
  c('dance', 'motion', 1.15, 'expressive', '💃', ['dance', 'dances', 'dancing', 'danced', 'dancer', 'waltz', 'sway', 'groove', 'tango', 'salsa', 'ballet', 'bailar', 'baile', 'danser', 'tanzen', 'naach', 'naachna', 'नाच', 'नृत्य', '踊る', 'ダンス', '춤', 'رقص']),

  // 13. Urban, Architecture & Places (24)
  c('city', 'urban', 1.05, 'architectural', '🏙️', ['city', 'cities', 'town', 'downtown', 'metropolis', 'urban', 'buildings', 'building', 'tower', 'towers', 'ciudad', 'ville', 'stadt', 'shahar', 'shehar', 'शहर', 'नगर', '街', '都市', '도시', 'مدينة']),
  c('skyline', 'urban', 1.05, 'architectural', '🌆', ['skyline', 'skyscraper', 'penthouse', 'avenues', 'rascacielos', 'मंजिलें', '摩天楼', '마천루', 'أفق']),
  c('house', 'urban', 1.0, 'architectural', '🏠', ['home', 'house', 'cabin', 'cottage', 'apartment', 'room', 'ceiling', 'roof', 'wall', 'walls', 'floor', 'casa', 'maison', 'haus', 'ghar', 'makaan', 'कमरा', 'घर', 'मकान', 'दीवार', '家', '部屋', '집', '방', 'بيت', 'منزل', 'دار']),
  c('castle', 'urban', 1.1, 'architectural', '🏰', ['castle', 'palace', 'fortress', 'kingdom_hall', 'turret', 'drawbridge', 'castillo', 'château', 'schloss', 'qila', 'क़िला', 'महल', '城', '성', 'قلعة']),
  c('window', 'urban', 1.05, 'architectural', '🪟', ['window', 'windows', 'windowpane', 'glass', 'shutter', 'sill', 'ventana', 'ventanas', 'fenêtre', 'fenster', 'khidki', 'खिड़की', 'शीशा', '窓', 'ガラス', '창문', '유리', 'نافذة', 'شباك']),
  c('door', 'urban', 1.05, 'architectural', '🚪', ['door', 'doors', 'doorway', 'gate', 'gates', 'threshold', 'knock', 'knocking', 'open', 'puerta', 'porte', 'tür', 'darwaza', 'दरवाज़ा', 'द्वार', '扉', 'ドア', '문', 'باب']),
  c('stairs', 'urban', 0.95, 'architectural', '🪜', ['stairs', 'staircase', 'stairway', 'escalator', 'ladder', 'stepup', 'escalera', 'escalier', 'treppe', 'seedhi', 'सीढ़ी', '階段', '계단', 'درج', 'سلم']),
  c('elevator', 'urban', 1.0, 'architectural', '🛗', ['elevator', 'lift_room', 'lobby', 'penthouse_floor', 'लिफ़्ट', 'エレベーター', '엘리베이터']),
  c('balcony', 'urban', 0.95, 'architectural', '🪟', ['balcony', 'terrace', 'porch', 'veranda', 'patio', 'balcon', 'balkon', 'छत', 'बालकनी', 'ベランダ', '발코니', 'شرفة']),
  c('rooftop', 'urban', 1.0, 'architectural', '🏙️', ['rooftop', 'rooftops', 'spire', 'towering', 'azotea', 'toit', 'dach', 'छज्जा', '屋上', '옥상', 'سطح']),
  c('motel', 'urban', 1.05, 'expressive', '🏨', ['hotel', 'motel', 'inn', 'suite', 'roomkey', 'vacancy', 'होटल', 'मोटेल', 'ホテル', '호텔']),
  c('diner', 'urban', 1.05, 'expressive', '🍽️', ['diner', 'bistro', 'restaurant', 'booth', 'jukebox', 'ढाबा', 'रेस्तरां', 'ダイナー']),
  c('bar', 'urban', 1.0, 'expressive', '🍸', ['bar', 'club', 'lounge', 'pub', 'party', 'drinks', 'tavern', 'copas', 'बार', 'क्लब', 'バー', '술집', 'حانة']),
  c('train_station', 'urban', 0.95, 'architectural', '🚉', ['station', 'platform', 'terminal', 'depot', 'waitingroom', 'estacion', 'gare', 'bahnhof', 'स्टेशन', '駅', '역', 'محطة']),
  c('ferris_wheel', 'urban', 1.15, 'expressive', '🎡', ['carnival', 'ferriswheel', 'fairground', 'arcade_park', 'amusement', 'मेला', 'झूला', '観覧車', '대관람차']),
  c('rollercoaster', 'urban', 1.15, 'expressive', '🎢', ['rollercoaster', 'thrillride', 'loop_ride', 'रोलरकोस्टर', 'ジェットコースター', '롤러코스터']),
  c('carousel', 'urban', 1.1, 'expressive', '🎠', ['carousel', 'merrygoround', 'कैरोसेल', 'メリーゴーランド', '회전목마']),
  c('tent', 'urban', 1.05, 'expressive', '⛺', ['tent', 'campsite', 'camping', 'canopy_tent', 'तंबू', 'डेरा', 'テント', '텐트']),
  c('fountain', 'urban', 1.05, 'expressive', '⛲', ['fountain', 'wishingwell', 'plaza', 'फव्वारा', '噴水', '분수']),
  c('statue', 'urban', 1.0, 'architectural', '🗽', ['statue', 'monument', 'memorial', 'marble_bust', 'मूर्ति', 'प्रतिमा', '銅像', '동상']),
  c('factory', 'urban', 1.0, 'architectural', '🏭', ['factory', 'mill', 'smokestack', 'warehouse', 'industrial', 'कारख़ाना', 'फ़ैक्टरी', '工場', '공장']),
  c('windmill', 'urban', 1.05, 'architectural', '🌾', ['windmill', 'turbine_wind', 'holland', 'पवनचक्की', '風車', '풍차']),
  c('hospital', 'urban', 1.0, 'expressive', '🏥', ['hospital', 'clinic', 'er', 'icu', 'ambulance_bay', 'ward', 'अस्पताल', 'दवाखाना', '病院', '병원']),
  c('museum', 'urban', 1.0, 'architectural', '🏛️', ['museum', 'gallery', 'columns', 'pillar', 'temple_art', 'संग्रहालय', '美術館', '박물관']),

  // 14. Food & Drink (36)
  c('coffee', 'food', 1.05, 'expressive', '☕', ['coffee', 'espresso', 'latte', 'cappuccino', 'caffeine', 'cafe', 'café', 'kaffee', 'कॉफ़ी', 'कैफ़े', 'コーヒー', 'カフェ', '커피', '카페', 'قهوة']),
  c('tea_cup', 'food', 1.05, 'expressive', '🍵', ['tea', 'matcha', 'chai', 'teacup', 'kettle', 'चाय', 'お茶', '紅茶', '차', 'شاي']),
  c('boba', 'food', 1.05, 'expressive', '🧋', ['boba', 'bubbletea', 'icedcoffee', 'milkshake', 'आइस्डटी', 'タピオカ', '버블티']),
  c('wine', 'food', 1.05, 'expressive', '🍷', ['wine', 'redwine', 'merlot', 'cabernet', 'vino', 'vin', 'wein', 'sharaab', 'शराब', 'वाइन', 'ワイン', '와인', 'نبيذ']),
  c('champagne', 'food', 1.15, 'expressive', '🥂', ['champagne', 'cheers', 'toast', 'bubbly', 'prosecco', 'शैम्पेन', 'जश्न', 'シャンパン', '샴페인']),
  c('cocktail', 'food', 1.1, 'expressive', '🍸', ['cocktail', 'martini', 'margarita', 'tequila', 'mojito', 'gin', 'कॉकटेल', 'カクテル', '칵테일']),
  c('whiskey', 'food', 1.05, 'expressive', '🥃', ['whiskey', 'bourbon', 'scotch', 'liquor', 'rum', 'vodka', 'drunk', 'hangover', 'व्हिस्की', 'जाम', 'नशा', 'ウイスキー', '위스키']),
  c('beer', 'food', 1.05, 'expressive', '🍺', ['beer', 'ale', 'lager', 'pint', 'tavern_mug', 'cerveza', 'bière', 'bier', 'बीयर', 'ビール', '맥주']),
  c('bottle', 'food', 1.0, 'architectural', '🍾', ['bottle', 'cork', 'flask', 'glassbottle', 'messagebottle', 'बोतल', 'शीशी', '瓶', '병']),
  c('milk', 'food', 0.95, 'architectural', '🥛', ['milk', 'cream', 'glass_water', 'waterglass', 'दूध', 'गिलास', '牛乳', '우유']),
  c('apple', 'food', 1.05, 'expressive', '🍎', ['apple', 'orchard', 'forbiddenfruit', 'cider', 'manzana', 'pomme', 'apfel', 'seb', 'सेब', 'りんご', '사과', 'تفاحة']),
  c('cherry', 'food', 1.1, 'expressive', '🍒', ['cherry', 'cherries', 'cherrypie', 'cereza', 'cerise', 'kirsche', 'चेरी', 'さくらんぼ', '체리']),
  c('strawberry', 'food', 1.1, 'expressive', '🍓', ['strawberry', 'berry', 'berries', 'sweetberry', 'fresa', 'fraise', 'erdbeere', 'स्ट्रॉबेरी', 'いちご', '딸기']),
  c('lemon', 'food', 1.05, 'expressive', '🍋', ['lemon', 'lime', 'citrus', 'sour_lemon', 'lemonade', 'limon', 'citron', 'नींबू', 'खट्टा', 'レモン', '레몬']),
  c('peach', 'food', 1.05, 'expressive', '🍑', ['peach', 'peaches', 'nectarine', 'apricot', 'durazno', 'pêche', 'आड़ू', '桃', '복숭아']),
  c('grape', 'food', 1.05, 'expressive', '🍇', ['grape', 'grapes', 'vineyard', 'raisin', 'uva', 'raisin_fr', 'अंगूर', 'ぶどう', '포도']),
  c('watermelon', 'food', 1.1, 'expressive', '🍉', ['watermelon', 'melon', 'summerfruit', 'sandia', 'pastèque', 'तरबूज', 'スイカ', '수박']),
  c('pineapple', 'food', 1.05, 'expressive', '🍍', ['pineapple', 'tropical', 'piña', 'ananas', 'अनानास', 'パイナップル', '파인애플']),
  c('banana', 'food', 1.0, 'expressive', '🍌', ['banana', 'plantain', 'platano', 'banane', 'kela', 'केला', 'バナナ', '바나나']),
  c('orange_fruit', 'food', 1.05, 'expressive', '🍊', ['orange', 'tangerine', 'mandarin', 'naranja', 'संतरा', 'नारंगी', 'みかん', '오렌지']),
  c('avocado', 'food', 1.0, 'expressive', '🥑', ['avocado', 'guacamole', 'एवोकाडो', 'アボカド', '아보카도']),
  c('pepper_chili', 'food', 1.05, 'expressive', '🌶️', ['chili', 'spicy', 'pepper', 'jalapeno', 'fiery_taste', 'mirch', 'मिर्च', 'तीखा', '唐辛子', '고추']),
  c('cake', 'food', 1.1, 'expressive', '🎂', ['cake', 'birthday', 'frosting', 'candles_cake', 'pastel', 'gâteau', 'kuchen', 'केक', 'जन्मदिन', 'ケーキ', '케이크']),
  c('cupcake', 'food', 1.05, 'expressive', '🧁', ['cupcake', 'muffin', 'icing', 'sprinkles', 'कपकेक', 'カップケーキ', '컵케이크']),
  c('donut', 'food', 1.05, 'expressive', '🍩', ['donut', 'doughnut', 'glaze', 'डोनट', 'ドーナツ', '도넛']),
  c('cookie', 'food', 1.0, 'expressive', '🍪', ['cookie', 'biscuit', 'chocolatechip', 'galleta', 'बिस्कुट', 'कुकी', 'クッキー', '쿠키']),
  c('chocolate', 'food', 1.05, 'expressive', '🍫', ['chocolate', 'cocoa', 'fudge', 'truffle', 'chocolat', 'schokolade', 'चॉकलेट', 'チョコレート', '초콜릿']),
  c('candy', 'food', 1.05, 'expressive', '🍬', ['candy', 'sugar', 'sweetness', 'caramel', 'sugarcoat', 'dulce', 'bonbon', 'मीठा', 'टॉफ़ी', '飴', '사탕']),
  c('lollipop', 'food', 1.05, 'expressive', '🍭', ['lollipop', 'sucker', 'swirlcandy', 'लॉलीपॉप', 'ペロペロキャンディ', '막대사탕']),
  c('ice_cream', 'food', 1.1, 'expressive', '🍦', ['icecream', 'gelato', 'sundae', 'popsicle', 'cone', 'helado', 'glace_food', 'आइसक्रीम', 'アイスクリーム', '아이스크림']),
  c('honey', 'food', 1.05, 'expressive', '🍯', ['honeycomb', 'honeypot', 'syrup', 'golden_sweet', 'nectar_jar', 'miel', 'honig', 'shahad', 'शहद', 'मधु', '蜂蜜', '꿀', 'عسل']),
  c('bread', 'food', 1.0, 'expressive', '🍞', ['bread', 'loaf', 'bakery', 'toast', 'dough', 'pan', 'pain', 'brot', 'roti', 'रोटी', 'ब्रेड', 'パン', '빵', 'خبز']),
  c('croissant', 'food', 1.05, 'expressive', '🥐', ['croissant', 'pastry', 'brioche', 'cafeparis', 'क्रोसैंट', 'クロワッサン', '크루아상']),
  c('pizza', 'food', 1.05, 'expressive', '🍕', ['pizza', 'slice', 'pepperoni', 'पिज़्ज़ा', 'ピザ', '피자']),
  c('burger', 'food', 1.05, 'expressive', '🍔', ['burger', 'cheeseburger', 'patty', 'dinerfood', 'बर्गर', 'ハンバーガー', '버거']),
  c('ramen', 'food', 1.05, 'expressive', '🍜', ['ramen', 'noodles', 'soup', 'broth', 'udon', 'pho', 'नूडल्स', 'सूप', 'ラーメン', '라면']),

  // 15. Fashion, Accessories & Style (24)
  c('crown', 'fashion', 1.15, 'expressive', '👑', ['crown', 'king', 'queen', 'royal', 'kingdom', 'throne', 'emperor', 'princess', 'prince', 'corona', 'rey', 'reina', 'couronne', 'krone', 'taaj', 'raja', 'rani', 'ताज', 'राजा', 'रानी', '王冠', '왕관', 'تاج', 'ملك']),
  c('ring', 'fashion', 1.1, 'expressive', '💍', ['ring', 'rings', 'wedding', 'vow', 'marry', 'engagement', 'anillo', 'bague', 'angoothi', 'अंगूठी', 'शादी', 'सगाई', '指輪', '반지', 'خاتم']),
  c('diamond', 'fashion', 1.15, 'expressive', '💎', ['diamond', 'diamonds', 'gem', 'gems', 'jewel', 'jewelry', 'emerald', 'ruby', 'sapphire', 'diamante', 'diamant', 'heera', 'हीरा', 'रत्न', '宝石', 'ダイヤ', '다이아', 'ألماس']),
  c('pearl', 'fashion', 1.05, 'expressive', '🫧', ['pearl', 'pearls', 'oyster', 'motherofpearl', 'perla', 'perle', 'moti', 'मोती', '真珠', '진주']),
  c('glasses', 'fashion', 1.05, 'architectural', '👓', ['glasses', 'eyeglasses', 'spectacles', 'frames', 'lens_glasses', 'gafas', 'lunettes', 'brille', 'chashma', 'चश्मा', '眼鏡', '안경', 'نظارة']),
  c('sunglasses', 'fashion', 1.1, 'expressive', '🕶️', ['sunglasses', 'shades', 'aviators', 'cool_shades', 'raybans', 'धूपकाचश्मा', 'サングラス', '선글라스']),
  c('lipstick', 'fashion', 1.1, 'expressive', '💄', ['lipstick', 'makeup', 'rouge', 'glamour', 'mascara_makeup', 'labial', 'लिपस्टिक', 'लाली', '口紅', '립스틱']),
  c('dress', 'fashion', 1.05, 'expressive', '👗', ['dress', 'gown', 'silk', 'velvet_dress', 'prom', 'vestido', 'robe', 'kleid', 'पोशाक', 'गाउन', 'ड्रेस', 'ドレス', '드레스']),
  c('heels', 'fashion', 1.05, 'expressive', '👠', ['heels', 'stiletto', 'highheels', 'pumps', 'tacones', 'talons', 'सैंडल', 'हील्स', 'ハイヒール', '하이힐']),
  c('sneakers', 'fashion', 1.05, 'expressive', '👟', ['sneakers', 'shoes', 'kicks', 'trainers', 'running_shoes', 'zapatos', 'baskets', 'जूते', 'स्नीकर्स', 'スニーカー', '운동화']),
  c('boots', 'fashion', 1.05, 'expressive', '👢', ['boots', 'combatboots', 'leatherboots', 'botas', 'bottes', 'stiefel', 'बूट', 'ブーツ', '부츠']),
  c('coat', 'fashion', 1.0, 'architectural', '🧥', ['coat', 'jacket', 'leatherjacket', 'trench', 'hoodie', 'sweater', 'abrigo', 'manteau', 'mantel', 'जैकेट', 'कोट', 'コート', '코트']),
  c('shirt', 'fashion', 1.0, 'expressive', '👕', ['shirt', 'tshirt', 'collar', 'sleeve', 'tees', 'camisa', 'chemise', 'hemd', 'कमीज़', 'शर्ट', 'シャツ', '셔츠']),
  c('jeans', 'fashion', 1.0, 'expressive', '👖', ['jeans', 'denim', 'trousers', 'pants', 'pocket', 'vaqueros', 'जींस', 'डेनिम', 'ジーンズ', '청바지']),
  c('scarf', 'fashion', 1.05, 'expressive', '🧣', ['scarf', 'shawl', 'muffler', 'winter_wrap', 'bufanda', 'écharpe', 'schal', 'दुपट्टा', 'मफ़लर', 'マフラー', '목도리']),
  c('gloves', 'fashion', 1.0, 'expressive', '🧤', ['gloves', 'mittens', 'gauntlet', 'guantes', 'gants', 'handschuhe', 'दस्ताने', '手袋', '장갑']),
  c('hat', 'fashion', 1.0, 'expressive', '🎩', ['hat', 'fedora', 'tophat', 'cowboyhat', 'cap', 'sombrero', 'chapeau', 'hut', 'topi', 'टोपी', 'हैट', '帽子', '모자']),
  c('ribbon', 'fashion', 1.05, 'expressive', '🎀', ['ribbon', 'bow_ribbon', 'lace', 'silkribbon', 'lazo', 'ruban', 'schleife', 'रिबन', 'फ़ीता', 'リボン', '리본']),
  c('handbag', 'fashion', 1.0, 'expressive', '👜', ['purse', 'handbag', 'clutch', 'tote', 'briefcase', 'bolso', 'sac_main', 'पर्स', 'हैंडबैग', 'ハンドバッグ', '핸드백']),
  c('suitcase', 'fashion', 1.05, 'architectural', '🧳', ['suitcase', 'luggage', 'baggage', 'packbags', 'maleta', 'valise', 'koffer', 'सूटकेस', 'सामान', 'スーツケース', '여행가방']),
  c('necklace', 'fashion', 1.05, 'expressive', '📿', ['necklace', 'locket', 'pendant', 'choker', 'collar_gem', 'हार', 'लॉकेट', 'ネックレス', '목걸이']),
  c('perfume', 'fashion', 1.05, 'expressive', '🧴', ['perfume', 'scent', 'fragrance', 'cologne', 'aroma', 'perfume_spray', 'इत्र', 'ख़ुशबू', 'महक', '香水', '향수', 'عطر']),
  c('watch_wrist', 'fashion', 1.0, 'architectural', '⌚', ['wristwatch', 'rolex', 'chrono', 'strap_watch', 'कलाईघड़ी', '腕時計', '손목시계']),
  c('mask', 'fashion', 1.05, 'architectural', '🎭', ['mask', 'masked', 'disguise', 'facade', 'masquerade', 'pretend', 'mascara', 'masque', 'maske', 'naqaab', 'मुखौटा', 'नक़ाब', '仮面', '가면', 'قناع']),

  // 16. Technology, Film & Media (24)
  c('camera', 'tech', 1.05, 'architectural', '📷', ['camera', 'lens', 'focus', 'shutter', 'aperture', 'camara', 'cámara', 'appareil', 'kamera', 'कैमरा', 'カメラ', '카메라', 'كاميرا']),
  c('photo', 'tech', 1.0, 'expressive', '🖼️', ['photo', 'photos', 'picture', 'pictures', 'snapshot', 'polaroid', 'portrait', 'album_photo', 'foto', 'bild', 'tasveer', 'तस्वीर', 'फ़ोटो', '写真', '사진', 'صورة']),
  c('film', 'tech', 1.05, 'architectural', '🎞️', ['film', 'movie', 'cinema', 'screen', 'scene', 'scenes', 'credits', 'reel', 'cinema_reel', 'pelicula', 'cinéma', 'फ़िल्म', 'परदा', '映画', '영화', 'فيلم']),
  c('clapperboard', 'tech', 1.05, 'architectural', '🎬', ['clapperboard', 'director', 'action_cut', 'scene_take', 'hollywood', 'शूटिंग', 'क्लैपर']),
  c('video_cam', 'tech', 1.05, 'architectural', '📹', ['camcorder', 'vhs', 'footage', 'record_video', 'वीडियो', 'ビデオカメラ']),
  c('tv', 'tech', 1.05, 'architectural', '📺', ['tv', 'television', 'channel_tv', 'broadcast_tv', 'static_tv', 'sitcom', 'टीवी', 'टेलीविज़न', 'テレビ', '텔레비전']),
  c('laptop', 'tech', 1.0, 'architectural', '💻', ['laptop', 'computer', 'macbook', 'desktop', 'coding', 'online', 'लैपटॉप', 'कंप्यूटर', 'ノートPC', '노트북']),
  c('phone', 'tech', 1.05, 'architectural', '☎️', ['phone', 'call', 'calling', 'ringtone', 'dial', 'telephone', 'payphone', 'celular', 'téléphone', 'telefon', 'फ़ोन', 'कॉल', '電話', '전화', 'هاتف']),
  c('smartphone', 'tech', 1.05, 'architectural', '📱', ['smartphone', 'iphone', 'mobile', 'screen_phone', 'notification', 'scroll_phone', 'सेल्फ़ी', 'मोबाइल', 'スマホ', '스마트폰']),
  c('keyboard_pc', 'tech', 1.0, 'architectural', '⌨️', ['typing', 'typewriter', 'keystrokes', 'terminal', 'टाइप', 'कीबोर्ड', 'キーボード', '키보드']),
  c('chip', 'tech', 1.0, 'architectural', '💾', ['microchip', 'silicon', 'cpu', 'processor', 'binary', 'algorithm', 'चिप', 'डाटा', 'チップ', '칩']),
  c('robot', 'tech', 1.05, 'expressive', '🤖', ['robot', 'android', 'cyborg', 'ai', 'machine', 'automaton', 'रोबोट', 'मशीन', 'ロボット', '로봇']),
  c('satellite', 'tech', 1.05, 'architectural', '🛰️', ['satellite', 'sputnik', 'telemetry', 'space_probe', 'उपग्रह', 'सैटेलाइट', '衛星', '위성']),
  c('wifi', 'tech', 1.0, 'architectural', '📶', ['wifi', 'network', 'internet', 'connection', 'wireless', 'वाईफ़ाई', 'इंटरनेट', 'ワイファイ']),
  c('gamepad', 'tech', 1.05, 'expressive', '🎮', ['videogame', 'controller', 'gamepad', 'console', 'joystick', 'gamer', 'गेम', 'खेल', 'コントローラー', '게임']),
  c('vr_headset', 'tech', 1.05, 'architectural', '🥽', ['virtual', 'vr', 'simulation', 'hologram', 'illusion', 'आभासी', 'सपनालोक']),
  c('telescope', 'tech', 1.1, 'architectural', '🔭', ['telescope', 'observatory', 'stargaze', 'astronomer', 'दूरबीन', 'तारेदेखना', '望遠鏡', '망원경']),
  c('magnifying_glass', 'tech', 1.0, 'architectural', '🔍', ['search', 'searching', 'clue', 'detect', 'inspect', 'zoom', 'खोज', 'जाँच', '虫眼鏡', '돋보기']),
  c('radar', 'tech', 1.0, 'architectural', '📡', ['radar_sweep', 'sonar', 'blip', 'tracking', 'रडार', 'सोना़र', 'レーダー', '레이더']),
  c('megaphone_horn', 'tech', 1.0, 'architectural', '📯', ['bugle_call', 'echo_horn', 'brass_horn', 'तुरही_शंख']),
  c('floppy', 'tech', 0.95, 'architectural', '💾', ['savefile', 'diskette', 'backup', 'retro_tech', 'डिस्क']),
  c('printer_fax', 'tech', 0.95, 'architectural', '🖨️', ['print', 'headline', 'printout', 'प्रिंट']),
  c('server_cloud', 'tech', 0.95, 'architectural', '☁️', ['upload', 'download', 'stream', 'cyber', 'डिजिटल']),
  c('drone', 'tech', 1.0, 'architectural', '🛸', ['drone', 'quadcopter', 'hovering', 'ड्रोन', 'ドローン', '드론']),

  // 17. Time, Seasons & Calendar (18)
  c('clock', 'time', 1.05, 'architectural', '🕰️', ['clock', 'clocks', 'watch', 'time', 'times', 'hour', 'hours', 'minute', 'minutes', 'second', 'seconds', 'tick', 'ticking', 'late', 'reloj', 'tiempo', 'hora', 'horloge', 'temps', 'heure', 'uhr', 'zeit', 'waqt', 'samay', 'ghadi', 'वक्त', 'समय', 'घड़ी', 'पल', '時間', '時計', '時', '시간', '시계', 'ساعة', 'وقت']),
  c('alarm_clock', 'time', 1.05, 'expressive', '⏰', ['alarm', 'wakeup', 'ringing_clock', 'snooze', 'earlymorning', 'अलार्म', 'अलसुबह', '目覚まし時計', '알람']),
  c('stopwatch', 'time', 1.0, 'architectural', '⏱️', ['stopwatch', 'countdown', 'timer', 'splitsecond', 'deadlines', 'टाइमर', 'उलटीगिनती', 'ストップウォッチ']),
  c('hourglass', 'time', 1.1, 'architectural', '⏳', ['hourglass', 'slow', 'slowly', 'wait', 'waiting', 'waited', 'linger', 'pause', 'sandsoftime', 'eterno', 'sablier', 'sanduhr', 'intezaar', 'इंतज़ार', 'हमेेशा', '砂時計', '待つ', '모래시계', '기다리다', 'انتظار']),
  c('calendar', 'time', 0.95, 'architectural', '📅', ['day', 'days', 'week', 'month', 'year', 'years', 'yesterday', 'today', 'tomorrow', 'december', 'july', 'sunday', 'monday', 'friday', 'dia', 'día', 'jour', 'tag', 'kal', 'din', 'saal', 'दिन', 'साल', 'कल', 'आज', '昨日', '今日', '明日', '어제', '오늘', '내일', 'يوم', 'غدا']),
  c('spring_season', 'time', 1.0, 'expressive', '🌷', ['springtime', 'may', 'april', 'primavera', 'printemps', 'frühling', 'basant', 'बसंत', 'वसंत', '春', '봄', 'ربيع']),
  c('summer', 'time', 1.05, 'expressive', '☀️', ['summer', 'summertime', 'june', 'august', 'sunburn', 'verano', 'été', 'sommer', 'garmi', 'गर्मी', '夏', '여름', 'صيف']),
  c('autumn', 'time', 1.05, 'expressive', '🍂', ['autumn', 'october', 'november', 'september', 'septembre', 'herbst', 'पत्तझड़', '秋', '가을', 'خريف']),
  c('winter', 'time', 1.05, 'architectural', '❄️', ['winter', 'december', 'january', 'february', 'invierno', 'hiver', 'सर्दियाँ', '冬', '겨울', 'شتاء']),
  c('eternity', 'time', 1.05, 'architectural', '♾️', ['eternity', 'eternal', 'timeless', 'immortal', 'forevermore', 'endless', 'infinite', 'infinito', 'infini', 'unendlich', 'anant', 'अनंत', 'हमेशा', '永遠', '영원', 'أبد', 'خلود']),
  c('history', 'time', 0.9, 'architectural', '🏛️', ['past', 'history', 'ancient', 'once', 'before', 'pasado', 'passé', 'vergangenheit', 'अतीत', 'इतिहास', '過去', '과거', 'ماضي']),
  c('future', 'time', 0.95, 'architectural', '🛸', ['future', 'destiny', 'fate', 'ahead', 'futuro', 'futur', 'avenir', 'zukunft', 'भविष्य', 'तकदीर', '未来', '미래', 'مستقبل']),
  c('moment', 'time', 0.9, 'architectural', '🫧', ['moment', 'moments', 'instant', 'fleeting', 'blink_time', 'momento', 'augenblick', 'lamha', 'lamhe', 'लम्हा', 'लम्हे', '瞬間', '순간', 'لحظة']),
  c('midnight', 'time', 1.05, 'architectural', '🕛', ['midnight', 'twelve', 'deadnight', 'afterhours', 'medianoche', 'minuit', 'mitternacht', 'आधीरात', '真夜中', '자정', 'منتصف']),
  c('candle_vigil', 'time', 1.0, 'expressive', '🕯️', ['vigil', 'memorial_night', 'sleepless_candle', 'जागरण', '촛불집회']),
  c('season_cycle', 'time', 1.0, 'architectural', '🔄', ['seasons', 'decade', 'century', 'era', 'epoch', 'सदी', 'युग', '時代']),
  c('age_ring', 'time', 0.95, 'architectural', '🪵', ['older', 'aging', 'young', 'youth', 'childhood', 'बचपन', 'जवानी', '青春']),
  c('sunset_horizon', 'time', 1.0, 'expressive', '🌄', ['horizon', 'duskline', 'twilight_edge', 'क्षितिज', '地平線', '수평선']),

  // 18. Everyday Objects, Tools, Games, Magic & Symbols (120+)
  c('letter', 'object', 1.0, 'architectural', '✉️', ['letter', 'letters', 'mail', 'post', 'message', 'messages', 'text', 'carta', 'lettre', 'brief', 'khat', 'chithi', 'ख़त', 'चिट्ठी', 'संदेश', '手紙', '편지', 'رسالة']),
  c('envelope', 'object', 1.0, 'architectural', '📩', ['envelope', 'stamp', 'seal', 'postcard', 'sobre', 'enveloppe', 'umschlag', 'लिफ़ाफ़ा', '封筒', '봉투', 'ظرف']),
  c('newspaper', 'object', 1.0, 'architectural', '📰', ['newspaper', 'headlines', 'tabloid', 'press', 'news', 'अख़बार', 'समाचार', '新聞', '신문']),
  c('key', 'object', 1.05, 'architectural', '🔑', ['key', 'keys', 'keychain', 'llave', 'clé', 'clef', 'schlüssel', 'chabi', 'chaabi', 'चाबी', 'कुंजी', '鍵', '열쇠', 'مفتاح']),
  c('skeleton_key', 'object', 1.05, 'architectural', '🗝️', ['secretkey', 'passkey', 'masterkey', 'heirloom_key', 'गुप्तचाबी', '古い鍵']),
  c('lock', 'object', 1.0, 'architectural', '🔒', ['lock', 'locked', 'chains', 'chain', 'cage', 'prison', 'cerradura', 'serrure', 'schloss', 'taala', 'ताला', 'जंजीर', '錠', '자물쇠', 'قفل']),
  c('unlock', 'object', 1.05, 'architectural', '🔓', ['unlock', 'unlocked', 'free', 'freedom', 'release', 'unleash', 'libre', 'liberté', 'frei', 'azaad', 'आज़ाद', 'खुला', '解放', '자유', 'حر']),
  c('chains', 'object', 1.05, 'architectural', '⛓️', ['shackles', 'handcuffs', 'fetters', 'bondage', 'bound', 'tied', 'बेड़ियाँ', 'जकड़', '鎖', '사슬']),
  c('gold_coin', 'object', 1.15, 'expressive', '🪙', ['coin', 'coins', 'penny', 'dime', 'dollar', 'money', 'rich', 'wealth', 'luck', 'lucky', 'fortune', 'moneda', 'pièce', 'münze', 'sikka', 'सिक्का', 'किस्मत', 'コイン', '硬貨', '동전', 'عملة']),
  c('money_bill', 'object', 1.05, 'expressive', '💵', ['cash', 'bills', 'dollarbill', 'paycheck', 'paper_money', 'पैसा', 'रुपये', 'नोट', 'お札', '지폐']),
  c('credit_card', 'object', 1.0, 'architectural', '💳', ['card', 'credit', 'swipe', 'wallet', 'बटुआ', 'कार्ड', 'クレジットカード', '카드']),
  c('treasure', 'object', 1.1, 'expressive', '💰', ['treasure', 'jackpot', 'loot', 'vault', 'goldbag', 'ख़ज़ाना', '宝物', '보물']),
  c('mirror', 'object', 1.05, 'architectural', '🪞', ['mirror', 'mirrors', 'reflection', 'reflect', 'vanity', 'espejo', 'miroir', 'spiegel', 'aaina', 'aina', 'आईना', 'दर्पण', '鏡', '거울', 'مرآة']),
  c('wine_glass', 'object', 1.0, 'expressive', '🍷', ['goblet', 'stemware', 'glass_wine', 'जा़म']),
  c('potion', 'object', 1.1, 'expressive', '🧪', ['magic', 'magical', 'spell', 'potion', 'elixir', 'enchanted', 'wonderland', 'miracle', 'magia', 'magie', 'zauber', 'jaadu', 'जादू', 'चमत्कार', '魔法', '마법', 'سحر']),
  c('crystal_ball', 'object', 1.15, 'expressive', '🔮', ['crystalball', 'fortune_ball', 'psychic', 'prophecy', 'oracle', 'भविष्यवाणी', '水晶玉', '수정구']),
  c('wand', 'object', 1.1, 'expressive', '🪄', ['wand', 'magicwand', 'spellcraft', 'enchant', 'जादूकीछड़ी', '魔法の杖', '요술봉']),
  c('sword', 'object', 1.05, 'architectural', '⚔️', ['sword', 'blade', 'knife', 'dagger', 'edge', 'edges', 'cut', 'sharp', 'war', 'espada', 'épée', 'schwert', 'talwar', 'तलवार', 'धार', '剣', '칼', 'سيف']),
  c('shield', 'object', 1.0, 'architectural', '🛡️', ['shield', 'armor', 'armour', 'guard', 'protect', 'safe', 'safety', 'hero', 'escudo', 'bouclier', 'schild', 'dhaal', 'ढाल', 'रक्षा', '盾', '방패', 'درع']),
  c('bow_arrow', 'object', 1.05, 'expressive', '🏹', ['cupid', 'bowandarrow', 'quiver', 'pierce', 'धनुष', 'तीर', '弓矢', '활']),
  c('axe', 'object', 1.0, 'architectural', '🪓', ['axe', 'hatchet', 'cleave', 'timber', 'कुल्हाड़ी', '斧', '도끼']),
  c('hammer', 'object', 1.0, 'architectural', '🔨', ['hammer', 'anvil', 'forge', 'nail_tool', 'hathoda', 'हथौड़ा', 'ハンマー', '망치']),
  c('wrench', 'object', 1.0, 'architectural', '🔧', ['wrench', 'fix', 'repair', 'mechanic', 'spanner', 'पाना', 'मरम्मत', 'レンチ', '렌치']),
  c('gear', 'object', 1.0, 'architectural', '⚙️', ['gear', 'gears', 'cog', 'clockwork', 'engine_gear', 'mechanism', 'पहिया_मशीन', 'गियर', '歯車', '기어']),
  c('scale_balance', 'object', 1.05, 'architectural', '⚖️', ['justice', 'scales', 'judgement', 'verdict', 'karma_scale', 'न्याय', 'तराज़ू', '天秤', '저울']),
  c('gift', 'object', 1.05, 'expressive', '🎁', ['gift', 'present', 'surprise', 'reward', 'wrapped', 'regalo', 'cadeau', 'geschenk', 'tohfa', 'तोहफ़ा', 'उपहार', '贈り物', '선물', 'هدية']),
  c('infinity', 'object', 1.05, 'architectural', '♾️', ['loop', 'circles', 'round', 'cycle', 'revolving', 'bucle', 'boucle', 'schleife', 'चक्र', 'चक्कर', '無限', '무한', 'لانهاية']),
  c('balloon', 'object', 1.1, 'expressive', '🎈', ['balloon', 'balloons', 'helium', 'float_up', 'गुब्बारा', '風船', '풍선']),
  c('kite', 'object', 1.1, 'expressive', '🪁', ['kite', 'flykite', 'string_kite', 'patang', 'पतंग', '凧', '연']),
  c('dice', 'object', 1.05, 'expressive', '🎲', ['dice', 'roll', 'gamble', 'chance', 'casino', 'craps', 'odds', 'पासा', 'जुआ', 'サイコロ', '주사위']),
  c('playing_cards', 'object', 1.05, 'expressive', '🃏', ['ace', 'poker', 'blackjack', 'deck_cards', 'joker', 'queen_hearts', 'ताश', 'पत्ते_ताश', 'トランプ', '카드게임']),
  c('puzzle', 'object', 1.05, 'expressive', '🧩', ['puzzle', 'jigsaw', 'missingpiece', 'riddle', 'पहेली', 'パズル', '퍼즐']),
  c('confetti', 'object', 1.15, 'expressive', '🎉', ['celebrate', 'celebration', 'confetti', 'party_popper', 'festive', 'जश्न_पार्टी', 'उत्सव', 'クラッカー', '축하']),
  c('paintbrush', 'object', 1.05, 'expressive', '🖌️', ['paint', 'painted', 'painting', 'brush', 'canvas', 'portrait_paint', 'ब्रश', 'चित्र', '筆', '붓']),
  c('palette_art', 'object', 1.1, 'expressive', '🎨', ['art', 'artist', 'colors_paint', 'pastel_art', 'sketchbook', 'कला', 'रंग', 'パレット', '팔레트']),
  c('needle_thread', 'object', 1.0, 'expressive', '🪡', ['needle', 'thread', 'stitch', 'sew', 'sewing', 'seam', 'सुई', 'धागा', 'सिलाई', '針と糸', '바늘']),
  c('yarn', 'object', 1.0, 'expressive', '🧶', ['knit', 'wool', 'yarn', 'sweater_knit', 'weave', 'ऊन', 'बुनना', '毛糸', '실뭉치']),
  c('bed', 'object', 1.0, 'architectural', '🛏️', ['bed', 'pillow', 'sheets', 'mattress', 'bedroom', 'blanket', 'cama', 'lit', 'bett', 'bistar', 'बिस्तर', 'पलंग', 'ベッド', '침대', 'سرير']),
  c('couch', 'object', 1.0, 'architectural', '🛋️', ['couch', 'sofa', 'livingroom', 'cushion', 'सोफ़ा', 'गद्दी', 'ソファ', '소파']),
  c('chair', 'object', 0.95, 'architectural', '🪑', ['chair', 'stool', 'throne_seat', 'armchair', 'कुर्सी', 'बैठना', '椅子', '의자']),
  c('bathtub', 'object', 1.0, 'expressive', '🛁', ['bath', 'bathtub', 'soak', 'bubblebath', 'tub', 'नहाना', 'टब', 'お風呂', '욕조']),
  c('shower', 'object', 1.0, 'expressive', '🚿', ['shower_bath', 'rinse', 'washaway', 'नहानेकाफव्वारा', 'シャワー', '샤워']),
  c('bubbles', 'object', 1.05, 'expressive', '🫧', ['bubble', 'bubbles', 'soap', 'foam', 'froth', 'बुदबुदा', 'बुलबुले', 'シャボン玉', '비눗방울']),
  c('broom', 'object', 1.0, 'architectural', '🧹', ['broom', 'sweep', 'sweeping', 'witch_broom', 'झाड़ू', 'ほうき', '빗자루']),
  c('bucket', 'object', 0.95, 'architectural', '🪣', ['bucket', 'pail', 'well_bucket', 'बाल्टी', 'バケツ', '양동이']),
  c('bandage', 'object', 1.05, 'expressive', '🩹', ['bandage', 'bandaid', 'plaster', 'patchup', 'पट्टी', 'मरहमपट्टी', '絆創膏', '반창고']),
  c('medicine_pill', 'object', 1.05, 'expressive', '💊', ['pill', 'pills', 'medicine', 'remedy', 'cure', 'dose', 'painkiller', 'दवा', 'गोली', '薬', '약']),
  c('syringe', 'object', 1.0, 'architectural', '💉', ['needle_med', 'shot_med', 'antidote', 'सुई_दवा', 'चिकित्सा']),
  c('stethoscope', 'object', 1.0, 'architectural', '🩺', ['doctor', 'heartbeat_med', 'pulse_check', 'डॉक्टर']),
  c('bomb', 'object', 1.1, 'architectural', '💣', ['bomb', 'tickingbomb', 'timebomb', 'detonator', 'बम', '爆弾', '폭탄']),
  c('flag', 'object', 1.0, 'expressive', '🚩', ['flag', 'banner', 'pennant', 'redflag', 'surrender', 'झंडा', 'ध्वज', '旗', '깃발']),
  c('white_flag', 'object', 1.05, 'architectural', '🏳️', ['whiteflag', 'truce_flag', 'giveup', 'सफेदझंडा', '白旗', '백기']),
  c('checkered_flag', 'object', 1.05, 'architectural', '🏁', ['checkered', 'race_finish', 'rally_flag', 'रेस_झंडा']),
  c('warning_sign', 'object', 1.05, 'expressive', '⚠️', ['warning', 'danger', 'hazard', 'caution', 'alert_sign', 'चेतावनी', 'ख़तरा', '警告', '경고']),
  c('stop_sign', 'object', 1.05, 'expressive', '🛑', ['stopsign', 'halt', 'deadend', 'noentry', 'रुकना', 'स्टॉप']),
  c('ticket', 'object', 1.05, 'expressive', '🎟️', ['ticket', 'tickets', 'pass', 'admit', 'concert_ticket', 'टिकट', 'पास', 'チケット', '티켓']),
  c('passport', 'object', 1.05, 'expressive', '🛂', ['passport', 'visa', 'customs', 'visa_travel', 'पासपोर्ट', 'パスポート', '여권']),
  c('bell_hotel', 'object', 1.0, 'expressive', '🛎️', ['concierge', 'servicebell', 'ding', 'टेबलघंटी']),
  c('hourglass_end', 'object', 1.0, 'architectural', '⌛', ['timeup', 'ranout', 'finalhour', 'समाप्त']),
  c('paper_scroll', 'object', 1.0, 'architectural', '📜', ['parchment', 'testament', 'scripture', 'manuscript', 'लेख', 'पांडुलिपि']),
  c('umbrella_closed', 'object', 1.0, 'architectural', '🌂', ['folded_umbrella', 'parasol_closed', 'छतरी']),
  c('cigarette_smoke', 'object', 1.0, 'architectural', '🚬', ['cigarette', 'ashtray', 'nicotine', 'सिगरेट', 'तम्बाकू']),
  c('coffin', 'object', 1.0, 'architectural', '⚰️', ['coffin', 'casket', 'funeral', 'burial', 'ताबूत', 'जनाज़ा']),
  c('urn', 'object', 1.0, 'architectural', '⚱️', ['urn', 'vase_ashes', 'अस्थिकलश', 'कलश']),
  c('pottery', 'object', 1.0, 'expressive', '🏺', ['amphora', 'claypot', 'vase', 'ceramic', 'मटका', 'घड़ा', '壺', '항아리']),
  c('gem_ring', 'object', 1.05, 'expressive', '💍', ['solitaire', 'promise_ring', 'सगाईअंगूठी']),
  c('crown_laurel', 'object', 1.05, 'expressive', '👑', ['empress', 'royalty', 'majesty', 'sovereign', 'सम्राट', 'महाराज']),
  c('umbrella_beach', 'object', 1.05, 'expressive', '⛱️', ['beachumbrella', 'cabana', 'sunshade', 'धूपछतरी']),
  c('snowglobe', 'object', 1.1, 'expressive', '🔮', ['snowglobe', 'glassdome', 'keepsake', 'स्नोग्लोब']),
  c('music_box', 'object', 1.05, 'expressive', '🎶', ['musicbox', 'windup', 'संगीतडिब्बा', 'オルゴール']),
  c('vinyl_sleeve', 'object', 1.05, 'architectural', '💿', ['recordsleeve', 'coverart', 'bside', 'एल्बम']),
  c('megaphone_alert', 'object', 1.0, 'expressive', '📣', ['cheer_horn', 'loudcall', 'प्रचार']),
  c('calendar_tear', 'object', 1.0, 'architectural', '📆', ['dates', 'anniversary', 'birthday_date', 'तारीख़']),
  c('clock_pocket', 'object', 1.0, 'architectural', '⏱️', ['pocketwatch', 'pendulum', 'grandfatherclock', 'पेंडुलम']),
  c('compass_rose', 'object', 1.05, 'architectural', '🧭', ['cardinal', 'truenorth', 'wayfinder', 'दिशासूचक']),
  c('anchor_tattoo', 'object', 1.0, 'architectural', '⚓', ['sailor', 'seafarer', 'harborlight', 'नाविक']),
  c('lantern_oil', 'object', 1.0, 'expressive', '🪔', ['oillamp', 'deepak', 'brasslamp', 'दीपक']),
  c('matchstick', 'object', 1.05, 'expressive', '🔥', ['match', 'matches', 'matchbox', 'strike_match', 'माचिस', 'तीली', 'マッチ']),
  c('ash_tray', 'object', 0.95, 'architectural', '💨', ['soot', 'smolder', 'smoking_ash', 'राख_चिंगारी']),
  c('rope', 'object', 1.0, 'architectural', '🪢', ['rope', 'knot', 'knots', 'untie', 'lasso', 'रस्सी_गांठ', 'गाँठ', 'ロープ']),
  c('ladder_climb', 'object', 1.0, 'architectural', '🪜', ['rung', 'step_ladder', 'climbup', 'सीढ़ी_ऊपर']),
  c('keyhole', 'object', 1.05, 'architectural', '🔑', ['keyhole', 'peephole', 'unlockdoor', 'तालाछेद']),
  c('padlock_heart', 'object', 1.1, 'expressive', '🔐', ['love_lock', 'bridge_lock', 'safe_heart', 'सुरक्षितदिल']),
  c('megaphone_stage', 'object', 1.0, 'expressive', '🎙️', ['encore_call', 'spotlight_stage']),
  c('polaroid', 'object', 1.05, 'expressive', '📸', ['snap_photo', 'flash_camera', 'instantphoto', 'पोलरॉइड']),
  c('binoculars', 'object', 1.05, 'architectural', '🔭', ['binoculars', 'spotting', 'horizon_view', 'दूरबीन_नज़र']),
  c('coin_stack', 'object', 1.05, 'expressive', '🪙', ['gold_coin', 'treasury', 'savings', 'ख़ज़ाना_सिक्के']),
  c('trophy_cup', 'object', 1.05, 'expressive', '🏆', ['crown_cup', 'winner_cup', 'विजेता']),
  c('hourglass_gold', 'object', 1.05, 'expressive', '⏳', ['patience', 'countdown_time', 'सब्र']),
  c('sword_crossed', 'object', 1.05, 'architectural', '⚔️', ['duel_swords', 'clash', 'rivalry', 'द्वंद्व']),
  c('shield_crest', 'object', 1.0, 'architectural', '🛡️', ['crest', 'emblem', 'coatofarms', 'कवच']),
  c('book_open', 'object', 1.05, 'architectural', '📖', ['openbook', 'fairytale', 'storybook', 'कथापुस्तक']),
  c('feather_quill', 'object', 1.05, 'architectural', '🪶', ['quillpen', 'calligraphy', 'scroll_write', 'सुलेख']),
  c('inkwell', 'object', 1.0, 'architectural', '🖋️', ['inkwell', 'inkbottle', 'blot', 'स्याहीदवात']),
  c('bookmark_gold', 'object', 1.0, 'expressive', '🔖', ['dogeared', 'chapter_mark']),
  c('globe_desk', 'object', 1.05, 'expressive', '🌐', ['atlas', 'continents', 'meridian', 'नक्शागोला']),
  c('backpack_hike', 'object', 1.0, 'expressive', '🎒', ['hiker', 'rucksack_trail', 'nomad', 'मुसाफ़िर']),
  c('umbrella_rain_drop', 'object', 1.05, 'expressive', '☔', ['rainshield', 'wetweather', 'बरसाती']),
  c('lantern_street', 'object', 1.0, 'architectural', '🏮', ['nightlamp', 'porchlight', 'दियाबत्ती']),
  c('mirror_hand', 'object', 1.0, 'architectural', '🪞', ['compact_mirror', 'lookingglass', 'हाथदर्पण']),
  c('crown_tiara', 'object', 1.1, 'expressive', '👑', ['tiara', 'diadem', 'princess_crown', 'मुकुट']),
  c('ring_box', 'object', 1.1, 'expressive', '💍', ['propose', 'proposal', 'weddingband', 'प्रस्ताव']),
  c('diamond_blue', 'object', 1.1, 'expressive', '💎', ['sapphire_gem', 'ice_diamond', 'नीलम']),
  c('wine_cheers', 'object', 1.05, 'expressive', '🥂', ['clink', 'celebratory_drink', 'चीयर्स']),
  c('coffee_steam', 'object', 1.05, 'expressive', '☕', ['espresso_cup', 'roast', 'mocha', 'मोका']),
  c('tea_pot', 'object', 1.0, 'expressive', '🫖', ['teapot', 'steep', 'herbal', 'चायदानी']),
  c('bell_wind', 'object', 1.0, 'expressive', '🎐', ['windchime', 'chimes_wind', 'furin', 'पवनघंटी', '風鈴']),
  c('dreamcatcher', 'object', 1.1, 'architectural', '🕸️', ['dreamcatcher', 'catch_dreams', 'सपनाजाल']),
  c('trophy_star', 'object', 1.1, 'expressive', '🌟', ['goldstar', 'milestone', 'starprize', 'स्वर्णतारा']),
  c('ribbon_knot', 'object', 1.0, 'expressive', '🎗️', ['keepsake_ribbon', 'memory_ribbon', 'स्मृति']),
  c('envelope_wax', 'object', 1.05, 'expressive', '💌', ['waxseal', 'sealedletter', 'मुहरख़त']),
  c('ticket_stub', 'object', 1.0, 'expressive', '🎫', ['boardingpass', 'frontrow', 'stub', 'प्रवेशपत्र']),
  c('map_treasure', 'object', 1.05, 'expressive', '🗺️', ['treasuremap', 'xmark', 'uncharted', 'ख़ज़ानेकानक्शा']),
  c('candle_wick', 'object', 1.0, 'expressive', '🕯️', ['flame_wax', 'flicker', 'glow_candle', 'लौ']),
  c('clock_sand', 'object', 1.0, 'architectural', '⏳', ['sandglass', 'passingtime', 'बीतावक़्त']),
  c('battery_full', 'object', 1.0, 'expressive', '🔋', ['fullycharged', 'energetic', 'पूरीऊर्जा']),
  c('prism_light', 'object', 1.05, 'expressive', '🌈', ['dispersion', 'lightsplit', 'इंद्रधनुषीकिरण']),
  c('microphone_retro', 'object', 1.1, 'architectural', '🎙️', ['studio_mic', 'stage_voice', 'रेडियोमाइक']),
  c('vinyl_gold', 'object', 1.15, 'expressive', '💿', ['goldrecord', 'platinum', 'hitrecord', 'स्वर्णरिकॉर्ड']),
  c('crown_thorn', 'object', 1.05, 'architectural', '👑', ['heavycrown', 'burden_crown', 'कांटोंकाताज']),
  c('anchor_chain', 'object', 1.0, 'architectural', '⚓', ['moored', 'docked', 'harbored', 'लंगरडालना']),
  c('compass_needle', 'object', 1.05, 'architectural', '🧭', ['truenorth_needle', 'magneticnorth', 'उत्तरदिशा']),
  c('lightning_heart', 'object', 1.15, 'expressive', '⚡', ['sparklove', 'electricheart', 'बिजलीदिल']),
  c('sun_burst', 'object', 1.1, 'expressive', '☀️', ['sunbeam', 'radiant', 'goldenhour', 'सुनहरीघड़ी']),
  c('moon_cloud', 'object', 1.05, 'architectural', '🌙', ['nightcloud', 'hazy_moon', 'बादलचाँद']),
  c('star_cluster', 'object', 1.1, 'architectural', '✨', ['pleiades', 'starfield', 'तारासमूह']),
  c('cloud_lightning', 'object', 1.1, 'expressive', '🌩️', ['thunderhead', 'stormcloud', 'गरजबादल']),
  c('rain_umbrella', 'object', 1.1, 'architectural', '☔', ['raindrops_umbrella', 'downpour_shield']),
  c('wave_crest', 'object', 1.05, 'architectural', '🌊', ['whitecap', 'breaker_wave', 'ऊंचीलहर']),
  c('mountain_mist', 'object', 1.05, 'architectural', '🏔️', ['mistypeak', 'highland', 'धुंधपहाड़']),
  c('tree_autumn', 'object', 1.05, 'expressive', '🍂', ['fallfoliage', 'octobertree', 'पतझड़पेड़']),
  c('flower_pressed', 'object', 1.0, 'expressive', '🌸', ['pressedflower', 'driedpetal', 'सूखाफूल']),
  c('key_gold', 'object', 1.1, 'expressive', '🔑', ['goldenkey', 'unlockheart', 'सुनहरीचाबी']),
  c('lock_brass', 'object', 1.0, 'architectural', '🔒', ['padlock', 'vaultlock', 'मज़बूतताला']),
  c('bell_chapel', 'object', 1.1, 'architectural', '🔔', ['vespers', 'matins', 'angelus', 'संध्याघंटी']),
  c('wire_fence', 'object', 1.0, 'architectural', '〰️', ['chainlink', 'fence', 'wire_mesh', 'बाड़']),
  c('chalk_board_math', 'object', 1.15, 'architectural', '🧑‍🏫', ['homework', 'popquiz', 'lesson', 'syllabus', 'गृहकार्य', 'पाठ', '授業', '수업']),
  c('eraser_dust', 'object', 1.0, 'architectural', '🧽', ['rewrite', 'startover', 'clean_slate', 'दोबारालिखना']),
  c('sweat_towel', 'object', 1.05, 'expressive', '💦', ['overtime', 'grind', 'hustle', 'मेहनत', 'पसीनाबहाना']),
  c('boxing_bell', 'object', 1.1, 'expressive', '🔔', ['round_one', 'finalround', 'knockdown', 'अंतिमदौर']),
  c('trophy_gold', 'object', 1.15, 'expressive', '🏆', ['champion_cup', 'mvp', 'undefeated', 'अजेय']),
  c('church_candle', 'object', 1.1, 'expressive', '🕯️', ['sanctuary_flame', 'prayercandle', 'प्रार्थनादीप']),
  c('sun_horizon', 'object', 1.15, 'expressive', '🌅', ['firstlight', 'newday', 'tomorrow_sun', 'नयासवेरा']),
  c('moon_crescent_star', 'object', 1.15, 'architectural', '☪️', ['starandcrescent', 'nightsky_islam', 'चाँदतारा']),
  c('crossroad', 'object', 1.05, 'architectural', '🔀', ['crossroads', 'forkroad', 'detour', 'चौराहा', 'मोड़']),
  c('traffic_cone', 'object', 0.95, 'expressive', '🚧', ['roadblock', 'construction', 'detour_sign', 'रुकावट']),
  c('lantern_jack', 'object', 1.1, 'expressive', '🎃', ['pumpkin', 'halloween', 'october_night', 'कद्दू']),
  c('candle_birthday', 'object', 1.05, 'expressive', '🎂', ['makeawish', 'blowcandles', 'मोमबत्ती_बर्थडे']),
  c('wine_bottle', 'object', 1.05, 'expressive', '🍾', ['vintage', 'cellar', 'corkscrew', 'पुरानीशराब']),
  c('guitar_amp', 'object', 1.1, 'expressive', '🎸', ['overdrive', 'distortion', 'feedback', 'गिटारध्वनि']),
  c('headphones_studio', 'object', 1.1, 'architectural', '🎧', ['mixing', 'mastering', 'studio', 'स्टूडियो']),
  c('camera_lens', 'object', 1.05, 'architectural', '📷', ['closeup', 'portrait_lens', 'blur_bokeh', 'लेंस']),
  c('clock_hourglass', 'object', 1.05, 'architectural', '⏳', ['eternal_wait', 'timeflies', 'वक़्तगुज़रना']),
  c('anchor_ship', 'object', 1.05, 'architectural', '⚓', ['sailaway', 'harbor_home', 'बंदरगाह']),
  c('rocket_orbit', 'object', 1.15, 'expressive', '🚀', ['liftoff', 'countdown_launch', 'अंतरिक्षयान']),
  c('feather_fall', 'object', 1.0, 'architectural', '🪶', ['lightweight', 'gentlefall', 'मुलायमपंख']),
  c('snow_crystal', 'object', 1.05, 'architectural', '❄️', ['frostflower', 'icecrystal', 'हिमकण']),
  c('lightning_bolt_arc', 'object', 1.15, 'expressive', '⚡', ['electric_spark', 'shockwave', 'चिंगारीविद्युत']),
  c('heart_locket', 'object', 1.15, 'expressive', '💖', ['locket_heart', 'keepsake_love', 'दिललॉकेट']),
  c('broken_mirror', 'object', 1.1, 'architectural', '🪞', ['shatter_glass', 'crackedmirror', 'टूटाशीशा']),
  c('butterfly_blue', 'object', 1.15, 'expressive', '🦋', ['morpho', 'metamorphosis', 'कायापलट']),
  c('dove_wing', 'object', 1.05, 'architectural', '🕊️', ['peace_wing', 'freedove', 'आज़ादपंछी']),
  c('compass_gold', 'object', 1.05, 'expressive', '🧭', ['guidingstar', 'pathfinder', 'पथप्रदर्शक']),
  c('key_skeleton_brass', 'object', 1.05, 'architectural', '🗝️', ['memorykey', 'attickey', 'पुरानीचाबी']),
  c('crown_diamond', 'object', 1.15, 'expressive', '👑', ['sovereign_crown', 'regal', 'शाहीताज']),
  c('rose_black', 'object', 1.15, 'architectural', '🥀', ['darkrose', 'thornedrose', 'कालागुलाब']),
  c('skull_crown', 'object', 1.1, 'architectural', '💀', ['memento', 'darkking', 'कंकाल']),
  c('moon_eclipse_ring', 'object', 1.15, 'architectural', '🌑', ['ringoffire', 'diamondring_eclipse', 'ग्रहणचक्र']),
  c('paper_plane_sky', 'object', 1.05, 'architectural', '🛩️', ['airmail', 'wishflight', 'हवाईचिट्ठी']),
  c('stage_mic', 'object', 1.15, 'architectural', '🎙️', ['standup', 'openmic', 'live_stage', 'मंचमाइक']),
  c('headphones_neon', 'object', 1.1, 'expressive', '🎧', ['midnightmix', 'lofi', 'रातसंगीत']),
  c('window_rain', 'object', 1.15, 'architectural', '🪟', ['rainwindow', 'panes', 'बारिशखिड़की']),
  c('door_ajar', 'object', 1.05, 'architectural', '🚪', ['open_door', 'threshold_door', 'खुलादरवाज़ा']),
  c('lighthouse_sea', 'object', 1.15, 'expressive', '🗼', ['harborbeacon', 'coastlight', 'सागरदीप']),
  c('bridge_sunset', 'object', 1.15, 'expressive', '🌉', ['goldengate', 'riverbridge', 'संध्यापुल']),
  c('city_neon', 'object', 1.1, 'expressive', '🏙️', ['neoncity', 'nighttown', 'midtown', 'महानगर']),
  c('train_midnight', 'object', 1.15, 'architectural', '🚆', ['midnighttrain', 'lasttrain', 'sleepertrain', 'रातरिलगाड़ी']),
  c('car_convertible', 'object', 1.1, 'expressive', '🚗', ['convertible', 'topdown', 'cruising', 'cruiser', 'सैरसपाटा']),
  c('ship_bottle', 'object', 1.05, 'architectural', '⛵', ['bottledship', 'tallship', 'पालनाव']),
  c('book_spell', 'object', 1.05, 'expressive', '📖', ['grimoire', 'storybook_magic', 'जादुईकिताब']),
  c('notebook_pen', 'object', 1.1, 'architectural', '📓', ['sketchjournal', 'lyricsbook', 'गीतपुस्तिका']),
  c('wire_spark', 'object', 1.1, 'expressive', '⚡', ['livewire', 'sparkingwire', 'हाईवोल्टेज']),
  c('sweat_workout', 'object', 1.1, 'expressive', '💦', ['cardio', 'training_sweat', 'कड़ीमेहनत']),
  c('fighter_champion', 'object', 1.2, 'expressive', '🥊', ['contender', 'underdog', 'rematch', 'मुक़ाबला']),
  c('church_bells', 'object', 1.15, 'architectural', '⛪', ['weddingbells', 'sundayservice', 'प्रार्थनाघर']),
  c('sun_glow', 'object', 1.1, 'expressive', '☀️', ['sunlit', 'daybreak_warm', 'धूपखिलना']),
  c('blackboard_chalk', 'object', 1.25, 'architectural', '🧑‍🏫', ['teacher', 'teachers', 'prof', 'professor', 'chalkline', 'शिक्षक', 'अध्यापक', '先生', '선생님']),
  c('bell_ring', 'object', 1.05, 'expressive', '🔔', ['ringing', 'doorbell', 'chime_tone', 'घंटीबजना']),
  c('tear_smile', 'object', 1.1, 'expressive', '🥹', ['grateful', 'tearsjoy', 'धन्य']),
  c('heart_wings', 'object', 1.15, 'expressive', '🪽', ['cupid_wing', 'flyingheart', 'उड़तादिल']),
  c('rose_petal', 'object', 1.1, 'expressive', '🌹', ['petal_fall', 'rosewater', 'गुलाबपंखुड़ी']),
  c('star_shine', 'object', 1.05, 'expressive', '🌟', ['glowingstar', 'superstar', 'shinebright', 'चमकतातारा']),
  c('fire_torch', 'object', 1.1, 'expressive', '🔥', ['wildfire', 'wildfires', 'bushfire', 'दावानल']),
  c('ice_snow', 'object', 1.0, 'architectural', '❄️', ['frosty', 'icicle_drop', 'बर्फीलीबूंद']),
  c('music_vinyl', 'object', 1.1, 'architectural', '💿', ['lprecord', 'gramophone', 'ग्रामोफोन']),
  c('compass_north', 'object', 1.05, 'architectural', '🧭', ['northstar_compass', 'polar_needle']),
  c('globe_night', 'object', 1.05, 'expressive', '🌎', ['americas', 'westernsky', 'planet_blue']),
  c('globe_asia', 'object', 1.05, 'expressive', '🌏', ['asia_pacific', 'easternsky', 'horizon_world']),
  c('moon_waxing', 'object', 1.0, 'architectural', '🌓', ['halfmoon', 'quartermoon', 'अर्धचंद्र']),
  c('moon_waning', 'object', 1.0, 'architectural', '🌗', ['waning', 'lastquarter', 'घटताचाँद']),
  c('sun_behind_rain', 'object', 1.1, 'expressive', '🌦️', ['sunshower', 'rainbow_rain', 'धूपबारिश']),
  c('cloud_snow', 'object', 1.05, 'architectural', '🌨️', ['snowcloud', 'wintercloud', 'बर्फबादल']),
  c('snowflake_crystal', 'object', 1.05, 'architectural', '❄️', ['flurry_ice', 'iceflake', 'बर्फ़फूल']),
  c('umbrella_opened', 'object', 1.1, 'expressive', '☂️', ['canopy_rain', 'rainyday', 'बरसातछाता']),
  c('drop_blood', 'object', 1.0, 'expressive', '🩸', ['crimson_drop', 'lifeblood', 'लहूबूंद']),
  c('wave_ocean', 'object', 1.1, 'expressive', '🌊', ['tsunami', 'breaker', 'tidalwave', 'समुद्रीलहर']),
  c('volcano_ash', 'object', 1.1, 'expressive', '🌋', ['ashcloud', 'magmaflow', 'ज्वालापर्वत']),
  c('desert_dune', 'object', 1.0, 'expressive', '🏜️', ['mirage', 'sahara', 'sandstorm', 'मृगतृष्णा']),
  c('island_palm', 'object', 1.1, 'expressive', '🏝️', ['castaway_isle', 'tropical_island', 'उष्णकटिबंधीय']),
  c('forest_mist', 'object', 1.05, 'architectural', '🌲', ['pinewood', 'timberland', 'देवदारवन']),
  c('oak_leaf', 'object', 1.0, 'expressive', '🍃', ['flutter_leaf', 'windleaf', 'झूलताफूल']),
  c('cactus_bloom', 'object', 1.05, 'expressive', '🌵', ['desertflower', 'prickly', 'कांटापौधा']),
  c('mushroom_red', 'object', 1.05, 'expressive', '🍄', ['fairytail_shroom', 'forest_fungi']),
  c('clover_luck', 'object', 1.05, 'expressive', '🍀', ['serendipity', 'luckycharms', 'सौभाग्य']),
  c('wolf_moon', 'object', 1.1, 'architectural', '🐺', ['nightwolf', 'fullmoon_howl', 'चाँदभेड़िया']),
  c('fox_tail', 'object', 1.05, 'expressive', '🦊', ['swiftfox', 'orangefox', 'चतुरलोमड़ी']),
  c('owl_night', 'object', 1.05, 'expressive', '🦉', ['midnightowl', 'watcher', 'रात्रिउल्लू']),
  c('eagle_flight', 'object', 1.1, 'expressive', '🦅', ['soaringhigh', 'skyking', 'ऊंचीउड़ान']),
  c('swan_lake', 'object', 1.05, 'expressive', '🦢', ['whiteswan', 'grace_lake', 'राजहंस']),
  c('butterfly_monarch', 'object', 1.15, 'expressive', '🦋', ['flutterby', 'wings_color', 'रंगीनतितली']),
  c('firefly_night', 'object', 1.1, 'expressive', '✨', ['glowbug', 'summernight_bug', 'चमकताजुगनू']),
  c('whale_deep', 'object', 1.1, 'expressive', '🐋', ['deepsea', 'whalesong', 'सागरव्हेल']),
  c('dolphin_jump', 'object', 1.1, 'expressive', '🐬', ['seajump', 'oceanfriend', 'समुद्रमित्र']),
  c('koi_pond', 'object', 1.05, 'expressive', '🐠', ['koifish', 'pond_fish', 'कोईमछली']),
  c('horse_wild', 'object', 1.05, 'expressive', '🐎', ['wildhorse', 'bronco', 'जंगलीघोड़ा']),
  c('lion_heart', 'object', 1.1, 'expressive', '🦁', ['lionheart', 'fearless', 'courage', 'साहस', 'निडर']),
  c('tiger_eye', 'object', 1.1, 'expressive', '🐯', ['eyeofthetiger', 'fierce', 'उग्र']),
  c('snake_shed', 'object', 1.05, 'expressive', '🐍', ['shedding', 'coiled', 'केंचुली']),
  c('spider_night', 'object', 1.0, 'architectural', '🕷️', ['spinner', 'webweaver', 'जालाबुनना']),
  c('plane_clouds', 'object', 1.05, 'architectural', '✈️', ['airborne', 'skybound', 'आसमानयात्रा']),
  c('rocket_mars', 'object', 1.15, 'expressive', '🚀', ['cosmos_ship', 'stardrive', 'तारायान']),
  c('train_station_clock', 'object', 1.0, 'architectural', '🚉', ['departure_gate', 'finalcall', 'प्लेटफ़ॉर्म']),
  c('car_night', 'object', 1.05, 'expressive', '🚗', ['nightdrive', 'tailights', 'headlights_car', 'रात्रिड्राइव']),
  c('bike_city', 'object', 1.0, 'architectural', '🚲', ['cruiser_bike', 'twowheels', 'दुपहिया']),
  c('ship_ocean', 'object', 1.05, 'architectural', '⛵', ['oceanliner', 'horizon_sail', 'समुद्रीसफ़र']),
  c('anchor_heart', 'object', 1.05, 'architectural', '⚓', ['steadfast', 'lifeline', 'अडिग']),
  c('bridge_night', 'object', 1.05, 'architectural', '🌉', ['nightbridge', 'span_river', 'रात्रिपुल']),
  c('city_lights', 'object', 1.1, 'expressive', '🌃', ['nightcity', 'skyline_night', 'illuminated', 'शहररोशनी']),
  c('window_view', 'object', 1.05, 'architectural', '🪟', ['lookout', 'windowseat', 'बाहरकादृश्य']),
  c('door_closed', 'object', 1.0, 'architectural', '🚪', ['closeddoor', 'slamdoor', 'बंददरवाज़ा']),
  c('stairs_spiral', 'object', 1.0, 'architectural', '🪜', ['spiralstairs', 'winding_steps', 'घुमावदारसीढ़ी']),
  c('balcony_moon', 'object', 1.05, 'architectural', '🌙', ['rooftop_moon', 'nightbalcony', 'चाँदबालकनी']),
  c('street_corner', 'object', 1.0, 'architectural', '🛣️', ['corner', 'crosswalk', 'alley', 'गली', 'नुक्कड़']),
  c('coffee_morning', 'object', 1.05, 'expressive', '☕', ['morningcoffee', 'mug_warm', 'सुबहकीकॉफ़ी']),
  c('wine_glass_red', 'object', 1.05, 'expressive', '🍷', ['crimsonwine', 'pour_wine', 'लालशराब']),
  c('champagne_toast', 'object', 1.15, 'expressive', '🥂', ['newyear', 'midnight_toast', 'नया_साल']),
  c('cake_slice', 'object', 1.05, 'expressive', '🍰', ['shortcake', 'dessert', 'cheesecake', 'मिठाई', 'मिष्ठान्न']),
  c('candy_cane', 'object', 1.05, 'expressive', '🍬', ['peppermint', 'december_candy', 'मीठीछड़ी']),
  c('honey_gold', 'object', 1.05, 'expressive', '🍯', ['sweetgold', 'beeswax', 'सुनहराशहद']),
  c('apple_bite', 'object', 1.05, 'expressive', '🍎', ['greenapple', 'crisp_fruit', 'ताज़ाफल']),
  c('cherry_pair', 'object', 1.1, 'expressive', '🍒', ['twincherries', 'cherryred', 'लालचेरी']),
  c('lemon_drop', 'object', 1.05, 'expressive', '🍋', ['citrus_twist', 'lemonpeel', 'नींबूबूंद']),
  c('peach_summer', 'object', 1.05, 'expressive', '🍑', ['summerpeach', 'sweetpeach', 'मीठाआड़ू']),
  c('crown_broken', 'object', 1.1, 'architectural', '👑', ['fallenking', 'dethroned', 'खोयाताज']),
  c('ring_gold', 'object', 1.1, 'expressive', '💍', ['goldband', 'eternity_ring', 'सोनेकीअंगूठी']),
  c('diamond_shine', 'object', 1.15, 'expressive', '💎', ['priceless', 'carat', 'sparkling_gem', 'अनमोलरत्न']),
  c('sunglasses_night', 'object', 1.1, 'expressive', '🕶️', ['nightshades', 'tinted_glasses', 'कालाचश्मा']),
  c('lipstick_kiss', 'object', 1.1, 'expressive', '💋', ['lipstick_stain', 'redlips', 'लाललाली']),
  c('heels_dance', 'object', 1.05, 'expressive', '👠', ['redshoes', 'danceshoes', 'नृत्यजूते']),
  c('sneakers_run', 'object', 1.05, 'expressive', '👟', ['runningshoe', 'streetkicks', 'दौड़जूते']),
  c('camera_flash', 'object', 1.05, 'expressive', '📸', ['paparazzi', 'flashbulb', 'spotlight_snap', 'फ़्लैश']),
  c('film_cinema', 'object', 1.05, 'architectural', '🎬', ['blockbuster', 'openingscene', 'प्रथमदृश्य']),
  c('tv_static', 'object', 1.0, 'architectural', '📺', ['snowscreen', 'broken_tv', 'broadcast_end']),
  c('phone_booth', 'object', 1.05, 'expressive', '☎️', ['payphone_booth', 'missedcall', 'dialtone', 'छूटीकॉल']),
  c('smartphone_msg', 'object', 1.05, 'expressive', '📱', ['texting', 'unread', 'typing_dot', 'संदेशफ़ोन']),
  c('clock_midnight', 'object', 1.05, 'architectural', '🕛', ['twelveoclock', 'midnight_hour', 'बारहबजे']),
  c('alarm_ring', 'object', 1.05, 'expressive', '⏰', ['morningalarm', 'bell_clock', 'सुबहअलार्म']),
  c('hourglass_sand_drop', 'object', 1.1, 'architectural', '⏳', ['lastgrain', 'sands_run', 'आख़िरीरेत']),
  c('calendar_date', 'object', 0.95, 'architectural', '📅', ['calendar_page', 'marked_day', 'विशेषदिन']),
  c('key_heart', 'object', 1.1, 'expressive', '🔑', ['heartkey', 'openheart', 'दिलकीचाबी']),
  c('lock_heart', 'object', 1.05, 'expressive', '🔒', ['guardedheart', 'closedoff', 'बंददिल']),
  c('unlock_cage', 'object', 1.05, 'architectural', '🔓', ['brokenchains', 'breakfree', 'बंधनमुक्त']),
  c('mirror_truth', 'object', 1.05, 'architectural', '🪞', ['mirrorimage', 'selfreflect', 'आत्मदर्शन']),
  c('sword_light', 'object', 1.05, 'expressive', '⚔️', ['excalibur', 'lightsword', 'तेजतलवार']),
  c('shield_gold', 'object', 1.05, 'expressive', '🛡️', ['aegis', 'protector', 'सुरक्षाढाल']),
  c('wand_spark', 'object', 1.1, 'expressive', '🪄', ['fairywand', 'stardust_wand', 'परीछड़ी']),
  c('crystal_purple', 'object', 1.15, 'expressive', '🔮', ['foresight', 'mysticball', 'जादुईगेंद']),
  c('potion_love', 'object', 1.1, 'expressive', '🧪', ['lovepotion', 'nectar_magic', 'प्रेमअमृत']),
  c('gift_surprise', 'object', 1.05, 'expressive', '🎁', ['birthdaygift', 'present_ribbon', 'जन्मदिनउपहार']),
  c('balloon_sky', 'object', 1.1, 'expressive', '🎈', ['redballoon', 'floatingballoon', 'लालगुब्बारा']),
  c('kite_wind', 'object', 1.1, 'expressive', '🪁', ['skykite', 'windrunner_kite', 'उड़तीपतंग']),
  c('dice_luck', 'object', 1.05, 'expressive', '🎲', ['rollthedice', 'highstakes', 'दांव']),
  c('cards_ace', 'object', 1.05, 'expressive', '🃏', ['aceofspades', 'wildcards', 'हुकुमकाइक्का']),
  c('paint_brush_stroke', 'object', 1.05, 'expressive', '🖌️', ['oilpaint', 'masterpiece', 'रंगब्रश']),
  c('pencil_sketch', 'object', 1.05, 'architectural', '✏️', ['roughdraft', 'marginnotes', 'कच्चालेख']),
  c('notebook_diary', 'object', 1.1, 'architectural', '📓', ['secret_diary', 'deardiary', 'निजीडायरी']),
  c('chalk_stick', 'object', 1.1, 'architectural', '✏️', ['whitechalk', 'dusty_chalk', 'सफेदचॉक']),
  c('school_bell_ring', 'object', 1.05, 'expressive', '🔔', ['bellring_school', 'endofclass', 'छुट्टीघंटी']),
  c('backpack_travel', 'object', 1.05, 'expressive', '🎒', ['packup', 'wanderpack', 'यात्राबस्ता']),
  c('trophy_podium', 'object', 1.15, 'expressive', '🏆', ['victory_stand', 'first_prize', 'प्रथमस्थान']),
  c('boxing_bout', 'object', 1.15, 'expressive', '🥊', ['heavyweight', 'titlefight', 'महानयुद्ध']),
  c('sweat_drop_single', 'object', 1.1, 'expressive', '💧', ['bead_sweat', 'brow_sweat', 'पसीनेकीबूंद']),
  c('church_steeple', 'object', 1.15, 'architectural', '⛪', ['spire_church', 'cathedral_spire', 'गिरजाशिखर']),
  c('temple_bell', 'object', 1.1, 'expressive', '🛕', ['shrine_bell', 'prayerhall', 'मंदिरघंटी']),
  c('mosque_crescent', 'object', 1.15, 'architectural', '🕌', ['dome_mosque', 'night_prayer', 'मस्जिदमीनार']),
  c('wire_tightrope_step', 'object', 1.15, 'architectural', '〰️', ['wirewalk', 'balancing', 'संतुलन']),
  c('sunset_ocean', 'object', 1.2, 'expressive', '🌅', ['sundown_sea', 'horizon_glow', 'सागरसंध्या']),
  c('blackboard_lesson', 'object', 1.2, 'architectural', '🧑‍🏫', ['blackboard_text', 'classroom_board', 'बोर्डलेख']),
  // Licensed asset-backed concepts are separate from artwork variants/aliases.
  ...artConcepts.map((art): SemanticConcept => ({
    id: art.id, category: 'object', weight: 1.05, tone: 'expressive', emoji: art.emoji,
    lemmas: [art.label, ...Object.values(art.aliases).flat(), ...(art.emoji ? [art.emoji] : [])],
  })),
]

export const SEMANTIC_CONCEPT_COUNT = SEMANTIC_CONCEPTS.length

export const CONCEPT_BY_ID = new Map<string, SemanticConcept>(
  SEMANTIC_CONCEPTS.map(concept => [concept.id, concept]),
)

const LEMMA_INDEX = new Map<string, SemanticConcept>()
const LEGACY_LEMMA_INDEX = new Map<string, SemanticConcept>()
const ENGLISH_ART_LABELS = new Map(artConcepts.map(art => [art.label, art.id]))
const AMBIGUOUS_LIBRARY_WORDS = new Set([
  'lost', 'loss', 'like', 'way', 'left', 'right', 'open', 'closed', 'turn', 'turns',
  'run', 'runs', 'fall', 'falling', 'gold', 'blue', 'red', 'black', 'white', 'green',
])
let totalLemmaEntries = 0
for (const concept of SEMANTIC_CONCEPTS) {
  for (const lemma of concept.lemmas) {
    totalLemmaEntries++
    const key = lemma.normalize('NFKC').toLowerCase()
    if (concept.id.startsWith('art_') && AMBIGUOUS_LIBRARY_WORDS.has(key)) continue
    if (!LEMMA_INDEX.has(key)) LEMMA_INDEX.set(key, concept)
    if (!concept.id.startsWith('art_') && !LEGACY_LEMMA_INDEX.has(key)) LEGACY_LEMMA_INDEX.set(key, concept)
  }
}

export const TOTAL_LEMMA_COUNT = totalLemmaEntries

export function normalizeSemanticToken(text: string): string {
  const normalized = text.normalize('NFKC').toLowerCase()
  if (LEMMA_INDEX.has(normalized)) return normalized
  return normalized.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')
}

// Indexed phrase-first matching, bounded to five linguistic units. Artwork
// attaches to the final phrase token, never to the first future-bearing word.
const libraryPhrases = new Map<string, { words: string[]; id: string }[]>()
for (const art of artConcepts) {
  for (const alias of new Set([art.label, ...Object.values(art.aliases).flat()])) {
    const words = normalizeArtAlias(alias).split(' ')
    if (words.length < 2 || words.length > 5 || STOP_WORDS.has(words[0])) continue
    const entries = libraryPhrases.get(words[0]) ?? []
    entries.push({ words, id: art.id })
    libraryPhrases.set(words[0], entries)
  }
}
for (const entries of libraryPhrases.values()) entries.sort((a, b) => b.words.length - a.words.length)

/** Guard short -ing / -ed / -s lookalikes from aggressive suffix stripping. */
const NO_INFLECT_STEM = new Set([
  'ring', 'sing', 'king', 'wing', 'ding', 'ping', 'fling', 'cling', 'sting', 'swing',
  'bring', 'string', 'spring', 'thing', 'everything', 'nothing', 'anything', 'something',
  'morning', 'evening', 'ceiling', 'feeling', 'darling', 'falling', 'fall', 'fell',
  'lost', 'losing', 'blue', 'turn', 'runs', 'red', 'bed', 'fed', 'led', 'shed', 'wed',
  'gold', 'cold', 'hold', 'fold', 'sold', 'told', 'bold', 'his', 'this', 'yes', 'gas', 'bus',
])

function lookupByLemmaOrInflection(norm: string, index = LEMMA_INDEX): SemanticConcept | undefined {
  const find = (word: string) => {
    const current = index.get(word)
    const exact = index === LEMMA_INDEX ? ENGLISH_ART_LABELS.get(word) : undefined
    // Exact object labels outrank incidental cross-language keywords: English
    // "pie" is not Spanish "foot". Keep established core IDs where they agree.
    return exact && (!current || normalizeArtAlias(current.id) !== word)
      ? CONCEPT_BY_ID.get(exact) : current
  }
  const direct = find(norm)
  if (direct) return direct
  if (NO_INFLECT_STEM.has(norm) || norm.length < 4 || !/^[a-z]+$/u.test(norm)) return undefined

  // Plurals & third-person singulars: "blackboards" -> "blackboard", "cities" -> "city", "churches" -> "church"
  if (norm.endsWith('ies') && norm.length > (index === LEMMA_INDEX ? 4 : 5)) {
    const stem = norm.slice(0, -3) + 'y'
    const found = find(stem)
    if (found) return found
  }
  if ((norm.endsWith('ches') || norm.endsWith('shes') || norm.endsWith('xes') || norm.endsWith('zes') || norm.endsWith('sses')) && norm.length > 5) {
    const found = find(norm.slice(0, -2))
    if (found) return found
  }
  if (norm.endsWith('s') && !norm.endsWith('ss') && norm.length > 4) {
    const found = find(norm.slice(0, -1))
    if (found) return found
  }

  // Present/past participles: "sweating" -> "sweat", "dancing" -> "dance", "sparkling" -> "sparkle"
  if (norm.endsWith('ing') && norm.length > 6) {
    const base = norm.slice(0, -3)
    const found = find(base) ?? find(base + 'e')
    if (found) return found
    if (base.length >= 4 && base[base.length - 1] === base[base.length - 2]) {
      const undoubled = find(base.slice(0, -1))
      if (undoubled) return undoubled
    }
  }
  if (norm.endsWith('ed') && norm.length > 5) {
    const base = norm.slice(0, -2)
    const found = find(base) ?? find(base + 'e')
    if (found) return found
    if (base.length >= 4 && base[base.length - 1] === base[base.length - 2]) {
      const undoubled = find(base.slice(0, -1))
      if (undoubled) return undoubled
    }
  }

  return undefined
}

/**
 * Evaluate line-level phrase collocations before per-word lookup.
 * Returns a map from token index -> forced SemanticConcept | null (explicit suppression).
 */
function evaluateLinePhraseOverrides(
  words: readonly string[],
): Map<number, SemanticConcept | null> {
  const norms = words.map(normalizeSemanticToken)
  const overrides = new Map<number, SemanticConcept | null>()

  for (const rule of PHRASE_RULES) {
    const seq = rule.sequence
    if (seq.length === 0 || norms.length < seq.length) continue
    for (let start = 0; start < norms.length; start++) {
      if (norms[start] !== seq[0]) continue
      const matchedIndices: number[] = [start]
      let cursor = start + 1
      let ok = true
      for (let sIdx = 1; sIdx < seq.length; sIdx++) {
        let foundIdx = -1
        if (rule.allowStopGap) {
          // Skip up to 2 grammatical filler/stop tokens between phrase words
          let skips = 0
          while (cursor < norms.length && skips <= 3) {
            if (norms[cursor] === seq[sIdx]) {
              foundIdx = cursor
              cursor++
              break
            }
            if (!STOP_WORDS.has(norms[cursor]) && skips >= 1) break
            skips++
            cursor++
          }
        } else if (cursor < norms.length && norms[cursor] === seq[sIdx]) {
          foundIdx = cursor
          cursor++
        }
        if (foundIdx < 0) {
          ok = false
          break
        }
        matchedIndices.push(foundIdx)
      }
      if (!ok) continue
      for (const [patIdxStr, resolveTo] of Object.entries(rule.overrides)) {
        const tokenPos = matchedIndices[Number(patIdxStr)]
        if (tokenPos === undefined || overrides.has(tokenPos)) continue
        overrides.set(tokenPos, resolveTo ? (CONCEPT_BY_ID.get(resolveTo) ?? null) : null)
      }
    }
  }

  return overrides
}

/**
 * Resolve a single token with optional left/right neighbor disambiguation
 * (or full-line phrase window when `lineWords` + `wordIndex` are provided).
 */
export function resolveConcept(
  word: string,
  prevWord?: string,
  nextWord?: string,
  legacy = false,
): SemanticConcept | undefined {
  const norm = normalizeSemanticToken(word)
  if (!norm || STOP_WORDS.has(norm)) return undefined

  const prev = prevWord ? normalizeSemanticToken(prevWord) : ''
  const next = nextWord ? normalizeSemanticToken(nextWord) : ''
  if (!legacy && norm === 'fly' && ['away', 'to', 'through', 'over', 'high', 'above'].includes(next)) {
    return CONCEPT_BY_ID.get('bird')
  }

  // Check multi-word rules against 3-word window [prev, word, next]
  const windowWords = [prevWord ?? '', word, nextWord ?? ''].filter(Boolean)
  if (windowWords.length >= 2) {
    const selfPos = prevWord ? 1 : 0
    const overrides = evaluateLinePhraseOverrides([prevWord ?? '', word, nextWord ?? ''])
    if (overrides.has(1)) {
      const forced = overrides.get(1)
      return forced ?? undefined
    }
    void selfPos
  }

  for (const rule of DISAMBIGUATION_RULES) {
    if (rule.target !== norm) continue
    const hit =
      (rule.position === 'before' && prev === rule.companion)
      || (rule.position === 'after' && next === rule.companion)
      || (rule.position === 'either' && (prev === rule.companion || next === rule.companion))
    if (hit) {
      return rule.resolveTo ? CONCEPT_BY_ID.get(rule.resolveTo) : undefined
    }
  }

  return lookupByLemmaOrInflection(norm, legacy ? LEGACY_LEMMA_INDEX : LEMMA_INDEX)
}

/**
 * Resolve icons across a phrase respecting full-line collocation disambiguation + density caps
 * (<= 1 inline icon per 2 words, max `maxIcons` visible icons per line).
 */
export function resolveLineConcepts(
  words: readonly string[],
  maxIcons = 2,
  includeLicensed = true,
): (SemanticConcept | undefined)[] {
  const phraseOverrides = evaluateLinePhraseOverrides(words)
  const normalized = words.map(normalizeSemanticToken)
  if (includeLicensed) {
    for (let i = 0; i + 3 < normalized.length; i++) {
      if (['running', 'runs', 'run', 'ran'].includes(normalized[i]) &&
          normalized.slice(i + 1, i + 4).join(' ') === 'out of time') {
        phraseOverrides.set(i, null)
        phraseOverrides.set(i + 3, CONCEPT_BY_ID.get('hourglass')!)
      }
    }
  }
  for (let i = 0; includeLicensed && i < words.length; i++) {
    const phrase = libraryPhrases.get(normalized[i])?.find(p =>
      p.words.every((word, j) => normalized[i + j] === word))
    if (!phrase) continue
    const end = i + phrase.words.length - 1
    if (Array.from({ length: phrase.words.length }, (_, j) => i + j).some(j => phraseOverrides.has(j))) continue
    for (let j = i; j < end; j++) phraseOverrides.set(j, null)
    phraseOverrides.set(end, CONCEPT_BY_ID.get(phrase.id) ?? null)
    i = end
  }
  const candidates: (SemanticConcept | undefined)[] = words.map((w, i) => {
    if (phraseOverrides.has(i)) {
      return phraseOverrides.get(i) ?? undefined
    }
    return resolveConcept(w, words[i - 1], words[i + 1], !includeLicensed)
  })

  const contentWords = words.filter(w => {
    const n = normalizeSemanticToken(w)
    return !!n && !STOP_WORDS.has(n)
  }).length
  const cap = maxIcons <= 0 ? 0 : Math.min(maxIcons, Math.max(1, Math.ceil(words.length / 2)))
  if (cap === 0 || contentWords === 0) return words.map(() => undefined)

  const ranked = candidates
    .map((concept, index) => ({ concept, index }))
    .filter((entry): entry is { concept: SemanticConcept; index: number } => !!entry.concept)
    .sort((a, b) => b.concept.weight - a.concept.weight || a.index - b.index)

  const chosen = new Set<number>()
  const usedIds = new Set<string>()
  for (const item of ranked) {
    if (chosen.size >= cap) break
    if (usedIds.has(item.concept.id)) continue
    chosen.add(item.index)
    usedIds.add(item.concept.id)
  }

  return candidates.map((concept, idx) => (chosen.has(idx) ? concept : undefined))
}
