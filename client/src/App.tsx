import { useEffect, useState, type FormEvent } from 'react'
import {
  ApiError,
  json,
  request,
  type BodyweightEntry,
  type ExerciseDefinition,
  type ExerciseLibraryInput,
  type ExerciseKind,
  type ExerciseWeightBasis,
  type ExerciseWeightBasisPreview,
  type ExerciseProgress,
  type Routine,
  type RoutineInput,
  type Stats,
  type TrainingBlock,
  type WorkoutSession,
  type WorkoutLoggingSettings,
  type WorkoutPerformance,
  type WorkoutSet,
  type WorkoutSetInput,
  weightBasisLabel,
} from './api'

import { AppShell, type Page } from './components/AppShell'
import { Dashboard } from './components/Dashboard'
import {
  ActivityCalendar,
  Brand,
  Icon,
  Modal,
} from './components/Studio'
import { sessionDate } from './components/dates'
import { ReviewChatPage } from './components/ReviewChat'
import { TrainingBlocksPage } from './components/TrainingBlocks'
type Account = { email: string; workoutLoggingSettings: WorkoutLoggingSettings }
const defaultWorkoutLoggingSettings: WorkoutLoggingSettings = { showRpe: true, showRir: true }

const dateLabel = (value: string) =>
  new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(/^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value))

const localDateInput = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

