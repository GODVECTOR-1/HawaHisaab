'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Bot, UserRound } from 'lucide-react'
import { SourceBadge } from '@/components/hh'
import { api, errorCopy } from '@/lib/api'
import { useAppData } from '@/lib/app-data'
import type { AskResponse, FallbackReason, SourceInfo } from '@/lib/core/schemas'
import { useLanguage } from '@/lib/i18n'
import { badgeProps } from '@/lib/ui-format'

// Ask HawaHisaab (PRD F8): /api/ask with the session household; answers render as plain text with their sources.
// No chat history is stored on the server: the last 10 turns travel with each question.

type Message = { role: 'user' | 'model'; text: string; sources?: SourceInfo[]; failed?: boolean }
const BUSY: FallbackReason[] = ['limit', 'cap', 'upstream_busy']

export default function AskPage() {
  const { t, lang } = useLanguage()
  const { household, plan } = useAppData()
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [typing, setTyping] = useState(false)
  const [refusal, setRefusal] = useState<AskResponse['refusal']>(null)
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [messages, typing])

  const failure = (reason: FallbackReason | null) =>
    reason === 'unavailable'
      ? t('ask.unavailable')
      : reason && BUSY.includes(reason)
        ? t('today.aiBusy')
        : t('ask.failed')
  const send = async (value = input) => {
    const text = value.trim().slice(0, 1000)
    if (!text || typing || !household) return
    const history = messages
      .filter(m => !m.failed)
      .slice(-10)
      .map(m => ({ role: m.role, text: m.text.slice(0, 1000) }))
    setMessages(prev => [...prev, { role: 'user', text }])
    setInput('')
    setTyping(true)
    setRefusal(null)
    try {
      const res = await api.ask({ householdId: household.id, message: text, history, lang })
      setRefusal(res.refusal)
      setMessages(prev => [
        ...prev,
        res.answer === null
          ? { role: 'model', text: failure(res.fallbackReason), failed: true }
          : { role: 'model', text: res.answer, sources: res.sources },
      ])
    } catch (err) {
      setMessages(prev => [...prev, { role: 'model', text: errorCopy(err, t), failed: true }])
    } finally {
      setTyping(false)
    }
  }
  const suggestions = ['ask.suggestionPlay', 'ask.suggestionWalk', 'ask.suggestionWindow']

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-12rem)] max-w-3xl flex-col pt-2">
      <header className="sky-text">
        <p className="text-xs font-extrabold uppercase tracking-widest text-ink/65">{t('ask.eyebrow')}</p>
        <h1 className="mt-1 text-3xl font-extrabold">{t('ask.title')}</h1>
        <p className="mt-2 text-sm text-ink/65 dark:text-white/60">{t('ask.subtitle')}</p>
      </header>
      {plan && !plan.aiAvailable && (
        <div className="mt-5 rounded-2xl bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-extrabold">{t('ask.unavailable')}</p>
          <p className="mt-2">{plan.headline}</p>
        </div>
      )}
      <div
        className="glass mt-5 flex-1 space-y-4 overflow-y-auto rounded-3xl p-4"
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
      >
        {messages.length === 0 && (
          <div className="flex gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-clean/15">
              <Bot size={18} aria-hidden="true" />
            </span>
            <p className="rounded-2xl bg-ink/5 p-3 text-sm dark:bg-white/5">{t('ask.welcome')}</p>
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={`flex gap-3 ${message.role === 'user' ? 'justify-end' : ''}`}>
            {message.role === 'model' && (
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-clean/15">
                <Bot size={18} aria-hidden="true" />
              </span>
            )}
            <div
              className={`max-w-[85%] rounded-2xl p-3 text-sm leading-6 ${message.role === 'user' ? 'bg-clean-deep text-white dark:text-night' : message.failed ? 'bg-amber-50 text-amber-950' : 'bg-ink/5 dark:bg-white/5'}`}
            >
              <p className="whitespace-pre-wrap">{message.text}</p>
              {message.sources?.map(source => (
                <div key={source.name + source.observedAt} className="mt-2">
                  <SourceBadge {...badgeProps(source, lang)} />
                </div>
              ))}
            </div>
            {message.role === 'user' && (
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink/5 dark:bg-white/10">
                <UserRound size={17} aria-hidden="true" />
              </span>
            )}
          </div>
        ))}
        {typing && (
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-full bg-clean/15">
              <Bot size={18} aria-hidden="true" />
            </span>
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
        )}
        <div ref={endRef} />
      </div>
      {refusal && (
        <div className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950">
          <div className="flex flex-wrap gap-2">
            {suggestions.map(key => (
              <button
                key={key}
                type="button"
                onClick={() => void send(t(key))}
                className="min-h-11 rounded-full border border-amber-900/20 px-3 text-xs font-bold"
              >
                {t(key)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {messages.length === 0 &&
          suggestions.map(key => (
            <button
              key={key}
              type="button"
              onClick={() => void send(t(key))}
              className="glass-soft min-h-11 rounded-full px-4 text-left text-sm font-bold hover:bg-clean/10"
            >
              {t(key)}
            </button>
          ))}
      </div>
      <form
        onSubmit={e => {
          e.preventDefault()
          void send()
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
                void send()
              }
            }}
            placeholder={t('ask.placeholder')}
            className="max-h-36 min-h-12 flex-1 resize-y bg-transparent px-3 py-2 text-sm outline-none"
          />
          <button
            type="submit"
            aria-label={t('ask.send')}
            disabled={!input.trim() || typing || !household}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-clean-deep text-white dark:text-night disabled:opacity-40"
          >
            <ArrowUp size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="px-3 pb-1 text-right text-[11px] text-ink/65">{input.length}/1,000</div>
      </form>
    </div>
  )
}
