import { useMemo, useState, type FormEvent } from 'react'
import { json, request, type Routine, type TrainingBlock, type TrainingBlockRescheduleResponse } from '../api'
import { Icon } from './Studio'

const todayLocal = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const showDate = (value: string, options: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  new Date(`${value}T12:00:00`).toLocaleDateString(undefined, options)

type ScheduleRow = { routineId: string; dayOffset: number }

export function TrainingBlocksPage({
  blocks,
  routines,
  busy,
  activeWorkoutId,
  onStart,
  onResume,
  onRefresh,
}: {
  blocks: TrainingBlock[]
  routines: Routine[]
  busy: boolean
  activeWorkoutId: string | null
  onStart: (sessionId: string) => void
  onResume: () => void
  onRefresh: () => Promise<void>
}) {
  const [name, setName] = useState('')
  const [weeks, setWeeks] = useState<4 | 6>(4)
  const [startDate, setStartDate] = useState(todayLocal)
  const [schedule, setSchedule] = useState<ScheduleRow[]>(() => routines[0] ? [{ routineId: routines[0].id, dayOffset: 0 }] : [])
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const [movingSessionId, setMovingSessionId] = useState<string | null>(null)
  const [moveDate, setMoveDate] = useState(todayLocal)
  const [pendingConfirmation, setPendingConfirmation] = useState<{ blockId: string; sessionId: string; date: string; response: TrainingBlockRescheduleResponse } | null>(null)
  const [savingMove, setSavingMove] = useState(false)
  const [movingError, setMovingError] = useState('')
  const orderedBlocks = useMemo(() => [...blocks].sort((a, b) => b.startDate.localeCompare(a.startDate)), [blocks])

  async function createBlock(event: FormEvent) {
    event.preventDefault()
    setError('')
    setCreating(true)
    try {
      await request<TrainingBlock>('/api/training-blocks', {
        method: 'POST',
        body: json({ name, weeks, startDate, weeklySchedule: schedule }),
      })
      setName('')
      await onRefresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this training block.')
    } finally {
      setCreating(false)
    }
  }

  async function moveSession(block: TrainingBlock, sessionId: string, date: string, confirmChanges = false, expectedScheduleVersion?: number) {
    setMovingError('')
    setSavingMove(true)
    try {
      const response = await request<TrainingBlockRescheduleResponse>(
        `/api/training-blocks/${block.id}/sessions/${sessionId}/reschedule`,
        {
          method: 'POST',
          body: json({ newDate: date, confirmChanges, expectedScheduleVersion }),
        },
      )
      if (response.confirmationRequired) {
        setPendingConfirmation({ blockId: block.id, sessionId, date, response })
      } else if (response.applied) {
        setPendingConfirmation(null)
        setMovingSessionId(null)
        await onRefresh()
      } else {
        setMovingError(response.message ?? 'The session dates were not changed.')
      }
    } catch (cause) {
      setMovingError(cause instanceof Error ? cause.message : 'Could not move this session.')
    } finally {
      setSavingMove(false)
    }
  }

  return (
    <div className={`training-blocks-page ${blocks.length ? 'has-training-blocks' : ''}`}>
      <section className="card training-block-create">
        <div className="section-top">
          <div>
            <p className="eyebrow">BUILD A SIMPLE PLAN</p>
            <h2>Put your routines in a block</h2>
          </div>
          <Icon name="blocks" size={22} />
        </div>
        {routines.length ? (
          <form onSubmit={createBlock} className="training-block-form">
            <label>Block name
              <input className="field" value={name} onChange={event => setName(event.target.value)} maxLength={100} required placeholder="Base strength" />
            </label>
            <div className="training-block-form-row">
              <label>Length
                <select className="field" value={weeks} onChange={event => setWeeks(Number(event.target.value) as 4 | 6)}>
                  <option value={4}>4 weeks</option>
                  <option value={6}>6 weeks</option>
                </select>
              </label>
              <label>First day of week 1
                <input className="field" type="date" value={startDate} onChange={event => setStartDate(event.target.value)} required />
              </label>
            </div>
            <div className="training-block-schedule-head">
              <div>
                <p className="eyebrow">WEEKLY ORDER</p>
                <p>Choose routines and days. The same order repeats each week.</p>
              </div>
              <button type="button" className="button-quiet" disabled={schedule.length >= 7} onClick={() => {
                const dayOffset = Array.from({ length: 7 }, (_, day) => day).find(day => !schedule.some(row => row.dayOffset === day))
                if (dayOffset !== undefined) setSchedule(rows => [...rows, { routineId: routines[0].id, dayOffset }])
              }}><Icon name="plus" size={15} /> Add day</button>
            </div>
            <div className="training-block-schedule-list">
              {schedule.map((row, index) => {
                const chosenDays = new Set(schedule.filter((_, rowIndex) => rowIndex !== index).map(item => item.dayOffset))
                return <div className="training-block-schedule-row" key={`${index}-${row.dayOffset}`}>
                  <label>Routine
                    <select className="field" value={row.routineId} onChange={event => setSchedule(rows => rows.map((item, rowIndex) => rowIndex === index ? { ...item, routineId: event.target.value } : item))}>
                      {routines.map(routine => <option key={routine.id} value={routine.id}>{routine.name}</option>)}
                    </select>
                  </label>
                  <label>Day
                    <select className="field" value={row.dayOffset} onChange={event => setSchedule(rows => rows.map((item, rowIndex) => rowIndex === index ? { ...item, dayOffset: Number(event.target.value) } : item))}>
                      {Array.from({ length: 7 }, (_, day) => day).map(day => {
                        const date = new Date(`${startDate}T12:00:00`)
                        date.setDate(date.getDate() + day)
                        return <option key={day} value={day} disabled={chosenDays.has(day)}>Day {day + 1} · {date.toLocaleDateString(undefined, { weekday: 'short' })}</option>
                      })}
                    </select>
                  </label>
                  <button type="button" className="icon-button training-block-remove" aria-label={`Remove session ${index + 1}`} disabled={schedule.length <= 1} onClick={() => setSchedule(rows => rows.filter((_, rowIndex) => rowIndex !== index))}><Icon name="close" size={16} /></button>
                </div>
              })}
            </div>
            {error && <p role="alert" className="training-block-error">{error}</p>}
            <p className="training-block-note">Week 1 starts on the date above. Each listed day repeats every seven days.</p>
            <button className="button-accent" disabled={busy || creating || !name.trim()}><Icon name="check" size={16} /> {creating ? 'Saving block…' : 'Create training block'}</button>
          </form>
        ) : (
          <div className="training-block-empty-routines">
            <p>Save a routine first. Blocks schedule your saved routines and leave their contents unchanged.</p>
          </div>
        )}
      </section>

      <div className="training-block-list">
        {orderedBlocks.length ? orderedBlocks.map(block => {
          const nextSession = block.sessions.find(session => session.id === block.nextSessionId)
          const canResume = Boolean(nextSession?.inProgress && nextSession.workoutSessionId === activeWorkoutId)
          return <section className="card training-block-card" key={block.id}>
            <div className="training-block-card-head">
              <div>
                <p className="eyebrow">{block.weeks}-WEEK TRAINING BLOCK</p>
                <h2>{block.name}</h2>
                <p>{showDate(block.startDate)} – {showDate(block.endDate, { month: 'short', day: 'numeric', year: 'numeric' })}</p>
              </div>
              <span className="training-block-progress"><strong>{block.completedSessions}</strong><span>of {block.totalSessions}<br />sessions</span></span>
            </div>
            <div className="training-block-progress-track" role="progressbar" aria-label={`${block.name} progress`} aria-valuemin={0} aria-valuemax={block.totalSessions} aria-valuenow={block.completedSessions}><span style={{ width: `${block.totalSessions ? block.completedSessions / block.totalSessions * 100 : 0}%` }} /></div>
            {nextSession && <div className="training-block-next">
              <div><p className="eyebrow">NEXT IN ORDER</p><strong>{nextSession.routineName}</strong><span>Week {nextSession.weekNumber} · {showDate(nextSession.scheduledDate)}</span></div>
              <button className="button-accent" disabled={(!nextSession.canStart && !canResume) || Boolean(activeWorkoutId && !canResume) || busy} onClick={() => canResume ? onResume() : onStart(nextSession.id)}><Icon name="play" size={15} /> {canResume ? 'Continue' : nextSession.inProgress ? 'In progress' : 'Start'}</button>
            </div>}
            {!nextSession && <p className="training-block-complete">All planned sessions are complete.</p>}
            <details className="training-block-details">
              <summary>View the full schedule</summary>
              {Array.from({ length: block.weeks }, (_, weekIndex) => {
                const sessions = block.sessions.filter(session => session.weekNumber === weekIndex + 1)
                return <div className="training-block-week" key={weekIndex}>
                  <p className="eyebrow">WEEK {weekIndex + 1}</p>
                  {sessions.map(session => <div className={`training-block-session ${session.completed ? 'is-complete' : ''}`} key={session.id}>
                    <div className="training-block-session-main">
                      <span className="training-block-session-status">{session.completed ? <Icon name="check" size={15} /> : `${session.programOrder + 1}`}</span>
                      <span><strong>{session.routineName}</strong><small>{showDate(session.scheduledDate)}</small></span>
                    </div>
                    {session.completed ? <span className="training-block-session-state">Completed</span> : session.inProgress ? <span className="training-block-session-state">In progress</span> : session.isNext ? <button type="button" className="text-link" onClick={() => { setMovingError(''); setPendingConfirmation(null); setMovingSessionId(movingSessionId === session.id ? null : session.id); setMoveDate(session.scheduledDate) }}>Move</button> : <span className="training-block-session-state">Upcoming</span>}
                    {movingSessionId === session.id && !session.completed && !session.inProgress && <div className="training-block-move-form">
                      <label>New local date<input className="field" type="date" value={moveDate} onChange={event => setMoveDate(event.target.value)} /></label>
                      <button className="button-quiet" disabled={savingMove || !moveDate} onClick={() => moveSession(block, session.id, moveDate)}>{savingMove ? 'Checking…' : 'Review move'}</button>
                    </div>}
                  </div>)}
                </div>
              })}
            </details>
          </section>
        }) : <section className="card training-block-no-blocks"><Icon name="blocks" size={26} /><h2>No training blocks yet</h2><p>Choose a few saved routines and repeat them in order across four or six weeks.</p></section>}
      </div>

      {pendingConfirmation && <div className="training-block-confirm-backdrop" role="presentation">
        <section className="card training-block-confirm" role="dialog" aria-modal="true" aria-labelledby="training-block-confirm-title">
          <p className="eyebrow">REVIEW DATE CHANGES</p>
          <h2 id="training-block-confirm-title">Keep the block in order?</h2>
          <p>Saving this move also shifts these pending sessions. Nothing changes until you confirm.</p>
          <ul>{pendingConfirmation.response.changes.map(change => <li key={change.sessionId}><strong>{change.routineName}</strong><span>{showDate(change.fromDate)} → {showDate(change.toDate)}{change.isRequestedSession ? ' · moved session' : ''}</span></li>)}</ul>
          {movingError && <p role="alert" className="training-block-error">{movingError}</p>}
          <div className="training-block-confirm-actions">
            <button className="button-quiet" disabled={savingMove} onClick={() => setPendingConfirmation(null)}>Cancel</button>
            <button className="button-accent" disabled={savingMove} onClick={() => {
              const block = blocks.find(item => item.id === pendingConfirmation.blockId)
              if (block) void moveSession(block, pendingConfirmation.sessionId, pendingConfirmation.date, true, pendingConfirmation.response.block.scheduleVersion)
            }}>{savingMove ? 'Saving…' : 'Confirm date changes'}</button>
          </div>
        </section>
      </div>}
      {movingError && !pendingConfirmation && <p role="alert" className="training-block-error">{movingError}</p>}
    </div>
  )
}