const durationLabel = (seconds: number) => {
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const remainder = total % 60
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${minutes}:${String(remainder).padStart(2, '0')}`
}

function LiveDuration({ seconds }: { seconds: number }) {
  const [elapsed, setElapsed] = useState(seconds)
  useEffect(() => {
    const timer = window.setInterval(
      () => setElapsed((value) => value + 1),
      1000,
    )
    return () => window.clearInterval(timer)
  }, [])
  return <>{durationLabel(elapsed)}</>
}

function App() {
  const [account, setAccount] = useState<Account | null>(null)
  const [checking, setChecking] = useState(true)
  const [startupError, setStartupError] = useState(false)
  const [page, setPage] = useState<Page>('today')
  const [routines, setRoutines] = useState<Routine[]>([])
  const [trainingBlocks, setTrainingBlocks] = useState<TrainingBlock[]>([])
  const [active, setActive] = useState<WorkoutSession | null>(null)
  const [history, setHistory] = useState<WorkoutSession[]>([])
  const [focusedHistorySessionId, setFocusedHistorySessionId] = useState<string | null>(null)
  const [stats, setStats] = useState<Stats>({
    workouts: 0,
    weeklySets: 0,
    bests: [],
    personalRecords: [],
    sessionTonnageRecordKg: null,
  })
  const [exerciseLibrary, setExerciseLibrary] = useState<ExerciseDefinition[]>(
    [],
  )
  const [bodyweightEntries, setBodyweightEntries] = useState<BodyweightEntry[]>(
    [],
  )
  const [editing, setEditing] = useState<Routine | 'new' | null>(null)
  const [editingExercise, setEditingExercise] = useState<
    ExerciseDefinition | 'new' | null
  >(null)
  const [createForSession, setCreateForSession] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3200)
    return () => window.clearTimeout(timer)
  }, [notice])

  async function loadData() {
    const [
      nextRoutines,
      nextActive,
      nextHistory,
      nextStats,
      nextExercises,
      nextBodyweight,
      nextTrainingBlocks,
    ] = await Promise.all([
      request<Routine[]>('/api/routines'),
      request<WorkoutSession | null>('/api/sessions/active'),
      request<WorkoutSession[]>('/api/sessions/history'),
      request<Stats>('/api/stats'),
      request<ExerciseDefinition[]>('/api/exercises'),
      request<BodyweightEntry[]>('/api/bodyweight'),
      request<TrainingBlock[]>('/api/training-blocks'),
    ])
    setRoutines(nextRoutines)
    setActive(nextActive)
    setHistory(nextHistory)
    setStats(nextStats)
    setExerciseLibrary(nextExercises)
    setBodyweightEntries(nextBodyweight)
    setTrainingBlocks(nextTrainingBlocks)
  }

  useEffect(() => {
    request<Account>('/api/me')
      .then(async (me) => {
        setAccount(me)
        await loadData()
      })
      .catch((cause) => {
        if (!(cause instanceof ApiError && cause.status === 401))
          setStartupError(true)
        setAccount(null)
      })
      .finally(() => setChecking(false))
  }, [])

  async function run(action: () => Promise<void>) {
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function signedIn() {
    setAccount(await request<Account>('/api/me'))
    await loadData()
    setPage('today')
  }

  async function signOut() {
    await run(async () => {
      await request<null>('/api/auth/logout', { method: 'POST' })
      setAccount(null)
      setActive(null)
      setRoutines([])
      setTrainingBlocks([])
      setHistory([])
      setExerciseLibrary([])
      setBodyweightEntries([])
      setAccount(null)
    })
  }

  async function saveWorkoutLoggingSettings(settings: WorkoutLoggingSettings) {
    await run(async () => {
      const saved = await request<WorkoutLoggingSettings>('/api/me/workout-settings', {
        method: 'PUT',
        body: json(settings),
      })
      setAccount(current => current ? { ...current, workoutLoggingSettings: saved } : current)
    })
  }

  async function saveRoutine(input: RoutineInput) {
    await run(async () => {
      const current = editing
      await request<Routine>(
        current && current !== 'new'
          ? `/api/routines/${current.id}`
          : '/api/routines',
        {
          method: current && current !== 'new' ? 'PUT' : 'POST',
          body: json(input),
        },
      )
      await loadData()
      setEditing(null)
      setPage('routines')
    })
  }

  async function saveExercise(input: ExerciseLibraryInput) {
    await run(async () => {
      const current = editingExercise
      const saved = await request<ExerciseDefinition>(
        current && current !== 'new'
          ? `/api/exercises/${current.id}`
          : '/api/exercises',
        {
          method: current && current !== 'new' ? 'PUT' : 'POST',
          body: json(input),
        },
      )
      if (createForSession && current === 'new') {
        const session = await request<WorkoutSession>(
          `/api/sessions/${createForSession}/exercises`,
          { method: 'POST', body: json({ exerciseId: saved.id, sets: 3 }) },
        )
        setActive(session)
      }
      await loadData()
      setEditingExercise(null)
      setCreateForSession(null)
    })
  }

  async function updateSessionMovement(
    sessionId: string,
    input: { slotId: string | null; exerciseId: string | null; sets?: number; confirmCorrection?: boolean; skip?: boolean },
  ) {
    await run(async () => {
      const updated = await request<WorkoutSession>(
        `/api/sessions/${sessionId}/exercises`,
        { method: 'POST', body: json(input) },
      )
      if (active?.id === sessionId) setActive(updated)
      else await loadData()
    })
  }

  async function deleteExercise(exercise: ExerciseDefinition) {
    if (
      !window.confirm(
        `Remove “${exercise.name}” from your exercise library? Routine and history names will be kept.`,
      )
    )
      return
    await run(async () => {
      await request<null>(`/api/exercises/${exercise.id}`, { method: 'DELETE' })
      await loadData()
    })
  }

  async function saveBodyweight(
    id: string | null,
    value: { weightKg: number; measuredOn: string },
  ) {
    await request<BodyweightEntry>(
      id ? `/api/bodyweight/${id}` : '/api/bodyweight',
      {
        method: id ? 'PUT' : 'POST',
        body: json(value),
      },
    )
    await loadData()
  }

  async function deleteBodyweight(entry: BodyweightEntry) {
    if (
      !window.confirm(
        `Delete the ${entry.weightKg} kg entry from ${entry.measuredOn}?`,
      )
    )
      return
    await run(async () => {
      await request<null>(`/api/bodyweight/${entry.id}`, { method: 'DELETE' })
      await loadData()
    })
  }

  async function deleteRoutine(routine: Routine) {
    if (
      !window.confirm(
        `Delete “${routine.name}”? Your workout history will stay saved.`,
      )
    )
      return
    await run(async () => {
      await request<null>(`/api/routines/${routine.id}`, { method: 'DELETE' })
      await loadData()
    })
  }

  async function startWorkout(routine: Routine) {
    await run(async () => {
      await request<WorkoutSession>('/api/sessions', {
        method: 'POST',
        body: json({ routineId: routine.id }),
      })
      await loadData()
      setPage('today')
    })
  }

  async function startPlannedSession(blockSessionId: string) {
    await run(async () => {
      await request<WorkoutSession>('/api/sessions', {
        method: 'POST',
        body: json({ blockSessionId }),
      })
      await loadData()
      setPage('today')
    })
  }

  async function chooseExercise(
    sessionId: string,
    workoutExerciseId: string,
    exerciseId: string,
  ) {
    await run(async () => {
      const updated = await request<WorkoutSession>(
        `/api/sessions/${sessionId}/exercises/${workoutExerciseId}/choice`,
        { method: 'PUT', body: json({ exerciseId }) },
      )
      if (active?.id === sessionId) setActive(updated)
      else await loadData()
    })
  }

  async function saveSet(
    sessionId: string,
    setId: string,
    value: WorkoutSetInput,
  ) {
    await run(async () => {
      setActive(
        await request<WorkoutSession>(
          `/api/sessions/${sessionId}/sets/${setId}`,
          {
            method: 'PUT',
            body: json(value),
          },
        ),
      )
    })
  }

  async function saveNotes(sessionId: string, notes: string) {
    await run(async () => {
      await request<null>(`/api/sessions/${sessionId}/notes`, {
        method: 'PUT',
        body: json({ notes }),
      })
      await loadData()
    })
  }

  async function finishWorkout(
    sessionId: string,
    notes: string,
    rating: number | null,
    ratingNote: string,
  ) {
    await run(async () => {
      if (notes !== active?.notes) {
        await request<null>(`/api/sessions/${sessionId}/notes`, {
          method: 'PUT',
          body: json({ notes }),
        })
      }
      await request<null>(`/api/sessions/${sessionId}/rating`, {
        method: 'PUT',
        body: json({ rating, note: ratingNote }),
      })
      await request<WorkoutSession>(`/api/sessions/${sessionId}/finish`, {
        method: 'POST',
      })
      await loadData()
      setPage('history')
      setNotice('Session complete. Another step forward.')
    })
  }

  async function discardWorkout(sessionId: string) {
    if (!window.confirm('Discard this workout and its logged sets?')) return
    await run(async () => {
      await request<null>(`/api/sessions/${sessionId}`, { method: 'DELETE' })
      await loadData()
    })
  }

  async function openReviewEvidence(sessionId: string) {
    await run(async () => {
      const session = await request<WorkoutSession>(`/api/sessions/${sessionId}/history`)
      setHistory(current => [session, ...current.filter(item => item.id !== session.id)])
      setFocusedHistorySessionId(session.id)
      setPage('history')
      window.scrollTo({ top: 0, behavior: 'instant' })
    })
  }

  if (checking)
    return (
      <div className="loading-screen">
        <div className="loading-brand">
          <Brand />
        </div>
        <div className="loading-track">
          <span />
        </div>
        <p>Getting your training space ready</p>
      </div>
    )
  if (startupError)
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="card max-w-md p-8 text-center">
          <h1 className="text-2xl font-black">Could not connect to LIFT</h1>
          <p className="mt-3 text-sm text-muted">
            Check that the API and database are running, then try again.
          </p>
          <button
            className="button-primary mt-6"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      </div>
    )
  if (!account) return <AuthScreen onSignedIn={signedIn} />

  return (
    <AppShell
      page={page}
      email={account.email}
      hasActive={Boolean(active)}
      busy={busy}
      onNavigate={setPage}
      onNew={() => {
        setError('')
        setEditing('new')
      }}
      onSignOut={signOut}
      overlays={
        <>
          {notice && (
            <div className="success-toast" role="status">
              <span>
                <Icon name="check" size={18} />
              </span>
              {notice}
              <button
                aria-label="Dismiss notification"
                onClick={() => setNotice('')}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          )}
          {editing && (
            <RoutineEditor
              routine={editing === 'new' ? null : editing}
              busy={busy}
              error={error}
              library={exerciseLibrary}
              onClose={() => {
                setEditing(null)
                setError('')
              }}
              onSave={saveRoutine}
            />
          )}
          {editingExercise && (
            <ExerciseEditor
              exercise={editingExercise === 'new' ? null : editingExercise}
              busy={busy}
              error={error}
              onClose={() => {
                setEditingExercise(null)
                setCreateForSession(null)
                setError('')
              }}
              onSave={saveExercise}
            />
          )}
        </>
      }
    >
      {error && !editing && !editingExercise && (
        <div role="alert" className="error-banner">
          {error}
        </div>
      )}
      {page === 'today' && (
        <TodayPage
          active={active}
          exerciseLibrary={exerciseLibrary}
          routines={routines}
          trainingBlocks={trainingBlocks}
          stats={stats}
          history={history}
          settings={account?.workoutLoggingSettings ?? defaultWorkoutLoggingSettings}
          busy={busy}
          onNavigate={setPage}
          onStart={startWorkout}
          onStartBlockSession={startPlannedSession}
          onNew={() => setEditing('new')}
          onSaveSet={saveSet}
          onSaveNotes={saveNotes}
          onChooseExercise={chooseExercise}
          onFinish={finishWorkout}
          onDiscard={discardWorkout}
          onUpdateMovement={updateSessionMovement}
          onCreateExercise={(sessionId) => {
            setError('')
            setCreateForSession(sessionId)
            setEditingExercise('new')
          }}
        />
      )}
      {page === 'routines' && (
        <RoutinesPage
          routines={routines}
          busy={busy}
          hasActive={Boolean(active)}
          onStart={startWorkout}
          onEdit={setEditing}
          onDelete={deleteRoutine}
          onNew={() => setEditing('new')}
        />
      )}
      {page === 'blocks' && (
        <TrainingBlocksPage
          blocks={trainingBlocks}
          routines={routines}
          busy={busy}
          activeWorkoutId={active?.id ?? null}
          onStart={startPlannedSession}
          onResume={() => setPage('today')}
          onRefresh={loadData}
        />
      )}
      {page === 'exercises' && (
        <ExercisesPage
          exercises={exerciseLibrary}
          onNew={() => setEditingExercise('new')}
          onEdit={setEditingExercise}
          onDelete={deleteExercise}
        />
      )}
      {page === 'review' && <ReviewChatPage onOpenEvidence={openReviewEvidence} />}
      {page === 'progress' && (
        <ProgressPage
          stats={stats}
          entries={bodyweightEntries}
          exercises={exerciseLibrary}
          history={history}
          onSave={saveBodyweight}
          onDelete={deleteBodyweight}
        />
      )}
      {page === 'history' && <HistoryPage history={history} exerciseLibrary={exerciseLibrary} onRefresh={loadData} focusedSessionId={focusedHistorySessionId} />}
      {page === 'settings' && account && (
        <WorkoutLoggingSettingsPage
          settings={account.workoutLoggingSettings ?? defaultWorkoutLoggingSettings}
          busy={busy}
          onSave={saveWorkoutLoggingSettings}
        />
      )}
    </AppShell>
  )
}

function AuthScreen({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (mode === 'register')
        await request<unknown>('/register', {
          method: 'POST',
          body: json({ email, password }),
        })
      await request<unknown>('/login?useCookies=true', {
        method: 'POST',
        body: json({ email, password }),
      })
      await onSignedIn()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign in.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-layout">
      <section className="auth-art">
        <div className="brand-lockup">
          <Brand />
        </div>
        <div className="auth-statement">
          <span className="hero-label">
            <span /> TRAINING TRACKER
          </span>
          <h1>
            Plan your
            <br />
            <em>training.</em>
          </h1>
          <p>
            Keep routines, workouts, and progress in one place.
          </p>
        </div>
        <div className="auth-art-footer">
          <span>TRAINING, TRACKED.</span>
          <span>EST. 2026 ↗</span>
        </div>
      </section>
      <section className="auth-panel">
        <div className="auth-panel-label">
          <Icon name="target" size={16} />
          <span>PERSONAL TRAINING TRACKER</span>
        </div>
        <form onSubmit={submit} className="auth-form">
          <p className="eyebrow mb-3">Welcome to LIFT</p>
          <h2 className="text-3xl font-black tracking-tight">
            {mode === 'login' ? 'Sign in' : 'Create an account'}
          </h2>
          <p className="mt-2 text-sm text-muted">
            {mode === 'login'
              ? 'Pick up where you left off.'
              : 'Create an account to save your training data.'}
          </p>
          {error && (
            <div
              role="alert"
              className="mt-5 rounded-lg bg-red-400/10 p-3 text-sm text-red-300"
            >
              {error}
            </div>
          )}
          <label className="mt-7 block text-sm font-semibold">
            Email address
            <input
              className="field mt-2"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          <label className="mt-5 block text-sm font-semibold">
            Password
            <input
              className="field mt-2"
              type="password"
              autoComplete={
                mode === 'login' ? 'current-password' : 'new-password'
              }
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
            />
          </label>
          {mode === 'register' && (
            <p className="mt-2 text-xs text-muted">
              Use 8+ characters with uppercase, lowercase, number and symbol.
            </p>
          )}
          <button className="button-primary mt-7 w-full" disabled={busy}>
            {busy
              ? 'One moment…'
              : mode === 'login'
                ? 'Sign in'
                : 'Create account'}
          </button>
          <p className="mt-6 text-center text-sm text-muted">
            {mode === 'login' ? 'New to LIFT?' : 'Already have an account?'}{' '}
            <button
              type="button"
              className="font-bold text-ink underline underline-offset-4"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login')
                setError('')
              }}
            >
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        </form>
        <p className="auth-footnote">
          <span /> Your routines. Your records. All in one place.
        </p>
      </section>
    </div>
  )
}

function TodayPage({
  active,
  exerciseLibrary,
  routines,
  trainingBlocks,
  stats,
  history,
  settings,
  busy,
  onStart,
  onStartBlockSession,
  onNew,
  onNavigate,
  onSaveSet,
  onSaveNotes,
  onChooseExercise,
  onFinish,
  onDiscard,
  onUpdateMovement,
  onCreateExercise,
}: {
  active: WorkoutSession | null
  exerciseLibrary: ExerciseDefinition[]
  routines: Routine[]
  trainingBlocks: TrainingBlock[]
  stats: Stats
  history: WorkoutSession[]
  settings: WorkoutLoggingSettings
  busy: boolean
  onStart: (routine: Routine) => void
  onStartBlockSession: (sessionId: string) => void
  onNew: () => void
  onNavigate: (page: Page) => void
  onSaveSet: (sessionId: string, setId: string, value: WorkoutSetInput) => void
  onSaveNotes: (sessionId: string, notes: string) => void
  onChooseExercise: (
    sessionId: string,
    workoutExerciseId: string,
    exerciseId: string,
  ) => void
  onFinish: (
    id: string,
    notes: string,
    rating: number | null,
    ratingNote: string,
  ) => void
  onDiscard: (id: string) => void
  onUpdateMovement: (sessionId: string, input: { slotId: string | null; exerciseId: string | null; sets?: number; confirmCorrection?: boolean; skip?: boolean }) => void
  onCreateExercise: (sessionId: string) => void
}) {
  return (
    <Dashboard
      routines={routines}
      trainingBlocks={trainingBlocks}
      stats={stats}
      history={history}
      active={active}
      busy={busy}
      onStart={onStart}
      onStartBlockSession={onStartBlockSession}
      onNew={onNew}
      onNavigate={onNavigate}
      workout={
        active && (
          <WorkoutPanel
            key={active.id}
            session={active}
            exerciseLibrary={exerciseLibrary}
            busy={busy}
            onSaveSet={onSaveSet}
            onSaveNotes={onSaveNotes}
            onChooseExercise={onChooseExercise}
            onFinish={onFinish}
            onDiscard={onDiscard}
            onUpdateMovement={onUpdateMovement}
            onCreateExercise={onCreateExercise}
            settings={settings}
          />
        )
      }
    />
  )
}

function WorkoutPanel({
  session,
  exerciseLibrary,
  busy,
  onSaveSet,
  onSaveNotes,
  onChooseExercise,
  onFinish,
  onDiscard,
  onUpdateMovement,
  onCreateExercise,
  settings,
}: {
  session: WorkoutSession
  exerciseLibrary: ExerciseDefinition[]
  busy: boolean
  onSaveSet: (sessionId: string, setId: string, value: WorkoutSetInput) => void
  onSaveNotes: (sessionId: string, notes: string) => void
  onChooseExercise: (
    sessionId: string,
    workoutExerciseId: string,
    exerciseId: string,
  ) => void
  onFinish: (
    id: string,
    notes: string,
    rating: number | null,
    ratingNote: string,
  ) => void
  onDiscard: (id: string) => void
  onUpdateMovement: (sessionId: string, input: { slotId: string | null; exerciseId: string | null; sets?: number; confirmCorrection?: boolean; skip?: boolean }) => void
  onCreateExercise: (sessionId: string) => void
  settings: WorkoutLoggingSettings
}) {
  const [notes, setNotes] = useState(session.notes)
  const [rating, setRating] = useState(session.rating?.toString() ?? '')
  const [ratingNote, setRatingNote] = useState(session.ratingNote)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerSlotId, setPickerSlotId] = useState<string | null>(null)
  const [selectedExerciseId, setSelectedExerciseId] = useState('')
  const [newSetCount, setNewSetCount] = useState('3')
  const performanceKey = session.exercises
    .filter(exercise => !exercise.skipped)
    .map(exercise => `${exercise.id}:${exercise.exerciseId ?? `${exercise.kind}:${exercise.name.trim().toLocaleLowerCase()}`}`)
    .join('|')
  const [performanceResult, setPerformanceResult] = useState<{ key: string; data: WorkoutPerformance | null } | null>(null)
  const performance = performanceResult?.key === performanceKey ? performanceResult.data : null
  const performanceLoading = performanceResult?.key !== performanceKey
  useEffect(() => {
    let current = true
    request<WorkoutPerformance>(`/api/sessions/${session.id}/performance`)
      .then(result => { if (current) setPerformanceResult({ key: performanceKey, data: result }) })
      .catch(() => { if (current) setPerformanceResult({ key: performanceKey, data: null }) })
    return () => { current = false }
  }, [session.id, performanceKey])
  const completed = session.exercises
    .flatMap((x) => x.sets)
    .filter((x) => x.completed).length
  const visibleExercises = session.exercises
  const total = visibleExercises.reduce((sum, x) => sum + (x.skipped ? 0 : x.sets.length), 0)
  const displayGroups: {
    groupId: string | null
    groupType: WorkoutSession['exercises'][number]['groupType']
    exercises: WorkoutSession['exercises']
    indexes: number[]
  }[] = []
  const groupsById = new Map<string, (typeof displayGroups)[number]>()
  visibleExercises.forEach((exercise, index) => {
    if (!exercise.groupId) {
      displayGroups.push({
        groupId: null,
        groupType: null,
        exercises: [exercise],
        indexes: [index],
      })
      return
    }
    let group = groupsById.get(exercise.groupId)
    if (!group) {
      group = {
        groupId: exercise.groupId,
        groupType: exercise.groupType,
        exercises: [],
        indexes: [],
      }
      groupsById.set(exercise.groupId, group)
      displayGroups.push(group)
    }
    group.exercises.push(exercise)
    group.indexes.push(index)
  })

  const exerciseCard = (
    exercise: WorkoutSession['exercises'][number],
    index: number,
  ) => (
    <div
      id={`workout-exercise-${exercise.id}`}
      className="card workout-exercise scroll-mt-6 p-5 md:p-6"
      key={exercise.id}
    >
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-paper text-xs font-black">
          {index + 1}
        </span>
        <div>
          <h3 className="text-lg font-black">{exercise.name}</h3>
          {exercise.skipped && <p className="mt-1 text-xs font-bold text-muted">Skipped from this workout</p>}
          <p className="mt-1 text-xs font-semibold capitalize text-muted">
            {exercise.section === 'warmup'
              ? 'Warm-up'
              : exercise.section === 'cooldown'
                ? 'Cool-down'
                : 'Working sets'}
            {exercise.targetTempo
              ? ` · Target tempo ${exercise.targetTempo}`
              : ''}
            {exercise.kind === 'strength'
              ? ` · Logging ${weightBasisLabel(exercise.weightBasis)}`
              : ''}
            {exercise.oneRepMaxKg
              ? ` · Entered 1RM ${exercise.oneRepMaxKg} kg (${weightBasisLabel(exercise.oneRepMaxWeightBasis)})`
              : ''}
            {exercise.kind === 'cardio' &&
            exercise.targetHeartRateMin != null &&
            exercise.targetHeartRateMax != null
              ? ` · Target HR ${exercise.targetHeartRateMin}–${exercise.targetHeartRateMax} bpm`
              : ''}
            {exercise.kind === 'cardio' &&
            exercise.targetResistanceLevel != null
              ? ` · Target resistance ${exercise.targetResistanceLevel}`
              : ''}
            {exercise.kind === 'cardio' && exercise.targetRpm != null
              ? ` · Target ${exercise.targetRpm} RPM`
              : ''}
            {exercise.exerciseId && exercise.name !== exercise.slotName
              ? ` · Planned ${exercise.slotName}`
              : ''}
          </p>
        </div>
      </div>
      {!exercise.skipped && (
        <WorkoutPreviousPerformance
          exercise={exercise}
          performance={performance?.exercises.find(item => item.workoutExerciseId === exercise.id) ?? null}
          loading={performanceLoading}
        />
      )}
      {!exercise.skipped && exercise.options.length > 1 && (
        <label className="mb-4 block max-w-md text-xs font-semibold text-muted">
          Choose your exercise for this workout
          <select
            className="field mt-1"
            value={exercise.exerciseId ?? ''}
            onChange={(event) => {
              if (event.target.value)
                onChooseExercise(session.id, exercise.id, event.target.value)
            }}
            disabled={busy}
          >
            <option value="" disabled>
              Select an option
            </option>
            {exercise.options.map((option) => (
              <option key={option.id} value={option.exerciseId ?? ''}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!exercise.skipped && !exercise.exerciseId && (
        <p className="mb-3 rounded-lg bg-amber-400/10 px-3 py-2 text-sm text-amber-300">
          Choose an exercise option to unlock set logging.
        </p>
      )}
      <div className="space-y-2">
        {exercise.sets.map((set) => (
          <SetRow
            key={`${exercise.exerciseId}:${set.id}`}
            set={set}
            kind={exercise.kind}
            weightBasis={set.weightKg != null || set.completed ? set.weightBasis : exercise.weightBasis}
            oneRepMaxKg={exercise.oneRepMaxKg}
            targetHeartRateMin={exercise.targetHeartRateMin}
            targetHeartRateMax={exercise.targetHeartRateMax}
            targetResistanceLevel={exercise.targetResistanceLevel}
            targetRpm={exercise.targetRpm}
            isActiveLogger
            showRpe={settings.showRpe}
            showRir={settings.showRir}
            busy={busy}
            disabled={!exercise.exerciseId}
            onSave={(value) => onSaveSet(session.id, set.id, value)}
          />
        ))}
      </div>
      {exercise.routineSlotId && (
        <div className="mt-4 flex flex-wrap gap-2">
          {exercise.skipped ? <button type="button" className="button-quiet min-h-11" disabled={busy} onClick={() => onUpdateMovement(session.id, { slotId: exercise.id, exerciseId: null, skip: false })}>Restore exercise</button> : <>
            <button type="button" className="button-quiet min-h-11" disabled={busy} onClick={() => onUpdateMovement(session.id, { slotId: exercise.id, exerciseId: null })}>Skip exercise</button>
            <button type="button" className="button-quiet min-h-11" disabled={busy} onClick={() => { setPickerSlotId(exercise.id); setSelectedExerciseId(''); setPickerOpen(true) }}>Replace exercise</button>
          </>}
        </div>
      )}
    </div>
  )

  return (
    <div className="space-y-5">
      <div className="session-hero">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[.16em] text-accent">
              Workout in progress <span className="session-live-dot" />
            </p>
            <h2 className="text-3xl font-black tracking-tight">
              {session.name}
            </h2>
            <p className="mt-2 text-sm text-white/60">
              Started {dateLabel(session.startedAt)} ·{' '}
              <LiveDuration seconds={session.durationSeconds} />
            </p>
          </div>
          <div className="session-completion">
            <svg viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="27" />
              <circle
                cx="32"
                cy="32"
                r="27"
                pathLength="100"
                strokeDasharray="100"
                strokeDashoffset={100 - (total ? (completed / total) * 100 : 0)}
              />
            </svg>
            <span>
              <strong>
                {completed}
                <small>/{total}</small>
              </strong>
              <span>sets complete</span>
            </span>
          </div>
        </div>
        <div className="mt-6 h-2 overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full rounded-full bg-accent transition-all"
            style={{ width: `${total ? (completed / total) * 100 : 0}%` }}
          />
        </div>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-white/75">
          <span>{session.metrics.totalReps} total reps</span>
          <span>
            Tonnage:{' '}
            {session.metrics.tonnageKg == null
              ? '—'
              : `${session.metrics.tonnageKg.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg${!session.metrics.tonnageComplete ? ' · partial' : ''}`}
          </span>
        </div>
      </div>
      <div className="workout-tools">
        <span>
          <Icon name="exercise" size={16} /> {session.exercises.length}{' '}
          movements
        </span>
        <RestTimer />
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="button-accent min-h-12" onClick={() => { setPickerSlotId(null); setSelectedExerciseId(''); setPickerOpen(true) }} disabled={busy}>Add exercise</button>
      </div>
      {displayGroups.map((group) =>
        group.groupId ? (
          <section
            className="rounded-2xl border border-accent/50 bg-paper p-3 md:p-4"
            key={group.groupId}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 px-2 py-2">
              <div>
                <p className="eyebrow">{group.groupType ?? 'Exercise group'}</p>
                <p className="mt-1 text-xs text-muted">
                  Alternate between these movements. Save each set before
                  switching.
                </p>
              </div>
              <nav
                className="flex flex-wrap gap-2"
                aria-label={`${group.groupType ?? 'Exercise'} navigation`}
              >
                {group.exercises.map((exercise, index) => (
                  <a
                    className="button-quiet !px-3 !py-2"
                    href={`#workout-exercise-${exercise.id}`}
                    key={exercise.id}
                  >
                    {group.indexes[index] + 1} ·{' '}
                    {exercise.slotName}
                  </a>
                ))}
              </nav>
            </div>
            <div className="mt-2 space-y-3">
              {group.exercises.map((exercise, index) =>
                exerciseCard(exercise, group.indexes[index]),
              )}
            </div>
          </section>
        ) : (
          exerciseCard(group.exercises[0], group.indexes[0])
        ),
      )}
      <div className="card p-5 md:p-6">
        <label className="block text-sm font-bold" htmlFor="workout-notes">
          Workout notes
        </label>
        <textarea
          id="workout-notes"
          className="field mt-3 min-h-28 resize-y"
          maxLength={2000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="How did it feel?"
        />
        <button
          className="button-quiet mt-3"
          disabled={busy || notes === session.notes}
          onClick={() => onSaveNotes(session.id, notes)}
        >
          Save notes
        </button>
      </div>
      <div className="card grid gap-4 p-5 md:grid-cols-[200px_minmax(0,1fr)] md:items-end">
        <label className="block text-sm font-bold">
          Session rating{' '}
          <span className="font-normal text-muted">(optional)</span>
          <select
            className="field mt-2"
            value={rating}
            onChange={(event) => setRating(event.target.value)}
          >
            <option value="">Skip rating</option>
            {[1, 2, 3, 4, 5].map((value) => (
              <option value={value} key={value}>
                {value} / 5
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-bold">
          Session reflection{' '}
          <span className="font-normal text-muted">(optional)</span>
          <input
            className="field mt-2"
            maxLength={500}
            value={ratingNote}
            onChange={(event) => setRatingNote(event.target.value)}
            placeholder="Energy, mood, anything to remember"
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="button-accent"
          disabled={busy || completed === 0}
          onClick={() =>
            onFinish(
              session.id,
              notes,
              rating === '' ? null : Number(rating),
              ratingNote,
            )
          }
        >
          Finish workout
        </button>
        <button
          className="px-3 py-2 text-sm font-semibold text-muted hover:text-red-300"
          disabled={busy}
          onClick={() => onDiscard(session.id)}
        >
          Discard workout
        </button>
      </div>
      {pickerOpen && (
        <Modal label={pickerSlotId ? 'Replace planned exercise' : 'Add workout exercise'} onClose={() => setPickerOpen(false)}>
          <div className="editor-form">
            <div className="flex items-start justify-between gap-4"><div><p className="eyebrow mb-2">Workout exercise</p><h2 className="text-2xl font-black">{pickerSlotId ? 'Replace exercise' : 'Add exercise'}</h2></div><button type="button" className="min-h-11 min-w-11" aria-label="Close" onClick={() => setPickerOpen(false)}><Icon name="close" /></button></div>
            {exerciseLibrary.length ? <label className="mt-6 block text-sm font-bold">Choose from your library<select className="field mt-2 min-h-12" value={selectedExerciseId} onChange={event => setSelectedExerciseId(event.target.value)}><option value="">Choose an exercise</option>{exerciseLibrary.map(exercise => <option key={exercise.id} value={exercise.id}>{exercise.name} · {exercise.kind === 'strength' ? 'Loaded strength' : exercise.kind === 'bodyweight' ? 'Bodyweight' : 'Cardio'}</option>)}</select></label> : <p className="mt-6 text-sm text-muted">Add an exercise to your library to start logging it.</p>}
            {!pickerSlotId && <label className="mt-4 block text-sm font-bold">Sets<input className="field mt-2 min-h-12" type="number" min="1" max="20" inputMode="numeric" value={newSetCount} onChange={event => setNewSetCount(event.target.value)} /></label>}
            <div className="workout-picker-actions mt-6 grid gap-3 sm:grid-cols-2"><button type="button" className="button-primary min-h-12" disabled={busy || !selectedExerciseId || Number(newSetCount) < 1 || Number(newSetCount) > 20} onClick={() => { onUpdateMovement(session.id, { slotId: pickerSlotId, exerciseId: selectedExerciseId, sets: Number(newSetCount) }); setPickerOpen(false) }}>{pickerSlotId ? 'Use this exercise' : 'Add and log exercise'}</button><button type="button" className="button-quiet min-h-12" onClick={() => { setPickerOpen(false); onCreateExercise(session.id) }}>Create exercise</button></div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function SetRow({
  set,
  kind,
  weightBasis,
  oneRepMaxKg,
  targetHeartRateMin,
  targetHeartRateMax,
  targetResistanceLevel,
  targetRpm,
  busy,
  disabled,
  onSave,
  isActiveLogger = false,
  showRpe = true,
  showRir = true,
}: {
  set: WorkoutSet
  kind: ExerciseKind
  weightBasis: ExerciseWeightBasis
  oneRepMaxKg: number | null
  targetHeartRateMin: number | null
  targetHeartRateMax: number | null
  targetResistanceLevel: number | null
  targetRpm: number | null
  busy: boolean
  disabled: boolean
  onSave: (value: WorkoutSetInput) => void
  isActiveLogger?: boolean
  showRpe?: boolean
  showRir?: boolean
}) {
  const weightLabel = kind === 'bodyweight'
    ? 'Added load (kg)'
    : weightBasis === 'perSide'
      ? 'Per side / per dumbbell (kg)'
      : weightBasis === 'addedPlates'
        ? 'Added plates only (kg)'
        : 'Total load (kg)'
  const [weight, setWeight] = useState(set.weightKg?.toString() ?? '')
  const [reps, setReps] = useState(set.reps?.toString() ?? '')
  const [rpe, setRpe] = useState(set.rpe?.toString() ?? '')
  const [rir, setRir] = useState(set.rir?.toString() ?? '')
  const [actualTempo, setActualTempo] = useState(set.actualTempo ?? '')
  const [duration, setDuration] = useState(
    set.durationSeconds?.toString() ?? '',
  )
  const [heartRate, setHeartRate] = useState(set.heartRateBpm?.toString() ?? '')
  const [resistance, setResistance] = useState(
    set.resistanceLevel?.toString() ?? '',
  )
  const [rpm, setRpm] = useState(set.rpm?.toString() ?? '')
  const value = (completed: boolean) => ({
    weightKg: kind === 'cardio' || weight === '' ? null : Number(weight),
    reps: kind === 'cardio' || reps === '' ? null : Number(reps),
    rpe: kind === 'cardio' || rpe === '' ? null : Number(rpe),
    rir: kind === 'cardio' || rir === '' ? null : Number(rir),
    actualTempo: kind === 'cardio' ? null : actualTempo.trim() || null,
    durationSeconds:
      kind === 'cardio' && duration !== '' ? Number(duration) : null,
    heartRateBpm:
      kind === 'cardio' && heartRate !== '' ? Number(heartRate) : null,
    resistanceLevel:
      kind === 'cardio' && resistance !== '' ? Number(resistance) : null,
    rpm: kind === 'cardio' && rpm !== '' ? Number(rpm) : null,
    completed,
  })

  if (kind === 'cardio' && isActiveLogger)
    return (
      <div className={`set-row active-set-row active-cardio-set grid gap-3 rounded-xl p-3 ${set.completed ? 'set-complete' : 'bg-paper'}`}>
        <div className="set-row-index">{set.order + 1}</div>
        <label className="text-xs font-semibold text-muted">
          Duration (seconds)
          {set.targetDurationSeconds != null && <span className="block font-normal">Target {durationLabel(set.targetDurationSeconds)}</span>}
          <input className="field mt-1 !bg-surface" type="number" min="0" max="14400" inputMode="numeric" value={duration} onChange={event => setDuration(event.target.value)} disabled={disabled} aria-label={`Duration for set ${set.order + 1} in seconds`} />
        </label>
        <div className="active-set-actions">
          <button type="button" className="button-quiet min-h-12" disabled={busy || disabled} aria-label={`Save set ${set.order + 1}`} onClick={() => onSave(value(set.completed))}>Save</button>
          <button type="button" className={`min-h-12 rounded-xl px-3 py-2 text-sm font-bold ${set.completed ? 'bg-accent/15 text-accent' : 'bg-accent text-deep'}`} disabled={busy || disabled} onClick={() => onSave(value(!set.completed))}>{set.completed ? '✓ Done' : 'Complete'}</button>
        </div>
        <details className="optional-set-details">
          <summary>Optional interval details</summary>
          <div className="optional-set-fields">
            <label className="text-xs font-semibold text-muted">Heart rate (bpm)<input className="field mt-1 !bg-surface" type="number" min="30" max="240" inputMode="numeric" value={heartRate} onChange={event => setHeartRate(event.target.value)} disabled={disabled} /></label>
            <label className="text-xs font-semibold text-muted">Resistance<input className="field mt-1 !bg-surface" type="number" min="0" max="9999.99" step="0.1" inputMode="decimal" value={resistance} onChange={event => setResistance(event.target.value)} disabled={disabled} /></label>
            <label className="text-xs font-semibold text-muted">RPM<input className="field mt-1 !bg-surface" type="number" min="0" max="300" step="0.1" inputMode="decimal" value={rpm} onChange={event => setRpm(event.target.value)} disabled={disabled} /></label>
          </div>
        </details>
      </div>
    )

  if (kind === 'cardio')
    return (
      <div
        className={`set-row grid grid-cols-[28px_1fr_1fr] items-end gap-2 rounded-xl p-3 sm:grid-cols-[36px_repeat(4,minmax(72px,1fr))_auto] ${set.completed ? 'set-complete' : 'bg-paper'}`}
      >
        <div className="pb-2 text-center text-sm font-black text-muted">
          {set.order + 1}
        </div>
        <label className="text-xs font-semibold text-muted">
          Duration (sec)
          {set.targetDurationSeconds != null && (
            <span className="block font-normal">
              Target {durationLabel(set.targetDurationSeconds)}
            </span>
          )}
          <input
            className="field mt-1 !bg-surface !py-2"
            type="number"
            min="0"
            max="14400"
            inputMode="numeric"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            disabled={disabled}
          />
        </label>
        <label className="text-xs font-semibold text-muted">
          Heart rate (bpm)
          {targetHeartRateMin != null && targetHeartRateMax != null && (
            <span className="block font-normal">
              Target {targetHeartRateMin}–{targetHeartRateMax}
            </span>
          )}
          <input
            className="field mt-1 !bg-surface !py-2"
            type="number"
            min="30"
            max="240"
            inputMode="numeric"
            value={heartRate}
            onChange={(e) => setHeartRate(e.target.value)}
            disabled={disabled}
          />
        </label>
        <label className="text-xs font-semibold text-muted">
          Resistance
          {targetResistanceLevel != null && (
            <span className="block font-normal">
              Target {targetResistanceLevel}
            </span>
          )}
          <input
            className="field mt-1 !bg-surface !py-2"
            type="number"
            min="0"
            max="9999.99"
            step="0.1"
            inputMode="decimal"
            value={resistance}
            onChange={(e) => setResistance(e.target.value)}
            disabled={disabled}
          />
        </label>
        <label className="text-xs font-semibold text-muted">
          RPM
          {targetRpm != null && (
            <span className="block font-normal">Target {targetRpm}</span>
          )}
          <input
            className="field mt-1 !bg-surface !py-2"
            type="number"
            min="0"
            max="300"
            step="0.1"
            inputMode="decimal"
            value={rpm}
            onChange={(e) => setRpm(e.target.value)}
            disabled={disabled}
          />
        </label>
        <div className="col-span-3 flex flex-wrap justify-end gap-2 sm:col-span-1">
          <button
            type="button"
            className="button-quiet !px-3 !py-2"
            disabled={busy || disabled}
            onClick={() => onSave(value(set.completed))}
          >
            Save
          </button>
          <button
            type="button"
            className={`rounded-xl px-3 py-2 text-sm font-bold ${set.completed ? 'bg-accent/15 text-accent' : 'bg-accent text-deep'}`}
            disabled={busy || disabled}
            onClick={() => onSave(value(!set.completed))}
          >
            {set.completed ? '✓ Done' : 'Complete'}
          </button>
        </div>
      </div>
    )

  return (
    isActiveLogger ? (
      <div className={`set-row active-set-row grid gap-3 rounded-xl p-3 ${set.completed ? 'set-complete' : 'bg-paper'}`}>
        <div className="set-row-index">{set.order + 1}</div>
        <div className="active-set-primary">
          <label className="text-xs font-semibold text-muted">
            {weightLabel}
            <input className="field mt-1 !bg-surface" type="number" min="0" max="9999.99" step="0.001" inputMode="decimal" value={weight} onChange={event => setWeight(event.target.value)} disabled={disabled} placeholder={kind === 'bodyweight' ? 'Optional' : undefined} />
          </label>
          <label className="text-xs font-semibold text-muted">
            Reps <span className="font-normal">/ {set.targetReps}</span>
            <input className="field mt-1 !bg-surface" type="number" min="0" max="1000" step="1" inputMode="numeric" value={reps} onChange={event => setReps(event.target.value)} disabled={disabled} />
          </label>
        </div>
        <div className="active-set-actions">
          <button type="button" className="button-quiet min-h-12" disabled={busy || disabled} aria-label={`Save set ${set.order + 1}`} onClick={() => onSave(value(set.completed))}>Save</button>
          <button type="button" className={`min-h-12 rounded-xl px-3 py-2 text-sm font-bold ${set.completed ? 'bg-accent/15 text-accent' : 'bg-accent text-deep'}`} disabled={busy || disabled} onClick={() => onSave(value(!set.completed))}>{set.completed ? '✓ Done' : 'Complete'}</button>
        </div>
        <details className="optional-set-details">
          <summary>Optional effort and tempo</summary>
          <div className="optional-set-fields">
            {showRpe && <label className="text-xs font-semibold text-muted">RPE<input className="field mt-1 !bg-surface" type="number" min="1" max="10" step="0.5" inputMode="decimal" value={rpe} onChange={event => setRpe(event.target.value)} disabled={disabled} placeholder="—" /></label>}
            {showRir && <label className="text-xs font-semibold text-muted">RIR<input className="field mt-1 !bg-surface" type="number" min="0" max="10" step="0.5" inputMode="decimal" value={rir} onChange={event => setRir(event.target.value)} disabled={disabled} placeholder="—" /></label>}
            <label className="text-xs font-semibold text-muted">Actual tempo<input className="field mt-1 !bg-surface" value={actualTempo} onChange={event => setActualTempo(event.target.value)} disabled={disabled} maxLength={20} placeholder="3-1-1" /></label>
          </div>
          {(set.estimatedOneRmKg != null || set.percentageOfOneRm != null) && <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-muted">{set.percentageOfOneRm != null && <span>{set.percentageOfOneRm}% {oneRepMaxKg ? 'of entered 1RM' : 'of estimated 1RM'}</span>}{set.estimatedOneRmKg != null && <span>Estimated 1RM: {set.estimatedOneRmKg} kg</span>}</div>}
        </details>
      </div>
    ) : (
    <div
      className={`set-row grid grid-cols-[28px_1fr_1fr] items-end gap-2 rounded-xl p-3 sm:grid-cols-[36px_repeat(5,minmax(62px,1fr))_auto] ${set.completed ? 'set-complete' : 'bg-paper'}`}
    >
      <div className="pb-2 text-center text-sm font-black text-muted">
        {set.order + 1}
      </div>
      <label className="text-xs font-semibold text-muted">
        {weightLabel}
        <input
          className="field mt-1 !bg-surface !py-2"
          type="number"
          min="0"
          max="9999.99"
          step="0.001"
          inputMode="decimal"
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          disabled={disabled}
          placeholder={kind === 'bodyweight' ? 'Optional' : undefined}
        />
      </label>
      <label className="text-xs font-semibold text-muted">
        Reps <span className="font-normal">/ {set.targetReps}</span>
        <input
          className="field mt-1 !bg-surface !py-2"
          type="number"
          min="0"
          max="1000"
          step="1"
          inputMode="numeric"
          value={reps}
          onChange={(e) => setReps(e.target.value)}
          disabled={disabled}
        />
      </label>
      <label className="col-span-1 text-xs font-semibold text-muted">
        RPE
        <input
          className="field mt-1 !bg-surface !py-2"
          type="number"
          min="1"
          max="10"
          step="0.5"
          inputMode="decimal"
          value={rpe}
          onChange={(e) => setRpe(e.target.value)}
          disabled={disabled}
          placeholder="—"
        />
      </label>
      <label className="col-span-1 text-xs font-semibold text-muted">
        RIR
        <input
          className="field mt-1 !bg-surface !py-2"
          type="number"
          min="0"
          max="10"
          step="0.5"
          inputMode="decimal"
          value={rir}
          onChange={(e) => setRir(e.target.value)}
          disabled={disabled}
          placeholder="—"
        />
      </label>
      <label className="col-span-1 text-xs font-semibold text-muted">
        Actual tempo
        <input
          className="field mt-1 !bg-surface !py-2"
          value={actualTempo}
          onChange={(e) => setActualTempo(e.target.value)}
          disabled={disabled}
          maxLength={20}
          placeholder="3-1-1"
        />
      </label>
      <div className="col-span-3 flex flex-wrap justify-end gap-2 sm:col-span-1">
        <button type="button"
          className="button-quiet !px-3 !py-2"
          disabled={busy || disabled}
          onClick={() => onSave(value(set.completed))}
        >
          Save
        </button>
        <button type="button"
          className={`rounded-xl px-3 py-2 text-sm font-bold ${set.completed ? 'bg-accent/15 text-accent' : 'bg-accent text-deep'}`}
          disabled={busy || disabled}
          onClick={() => onSave(value(!set.completed))}
        >
          {set.completed ? '✓ Done' : 'Complete'}
        </button>
      </div>
      {(set.estimatedOneRmKg != null || set.percentageOfOneRm != null) && (
        <div className="col-span-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-muted sm:col-span-7">
          {set.percentageOfOneRm != null && (
            <span>
              {set.percentageOfOneRm}%{' '}
              {oneRepMaxKg ? 'of entered 1RM' : 'of estimated 1RM'}
            </span>
          )}
          {set.estimatedOneRmKg != null && (
            <span>Estimated 1RM: {set.estimatedOneRmKg} kg</span>
          )}
        </div>
      )}
    </div>
    )
  )
}

function WorkoutPreviousPerformance({
  exercise,
  performance,
  loading,
}: {
  exercise: WorkoutSession['exercises'][number]
  performance: WorkoutPerformance['exercises'][number] | null
  loading: boolean
}) {
  const [selectedPoint, setSelectedPoint] = useState<number | null>(null)
  const targetReps = exercise.sets.find(set => !set.completed)?.targetReps ?? exercise.sets[0]?.targetReps ?? 0
  const hasCurrentBasisHistory = performance?.sessions.some(session =>
    session.sets.some(set => set.weightBasis === exercise.weightBasis)) ?? false
  const selectedWeightBasis = performance?.kind === 'strength'
    ? hasCurrentBasisHistory
      ? exercise.weightBasis
      : performance.sessions.flatMap(session => session.sets)[0]?.weightBasis ?? exercise.weightBasis
    : 'total'
  const isFallbackBasis = performance?.kind === 'strength' && selectedWeightBasis !== exercise.weightBasis
  const basisSessions = performance?.sessions.map(session => ({
    ...session,
    sets: session.sets.filter(set => set.weightBasis === selectedWeightBasis),
  })).filter(session => session.sets.length > 0) ?? []
  const latest = basisSessions[0]
  const best = performance?.bestByReps.find(item => item.reps === targetReps && item.weightBasis === selectedWeightBasis)
  const exactLastSet = latest?.sets.filter(set => set.reps === targetReps).at(-1)
  const fallbackLastSet = latest?.sets.filter(set => set.reps != null).at(-1)
  const lastSet = exactLastSet ?? fallbackLastSet
  const trendPoints = performance && performance.kind !== 'cardio' && targetReps > 0
    ? basisSessions.slice().reverse().flatMap((session) => {
      const matching = session.sets.filter(set => set.reps === targetReps && set.weightKg != null)
      if (matching.length === 0) return []
      const point = matching.at(-1)!
      return [{ date: session.date, reps: targetReps, weightKg: point.weightKg! }]
    })
    : []

  let lastLabel = ''
  if (performance?.kind === 'cardio') {
    if (latest) {
      const intervals = latest.sets.length
      const seconds = latest.sets.reduce((total, set) => total + (set.durationSeconds ?? 0), 0)
      lastLabel = `Last: ${intervals} ${intervals === 1 ? 'interval' : 'intervals'} · ${durationLabel(seconds)}`
    } else lastLabel = 'No previous cardio session'
  } else if (latest && lastSet) {
    const loadLabel = performance?.kind === 'bodyweight'
      ? lastSet.weightKg == null || lastSet.weightKg === 0 ? 'bodyweight only' : `bodyweight + ${lastSet.weightKg} kg`
      : lastSet.weightKg == null ? 'load not recorded' : `${lastSet.weightKg} kg`
    const basisLabel = performance?.kind === 'strength' ? ` (${weightBasisLabel(selectedWeightBasis)})` : ''
    lastLabel = `Last${basisLabel}: ${loadLabel} × ${lastSet.reps}${exactLastSet ? '' : ' (different reps)'}`
  } else if (!loading && !performance?.sessions.length) {
    lastLabel = 'No previous sets recorded'
  }

  const maxLoad = Math.max(1, ...trendPoints.map(point => point.weightKg))
  const chartPoints = trendPoints.map((point, index) => ({
    ...point,
    x: trendPoints.length === 1 ? 120 : 8 + index * (224 / (trendPoints.length - 1)),
    y: 46 - point.weightKg / maxLoad * 38,
  }))
  const line = chartPoints.map(point => `${point.x},${point.y}`).join(' ')
  const selected = selectedPoint == null ? null : trendPoints[selectedPoint]

  return (
    <div className="workout-previous-performance" aria-live="polite">
      <p className="performance-summary">
        {loading ? 'Loading previous performance…' : lastLabel || (performance ? 'No previous sets recorded' : 'Previous performance unavailable')}
        {best && <span> · Best @{targetReps}: {performance?.kind === 'bodyweight' ? best.weightKg === 0 ? 'bodyweight only' : `+${best.weightKg} kg added` : `${best.weightKg} kg${performance?.kind === 'strength' ? ` (${weightBasisLabel(best.weightBasis)})` : ''}`}</span>}
        {isFallbackBasis && <span> · No previous sets in the current {weightBasisLabel(exercise.weightBasis)} basis yet; showing the latest {weightBasisLabel(selectedWeightBasis)} record</span>}
      </p>
      {performance?.kind !== 'cardio' && performance && (
        <details className="mini-trend">
          <summary>Show {targetReps}-rep trend</summary>
          {trendPoints.length === 0 ? (
            <p className="mini-trend-empty">No completed sets at {targetReps} reps yet.</p>
          ) : (
            <>
              <svg className="mini-trend-chart" viewBox="0 0 240 52" role="img" aria-label={`Weight trend for completed ${targetReps}-rep sets`}>
                {chartPoints.length > 1 && <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
                {chartPoints.map((point, index) => <circle key={`${point.date}:${index}`} cx={point.x} cy={point.y} r="3.5" fill="currentColor" />)}
              </svg>
              <div className="mini-trend-points">
                {trendPoints.map((point, index) => (
                  <button type="button" key={`${point.date}:${index}`} aria-pressed={selectedPoint === index} aria-label={`${dateLabel(point.date)}: ${point.weightKg} kilograms ${performance.kind === 'strength' ? weightBasisLabel(selectedWeightBasis) : ''} by ${point.reps} reps`} onClick={() => setSelectedPoint(index)}>
                    {new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(`${point.date}T12:00:00`))}
                  </button>
                ))}
              </div>
              {selected && <p className="mini-trend-selection">{dateLabel(selected.date)} · {performance.kind === 'bodyweight' ? selected.weightKg === 0 ? 'bodyweight only' : `bodyweight + ${selected.weightKg} kg` : `${selected.weightKg} kg${performance.kind === 'strength' ? ` (${weightBasisLabel(selectedWeightBasis)})` : ''}`} × {selected.reps} reps</p>}
            </>
          )}
        </details>
      )}
    </div>
  )
}

function WorkoutLoggingSettingsPage({
  settings,
  busy,
  onSave,
}: {
  settings: WorkoutLoggingSettings
  busy: boolean
  onSave: (settings: WorkoutLoggingSettings) => Promise<void>
}) {
  return (
    <section className="card workout-settings-card">
      <p className="eyebrow">WORKOUT LOGGER</p>
      <h2 className="mt-2 text-xl font-black">Optional effort fields</h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Choose which fields appear while logging sets. Hiding a field keeps its saved values in your workout history and training review.</p>
      <div className="workout-setting-list">
        <label className="workout-setting-row">
          <span><strong>RPE</strong><small>Rate of perceived exertion</small></span>
          <input type="checkbox" role="switch" aria-label="Show RPE while logging" checked={settings.showRpe} disabled={busy} onChange={event => void onSave({ ...settings, showRpe: event.target.checked })} />
        </label>
        <label className="workout-setting-row">
          <span><strong>RIR</strong><small>Repetitions in reserve</small></span>
          <input type="checkbox" role="switch" aria-label="Show RIR while logging" checked={settings.showRir} disabled={busy} onChange={event => void onSave({ ...settings, showRir: event.target.checked })} />
        </label>
      </div>
    </section>
  )
}

function RestTimer() {
  const [remaining, setRemaining] = useState(90)
  const [endsAt, setEndsAt] = useState<number | null>(null)
  useEffect(() => {
    if (endsAt === null) return
    const update = () => {
      const next = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
      setRemaining(next)
      if (next === 0) setEndsAt(null)
    }
    update()
    const timer = window.setInterval(update, 250)
    return () => window.clearInterval(timer)
  }, [endsAt])
  return (
    <button
      type="button"
      className={`rest-timer ${endsAt !== null ? 'is-running' : ''} ${remaining === 0 ? 'is-finished' : ''}`}
      aria-label={
        endsAt !== null
          ? `Pause rest timer at ${durationLabel(remaining)}`
          : `Start rest timer at ${durationLabel(remaining === 0 ? 90 : remaining)}`
      }
      onClick={() => {
        if (endsAt !== null) {
          setRemaining(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
          setEndsAt(null)
        } else {
          const seconds = remaining === 0 ? 90 : remaining
          setRemaining(seconds)
          setEndsAt(Date.now() + seconds * 1000)
        }
      }}
    >
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="11" />
        <circle
          cx="14"
          cy="14"
          r="11"
          pathLength="90"
          strokeDasharray="90"
          strokeDashoffset={90 - remaining}
        />
      </svg>
      <span>
        {endsAt !== null
          ? 'Pause rest'
          : remaining === 0
            ? 'Rest complete'
            : remaining === 90
              ? 'Rest timer'
              : 'Resume rest'}
        <strong>{durationLabel(remaining)}</strong>
      </span>
    </button>
  )
}

function RoutinesPage({
  routines,
  busy,
  hasActive,
  onStart,
  onEdit,
  onDelete,
  onNew,
}: {
  routines: Routine[]
  busy: boolean
  hasActive: boolean
  onStart: (routine: Routine) => void
  onEdit: (routine: Routine) => void
  onDelete: (routine: Routine) => void
  onNew: () => void
}) {
  if (!routines.length)
    return (
      <EmptyState
        title="Build your first routine"
        body="Add exercises, set counts and rep targets. You can change them any time."
        action="Create a routine"
        onAction={onNew}
      />
    )
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {routines.map((routine) => (
        <div className="card routine-card flex flex-col p-6" key={routine.id}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow mb-2">
                <Icon name="routine" size={15} /> TRAINING ROUTINE
              </p>
              <h2 className="text-2xl font-black tracking-tight">
                {routine.name}
              </h2>
            </div>
            <span className="rounded-lg bg-paper px-3 py-1 text-xs font-bold text-muted">
              {routine.exercises.length} exercises
            </span>
          </div>
          <div className="my-6 flex-1 divide-y divide-line">
            {routine.exercises.map((exercise) => (
              <div
                key={exercise.id}
                className="flex justify-between gap-4 py-3 text-sm"
              >
                <div>
                  <p className="font-semibold">{exercise.name}</p>
                  <p className="mt-1 text-xs text-muted">
                    {exercise.options.map((option) => option.name).join(' · ')}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold capitalize text-muted">
                    {exercise.section === 'warmup'
                      ? 'Warm-up'
                      : exercise.section === 'cooldown'
                        ? 'Cool-down'
                        : 'Working sets'}
                    {exercise.groupType ? ` · ${exercise.groupType}` : ''}
                    {exercise.targetTempo
                      ? ` · Tempo ${exercise.targetTempo}`
                      : ''}
                    {exercise.targetHeartRateMin != null &&
                    exercise.targetHeartRateMax != null
                      ? ` · HR ${exercise.targetHeartRateMin}–${exercise.targetHeartRateMax}`
                      : ''}
                    {exercise.targetResistanceLevel != null
                      ? ` · Resistance ${exercise.targetResistanceLevel}`
                      : ''}
                    {exercise.targetRpm != null
                      ? ` · ${exercise.targetRpm} RPM`
                      : ''}
                    {exercise.targetDurationSeconds != null
                      ? ` · ${durationLabel(exercise.targetDurationSeconds)}`
                      : ''}
                  </p>
                </div>
                <span className="whitespace-nowrap text-muted">
                  {exercise.sets} × {exercise.targetReps}
                </span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="button-primary"
              disabled={busy || hasActive}
              title={
                hasActive ? 'Finish your current workout first' : undefined
              }
              onClick={() => onStart(routine)}
            >
              Start workout
            </button>
            <button className="button-quiet" onClick={() => onEdit(routine)}>
              Edit
            </button>
            <button
              className="px-3 text-sm font-semibold text-muted hover:text-red-300"
              disabled={busy}
              onClick={() => onDelete(routine)}
            >
              Delete
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

function ProgressPage({
  stats,
  entries,
  exercises,
  history,
  onSave,
  onDelete,
}: {
  stats: Stats
  entries: BodyweightEntry[]
  exercises: ExerciseDefinition[]
  history: WorkoutSession[]
  onSave: (
    id: string | null,
    value: { weightKg: number; measuredOn: string },
  ) => Promise<void>
  onDelete: (entry: BodyweightEntry) => void
}) {
  const [editing, setEditing] = useState<BodyweightEntry | null>(null)
  const [weight, setWeight] = useState('')
  const [measuredOn, setMeasuredOn] = useState(localDateInput())
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const ascending = [...entries].sort(
    (a, b) =>
      a.measuredOn.localeCompare(b.measuredOn) ||
      a.createdAt.localeCompare(b.createdAt),
  )
  const values = ascending.map((entry) => entry.weightKg)
  const min = values.length ? Math.min(...values) : 0
  const max = values.length ? Math.max(...values) : 0
  const padding = Math.max((max - min) * 0.15, 1)
  const low = min - padding
  const high = max + padding
  const points = ascending.map((entry, index) => ({
    entry,
    x:
      ascending.length === 1
        ? 400
        : 32 + (index / (ascending.length - 1)) * 736,
    y: 180 - ((entry.weightKg - low) / (high - low)) * 145,
  }))
  const path = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setFormError('')
    try {
      await onSave(editing?.id ?? null, {
        weightKg: Number(weight),
        measuredOn,
      })
      setEditing(null)
      setWeight('')
      setMeasuredOn(localDateInput())
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Could not save this measurement.',
      )
    } finally {
      setSaving(false)
    }
  }

  function startEdit(entry: BodyweightEntry) {
    setEditing(entry)
    setWeight(String(entry.weightKg))
    setMeasuredOn(entry.measuredOn)
    setFormError('')
  }

  function cancelEdit() {
    setEditing(null)
    setWeight('')
    setMeasuredOn(localDateInput())
    setFormError('')
  }

  return (
    <div className="space-y-4">
      <ExerciseProgressPanel exercises={exercises} stats={stats} history={history} />
      <details className="card p-5 md:p-6">
        <summary className="cursor-pointer text-base font-bold">Bodyweight tracking</summary>
        <div className="mt-4 space-y-5">
      <section className="card p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Bodyweight</p>
            <h2 className="mt-2 text-2xl font-black">Your trend over time</h2>
            <p className="mt-2 text-sm text-muted">
              {entries.length
                ? `${entries.length} saved ${entries.length === 1 ? 'measurement' : 'measurements'}`
                : 'Add an occasional reading to start your trend.'}
            </p>
          </div>
          {entries.length > 0 && (
            <div className="rounded-xl bg-paper px-4 py-3">
              <p className="text-xs font-semibold text-muted">Latest</p>
              <p className="mt-1 text-2xl font-black">
                {entries[0].weightKg} <span className="text-sm">kg</span>
              </p>
            </div>
          )}
        </div>
        {points.length ? (
          <div className="mt-6 overflow-hidden rounded-xl bg-paper p-2 sm:p-4">
            <svg
              viewBox="0 0 800 220"
              className="progress-svg h-52 w-full"
              role="img"
              aria-label={`Bodyweight trend with ${ascending.length} measurements`}
            >
              {[35, 107, 180].map((y) => (
                <line
                  key={y}
                  x1="24"
                  x2="776"
                  y1={y}
                  y2={y}
                  stroke="#303537"
                  strokeDasharray="4 6"
                />
              ))}
              {points.length > 1 && (
                <path
                  className="chart-line"
                  pathLength="1"
                  d={path}
                  fill="none"
                  stroke="#c4f563"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {points.map((point) => (
                <circle
                  key={point.entry.id}
                  cx={point.x}
                  cy={point.y}
                  r="5"
                  fill="#c4f563"
                  stroke="#191d1f"
                  strokeWidth="2"
                >
                  <title>{`${point.entry.weightKg} kg on ${point.entry.measuredOn}`}</title>
                </circle>
              ))}
            </svg>
            <div className="flex justify-between px-2 text-xs text-muted">
              <span>{dateLabel(`${ascending[0].measuredOn}T12:00:00`)}</span>
              <span>
                {dateLabel(
                  `${ascending[ascending.length - 1].measuredOn}T12:00:00`,
                )}
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-5 rounded-xl bg-paper px-5 py-10 text-center text-sm text-muted">
            Your trend line will appear after you save a measurement.
          </div>
        )}
      </section>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,.8fr)]">
        <section className="card p-5 md:p-6">
          <p className="eyebrow">
            {editing ? 'Update measurement' : 'Log a measurement'}
          </p>
          <form
            onSubmit={submit}
            className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          >
            <label className="text-xs font-semibold text-muted">
              Weight (kg)
              <input
                className="field mt-1"
                type="number"
                min="1"
                max="500"
                step="0.1"
                inputMode="decimal"
                value={weight}
                onChange={(event) => setWeight(event.target.value)}
                required
                placeholder="e.g. 78.4"
              />
            </label>
            <label className="text-xs font-semibold text-muted">
              Date
              <input
                className="field mt-1"
                type="date"
                max={localDateInput()}
                value={measuredOn}
                onChange={(event) => setMeasuredOn(event.target.value)}
                required
              />
            </label>
            <button className="button-primary" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Update entry' : 'Save entry'}
            </button>
          </form>
          {formError && (
            <p role="alert" className="mt-3 text-sm text-red-300">
              {formError}
            </p>
          )}
          {editing && (
            <button className="button-quiet mt-3" onClick={cancelEdit}>
              Cancel edit
            </button>
          )}
        </section>
        <section className="card p-5 md:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Measurements</p>
              <h2 className="mt-2 text-lg font-black">Recent entries</h2>
            </div>
            <span className="text-xs text-muted">kg</span>
          </div>
          {entries.length ? (
            <div className="mt-3 max-h-80 divide-y divide-line overflow-y-auto">
              {[...entries]
                .sort(
                  (a, b) =>
                    b.measuredOn.localeCompare(a.measuredOn) ||
                    b.createdAt.localeCompare(a.createdAt),
                )
                .map((entry) => (
                  <div
                    className="flex items-center justify-between gap-3 py-3"
                    key={entry.id}
                  >
                    <div>
                      <p className="font-bold">{entry.weightKg} kg</p>
                      <p className="mt-1 text-xs text-muted">
                        {dateLabel(`${entry.measuredOn}T12:00:00`)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        className="button-quiet !px-3 !py-2"
                        onClick={() => startEdit(entry)}
                      >
                        Edit
                      </button>
                      <button
                        className="text-sm font-semibold text-muted hover:text-red-300"
                        onClick={() => onDelete(entry)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">
              No measurements saved yet.
            </p>
          )}
        </section>
      </div>
        </div>
      </details>
    </div>
  )
}

function ExerciseProgressPanel({
  exercises,
  stats,
  history,
}: {
  exercises: ExerciseDefinition[]
  stats: Stats
  history: WorkoutSession[]
}) {
  type RangeKey = '4w' | '12w' | '6m' | 'all'
  const strengthExercises = exercises.filter(exercise => exercise.kind === 'strength')
  const [selected, setSelected] = useState(strengthExercises[0]?.id ?? '')
  const [rangeKey, setRangeKey] = useState<RangeKey>('12w')
  const [progress, setProgress] = useState<ExerciseProgress | null>(null)
  const [pending, setPending] = useState(strengthExercises.length > 0)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!selected) return
    let cancelled = false
    request<ExerciseProgress>(`/api/exercises/${selected}/progress`)
      .then(value => {
        if (!cancelled) {
          setProgress(value)
          setError('')
        }
      })
      .catch(cause => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load exercise history.')
      })
      .finally(() => {
        if (!cancelled) setPending(false)
      })
    return () => { cancelled = true }
  }, [selected])

  const selectedExercise = strengthExercises.find(exercise => exercise.id === selected)
  const basis = progress?.weightBasis ?? selectedExercise?.weightBasis ?? 'total'
  const today = localDateInput()
  const rangeDays: Record<Exclude<RangeKey, 'all'>, number> = { '4w': 28, '12w': 84, '6m': 182 }
  const rangeStart = rangeKey === 'all' ? null : (() => {
    const start = new Date(`${today}T12:00:00`)
    start.setDate(start.getDate() - rangeDays[rangeKey] + 1)
    return localDateInputFor(start)
  })()
  const toLocalDay = (value: string) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value)
    return localDateInputFor(date)
  }
  const scoped = (progress?.points ?? [])
    .map((point, index) => ({ point, index, day: toLocalDay(point.date) }))
    .filter(item => (!rangeStart || item.day >= rangeStart) && item.day <= today)
    .sort((a, b) => a.day.localeCompare(b.day) || a.index - b.index)
  const scopedHistory = (progress?.history ?? [])
    .map((entry, index) => ({ entry, index, day: toLocalDay(entry.date) }))
    .filter(item => (!rangeStart || item.day >= rangeStart) && item.day <= today)
    .sort((a, b) => a.day.localeCompare(b.day) || a.index - b.index)

  const repSessions = new Map<number, { point: ExerciseProgress['points'][number]; index: number; day: string; weightKg: number }[]>()
  for (const item of scoped) {
    const bestAtRep = new Map<number, number>()
    for (const set of item.point.sets ?? []) {
      if (set.weightBasis !== basis || set.weightKg == null || set.reps == null || set.reps < 1) continue
      bestAtRep.set(set.reps, Math.max(bestAtRep.get(set.reps) ?? Number.NEGATIVE_INFINITY, set.weightKg))
    }
    for (const [reps, weightKg] of bestAtRep) {
      const rows = repSessions.get(reps) ?? []
      rows.push({ ...item, weightKg })
      repSessions.set(reps, rows)
    }
  }
  const repOptions = [...repSessions.entries()].sort(([repsA, pointsA], [repsB, pointsB]) =>
    pointsB.length - pointsA.length ||
    pointsB.at(-1)!.day.localeCompare(pointsA.at(-1)!.day) ||
    Math.abs(repsA - 8) - Math.abs(repsB - 8) ||
    repsA - repsB,
  )
  const benchmarkReps = repOptions[0]?.[0] ?? null
  const benchmarkRows = benchmarkReps == null ? [] : (repSessions.get(benchmarkReps) ?? [])
  const firstDay = rangeKey === 'all' ? benchmarkRows[0]?.day ?? scoped[0]?.day ?? today : rangeStart ?? today
  const firstTime = new Date(`${firstDay}T12:00:00`).getTime()
  const lastTime = new Date(`${today}T12:00:00`).getTime()
  const loads = benchmarkRows.map(item => item.weightKg)
  const low = loads.length ? Math.max(0, Math.min(...loads) - Math.max(1, (Math.max(...loads) - Math.min(...loads)) * 0.16)) : 0
  const high = loads.length ? Math.max(...loads) + Math.max(1, (Math.max(...loads) - Math.min(...loads)) * 0.16) : 1
  const chartPoints = benchmarkRows.map((item, index) => ({
    ...item,
    x: firstTime === lastTime ? 490 : 76 + ((new Date(`${item.day}T12:00:00`).getTime() - firstTime) / (lastTime - firstTime)) * 830,
    y: 218 - ((item.weightKg - low) / (high - low)) * 170,
    index,
  }))
  const chartPath = chartPoints.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
  const latest = benchmarkRows.at(-1)
  const previous = benchmarkRows.at(-2)
  const records = stats.personalRecords.filter(item => item.exerciseId === selected)
  const rangeLabel = rangeKey === 'all' ? 'All available' : rangeKey === '6m' ? '6 months' : rangeKey === '4w' ? '4 weeks' : '12 weeks'
  const formatKg = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 3 })
  const recentHistory = [...scopedHistory].reverse().filter(item => item.entry.sets.length > 0).slice(0, 8)

  return (
    <section className="card min-w-0 p-4 sm:p-5 md:p-6" aria-label="Strength progress chart">
      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(180px,.5fr)] sm:items-end">
        <label className="min-w-0 text-sm font-semibold text-muted">Exercise
          <select className="field mt-1 min-h-12" aria-label="Exercise" value={selected} onChange={event => { setProgress(null); setPending(true); setSelected(event.target.value); setError('') }} disabled={!strengthExercises.length}>
            {!strengthExercises.length && <option value="">No strength exercises yet</option>}
            {[...strengthExercises].sort((a, b) => a.name.localeCompare(b.name)).map(exercise => <option value={exercise.id} key={exercise.id}>{exercise.name}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm font-semibold text-muted">Date range
          <select className="field mt-1 min-h-12" aria-label="Chart date range" value={rangeKey} onChange={event => setRangeKey(event.target.value as RangeKey)}>
            <option value="4w">Last 4 weeks</option>
            <option value="12w">Last 12 weeks</option>
            <option value="6m">Last 6 months</option>
            <option value="all">All available</option>
          </select>
        </label>
      </div>

      {pending ? (
        <div className="mt-5 rounded-xl bg-paper p-8 text-center text-sm text-muted" role="status">Loading comparable sets…</div>
      ) : !selectedExercise ? (
        <div className="mt-5 rounded-xl bg-paper px-5 py-8 text-sm text-muted">Add a loaded strength exercise to track comparable working sets here.</div>
      ) : error ? (
        <p className="mt-5 rounded-xl bg-red-400/10 p-4 text-sm text-red-300" role="alert">{error}</p>
      ) : scoped.length === 0 ? (
        <div className="mt-5 rounded-xl bg-paper px-5 py-8 text-sm text-muted">{scopedHistory.length > 0 ? `No completed ${selectedExercise.name} sets in this range use the current ${weightBasisLabel(basis)} basis. Older entries keep the basis recorded when you logged them.` : `No completed ${selectedExercise.name} sets are in this date range.`}</div>
      ) : benchmarkReps == null ? (
        <div className="mt-5 rounded-xl bg-paper px-5 py-8 text-sm text-muted">There are no completed sets with both a recorded load and reps under {weightBasisLabel(basis)} in this range. Older sets keep the basis recorded when you logged them.</div>
      ) : (
        <div className="mt-5 min-w-0 rounded-xl bg-paper p-3 sm:p-5">
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="min-w-0 break-words text-base font-bold">{selectedExercise.name} · best set at {benchmarkReps} reps</p>
            <p className="shrink-0 text-xs text-muted">{weightBasisLabel(basis)}</p>
          </div>
          {latest && previous ? (
            <p className="mt-2 text-sm leading-6 text-muted">
              Latest {formatKg(latest.weightKg)} kg × {benchmarkReps} on {dateLabel(latest.day)} · {latest.weightKg === previous.weightKg ? 'same load' : `${latest.weightKg > previous.weightKg ? '+' : '−'}${formatKg(Math.abs(latest.weightKg - previous.weightKg))} kg`} vs {dateLabel(previous.day)} at the same reps.
            </p>
          ) : (
            <p className="mt-2 text-sm leading-6 text-muted">{latest ? `One workout has a comparable ${benchmarkReps}-rep set (${formatKg(latest.weightKg)} kg); there is no earlier same-rep comparison in this range.` : `No ${benchmarkReps}-rep loads are recorded in this range.`}</p>
          )}
          <svg
            viewBox="0 0 980 280"
            className="progress-svg mt-4 block h-56 w-full sm:h-72"
            role="img"
            aria-label={`${selectedExercise.name}, best load at ${benchmarkReps} reps, ${weightBasisLabel(basis)}, ${rangeLabel}`}
          >
            {[48, 133, 218].map(y => <line key={y} x1="62" x2="930" y1={y} y2={y} stroke="#303537" strokeDasharray="4 6" />)}
            {chartPoints.length > 1 && <path className="chart-line" pathLength="1" d={chartPath} fill="none" stroke="#c4f563" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />}
            {chartPoints.map(point => (
              <circle key={`${point.point.date}:${point.index}`} cx={point.x} cy={point.y} r="7" fill="#c4f563" stroke="#191d1f" strokeWidth="3">
                <title>{`${formatKg(point.weightKg)} kg × ${benchmarkReps} reps on ${dateLabel(point.day)} · ${weightBasisLabel(basis)}`}</title>
              </circle>
            ))}
          </svg>
          <div className="flex min-w-0 justify-between gap-4 px-1 text-xs text-muted">
            <span>{chartPoints.length ? dateLabel(chartPoints[0].day) : rangeLabel}</span>
            <span>{dateLabel(today)}</span>
          </div>
          {benchmarkRows.length < 2 && <p className="mt-3 text-xs text-muted">Only matching rep counts are plotted. A second completed workout at {benchmarkReps} reps is needed before a comparison is shown.</p>}
        </div>
      )}

      {selectedExercise && (
        <details className="mt-4 border-t border-line pt-2">
          <summary className="cursor-pointer py-3 text-sm font-bold">See details <span className="ml-2 font-normal text-muted">records and set history</span></summary>
          <div className="space-y-5 pb-2">
            <section aria-labelledby="selected-exercise-records">
              <h3 id="selected-exercise-records" className="text-sm font-bold">Personal records · {selectedExercise.name}</h3>
              {records.length ? (
                <div className="mt-2 flex min-w-0 flex-wrap gap-2 text-sm">
                  {records.map(item => (
                    <div className="min-w-0 rounded-xl bg-paper p-3" key={`${item.exerciseId}:${item.weightBasis ?? 'bodyweight'}`}>
                      {item.weightBasis && <p className="text-xs font-semibold text-muted">{weightBasisLabel(item.weightBasis)}</p>}
                      <div className="mt-2 flex min-w-0 flex-wrap gap-2 text-sm">
                        {item.heaviestSetKg != null && <span>Heaviest {formatKg(item.heaviestSetKg)} kg</span>}
                        {item.mostReps != null && <span>Most reps {item.mostReps} at {item.mostRepsAtKg == null ? '—' : `${formatKg(item.mostRepsAtKg)} kg`}</span>}
                        {item.estimatedOneRmKg != null && <span>Estimated 1RM {formatKg(item.estimatedOneRmKg)} kg</span>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="mt-2 text-sm text-muted">No personal record is available for this exercise yet.</p>}
            </section>
            <section aria-labelledby="exercise-set-history">
              <h3 id="exercise-set-history" className="text-sm font-bold">Completed set history <span className="font-normal text-muted">· {rangeLabel}</span></h3>
              {recentHistory.length ? (
                <div className="mt-2 divide-y divide-line">
                  {recentHistory.map((item, index) => (
                    <div className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between" key={`${item.entry.date}:${item.index}:${index}`}>
                      <p className="shrink-0 text-sm font-semibold">{dateLabel(item.day)}</p>
                      <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-sm">
                        {item.entry.sets.map((set, setIndex) => (
                          <span className="min-w-0 text-muted" key={`${setIndex}:${set.reps}:${set.weightBasis}`}>
                            {set.weightKg == null ? 'No load' : `${formatKg(set.weightKg)} kg · ${weightBasisLabel(set.weightBasis)}`} × {set.reps == null ? '—' : `${set.reps} reps`}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="mt-2 text-sm text-muted">No completed sets for this exercise in this date range.</p>}
            </section>
            <SessionComparisonPanel history={history} />
          </div>
        </details>
      )}
    </section>
  )
}

function localDateInputFor(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function SessionComparisonPanel({ history }: { history: WorkoutSession[] }) {
  const comparable = history.filter((session) => session.routineId != null && !session.excludedFromStats)
  let initialLeft = comparable[0]?.id ?? ''
  let initialRight = ''
  for (let i = 0; i < comparable.length && !initialRight; i++) {
    const match = comparable
      .slice(i + 1)
      .find((session) => session.routineId === comparable[i].routineId)
    if (match) {
      initialLeft = comparable[i].id
      initialRight = match.id
    }
  }
  const [leftId, setLeftId] = useState(initialLeft)
  const [rightId, setRightId] = useState(initialRight)
  const left = comparable.find((session) => session.id === leftId)
  const rightChoices = comparable.filter(
    (session) => session.routineId === left?.routineId && session.id !== leftId,
  )
  const right = rightChoices.find((session) => session.id === rightId)

  function summary(exercise: WorkoutSession['exercises'][number] | undefined) {
    if (!exercise) return null
    const sets = exercise.sets.filter((set) => set.completed)
    const strengthBases = exercise.kind === 'strength'
      ? [...new Set(sets.filter(set => set.weightKg != null).map(set => set.weightBasis))]
      : []
    const basisMixed = strengthBases.length > 1
    const loads = sets
      .map((set) =>
        exercise.kind === 'cardio'
          ? null
          : exercise.kind === 'bodyweight'
            ? set.bodyMassKg == null
              ? null
              : set.bodyMassKg + (set.weightKg ?? 0)
            : set.weightKg,
      )
      .filter((load): load is number => load != null)
    const completeVolume =
      sets.length > 0 &&
      exercise.kind !== 'cardio' &&
      !basisMixed &&
      !sets.some(set => exercise.kind === 'strength' && set.weightBasis === 'addedPlates') &&
      sets.every(
        (set) =>
          set.reps != null &&
          (exercise.kind === 'bodyweight'
            ? set.bodyMassKg != null
            : set.weightKg != null),
      )
    const volumeKg = completeVolume
      ? sets.reduce(
          (sum, set) =>
            sum +
            (exercise.kind === 'bodyweight'
              ? (set.bodyMassKg ?? 0) + (set.weightKg ?? 0)
            : (set.weightKg ?? 0) * (exercise.kind === 'strength' && set.weightBasis === 'perSide' ? 2 : 1)) *
              (set.reps ?? 0),
          0,
        )
      : null
    const estimates = (basisMixed ? [] : sets)
      .map((set) => set.estimatedOneRmKg)
      .filter((value): value is number => value != null)
    return {
      setCount: sets.length,
      totalReps: sets.reduce((sum, set) => sum + (set.reps ?? 0), 0),
      bestLoadKg: !basisMixed && loads.length ? Math.max(...loads) : null,
      weightBasis: strengthBases.length === 1 ? strengthBases[0] : null,
      basisMixed,
      estimatedOneRmKg: estimates.length ? Math.max(...estimates) : null,
      volumeKg,
      durationSeconds: sets.reduce(
        (sum, set) => sum + (set.durationSeconds ?? 0),
        0,
      ),
    }
  }

  const comparisonRows =
    left && right
      ? left.exercises.map((exercise, index) => {
          const match =
            right.exercises.find(
              (other) =>
                exercise.routineSlotId &&
                exercise.routineSlotId === other.routineSlotId,
            ) ?? right.exercises.find((other) => other.order === exercise.order)
          return {
            key:
              exercise.routineSlotId ??
              `${exercise.order}:${exercise.slotName}`,
            left: exercise,
            right: match,
            index,
          }
        })
      : []

  function display(value: number | null | undefined, unit: string) {
    return value == null
      ? '—'
      : `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${unit}`
  }
  function change(a: number | null, b: number | null, unit: string) {
    if (a == null || b == null) return '—'
    const delta = b - a
    return delta === 0
      ? 'No change'
      : `${delta > 0 ? '+' : ''}${delta.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${unit}`
  }

  return (
    <section className="card p-5 md:p-6">
      <div>
        <p className="eyebrow">Compare sessions</p>
        <h2 className="mt-2 text-xl font-black">
          Repeat the same routine and compare
        </h2>
        <p className="mt-2 text-sm text-muted">
          We line up exercise slots and show the actual movement choice for each
          workout.
        </p>
      </div>
      {comparable.length < 2 ? (
        <p className="mt-5 rounded-xl bg-paper p-4 text-sm text-muted">
          Finish the same routine twice to compare its exercise slots.
        </p>
      ) : (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-muted">
              Session A
              <select
                className="field mt-1"
                value={leftId}
                onChange={(event) => {
                  const nextLeftId = event.target.value
                  const nextLeft = comparable.find(
                    (session) => session.id === nextLeftId,
                  )
                  const nextRight = comparable.find(
                    (session) =>
                      session.id !== nextLeftId &&
                      session.routineId === nextLeft?.routineId,
                  )
                  setLeftId(nextLeftId)
                  setRightId(nextRight?.id ?? '')
                }}
              >
                {comparable.map((session) => (
                  <option value={session.id} key={session.id}>
                    {session.name} ·{' '}
                    {dateLabel(session.workoutDate ?? session.completedAt ?? session.startedAt)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-muted">
              Session B
              <select
                className="field mt-1"
                value={rightId}
                onChange={(event) => setRightId(event.target.value)}
                disabled={!rightChoices.length}
              >
                {rightChoices.map((session) => (
                  <option value={session.id} key={session.id}>
                    {session.name} ·{' '}
                    {dateLabel(session.workoutDate ?? session.completedAt ?? session.startedAt)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {left && right ? (
            <>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {[left, right].map((session) => (
                  <div className="rounded-xl bg-paper p-4" key={session.id}>
                    <p className="text-xs font-semibold text-muted">
                      {dateLabel(session.workoutDate ?? session.completedAt ?? session.startedAt)}
                    </p>
                    <p className="mt-1 font-black">{session.name}</p>
                    <p className="mt-2 text-xs text-muted">
                      {session.metrics.totalReps} reps ·{' '}
                      {session.metrics.tonnageKg == null
                        ? 'tonnage —'
                        : `${session.metrics.tonnageKg.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg tonnage${session.metrics.tonnageComplete ? '' : ' partial'}`}{' '}
                      · {durationLabel(session.durationSeconds)}
                      {session.rating != null
                        ? ` · Rating ${session.rating}/5`
                        : ''}
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-5 space-y-3">
                {comparisonRows.map((row) => {
                  const a = summary(row.left)!
                  const b = summary(row.right)
                  const sameExercise = Boolean(
                    row.right &&
                    row.left.exerciseId &&
                    row.left.exerciseId === row.right.exerciseId,
                  )
          const sameWeightBasis = Boolean(
            sameExercise && !a.basisMixed && !b?.basisMixed &&
            (row.left.kind !== 'strength' || a.weightBasis === b?.weightBasis),
          )
                  return (
                    <article
                      className="rounded-xl border border-line p-4"
                      key={row.key}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="font-black">
                          {row.index + 1} ·{' '}
                          {row.left.slotName}
                        </h3>
                        {row.right && (
                          <span className="text-xs text-muted">
                            {sameExercise && sameWeightBasis
                              ? 'Same movement and weight basis'
                              : sameExercise
                                ? 'Same movement; weight bases differ or are mixed'
                              : `Different choices: ${row.left.name} · ${row.right.name}`}
                          </span>
                        )}
                      </div>
                      <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                        <p>
                          Session A:{' '}
                          <span className="font-semibold">{row.left.name}</span>
                          <br />
                          <span className="text-xs text-muted">
                            {a.setCount} sets · {a.totalReps} reps · {a.basisMixed ? 'mixed weight bases' : a.weightBasis ? weightBasisLabel(a.weightBasis) : ''} · best load{' '}
                            {display(a.bestLoadKg, 'kg')} · e1RM{' '}
                            {display(a.estimatedOneRmKg, 'kg')} · normalized volume{' '}
                            {display(a.volumeKg, 'kg')}
                            {row.left.kind === 'cardio'
                              ? ` · ${durationLabel(a.durationSeconds)}`
                              : ''}
                          </span>
                        </p>
                        <p>
                          {row.right ? (
                            <>
                              Session B:{' '}
                              <span className="font-semibold">
                                {row.right.name}
                              </span>
                              <br />
                              <span className="text-xs text-muted">
                                {b?.setCount} sets · {b?.totalReps} reps · {b?.basisMixed ? 'mixed weight bases' : b?.weightBasis ? weightBasisLabel(b.weightBasis) : ''} · best
                                load {display(b?.bestLoadKg, 'kg')} · e1RM{' '}
                                {display(b?.estimatedOneRmKg, 'kg')} · normalized volume{' '}
                                {display(b?.volumeKg, 'kg')}
                                {row.right.kind === 'cardio'
                                  ? ` · ${durationLabel(b?.durationSeconds ?? 0)}`
                                  : ''}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs text-muted">
                              No matching slot in Session B.
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted">
                          {sameExercise && b && sameWeightBasis
                            ? `Change: best load ${change(a.bestLoadKg, b.bestLoadKg, 'kg')} · reps ${change(a.totalReps, b.totalReps, 'reps')} · e1RM ${change(a.estimatedOneRmKg, b.estimatedOneRmKg, 'kg')} · normalized volume ${change(a.volumeKg, b.volumeKg, 'kg')}`
                            : sameExercise && b
                              ? `Reps change ${change(a.totalReps, b.totalReps, 'reps')}. Loads, estimated 1RM, and volume are not compared across weight bases.`
                            : 'Movement choices differ; each movement is summarized separately.'}
                        </p>
                      </div>
                    </article>
                  )
                })}
              </div>
            </>
          ) : (
            <p className="mt-5 rounded-xl bg-paper p-4 text-sm text-muted">
              Choose two completed sessions from the same routine.
            </p>
          )}
        </>
      )}
    </section>
  )
}

function HistoryPage({ history, exerciseLibrary, onRefresh, focusedSessionId }: { history: WorkoutSession[]; exerciseLibrary: ExerciseDefinition[]; onRefresh: () => Promise<void>; focusedSessionId: string | null }) {
  const [editing, setEditing] = useState<WorkoutSession | null>(null)
  const [historyError, setHistoryError] = useState('')
  const [historyBusy, setHistoryBusy] = useState(false)
  async function deleteSession(session: WorkoutSession) {
    if (!window.confirm(`Permanently delete ?${session.name}? and its logged sets?`)) return
    setHistoryBusy(true); setHistoryError('')
    try { await request<null>(`/api/sessions/${session.id}/history`, { method: 'DELETE' }); await onRefresh() }
    catch (error) { setHistoryError(error instanceof Error ? error.message : 'Could not delete workout.') }
    finally { setHistoryBusy(false) }
  }
  function describeSet(
    exercise: WorkoutSession['exercises'][number],
    set: WorkoutSet,
  ) {
    let description: string
    if (exercise.kind === 'bodyweight') {
      const added = set.weightKg ?? 0
      const load =
        set.bodyMassKg == null
          ? added > 0
            ? `+ ${added} kg added (body mass not recorded)`
            : 'Bodyweight (body mass not recorded)'
          : `${set.bodyMassKg} kg body mass${added > 0 ? ` + ${added} kg added` : ''}`
      description = `${load} × ${set.reps}`
    } else if (exercise.kind === 'cardio')
      description = `${durationLabel(set.durationSeconds ?? 0)}${set.heartRateBpm != null ? ` · ${set.heartRateBpm} bpm` : ''}${set.resistanceLevel != null ? ` · resistance ${set.resistanceLevel}` : ''}${set.rpm != null ? ` · ${set.rpm} RPM` : ''}`
    else description = `${set.weightKg} kg ${weightBasisLabel(set.weightBasis)} × ${set.reps}`
    const details = [
      set.percentageOfOneRm != null ? `${set.percentageOfOneRm}% 1RM` : '',
      set.estimatedOneRmKg != null
        ? `estimated 1RM ${set.estimatedOneRmKg} kg${exercise.kind === 'strength' ? ` (${weightBasisLabel(set.weightBasis)})` : ''}`
        : '',
      set.actualTempo ? `tempo ${set.actualTempo}` : '',
    ].filter(Boolean)
    return `${description}${details.length ? ` (${details.join(' · ')})` : ''}`
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div>
        <h2 className="mb-4 text-xl font-black">Recent workouts</h2>{historyError && <p role="alert" className="error-banner">{historyError}</p>}
        {history.length ? (
          <div className="space-y-3">
            {history.map((session) => (
              <details className="card history-card group p-5" key={session.id} open={session.id === focusedSessionId}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-muted">
                      {sessionDate(session).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                    <h3 className="mt-1 text-lg font-black">{session.name}</h3>{session.excludedFromStats && <p className="text-xs text-muted">Excluded from progress and statistics</p>}
                    <p className="mt-1 text-sm text-muted">
                      {session.exercises.reduce(
                        (sum, x) =>
                          sum + x.sets.filter((s) => s.completed).length,
                        0,
                      )}{' '}
                      completed sets · {session.metrics.totalReps} reps ·{' '}
                      {session.metrics.tonnageKg == null
                        ? 'tonnage —'
                        : `${session.metrics.tonnageKg.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg tonnage${!session.metrics.tonnageComplete ? ' (partial)' : ''}`}{' '}
                      · {durationLabel(session.durationSeconds)}
                      {session.rating != null
                        ? ` · Rated ${session.rating}/5`
                        : ''}
                    </p>
                  </div>
                  <span className="text-2xl text-muted group-open:rotate-45">
                    +
                  </span>
                </summary>
                <div className="mt-5 border-t border-line pt-4">
                  <div className="mb-5 flex flex-wrap gap-2"><button className="button-quiet" onClick={() => setEditing(session)} disabled={historyBusy}>Edit workout</button><button className="button-quiet" onClick={() => deleteSession(session)} disabled={historyBusy}>Delete workout</button></div>
                  {session.exercises.map((exercise) => (
                    <div key={exercise.id} className="mb-4">
                      <h4 className="text-sm font-bold">{exercise.name}</h4>
                      <p className="mt-1 text-sm text-muted">
                        {exercise.sets
                          .filter((s) => s.completed)
                          .map((s) => describeSet(exercise, s))
                          .join(' · ') || 'No completed sets'}
                      </p>
                    </div>
                  ))}
                  {session.ratingNote && (
                    <p className="rounded-xl bg-paper p-3 text-sm text-muted">
                      Session note: {session.ratingNote}
                    </p>
                  )}
                  {session.notes && (
                    <p className="mt-2 rounded-xl bg-paper p-3 text-sm text-muted">
                      {session.notes}
                    </p>
                  )}
                </div>
              </details>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No finished workouts yet"
            body="Finish a session to see it here."
          />
        )}
      </div>
      <ActivityCalendar history={history.filter(session => !session.excludedFromStats)} />
      {editing && <HistoryEditor session={editing} exerciseLibrary={exerciseLibrary} onClose={() => setEditing(null)} onRefresh={onRefresh} />}
    </div>
  )
}

function HistoryEditor({ session, exerciseLibrary, onClose, onRefresh }: { session: WorkoutSession; exerciseLibrary: ExerciseDefinition[]; onClose: () => void; onRefresh: () => Promise<void> }) {
  const [current, setCurrent] = useState(session)
  const [name, setName] = useState(session.name)
  const [notes, setNotes] = useState(session.notes)
  const [note, setNote] = useState(session.ratingNote)
  const [rating, setRating] = useState(session.rating?.toString() ?? '')
  const [excluded, setExcluded] = useState(session.excludedFromStats)
  const initialDate = sessionDate(session)
  const [workoutDate, setWorkoutDate] = useState(session.workoutDate ?? `${initialDate.getFullYear()}-${String(initialDate.getMonth() + 1).padStart(2, '0')}-${String(initialDate.getDate()).padStart(2, '0')}`)
  const [newExerciseId, setNewExerciseId] = useState('')
  const [newSetCount, setNewSetCount] = useState('3')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function saveSet(id: string, value: WorkoutSetInput) {
    setBusy(true); setError('')
    try { setCurrent(await request<WorkoutSession>(`/api/sessions/${session.id}/sets/${id}`, { method: 'PUT', body: json(value) })); await onRefresh() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save set.') }
    finally { setBusy(false) }
  }
  async function changeChoice(exercise: WorkoutSession['exercises'][number], exerciseId: string) {
    if (exercise.exerciseId === exerciseId) return
    const hasLoggedValues = exercise.sets.some(set => set.completed || set.weightKg !== null || set.reps !== null || set.rpe !== null || set.rir !== null || set.actualTempo !== null || set.durationSeconds !== null || set.heartRateBpm !== null || set.resistanceLevel !== null || set.rpm !== null)
    const confirmCorrection = hasLoggedValues && window.confirm(`Keep all ${exercise.sets.filter(set => set.completed).length} saved sets and attribute them to this corrected exercise?`)
    if (hasLoggedValues && !confirmCorrection) return
    setBusy(true); setError('')
    try {
      setCurrent(await request<WorkoutSession>(`/api/sessions/${session.id}/exercises`, { method: 'POST', body: json({ slotId: exercise.id, exerciseId, confirmCorrection }) }))
      await onRefresh()
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not correct exercise.') }
    finally { setBusy(false) }
  }
  async function addExercise() {
    if (!newExerciseId) return
    setBusy(true); setError('')
    try {
      setCurrent(await request<WorkoutSession>(`/api/sessions/${session.id}/exercises`, { method: 'POST', body: json({ slotId: null, exerciseId: newExerciseId, sets: Number(newSetCount) }) }))
      await onRefresh()
      setNewExerciseId('')
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not add exercise.') }
    finally { setBusy(false) }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await request<null>(`/api/sessions/${session.id}/history`, { method: 'PUT', body: json({ name, notes, rating: rating ? Number(rating) : null, note, excludedFromStats: excluded, workoutDate }) }); await onRefresh(); onClose() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save workout.') }
    finally { setBusy(false) }
  }
  return <Modal label="Edit historical workout" onClose={onClose} wide><form className="editor-form" onSubmit={save}>
    <div className="flex justify-between gap-4"><h2>Edit workout</h2><button type="button" aria-label="Close" onClick={onClose}><Icon name="close" /></button></div>
    {error && <p role="alert" className="error-banner mt-5">{error}</p>}
    <label className="mt-5 block">Workout name<input className="field mt-2" value={name} onChange={e => setName(e.target.value)} required maxLength={100} /></label>
    <label className="mt-4 block">Workout date<input className="field mt-2 min-h-12" type="date" value={workoutDate} max={localDateInput()} onChange={e => setWorkoutDate(e.target.value)} required /></label>
    <label className="mt-4 block">Notes<textarea className="field mt-2" value={notes} maxLength={2000} onChange={e => setNotes(e.target.value)} /></label>
    <div className="mt-4 grid gap-3 sm:grid-cols-2"><label>Rating<select className="field mt-2" value={rating} onChange={e => setRating(e.target.value)}><option value="">No rating</option>{[1,2,3,4,5].map(n => <option key={n} value={n}>{n} / 5</option>)}</select></label><label>Reflection<input className="field mt-2" maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label></div>
    <label className="mt-5 flex items-center gap-3"><input type="checkbox" checked={!excluded} onChange={e => setExcluded(!e.target.checked)} /> Include this workout in progress and statistics</label>
    <p className="mt-5 text-sm text-muted">Save each set individually. Changes to sets take effect immediately.</p>
    <section className="mt-6 rounded-xl border border-line p-4"><h3 className="font-bold">Add a missed exercise</h3><label className="mt-3 block text-sm">Exercise<select className="field mt-2 min-h-12" value={newExerciseId} onChange={e => setNewExerciseId(e.target.value)}><option value="">Choose from your library</option>{exerciseLibrary.map(exercise => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}</select></label><label className="mt-3 block text-sm">Sets<input className="field mt-2 min-h-12" type="number" inputMode="numeric" min="1" max="20" value={newSetCount} onChange={e => setNewSetCount(e.target.value)} /></label><button type="button" className="button-accent mt-4 min-h-12 w-full sm:w-auto" disabled={busy || !newExerciseId || Number(newSetCount) < 1 || Number(newSetCount) > 20} onClick={addExercise}>Add exercise</button></section>
    {current.exercises.map(exercise => <section key={exercise.id} className="mt-5"><h3 className="mb-3 font-bold">{exercise.name}{exercise.skipped ? ' · skipped' : ''}{exercise.kind === 'strength' ? ` · ${weightBasisLabel(exercise.weightBasis)}` : ''}</h3>{!exercise.skipped && <label className="mb-3 block text-sm">Correct exercise<select className="field mt-2 min-h-12" value={exercise.exerciseId ?? ""} disabled={busy} onChange={e => changeChoice(exercise, e.target.value)}><option value="" disabled>{exercise.name}</option>{exerciseLibrary.filter(option => option.kind === exercise.kind).map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>}<div className="workout-exercise space-y-2">{exercise.sets.map(set => <SetRow key={`${set.id}:${set.weightKg}:${set.reps}:${set.completed}:${set.durationSeconds}`} set={set} kind={exercise.kind} weightBasis={set.weightBasis} oneRepMaxKg={exercise.oneRepMaxKg} targetHeartRateMin={exercise.targetHeartRateMin} targetHeartRateMax={exercise.targetHeartRateMax} targetResistanceLevel={exercise.targetResistanceLevel} targetRpm={exercise.targetRpm} busy={busy} disabled={false} onSave={value => saveSet(set.id, value)} />)}</div></section>)}
    <div className="mt-8 flex justify-end gap-3 border-t border-line pt-5"><button type="button" className="button-quiet" onClick={onClose}>Close</button><button className="button-primary" disabled={busy}>Save workout</button></div>
  </form></Modal>
}

function ExercisesPage({
  exercises,
  onNew,
  onEdit,
  onDelete,
}: {
  exercises: ExerciseDefinition[]
  onNew: () => void
  onEdit: (exercise: ExerciseDefinition) => void
  onDelete: (exercise: ExerciseDefinition) => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ExerciseKind | 'all'>('all')
  const visible = exercises
    .filter(
      (e) =>
        (filter === 'all' || e.kind === filter) &&
        e.name.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => a.name.localeCompare(b.name))
  return (
    <div className="library-page">
      <div className="library-toolbar">
        <label className="search-field">
          <Icon name="search" size={19} />
          <input
            type="search"
            aria-label="Search exercises"
            placeholder="Find a movement…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd>↵</kbd>
        </label>
        <button className="button-accent" onClick={onNew}>
          <Icon name="plus" size={17} /> Add exercise
        </button>
      </div>
      <div className="library-filter-row">
        <div className="filter-tabs" role="group" aria-label="Exercise type">
          {(['all', 'strength', 'bodyweight', 'cardio'] as const).map(
            (kind) => (
              <button
                key={kind}
                aria-pressed={filter === kind}
                onClick={() => setFilter(kind)}
              >
                {kind === 'all'
                  ? 'All movements'
                  : kind.charAt(0).toUpperCase() + kind.slice(1)}
                <span>
                  {
                    exercises.filter((e) => kind === 'all' || e.kind === kind)
                      .length
                  }
                </span>
              </button>
            ),
          )}
        </div>
        <span className="library-count">{visible.length} movements</span>
      </div>
      {visible.length ? (
        <div className="exercise-grid">
          {visible.map((exercise) => (
            <article
              className={`card exercise-tile kind-${exercise.kind}`}
              key={exercise.id}
            >
              <div className="exercise-tile-top">
                <span className="exercise-type-icon">
                  <Icon
                    name={
                      exercise.kind === 'cardio'
                        ? 'bolt'
                        : exercise.kind === 'bodyweight'
                          ? 'target'
                          : 'exercise'
                    }
                    size={25}
                  />
                </span>
                <span className="type-tag">
                  {exercise.kind === 'strength'
                    ? 'STRENGTH'
                    : exercise.kind.toUpperCase()}
                </span>
              </div>
              <h2>{exercise.name}</h2>
              <p>
                {exercise.kind === 'strength'
                  ? `Logging basis: ${weightBasisLabel(exercise.weightBasis)}`
                  : exercise.kind === 'bodyweight'
                    ? 'Bodyweight · added load'
                    : 'Cardio exercise'}
              </p>
              <p>
                {exercise.oneRepMaxKg
                  ? <><strong>{exercise.oneRepMaxKg}</strong> kg entered 1RM · {weightBasisLabel(exercise.oneRepMaxWeightBasis)}</>
                  : 'No entered 1RM'}
              </p>
              <div className="exercise-tile-footer">
                <button className="text-link" onClick={() => onEdit(exercise)}>
                  Edit movement <Icon name="arrow" size={15} />
                </button>
                <button
                  className="remove-exercise"
                  aria-label={`Remove ${exercise.name}`}
                  onClick={() => onDelete(exercise)}
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          title={
            exercises.length
              ? 'No matching movements'
              : 'No exercises yet'
          }
          body={
            exercises.length
              ? 'Try another name or change the exercise type.'
              : 'Build your personal collection of strength, bodyweight and cardio movements.'
          }
          action={
            exercises.length ? 'Clear filters' : 'Add your first exercise'
          }
          onAction={
            exercises.length
              ? () => {
                  setQuery('')
                  setFilter('all')
                }
              : onNew
          }
        />
      )}
    </div>
  )
}

function ExerciseEditor({
  exercise,
  busy,
  error,
  onClose,
  onSave,
}: {
  exercise: ExerciseDefinition | null
  busy: boolean
  error?: string
  onClose: () => void
  onSave: (input: ExerciseLibraryInput) => void
}) {
  const [name, setName] = useState(exercise?.name ?? '')
  const [kind, setKind] = useState<ExerciseKind>(exercise?.kind ?? 'strength')
  const [weightBasis, setWeightBasis] = useState<ExerciseWeightBasis>(exercise?.weightBasis ?? 'total')
  const [oneRepMax, setOneRepMax] = useState(
    exercise?.oneRepMaxKg?.toString() ?? '',
  )
  const [oneRepMaxBasis, setOneRepMaxBasis] = useState<ExerciseWeightBasis>(exercise?.oneRepMaxWeightBasis ?? exercise?.weightBasis ?? 'total')
  const [oneRepMaxChanged, setOneRepMaxChanged] = useState(false)
  const [conversionPreview, setConversionPreview] = useState<ExerciseWeightBasisPreview | null>(null)
  const [pendingSave, setPendingSave] = useState<ExerciseLibraryInput | null>(null)
  const [previewError, setPreviewError] = useState('')
  function exerciseInput(): ExerciseLibraryInput {
    return {
      name,
      kind,
      oneRepMaxKg: oneRepMax === '' ? null : Number(oneRepMax),
      weightBasis: kind === 'strength' ? weightBasis : 'total',
      oneRepMaxWeightBasis: kind !== 'strength'
        ? 'total'
        : oneRepMaxChanged || !exercise ? weightBasis : oneRepMaxBasis,
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    const next = exerciseInput()
    setPreviewError('')
    if (exercise && kind === 'strength' && weightBasis === 'perSide') {
      try {
        const preview = await request<ExerciseWeightBasisPreview>(
          `/api/exercises/${exercise.id}/weight-basis-preview`,
          { method: 'POST', body: json({ targetWeightBasis: 'perSide' }) },
        )
        if (preview.affectedSetCount > 0) {
          setPendingSave(next)
          setConversionPreview(preview)
          return
        }
      } catch (cause) {
        setPreviewError(cause instanceof Error ? cause.message : 'Could not preview the saved sets.')
        return
      }
    }
    onSave(next)
  }
  function confirmConversion() {
    if (!conversionPreview || !pendingSave) return
    onSave({
      ...pendingSave,
      basisConversion: {
        expectedWeightBasisVersion: conversionPreview.weightBasisVersion,
        expectedSetCount: conversionPreview.affectedSetCount,
        expectedFingerprint: conversionPreview.fingerprint,
      },
    })
  }
  return (
    <Modal label="Exercise editor" onClose={onClose}>
      <form onSubmit={submit} className="editor-form">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow mb-2">Exercise library</p>
            <h2 className="text-2xl font-black">
              {exercise ? 'Edit exercise' : 'Add an exercise'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-2xl leading-none text-muted hover:text-ink"
            aria-label="Close"
          >
            <Icon name="close" />
          </button>
        </div>
        {error && (
          <p role="alert" className="error-banner mt-5">
            {error}
          </p>
        )}
        {previewError && <p role="alert" className="error-banner mt-5">{previewError}</p>}
        <label className="mt-7 block text-sm font-bold">
          Exercise name
          <input
            className="field mt-2"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            required
            autoFocus
            placeholder="e.g. Incline chest press"
          />
        </label>
        <label className="mt-5 block text-sm font-bold">
          Exercise type
          <select
            className="field mt-2"
            value={kind}
            onChange={(event) => {
              const nextKind = event.target.value as ExerciseKind
              setKind(nextKind)
              if (nextKind !== 'strength') setWeightBasis('total')
              if (nextKind === 'cardio') setOneRepMax('')
              setConversionPreview(null)
              setPendingSave(null)
            }}
          >
            <option value="strength">Loaded strength</option>
            <option value="bodyweight">Bodyweight</option>
            <option value="cardio">Cardio</option>
          </select>
        </label>
        {kind === 'strength' && (
          <div className="mt-5">
            <label className="block text-sm font-bold" htmlFor="exercise-weight-basis">Weight entry basis</label>
            <select
              id="exercise-weight-basis"
              className="field mt-2"
              value={weightBasis}
              onChange={(event) => {
                setWeightBasis(event.target.value as ExerciseWeightBasis)
                setConversionPreview(null)
                setPendingSave(null)
              }}
            >
              <option value="total">Total · one load for the whole movement</option>
              <option value="perSide">Per side / per dumbbell</option>
              <option value="addedPlates">Added plates only</option>
            </select>
            <p className="mt-2 text-xs leading-5 text-muted">
              {weightBasis === 'perSide'
                ? 'Enter the load for one matching side or dumbbell. A dual-stack cable uses one stack value.'
                : weightBasis === 'addedPlates'
                  ? 'Enter all added plate weight. Do not estimate a fixed bar or lever contribution.'
                  : 'Enter the total load for the full movement. This is the existing default.'}
            </p>
            {exercise && weightBasis === 'perSide' && (
              <p className="mt-2 text-xs leading-5 text-muted">When saved sets use total load, LIFT previews and asks before converting those records. Other saved bases stay separate.</p>
            )}
          </div>
        )}
        {kind === 'bodyweight' && (
          <p className="mt-3 text-xs leading-5 text-muted">Bodyweight sets continue to record added load separately from the saved body-mass snapshot.</p>
        )}
        {kind !== 'cardio' && (
          <label className="mt-5 block text-sm font-bold">
            Entered 1RM (kg · {weightBasisLabel(oneRepMaxChanged || !exercise ? weightBasis : oneRepMaxBasis)}){' '}
            <span className="font-normal text-muted">(optional)</span>
            <input
              className="field mt-2"
              type="number"
              min="1"
              max="9999.99"
              step="0.25"
              inputMode="decimal"
              value={oneRepMax}
              onChange={(event) => {
                setOneRepMax(event.target.value)
                setOneRepMaxChanged(true)
                setOneRepMaxBasis(weightBasis)
              }}
              placeholder="Use a recent tested max"
            />
          </label>
        )}
        <p className="mt-3 text-xs leading-5 text-muted">
          Saved 1RMs keep their recorded basis and are used only with matching sets. Estimated 1RMs use a generalized RPE chart for sets of 1–12 reps at RPE 6–10.
        </p>
        {conversionPreview && pendingSave ? (
          <section role="alertdialog" aria-label="Confirm load conversion" className="mt-6 rounded-xl border border-accent/40 bg-paper p-4">
            <h3 className="font-bold">Convert recorded total loads?</h3>
            <p className="mt-2 text-sm leading-6">This will halve {conversionPreview.affectedSetCount} saved sets across {conversionPreview.affectedWorkoutCount} workouts for this exercise. Reps and workout dates stay unchanged.</p>
            {conversionPreview.examples.length > 0 && <p className="mt-2 text-sm text-muted">Examples: {conversionPreview.examples.map(item => `${item.beforeKg} kg → ${item.afterKg} kg`).join(' · ')}</p>}
            {conversionPreview.oneRepMaxBeforeKg != null && <p className="mt-2 text-sm text-muted">Entered 1RM stays {conversionPreview.oneRepMaxBeforeKg} kg in the {weightBasisLabel(conversionPreview.oneRepMaxWeightBasis)} basis. It is not compared with sets in another basis.</p>}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" className="button-quiet min-h-11" disabled={busy} onClick={() => { setConversionPreview(null); setPendingSave(null) }}>Back</button>
              <button type="button" className="button-primary min-h-11" disabled={busy} onClick={confirmConversion}>{busy ? 'Saving…' : 'Confirm conversion and save'}</button>
            </div>
          </section>
        ) : (
          <div className="mt-8 flex justify-end gap-3 border-t border-line pt-5">
            <button type="button" className="button-quiet" onClick={onClose}>Cancel</button>
            <button className="button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save exercise'}</button>
          </div>
        )}
      </form>
    </Modal>
  )
}

function RoutineEditor({
  routine,
  busy,
  error,
  library,
  onClose,
  onSave,
}: {
  routine: Routine | null
  busy: boolean
  error?: string
  library: ExerciseDefinition[]
  onClose: () => void
  onSave: (input: RoutineInput) => void
}) {
  const [name, setName] = useState(routine?.name ?? '')
  const [exercises, setExercises] = useState<RoutineInput['exercises']>(
    routine?.exercises.map((x) => ({
      id: x.id,
      groupId: x.groupId,
      name: x.name,
      exerciseId: x.exerciseId,
      options: x.options.map((option) => ({
        name: option.name,
        exerciseId: option.exerciseId,
      })),
      sets: x.sets,
      targetReps: x.targetReps,
      section: x.section,
      targetTempo: x.targetTempo ?? '',
      targetHeartRateMin: x.targetHeartRateMin,
      targetHeartRateMax: x.targetHeartRateMax,
      targetResistanceLevel: x.targetResistanceLevel,
      targetRpm: x.targetRpm,
      targetDurationSeconds: x.targetDurationSeconds,
    })) ?? [
      {
        name: '',
        groupId: null,
        exerciseId: null,
        options: [{ name: '', exerciseId: null }],
        sets: 3,
        targetReps: 8,
        section: 'work',
        targetTempo: '',
        targetHeartRateMin: null,
        targetHeartRateMax: null,
        targetResistanceLevel: null,
        targetRpm: null,
        targetDurationSeconds: null,
      },
    ],
  )

  const groups = [
    ...new Set(
      exercises
        .map((exercise) => exercise.groupId)
        .filter((groupId): groupId is string => Boolean(groupId)),
    ),
  ].map((groupId) => ({
    groupId,
    count: exercises.filter((exercise) => exercise.groupId === groupId).length,
  }))

  function assignGroup(index: number, groupId: string | null) {
    setExercises((current) => {
      const oldGroup = current[index].groupId
      const oldCount = oldGroup
        ? current.filter((exercise) => exercise.groupId === oldGroup).length
        : 0
      return current.map((exercise, i) => {
        if (i === index) return { ...exercise, groupId }
        if (
          oldGroup &&
          oldGroup !== groupId &&
          oldCount <= 2 &&
          exercise.groupId === oldGroup
        )
          return { ...exercise, groupId: null }
        return exercise
      })
    })
  }

  function groupWithPrevious(index: number) {
    if (index === 0) return
    const currentGroup = exercises[index].groupId
    const previousGroup = exercises[index - 1].groupId
    const targetGroup = previousGroup ?? currentGroup ?? crypto.randomUUID()
    setExercises((current) =>
      current.map((exercise, i) => {
        const belongsToMerge =
          currentGroup &&
          currentGroup !== targetGroup &&
          exercise.groupId === currentGroup
        return i === index || i === index - 1 || belongsToMerge
          ? { ...exercise, groupId: targetGroup }
          : exercise
      }),
    )
  }

  function removeSlot(index: number) {
    setExercises((current) => {
      const groupId = current[index].groupId
      const members = groupId
        ? current.filter((exercise) => exercise.groupId === groupId).length
        : 0
      return current
        .filter((_, i) => i !== index)
        .map((exercise) =>
          groupId && members <= 2 && exercise.groupId === groupId
            ? { ...exercise, groupId: null }
            : exercise,
        )
    })
  }

  function change(
    index: number,
    field: 'name' | 'sets' | 'targetReps' | 'section' | 'targetTempo',
    value: string,
  ) {
    setExercises((current) =>
      current.map((item, i) => {
        if (i !== index) return item
        if (field === 'name') return { ...item, name: value }
        if (field === 'section')
          return { ...item, section: value as 'work' | 'warmup' | 'cooldown' }
        if (field === 'targetTempo') return { ...item, targetTempo: value }
        return { ...item, [field]: Number(value) }
      }),
    )
  }

  function changeCardioTarget(
    index: number,
    field:
      | 'targetHeartRateMin'
      | 'targetHeartRateMax'
      | 'targetResistanceLevel'
      | 'targetRpm'
      | 'targetDurationSeconds',
    value: string,
  ) {
    const numeric = value === '' ? null : Number(value)
    setExercises((current) =>
      current.map((item, i) =>
        i === index ? { ...item, [field]: numeric } : item,
      ),
    )
  }

  function changeOption(index: number, optionIndex: number, value: string) {
    setExercises((current) =>
      current.map((item, i) => {
        if (i !== index) return item
        const currentOption = item.options[optionIndex]
        const match = library.find(
          (entry) =>
            entry.name.trim().toLocaleLowerCase() ===
            value.trim().toLocaleLowerCase(),
        )
        const options = item.options.map((option, j) =>
          j === optionIndex
            ? { name: value, exerciseId: match?.id ?? null }
            : option,
        )
        const shouldUpdateLabel =
          optionIndex === 0 &&
          (!item.name.trim() || item.name === currentOption.name)
        return { ...item, name: shouldUpdateLabel ? value : item.name, options }
      }),
    )
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    onSave({ name, exercises })
  }

  return (
    <Modal label="Routine editor" onClose={onClose} wide>
      <form onSubmit={submit} className="editor-form routine-editor-form">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow mb-2">Training plan</p>
            <h2 className="text-2xl font-black">
              {routine ? 'Edit routine' : 'New routine'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-2xl leading-none text-muted hover:text-ink"
            aria-label="Close"
          >
            <Icon name="close" />
          </button>
        </div>
        {error && (
          <p role="alert" className="error-banner mt-5">
            {error}
          </p>
        )}
        <label className="mt-7 block text-sm font-bold">
          Routine name
          <input
            className="field mt-2"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            required
            placeholder="e.g. Upper body A"
          />
        </label>
        <div className="mt-7 flex items-center justify-between">
          <h3 className="font-black">Exercise slots</h3>
          <span className="text-xs text-muted">Shared set and rep targets</span>
        </div>
        <div className="mt-3 space-y-3">
          {exercises.map((exercise, index) => (
            <div
              key={index}
              className="rounded-xl border border-line bg-paper p-4"
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-muted">
                  Slot {index + 1}
                </span>
                <button
                  type="button"
                  disabled={exercises.length === 1}
                  className="text-xs font-bold text-muted hover:text-red-300"
                  onClick={() => removeSlot(index)}
                >
                  Remove slot
                </button>
              </div>
              <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                <label className="text-xs font-semibold text-muted">
                  Grouping
                  <select
                    className="field mt-1"
                    value={exercise.groupId ?? ''}
                    onChange={(event) =>
                      assignGroup(index, event.target.value || null)
                    }
                  >
                    <option value="">Individual exercise</option>
                    {groups.map((group, groupIndex) => (
                      <option key={group.groupId} value={group.groupId}>
                        {groupIndex + 1}.{' '}
                        {group.count === 2
                          ? 'Superset'
                          : group.count === 3
                            ? 'Tri-set'
                            : 'Giant set'}{' '}
                        ({group.count} slots)
                      </option>
                    ))}
                  </select>
                </label>
                <span className="pb-2 text-xs text-muted">
                  Group size sets the type.
                </span>
                <button
                  type="button"
                  className="button-quiet !px-3 !py-2"
                  disabled={index === 0}
                  onClick={() => groupWithPrevious(index)}
                >
                  Group with previous
                </button>
              </div>
              <label className="block text-xs font-semibold text-muted">
                Movement label
                <input
                  className="field mt-1"
                  value={exercise.name}
                  onChange={(e) => change(index, 'name', e.target.value)}
                  maxLength={100}
                  required
                  placeholder="e.g. Incline chest press"
                />
              </label>
              <div className="mt-4 space-y-2">
                <p className="text-xs font-semibold text-muted">
                  Exercise choices · use one each workout
                </p>
                {exercise.options.map((option, optionIndex) => (
                  <div key={optionIndex} className="flex items-end gap-2">
                    <label className="min-w-0 flex-1 text-xs font-semibold text-muted">
                      Choice {optionIndex + 1}
                      <input
                        className="field mt-1"
                        list="exercise-library-options"
                        value={option.name}
                        onChange={(event) =>
                          changeOption(index, optionIndex, event.target.value)
                        }
                        maxLength={100}
                        required
                        placeholder="e.g. Cable incline press"
                      />
                    </label>
                    <button
                      type="button"
                      className="button-quiet !px-3 !py-2"
                      disabled={exercise.options.length === 1}
                      onClick={() =>
                        setExercises((current) =>
                          current.map((item, i) =>
                            i === index
                              ? {
                                  ...item,
                                  options: item.options.filter(
                                    (_, j) => j !== optionIndex,
                                  ),
                                }
                              : item,
                          ),
                        )
                      }
                      aria-label={`Remove choice ${optionIndex + 1}`}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="button-quiet mt-2 !px-3 !py-2"
                disabled={exercise.options.length >= 8}
                onClick={() =>
                  setExercises((current) =>
                    current.map((item, i) =>
                      i === index
                        ? {
                            ...item,
                            options: [
                              ...item.options,
                              { name: '', exerciseId: null },
                            ],
                          }
                        : item,
                    ),
                  )
                }
              >
                + Add exercise choice
              </button>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-muted">
                  Section
                  <select
                    className="field mt-1"
                    value={exercise.section}
                    onChange={(e) => change(index, 'section', e.target.value)}
                  >
                    <option value="warmup">Warm-up</option>
                    <option value="work">Working sets</option>
                    <option value="cooldown">Cool-down</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-muted">
                  Target tempo (optional)
                  <input
                    className="field mt-1"
                    value={exercise.targetTempo ?? ''}
                    onChange={(e) =>
                      change(index, 'targetTempo', e.target.value)
                    }
                    maxLength={20}
                    placeholder="3-1-1"
                  />
                </label>
                <label className="text-xs font-semibold text-muted">
                  Sets
                  <input
                    className="field mt-1"
                    type="number"
                    min="1"
                    max="10"
                    value={exercise.sets}
                    onChange={(e) => change(index, 'sets', e.target.value)}
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-muted">
                  Reps
                  <input
                    className="field mt-1"
                    type="number"
                    min="1"
                    max="100"
                    value={exercise.targetReps}
                    onChange={(e) =>
                      change(index, 'targetReps', e.target.value)
                    }
                    required
                  />
                </label>
              </div>
              {exercise.options.some((option) =>
                library.some(
                  (definition) =>
                    definition.id === option.exerciseId &&
                    definition.kind === 'cardio',
                ),
              ) && (
                <div className="mt-4 rounded-xl bg-surface p-4">
                  <p className="text-xs font-bold text-muted">
                    Cardio targets · enter manually
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-muted">
                      Target duration (seconds)
                      <input
                        className="field mt-1"
                        type="number"
                        min="1"
                        max="14400"
                        value={exercise.targetDurationSeconds ?? ''}
                        onChange={(e) =>
                          changeCardioTarget(
                            index,
                            'targetDurationSeconds',
                            e.target.value,
                          )
                        }
                        placeholder="e.g. 900"
                      />
                    </label>
                    <label className="text-xs font-semibold text-muted">
                      Target resistance level
                      <input
                        className="field mt-1"
                        type="number"
                        min="0"
                        max="9999.99"
                        step="0.1"
                        value={exercise.targetResistanceLevel ?? ''}
                        onChange={(e) =>
                          changeCardioTarget(
                            index,
                            'targetResistanceLevel',
                            e.target.value,
                          )
                        }
                      />
                    </label>
                    <label className="text-xs font-semibold text-muted">
                      Target RPM
                      <input
                        className="field mt-1"
                        type="number"
                        min="1"
                        max="300"
                        step="0.1"
                        value={exercise.targetRpm ?? ''}
                        onChange={(e) =>
                          changeCardioTarget(index, 'targetRpm', e.target.value)
                        }
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs font-semibold text-muted">
                        Target HR min
                        <input
                          className="field mt-1"
                          type="number"
                          min="30"
                          max="240"
                          value={exercise.targetHeartRateMin ?? ''}
                          onChange={(e) =>
                            changeCardioTarget(
                              index,
                              'targetHeartRateMin',
                              e.target.value,
                            )
                          }
                          placeholder="bpm"
                        />
                      </label>
                      <label className="text-xs font-semibold text-muted">
                        Target HR max
                        <input
                          className="field mt-1"
                          type="number"
                          min="30"
                          max="240"
                          value={exercise.targetHeartRateMax ?? ''}
                          onChange={(e) =>
                            changeCardioTarget(
                              index,
                              'targetHeartRateMax',
                              e.target.value,
                            )
                          }
                          placeholder="bpm"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
        <datalist id="exercise-library-options">
          {library.map((item) => (
            <option key={item.id} value={item.name}>
              {item.kind}
            </option>
          ))}
        </datalist>
        <button
          type="button"
          className="button-quiet mt-3"
          disabled={exercises.length >= 20}
          onClick={() =>
            setExercises((current) => [
              ...current,
              {
                name: '',
                groupId: null,
                exerciseId: null,
                options: [{ name: '', exerciseId: null }],
                sets: 3,
                targetReps: 8,
                section: 'work',
                targetTempo: '',
                targetHeartRateMin: null,
                targetHeartRateMax: null,
                targetResistanceLevel: null,
                targetRpm: null,
                targetDurationSeconds: null,
              },
            ])
          }
        >
          + Add slot
        </button>
        <div className="mt-8 flex justify-end gap-3 border-t border-line pt-5">
          <button type="button" className="button-quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save routine'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function EmptyState({
  title,
  body,
  action,
  onAction,
}: {
  title: string
  body: string
  action?: string
  onAction?: () => void
}) {
  return (
    <div className="card empty-state">
      <div className="empty-state-art">
        <span />
        <span />
        <div>
          <Icon name="exercise" size={32} />
        </div>
      </div>
      <p className="eyebrow">GETTING STARTED</p>
      <h2>{title}</h2>
      <p>{body}</p>
      {action && (
        <button className="button-accent" onClick={onAction}>
          <Icon name="plus" size={16} />
          {action}
          <Icon name="arrow" size={16} />
        </button>
      )}
    </div>
  )
}

export default App
