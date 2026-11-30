'use client'
import { useLanguage } from '@/lib/i18n'
export function LangToggle() {
  const { lang, setLang, t } = useLanguage()
  const button = (value: 'en' | 'hi', text: string) => (
    <button
      type="button"
      lang={value}
      onClick={() => setLang(value)}
      aria-pressed={lang === value}
      className={`min-h-11 min-w-11 rounded-full px-3 text-xs font-extrabold transition-colors ${lang === value ? 'bg-ink text-paper dark:bg-paper dark:text-ink' : 'opacity-70 hover:opacity-100'}`}
    >
      {text}
    </button>
  )
  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className="glass-soft inline-flex items-center rounded-full p-0.5"
    >
      {button('en', 'EN')}
      {button('hi', 'हिं')}
    </div>
  )
}
