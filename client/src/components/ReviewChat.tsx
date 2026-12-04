import { useEffect, useState, type FormEvent } from 'react'
import {
  json,
  request,
  type ReviewChatMessage,
  type ReviewChatSendResult,
  type ReviewConversationData,
  type ReviewConversationSummary,
  type ReviewSnapshot,
} from '../api'
import { Icon } from './Studio'

type ReviewChatProps = { onOpenEvidence: (sessionId: string) => void }
type DateRange = { startDate: string; endDate: string }

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function defaultRange(): DateRange {
  const end = new Date()
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate())
  start.setDate(start.getDate() - 6)
  return { startDate: localDate(start), endDate: localDate(end) }
}

function localZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

function rangeLabel(range: DateRange) {
  const start = new Date(`${range.startDate}T12:00:00`)
  const end = new Date(`${range.endDate}T12:00:00`)
  const formatter = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  return `${formatter.format(start)} – ${formatter.format(end)}`
}

function dayLabel(value: string) {
  const day = value.slice(0, 10)
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${day}T12:00:00`))
}

function conversationRange(value: ReviewConversationSummary): DateRange {
  return { startDate: value.startDate.slice(0, 10), endDate: value.endDate.slice(0, 10) }
}

function validSessionId(value: string | null): value is string {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))
}

export function ReviewChatPage({ onOpenEvidence }: ReviewChatProps) {
  const [range, setRange] = useState<DateRange>(defaultRange)
  const [draftRange, setDraftRange] = useState<DateRange>(range)
  const [snapshot, setSnapshot] = useState<ReviewSnapshot | null>(null)
  const [conversations, setConversations] = useState<ReviewConversationSummary[]>([])
  const [current, setCurrent] = useState<ReviewConversationData | null>(null)
  const [question, setQuestion] = useState('')
  const [rangeEditorOpen, setRangeEditorOpen] = useState(false)
  const [savedAndSuggestedOpen, setSavedAndSuggestedOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    const initial = defaultRange()
    const timeZoneId = localZone()
    Promise.all([
      request<ReviewSnapshot>(`/api/review/snapshot?startDate=${initial.startDate}&endDate=${initial.endDate}&timeZoneId=${encodeURIComponent(timeZoneId)}`),
      request<ReviewConversationSummary[]>('/api/review/conversations'),
    ]).then(([nextSnapshot, saved]) => {
      if (!live) return
      setSnapshot(nextSnapshot)
      setConversations(saved)
    }).catch((cause) => {
      if (live) setError(cause instanceof Error ? cause.message : 'Could not load your training review.')
    }).finally(() => {
      if (live) setLoading(false)
    })
    return () => { live = false }
  }, [])

  function setRangeDraft(next: DateRange) {
    setDraftRange(next)
    setRange(next)
  }

  async function applyRange(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!draftRange.startDate || !draftRange.endDate || draftRange.startDate > draftRange.endDate) {
      setError('Choose a valid start and end date.')
      return
    }
    const days = (new Date(`${draftRange.endDate}T12:00:00`).getTime() - new Date(`${draftRange.startDate}T12:00:00`).getTime()) / 86400000 + 1
    if (days > 31) {
      setError('Choose a range of 31 days or less.')
      return
    }
    setRange(draftRange)
    setLoading(true)
    try {
      const next = current
        ? await request<ReviewConversationData>(`/api/review/conversations/${current.conversation.id}/scope`, {
          method: 'PUT', body: json({ ...draftRange, timeZoneId: localZone() }),
        })
        : null
      if (next) {
        setCurrent(next)
        setSnapshot(next.snapshot)
      } else {
        setSnapshot(await request<ReviewSnapshot>(`/api/review/snapshot?startDate=${draftRange.startDate}&endDate=${draftRange.endDate}&timeZoneId=${encodeURIComponent(localZone())}`))
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update this review range.')
    } finally {
      setLoading(false)
    }
  }

  async function openConversation(id: string) {
    setError('')
    setLoading(true)
    try {
      const data = await request<ReviewConversationData>(`/api/review/conversations/${id}`)
      setCurrent(data)
      setSnapshot(data.snapshot)
      setRangeDraft(conversationRange(data.conversation))
      setQuestion('')
      setChatOpen(true)
      setSavedAndSuggestedOpen(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reopen that review.')
    } finally {
      setLoading(false)
    }
  }

  async function startNewChat() {
    const next = defaultRange()
    setCurrent(null)
    setRangeDraft(next)
    setRange(next)
    setQuestion('')
    setError('')
    setChatOpen(true)
    setLoading(true)
    try {
      setSnapshot(await request<ReviewSnapshot>(`/api/review/snapshot?startDate=${next.startDate}&endDate=${next.endDate}&timeZoneId=${encodeURIComponent(localZone())}`))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load your training review.')
    } finally {
      setLoading(false)
    }
  }

  async function removeConversation() {
    if (!current || !window.confirm('Delete this saved review and its conversation?')) return
    setError('')
    try {
      await request<null>(`/api/review/conversations/${current.conversation.id}`, { method: 'DELETE' })
      setConversations(items => items.filter(item => item.id !== current.conversation.id))
      await startNewChat()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete that review.')
    }
  }

  async function sendQuestion(value: string) {
    const text = value.trim()
    if (!text || sending) return
    setQuestion('')
    setError('')
    setSending(true)
    try {
      let conversation = current
      if (!conversation) {
        conversation = await request<ReviewConversationData>('/api/review/conversations', {
          method: 'POST', body: json({ ...range, timeZoneId: localZone() }),
        })
        setCurrent(conversation)
        setSnapshot(conversation.snapshot)
      }
      const result = await request<ReviewChatSendResult>(`/api/review/conversations/${conversation.conversation.id}/messages`, {
        method: 'POST', body: json({ question: text }),
      })
      setCurrent(result.conversation)
      setSnapshot(result.conversation.snapshot)
      setConversations(items => [result.conversation.conversation, ...items.filter(item => item.id !== result.conversation.conversation.id)])
      if (result.errorMessage) setError(result.errorMessage)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Your message could not be sent. The factual review is still available.')
    } finally {
      setSending(false)
    }
  }

  async function submitQuestion(event: FormEvent) {
    event.preventDefault()
    await sendQuestion(question)
  }

  const visibleMessages = current?.messages ?? []
  const activeRange = current ? conversationRange(current.conversation) : range
  const replacements = snapshot?.planComparisons.reduce((sum, item) => sum + item.replacements, 0) ?? 0
  const explicitSkips = snapshot?.planComparisons.reduce((sum, item) => sum + item.explicitSkips, 0) ?? 0
  const defaultScope = defaultRange()
  const askingLabel = activeRange.startDate === defaultScope.startDate && activeRange.endDate === defaultScope.endDate
    ? 'Ask about this week'
    : 'Ask about this range'

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-4 pb-8">
      <section className="card min-w-0 p-4 sm:p-5" aria-labelledby="snapshot-title">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <div>
            <p className="eyebrow">COMPUTED BY LIFT · NO AI NEEDED</p>
            <h2 id="snapshot-title" className="mt-1 text-lg font-black">Plan and logged activity</h2>
            <p className="mt-1 text-sm text-muted">{rangeLabel(activeRange)}</p>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2">
            <button className="button-primary min-h-11 shrink-0" type="button" aria-expanded={chatOpen} onClick={() => setChatOpen(value => !value)}>
              <Icon name={chatOpen ? 'close' : 'arrow'} size={16} />
              {chatOpen ? 'Hide chat' : askingLabel}
            </button>
            <button className="button-quiet min-h-11 shrink-0" type="button" aria-expanded={rangeEditorOpen} aria-controls="review-range-editor" onClick={() => setRangeEditorOpen(value => !value)}>
              {rangeEditorOpen ? 'Hide dates' : 'Change dates'}
            </button>
          </div>
        </div>
        <div id="review-range-editor" hidden={!rangeEditorOpen}>
          <form className="mt-4 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end" onSubmit={applyRange}>
            <label className="min-w-0 text-xs font-semibold text-muted">From
              <input className="field mt-1 min-h-11 w-full" aria-label="Review start date" type="date" value={draftRange.startDate} onChange={event => setDraftRange({ ...draftRange, startDate: event.target.value })} />
            </label>
            <label className="min-w-0 text-xs font-semibold text-muted">Through
              <input className="field mt-1 min-h-11 w-full" aria-label="Review end date" type="date" value={draftRange.endDate} onChange={event => setDraftRange({ ...draftRange, endDate: event.target.value })} />
            </label>
            <button className="button-quiet min-h-11" type="submit" disabled={loading}>Update range</button>
          </form>
        </div>
        {snapshot ? (
          <>
            <div className="mt-4 grid min-w-0 grid-cols-3 gap-3" aria-label="Weekly training summary">
              <div className="min-w-0"><strong className="text-2xl font-black">{snapshot.current.workouts}</strong><p className="mt-1 text-xs leading-5 text-muted">Completed sessions</p></div>
              <div className="min-w-0"><strong className="text-2xl font-black">{replacements}</strong><p className="mt-1 text-xs leading-5 text-muted">{replacements === 1 ? 'Swap' : 'Swaps'} recorded</p></div>
              <div className="min-w-0"><strong className="text-2xl font-black">{explicitSkips}</strong><p className="mt-1 text-xs leading-5 text-muted">Explicit skips</p></div>
            </div>
            <p className="mt-3 text-xs text-muted">Only completed sessions and explicitly recorded swaps or skips are counted. A gap in the log is not treated as a missed session.</p>
            <p className="mt-2 text-xs text-muted">Questions send a limited slice of training data to Cloudflare AI only when you ask.</p>
            {(snapshot.planComparisons.length > 0 || snapshot.workouts.length > 0) && (
              <details className="mt-4 border-t border-line pt-3">
                <summary className="cursor-pointer py-2 text-sm font-semibold">See session details</summary>
                {snapshot.planComparisons.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {snapshot.planComparisons.flatMap(plan => plan.movements.map((movement, index) => (
                      <div key={`${plan.sessionId}-${index}`} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl bg-paper px-3 py-2 text-sm">
                        <span className="min-w-0 break-words">{movement.planned}{movement.logged && movement.logged !== movement.planned ? ` → ${movement.logged}` : ''}</span>
                        <span className="shrink-0 text-xs text-muted">{movement.status} · {dayLabel(plan.date)}</span>
                      </div>
                    )))}
                  </div>
                )}
                {snapshot.workouts.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {snapshot.workouts.map(workout => (
                      <button key={workout.sessionId} className="flex min-h-12 w-full min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-paper px-3 py-2 text-left transition hover:bg-line/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-lime" onClick={() => onOpenEvidence(workout.sessionId)}>
                        <span className="min-w-0"><span className="font-bold">{workout.name}</span><span className="ml-2 text-xs text-muted">{dayLabel(workout.date)}</span></span>
                        <span className="shrink-0 text-xs text-muted">{workout.completedSets} completed sets</span>
                      </button>
                    ))}
                  </div>
                )}
              </details>
            )}
            {snapshot.current.workouts === 0 && <p className="mt-3 text-sm text-muted">No completed sessions are recorded in this range.</p>}
            {snapshot.planComparisons.length === 0 && <p className="mt-1 text-sm text-muted">No routine-based plan activity is recorded in this range.</p>}
          </>
        ) : <p className="mt-4 text-sm text-muted">{loading ? 'Loading the factual review…' : 'The factual review is unavailable right now.'}</p>}
      </section>

      {error && <p className="error-banner !mb-0" role="alert">{error}</p>}

      <section className="card min-w-0 p-4 sm:p-5" aria-label="Saved reviews and question ideas">
        <button className="flex min-h-11 w-full min-w-0 items-center justify-between gap-3 text-left" type="button" aria-expanded={savedAndSuggestedOpen} aria-controls="review-resources" onClick={() => setSavedAndSuggestedOpen(value => !value)}>
          <span className="min-w-0 font-bold">Saved reviews &amp; prompts</span>
          <span className="shrink-0 text-sm text-muted">{savedAndSuggestedOpen ? 'Hide' : `${conversations.length ? `${conversations.length} saved · ` : ''}Show`}</span>
        </button>
        <div id="review-resources" hidden={!savedAndSuggestedOpen} className="mt-3 border-t border-line pt-4">
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
              <label className="min-w-0 flex-1 text-xs font-semibold text-muted" htmlFor="saved-review">Saved conversations
                <select id="saved-review" className="field mt-1 min-h-11" value={current?.conversation.id ?? ''} onChange={event => event.target.value && void openConversation(event.target.value)}>
                  <option value="">{conversations.length ? 'Choose a saved review…' : 'No saved reviews yet'}</option>
                  {conversations.map(item => <option value={item.id} key={item.id}>{item.title.slice(0, 70)} · {rangeLabel(conversationRange(item))}</option>)}
                </select>
              </label>
              <div className="flex shrink-0 items-end gap-2">
                <button className="button-quiet min-h-11" onClick={() => void startNewChat()} type="button">New review</button>
                {current && <button className="button-quiet min-h-11" onClick={() => void removeConversation()} type="button" aria-label="Delete saved review">Delete</button>}
              </div>
            </div>
            <p className="mt-4 text-xs font-semibold text-muted">Suggested questions</p>
            <div className="mt-2 flex min-w-0 flex-wrap gap-2">
              {['How did I do against my plan?', 'What changed this week?', 'What did I complete in this range?'].map(starter => (
                <button key={starter} type="button" className="min-h-11 rounded-xl border border-line bg-paper px-3 py-2 text-left text-sm font-semibold transition hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-lime" disabled={sending || loading} onClick={() => { setChatOpen(true); setSavedAndSuggestedOpen(false); void sendQuestion(starter) }}>{starter}</button>
              ))}
            </div>
        </div>
      </section>

      {chatOpen && (
        <section className="card min-w-0 p-4 sm:p-5" aria-label="Review conversation">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
            <div>
              <p className="eyebrow">CONVERSATION</p>
              <h2 className="mt-1 text-lg font-black">{current ? current.conversation.title : 'Ask about your training'}</h2>
            </div>
            <span className="max-w-full break-words rounded-full bg-paper px-3 py-2 text-xs font-semibold text-muted">{rangeLabel(activeRange)}</span>
          </div>
          <details className="mt-3">
            <summary className="cursor-pointer py-2 text-xs font-semibold text-muted">How chat uses your data</summary>
            <p className="mt-2 text-xs leading-relaxed text-muted">When you send a question, LIFT sends it with a limited set of computed totals and relevant exercise/date facts to Cloudflare Workers AI. Workout notes and LIFT account identifiers are not included in the model context. The Cloudflare credential stays on LIFT’s server and is never sent to your browser.</p>
          </details>

          {visibleMessages.length > 0 && (
            <ol className="mt-4 space-y-3" aria-label="Saved conversation" aria-live="polite">
              {visibleMessages.map(message => <ChatMessage key={message.id} message={message} onOpenEvidence={onOpenEvidence} />)}
            </ol>
          )}

          {visibleMessages.length === 0 && <p className="mt-4 text-sm text-muted">Ask about completed training, routines, or stated goals. LIFT will answer from the selected range and your saved records.</p>}

          <form className="mt-4 flex min-w-0 items-end gap-2" onSubmit={submitQuestion}>
            <label className="sr-only" htmlFor="review-question">Ask about your training records</label>
            <textarea id="review-question" className="field min-h-12 min-w-0 flex-1 resize-y" rows={2} maxLength={1000} placeholder="Ask about your training records…" value={question} onChange={event => setQuestion(event.target.value)} disabled={sending || loading} />
            <button className="button-primary min-h-12 shrink-0 px-4" type="submit" disabled={!question.trim() || sending || loading} aria-label="Send question">
              {sending ? 'Sending…' : <><Icon name="arrow" size={18} /><span className="sr-only">Send question</span></>}
            </button>
          </form>
        </section>
      )}
    </div>
  )
}

function ChatMessage({ message, onOpenEvidence }: { message: ReviewChatMessage; onOpenEvidence: (sessionId: string) => void }) {
  if (message.role === 'event') return <li className="text-center text-xs text-muted">{message.content}</li>
  const user = message.role === 'user'
  return (
    <li className={`min-w-0 rounded-2xl p-3 sm:max-w-[88%] ${user ? 'ml-auto bg-accent text-[#18250b]' : 'bg-paper text-ink'}`}>
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.content}</p>
      {!user && message.evidence.some(item => validSessionId(item.sessionId)) && (
        <div className="mt-3 flex min-w-0 flex-wrap gap-2 border-t border-line/70 pt-2">
          {message.evidence.filter(item => validSessionId(item.sessionId)).map(item => (
            <button key={item.evidenceId} type="button" className="max-w-full rounded-lg px-2 py-1 text-left text-xs font-semibold text-muted underline decoration-line underline-offset-2 hover:text-ink" onClick={() => item.sessionId && onOpenEvidence(item.sessionId)}>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </li>
  )
}
