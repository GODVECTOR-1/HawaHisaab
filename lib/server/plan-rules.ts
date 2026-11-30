import 'server-only'
import type { ActionArea, ActionId, CandidateAction } from '../core/actions'
import type { Band, Lang, Slot } from '../core/schemas'
import { slotOfHour, toMinutes } from '../core/time'
import type { AiPlan } from './plan-ai'

// Rules fallback, "Quick plan (no AI)" (AI.md §4): per member the top 3 actions by |Δcig| × sensitivity, slotted by
// the action's clock time, with en/hi templates that name the member.

export interface RulesMember {
  key: string
  nickname: string
  candidates: CandidateAction[]
}

const BAND: Record<Band, Record<Lang, string>> = {
  good: { en: 'good', hi: 'अच्छी' },
  satisfactory: { en: 'satisfactory', hi: 'संतोषजनक' },
  moderate: { en: 'moderate', hi: 'मध्यम' },
  poor: { en: 'poor', hi: 'ख़राब' },
  very_poor: { en: 'very poor', hi: 'बहुत ख़राब' },
  severe: { en: 'severe', hi: 'गंभीर' },
}

type Hi = (a: CandidateAction, worst: string) => string
const at = (a: CandidateAction) => a.when?.start ?? ''
const HI: Record<ActionId, Hi> = {
  commute_metro: a => `${at(a)} बजे के सफ़र में मेट्रो लें`,
  commute_ac_bus: a => `${at(a)} बजे के सफ़र में AC बस लें`,
  commute_ac_car: a => `${at(a)} बजे के सफ़र में AC कार लें, हवा अंदर ही घुमाएँ`,
  commute_shift_earlier: a => `थोड़ा पहले, ${at(a)} बजे निकलें`,
  commute_shift_later: a => `थोड़ा बाद में, ${at(a)} बजे निकलें`,
  outdoor_to_window: a => `बाहर का समय ${at(a)}-${a.when?.end ?? ''} के बीच रखें`,
  outdoor_to_indoor: a => `आज ${at(a)} बजे वाली बाहर की गतिविधि घर के अंदर करें`,
  mask_n95_commute: () => 'सफ़र में ठीक से फ़िट N95 मास्क पहनें',
  purifier_bedroom_night: () => 'रात 21:00-07:00 सोने के कमरे में प्यूरीफ़ायर चलाएँ',
  windows_closed_peak: (_, worst) => `${worst} खिड़कियाँ बंद रखें`,
  ventilate_in_window: a => `${at(a)} बजे थोड़ी देर घर में हवा आने दें, बाकी समय खिड़कियाँ बंद रखें`,
  carpool: () => 'कार का सफ़र किसी साथी के साथ बाँटें',
  combine_trips: () => 'सारे काम एक ही चक्कर में निपटाएँ',
  wet_mop: () => 'झाड़ू की जगह गीला पोछा लगाएँ',
  no_incense: () => 'इस हफ़्ते अगरबत्ती न जलाएँ',
  no_mosquito_coil: () => 'मच्छर कॉइल की जगह मच्छरदानी या प्लग-इन लगाएँ',
  kitchen_exhaust: () => 'खाना बनाते समय एग्ज़ॉस्ट चलाएँ',
}
const WHY: Record<ActionArea, Record<Lang, (name: string) => string>> = {
  routine: {
    en: n => `Cuts the most polluted part of ${n}'s day.`,
    hi: n => `इससे ${n} के दिन का सबसे प्रदूषित हिस्सा कम होता है।`,
  },
  indoor: {
    en: n => `Cleaner air where ${n} spends the most time.`,
    hi: n => `जहाँ ${n} सबसे ज़्यादा समय बिताते हैं, वहाँ हवा साफ़ रहती है।`,
  },
  sustainable: {
    en: n => `Less exhaust from ${n}'s trips, and cleaner air for everyone.`,
    hi: n => `${n} के सफ़र से कम धुआँ, सबके लिए साफ़ हवा।`,
  },
}
const FAMILY: Record<Lang, string> = {
  en: 'Less smoke and dust indoors for the whole family.',
  hi: 'पूरे परिवार के लिए घर में कम धुआँ और धूल।',
}

/** An action's text from the rules: its lib/core label in English, a template in Hindi (`worst` = the worst hours). */
export const actionText = (a: CandidateAction, lang: Lang, worst: string) =>
  lang === 'en' ? a.label : HI[a.id](a, worst)
const slotOf = (a: CandidateAction): Slot =>
  a.when ? slotOfHour(Math.floor(toMinutes(a.when.start) / 60) % 24) : 'evening'

/** The rules plan in the same keyed shape as a Gemini plan, so both map back to ids and impacts the same way. */
export function rulesPlan(
  members: RulesMember[],
  household: CandidateAction[],
  band: Band,
  worstHours: string[],
  lang: Lang,
): AiPlan {
  const worst = worstHours.join(', ')
  return {
    headline:
      lang === 'en'
        ? `Air today is ${BAND[band].en}. A few changes help most.`
        : `आज हवा ${BAND[band].hi} है। ये कुछ बदलाव सबसे ज़्यादा मदद करेंगे।`,
    members: members.map(m => {
      // AI.md ranks by |Δcig| × sensitivity; sensitivity is one number per member, so |Δcig| gives the same order.
      const top = [...m.candidates]
        .sort((a, b) => Math.abs(b.impact.deltaCig ?? 0) - Math.abs(a.impact.deltaCig ?? 0))
        .slice(0, 3)
      const slots = (['morning', 'afternoon', 'evening'] as const)
        .map(slot => ({
          slot,
          items: top
            .filter(a => slotOf(a) === slot)
            .map(a => ({
              actionId: a.id,
              kind: 'do' as const,
              text: actionText(a, lang, worst),
              why: WHY[a.area][lang](m.nickname),
            })),
        }))
        .filter(s => s.items.length)
      const summary =
        lang === 'en' ? `${m.nickname}'s best moves for today.` : `${m.nickname} के लिए आज के सबसे असरदार कदम।`
      return { key: m.key, summary, slots }
    }),
    household: household
      .slice(0, 4)
      .map(a => ({ actionId: a.id, text: actionText(a, lang, worst), why: FAMILY[lang] })),
  }
}
