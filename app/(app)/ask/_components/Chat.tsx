'use client'
import { ArrowUp, Bot, UserRound } from 'lucide-react'
import { SourceBadge } from '@/components/hh'
import type { SourceInfo } from '@/lib/core/schemas'
import { useLanguage } from '@/lib/i18n'
import { badgeProps } from '@/lib/ui-format'

export type Message = { role: 'user' | 'model'; text: string; sources?: SourceInfo[]; failed?: boolean }

function BotAvatar() {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-clean/15">
      <Bot size={18} aria-hidden="true" />
    </span>
  )
}

/** The assistant's greeting before the first question. */
export function Welcome() {
  const { t } = useLanguage()
  return (
    <div className="flex gap-3">
      <BotAvatar />
      <p className="rounded-2xl bg-ink/5 p-3 text-sm dark:bg-white/5">{t('ask.welcome')}</p>
    </div>
  )
}

/** One turn: the question on the right, the answer (with its data sources) or a failure note on the left. */
export function Bubble({ message }: { message: Message }) {
  const { lang } = useLanguage()
  const user = message.role === 'user'
  const tone = user
    ? 'bg-clean-deep text-white dark:text-night'
    : message.failed
      ? 'bg-amber-50 text-amber-950'
      : 'bg-ink/5 dark:bg-white/5'
  return (
    <div className={`flex gap-3 ${user ? 'justify-end' : ''}`}>
      {!user && <BotAvatar />}
      <div className={`max-w-[85%] rounded-2xl p-3 text-sm leading-6 ${tone}`}>
        <p className="whitespace-pre-wrap">{message.text}</p>
        {message.sources?.map(source => (
          <div key={source.name + source.observedAt} className="mt-2">
            <SourceBadge {...badgeProps(source, lang)} />
          </div>
        ))}
      </div>
      {user && (
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink/5 dark:bg-white/10">
          <UserRound size={17} aria-hidden="true" />
        </span>
      )}
    </div>
  )
}

/** Three bouncing dots while the answer is being written (looking up air, plan and rooms). */
export function Typing() {
  const { t } = useLanguage()
  return (
    <div className="flex items-center gap-3">
      <BotAvatar />
      <div className="rounded-2xl bg-ink/5 p-3 dark:bg-white/5">
        <span className="sr-only">{t('ask.typing')}</span>
        <span className="flex gap-1" aria-hidden="true">
          <i className="size-2 animate-bounce rounded-full bg-clean-deep" />
          <i className="size-2 animate-bounce rounded-full bg-clean-deep [animation-delay:120ms]" />
          <i className="size-2 animate-bounce rounded-full bg-clean-deep [animation-delay:240ms]" />
        </span>
        <p className="mt-2 text-xs text-ink/65">{t('ask.toolActivity')}</p>
      </div>
    </div>
  )
}

/** The question box: Enter sends (Shift+Enter is a new line; IME composition never sends), up to 1,000 characters. */
export function AskForm({
  input,
  setInput,
  canSend,
  onSend,
}: {
  input: string
  setInput: (value: string) => void
  canSend: boolean
  onSend: () => void
}) {
  const { t } = useLanguage()
  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        onSend()
      }}
      className="glass mt-3 rounded-2xl p-2"
    >
      <label htmlFor="ask-input" className="sr-only">
        {t('ask.inputLabel')}
      </label>
      <div className="flex items-end gap-2">
        <textarea
          id="ask-input"
          value={input}
          maxLength={1000}
          rows={2}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault()
              onSend()
            }
          }}
          placeholder={t('ask.placeholder')}
          className="max-h-36 min-h-12 flex-1 resize-y bg-transparent px-3 py-2 text-sm outline-none"
        />
        <button
          type="submit"
          aria-label={t('ask.send')}
          disabled={!input.trim() || !canSend}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-clean-deep text-white dark:text-night disabled:opacity-40"
        >
          <ArrowUp size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="px-3 pb-1 text-right text-[11px] text-ink/65">{input.length}/1,000</div>
    </form>
  )
}
