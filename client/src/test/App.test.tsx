import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import {
  request,
  type ExerciseDefinition,
  type ExerciseProgress,
  type Routine,
  type Stats,
  type TrainingBlock,
  type ReviewConversationData,
  type ReviewConversationSummary,
  type ReviewSnapshot,
  type WorkoutSession,
  type WorkoutLoggingSettings,
  type WorkoutPerformance,
  type WorkoutSet,
} from '../api'
import { TrainingChart } from '../components/Studio'
import { dayKey, sessionDate } from '../components/dates'

vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  request: vi.fn(),
}))
const api = vi.mocked(request)
const date = new Date().toISOString()
const exercises: ExerciseDefinition[] = [
  {
    id: 'cable',
    name: 'Cable incline press',
    kind: 'strength',
    weightBasis: 'total',
    oneRepMaxKg: 100,
    oneRepMaxWeightBasis: 'total',
    weightBasisVersion: 1,
    createdAt: date,
  },
  {
    id: 'machine',
    name: 'Machine incline press',
    kind: 'strength',
    weightBasis: 'total',
    oneRepMaxKg: null,
    oneRepMaxWeightBasis: 'total',
    weightBasisVersion: 1,
    createdAt: date,
  },
  {
    id: 'bike',
    name: 'Stationary bike',
    kind: 'cardio',
    weightBasis: 'total',
    oneRepMaxKg: null,
    oneRepMaxWeightBasis: 'total',
    weightBasisVersion: 1,
    createdAt: date,
  },
  {
    id: 'row',
    name: 'Chest-supported row',
    kind: 'strength',
    weightBasis: 'total',
    oneRepMaxKg: null,
    oneRepMaxWeightBasis: 'total',
    weightBasisVersion: 1,
    createdAt: date,
  },
]
const set: WorkoutSet = {
  id: 'set-1',
  order: 0,
  targetReps: 8,
  weightKg: null,
  weightBasis: 'total',
  bodyMassKg: null,
  reps: null,
  rpe: null,
  rir: null,
  actualTempo: null,
  estimatedOneRmKg: null,
  percentageOfOneRm: null,
  targetDurationSeconds: null,
  durationSeconds: null,
  heartRateBpm: null,
  resistanceLevel: null,
  rpm: null,
  completed: false,
}
const session: WorkoutSession = {
  excludedFromStats: false,
  id: 'session-1',
  routineId: 'routine-1',
  name: 'Upper body A',
  startedAt: date,
  completedAt: null,
  workoutDate: null,
  notes: '',
  rating: null,
  ratingNote: '',
  durationSeconds: 0,
  metrics: { totalReps: 0, tonnageKg: null, tonnageComplete: false },
  exercises: [
    {
      id: 'slot-1',
      name: 'Cable incline press',
      slotName: 'Incline press',
      order: 0,
      routineSlotId: 'routine-slot-1',
      exerciseId: 'cable',
      kind: 'strength',
      weightBasis: 'total',
      oneRepMaxKg: 100,
      oneRepMaxWeightBasis: 'total',
      section: 'work',
      targetTempo: null,
      targetHeartRateMin: null,
      targetHeartRateMax: null,
      targetResistanceLevel: null,
      targetRpm: null,
      groupId: null,
      skipped: false,
      groupType: null,
      options: exercises
        .slice(0, 2)
        .map((e) => ({
          id: `option-${e.id}`,
          exerciseId: e.id,
          name: e.name,
          kind: e.kind,
          weightBasis: e.weightBasis,
          oneRepMaxKg: e.oneRepMaxKg,
          oneRepMaxWeightBasis: e.oneRepMaxWeightBasis,
        })),
      sets: [set],
    },
  ],
}
const routine: Routine = {
  id: 'routine-1',
  name: 'Upper body A',
  createdAt: date,
  exercises: [
    {
      id: 'routine-slot-1',
      name: 'Incline press',
      exerciseId: 'cable',
      groupId: null,
      groupType: null,
      options: exercises
        .slice(0, 2)
        .map((e) => ({ exerciseId: e.id, name: e.name, kind: e.kind, weightBasis: e.weightBasis })),
      sets: 3,
      targetReps: 8,
      section: 'work',
      targetTempo: null,
      targetHeartRateMin: null,
      targetHeartRateMax: null,
      targetResistanceLevel: null,
      targetRpm: null,
      targetDurationSeconds: null,
    },
  ],
}
const stats: Stats = {
  workouts: 4,
  weeklySets: 12,
  bests: [],
  personalRecords: [],
  sessionTonnageRecordKg: null,
}
const reviewSessionId = '11111111-1111-4111-8111-111111111111'
const localIsoDate = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
function makeExerciseProgress(): ExerciseProgress {
  const day = (offset: number) => {
    const value = new Date()
    value.setDate(value.getDate() - offset)
    return localIsoDate(value)
  }
  const point = (offset: number, sets: { reps: number; weightKg: number }[]) => ({
    date: day(offset), weightBasis: 'total' as const, bestLoadKg: Math.max(...sets.map(item => item.weightKg)),
    totalReps: sets.reduce((sum, item) => sum + item.reps, 0), estimatedOneRmKg: null, volumeKg: null,
    volumeComplete: true, sets: sets.map(item => ({ ...item, weightBasis: 'total' as const })),
  })
  return {
    exerciseId: 'cable', name: 'Cable incline press', weightBasis: 'total',
    points: [
      point(20, [{ reps: 8, weightKg: 60 }, { reps: 1, weightKg: 90 }]),
      point(10, [{ reps: 8, weightKg: 62.5 }]),
      point(2, [{ reps: 8, weightKg: 65 }, { reps: 1, weightKg: 100 }]),
    ],
    history: [
      point(20, [{ reps: 8, weightKg: 60 }, { reps: 1, weightKg: 90 }]),
      point(10, [{ reps: 8, weightKg: 62.5 }]),
      point(2, [{ reps: 8, weightKg: 65 }, { reps: 1, weightKg: 100 }]),
    ].map(({ date, sets }) => ({ date, sets })),
  }
}
function initialReviewRange() {
  const end = new Date()
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate())
  start.setDate(start.getDate() - 6)
  return { startDate: localIsoDate(start), endDate: localIsoDate(end) }
}
function makeReviewSnapshot(startDate: string, endDate: string): ReviewSnapshot {
  return {
    startDate, endDate,
    current: { workouts: 1, completedSets: 3, tonnageKg: 720, tonnageComplete: true, durationSeconds: 2700, averageRating: null, averageRpe: null },
    previous: { workouts: 0, completedSets: 0, tonnageKg: null, tonnageComplete: true, durationSeconds: 0, averageRating: null, averageRpe: null },
    workouts: [{ sessionId: reviewSessionId, date: startDate, name: 'Upper A', completedSets: 3, totalReps: 24, tonnageKg: 720, tonnageComplete: true, routineBased: true }],
    planComparisons: [{ sessionId: reviewSessionId, date: startDate, routineName: 'Upper A', loggedAsPlanned: 1, replacements: 1, explicitSkips: 0, noCompletedSetRecorded: 0, movements: [
      { planned: 'Cable incline press', logged: 'Machine incline press', plannedSets: 3, targetReps: 8, status: 'Logged replacement' },
    ] }],
  }
}
let savedReview: ReviewConversationData | null
let savedReviewList: ReviewConversationSummary[]
let reviewModelCalls: number

let active: WorkoutSession | null
let historyData: WorkoutSession[]
let savedRoutine: Routine | null
let createdExercise: (typeof exercises)[number] | null
let failExerciseSave: boolean
let workoutSettings: WorkoutLoggingSettings
let performanceData: WorkoutPerformance
let progressData: ExerciseProgress
let trainingBlocks: TrainingBlock[]

function makeSavedReview(startDate: string, endDate: string, messages: ReviewConversationData['messages'] = []): ReviewConversationData {
  return {
    conversation: { id: 'review-1111', title: 'How did I do?', startDate, endDate, timeZoneId: 'UTC', updatedAt: date },
    snapshot: makeReviewSnapshot(startDate, endDate),
    messages,
  }
}

beforeEach(() => {
  active = null
  historyData = []
  savedRoutine = null
  createdExercise = null
  failExerciseSave = false
  workoutSettings = { showRpe: true, showRir: true }
  performanceData = { sessionId: 'session-1', exercises: [] }
  progressData = makeExerciseProgress()
  trainingBlocks = []
  savedReview = null
  savedReviewList = []
  reviewModelCalls = 0
  api.mockReset()
  api.mockImplementation(async (path, options) => {
    if (path === '/api/me') return { email: 'test@example.test', workoutLoggingSettings: workoutSettings }
    if (path === '/api/me/workout-settings' && options?.method === 'PUT') {
      workoutSettings = JSON.parse(String(options.body))
      return workoutSettings
    }
    if (path === '/api/sessions/session-1/performance') return performanceData
    if (path.match(/^\/api\/exercises\/[^/]+\/progress$/)) {
      const id = path.split('/')[3]
      const exercise = exercises.find(item => item.id === id)
      return { ...progressData, exerciseId: id, name: exercise?.name ?? progressData.name }
    }
    if (path === '/api/routines' && options?.method === 'POST') {
      savedRoutine = routine
      return routine
    }
    if (path === '/api/routines')
      return savedRoutine ? [savedRoutine] : [routine]
    if (path === '/api/sessions/active') return active
    if (path === '/api/sessions/history') return historyData
    if (path === '/api/training-blocks' && options?.method === 'POST') {
      const input = JSON.parse(String(options.body))
      const created: TrainingBlock = {
        id: 'block-1', name: input.name, weeks: input.weeks, startDate: input.startDate,
        endDate: '2026-12-27', scheduleVersion: 1, completedSessions: 0, totalSessions: input.weeks,
        nextSessionId: 'block-session-1',
        sessions: Array.from({ length: input.weeks }, (_, index) => ({
          id: `block-session-${index + 1}`, routineId: routine.id, routineName: routine.name,
          weekNumber: index + 1, programOrder: index, plannedDate: input.startDate,
          scheduledDate: input.startDate, workoutSessionId: null, completed: false,
          inProgress: false, isNext: index === 0, canStart: index === 0,
        })),
      }
      trainingBlocks = [created]
      return created
    }
    if (path.startsWith('/api/training-blocks/') && path.endsWith('/reschedule') && options?.method === 'POST') {
      const input = JSON.parse(String(options.body))
      const current = trainingBlocks[0]
      const changes = [
        { sessionId: 'planned-1', routineName: 'Upper body A', fromDate: '2026-11-30', toDate: input.newDate, isRequestedSession: true },
        { sessionId: 'planned-2', routineName: 'Upper body A', fromDate: '2026-12-07', toDate: '2026-12-08', isRequestedSession: false },
      ]
      if (input.confirmChanges) {
        trainingBlocks = [{ ...current, scheduleVersion: 2, sessions: current.sessions.map(item => item.id === 'planned-1' ? { ...item, scheduledDate: input.newDate } : item.id === 'planned-2' ? { ...item, scheduledDate: '2026-12-08' } : item) }]
        return { block: trainingBlocks[0], applied: true, confirmationRequired: false, message: null, changes }
      }
      return { block: current, applied: false, confirmationRequired: true, message: 'Review date changes.', changes }
    }
    if (path === '/api/training-blocks') return trainingBlocks
    if (path === `/api/sessions/${reviewSessionId}/history` && !options?.method)
      return { ...structuredClone(session), id: reviewSessionId, completedAt: date, workoutDate: '2026-11-30' }
    if (path === '/api/sessions/session-1/history' && options?.method === 'PUT') {
      historyData = [{ ...historyData[0], ...JSON.parse(String(options.body)) }]
      return null
    }
    if (path === '/api/stats') return stats
    if (path.startsWith('/api/review/snapshot?')) {
      const query = new URLSearchParams(path.split('?')[1])
      return makeReviewSnapshot(query.get('startDate')!, query.get('endDate')!)
    }
    if (path === '/api/review/conversations' && options?.method === 'POST') {
      const input = JSON.parse(String(options.body))
      savedReview = makeSavedReview(input.startDate, input.endDate)
      savedReviewList = [savedReview.conversation, ...savedReviewList]
      return savedReview
    }
    if (path === '/api/review/conversations' && !options?.method) return savedReviewList
    if (path.match(/^\/api\/review\/conversations\/[^/]+$/) && !options?.method) return savedReview
    if (path.match(/^\/api\/review\/conversations\/[^/]+$/) && options?.method === 'DELETE') {
      savedReview = null
      savedReviewList = []
      return null
    }
    if (path.endsWith('/scope') && options?.method === 'PUT') {
      const input = JSON.parse(String(options.body))
      savedReview = makeSavedReview(input.startDate, input.endDate, savedReview?.messages)
      return savedReview
    }
    if (path.endsWith('/messages') && options?.method === 'POST') {
      reviewModelCalls++
      const input = JSON.parse(String(options.body))
      const userMessage = { id: `review-user-${reviewModelCalls}`, sequence: reviewModelCalls * 2 - 1, scopeVersion: 1, role: 'user' as const, content: input.question, createdAt: date, evidence: [] }
      const assistantMessage = { id: `review-assistant-${reviewModelCalls}`, sequence: reviewModelCalls * 2, scopeVersion: 1, role: 'assistant' as const, content: 'Your records show one completed session. [E1]', createdAt: date, evidence: [{ evidenceId: 'E1', sessionId: reviewSessionId, label: 'Nov 30 · Workout' }] }
      savedReview = makeSavedReview(savedReview!.conversation.startDate, savedReview!.conversation.endDate, [...savedReview!.messages, userMessage, assistantMessage])
      return { conversation: savedReview, errorCode: null, errorMessage: null }
    }
    if (path === '/api/exercises' && options?.method === 'POST') {
      if (failExerciseSave)
        throw new Error('That exercise name is already in your library.')
      const input = JSON.parse(String(options.body))
      createdExercise = { ...exercises[0], ...input, id: 'created-exercise' }
      return createdExercise
    }
    if (path === '/api/exercises') return createdExercise ? [...exercises, createdExercise] : exercises
    if (path === '/api/bodyweight') return []
    if (path === '/api/sessions' && options?.method === 'POST') {
      active = structuredClone(session)
      const input = JSON.parse(String(options.body))
      if (input.blockSessionId) active.trainingBlockSessionId = input.blockSessionId
      return active
    }
    if (path.match(/^\/api\/sessions\/[^/]+\/exercises$/) && options?.method === 'POST') {
      const input = JSON.parse(String(options.body))
      const chosen = [...exercises, ...(createdExercise ? [createdExercise] : [])].find((exercise) => exercise.id === input.exerciseId)
      if (historyData.some((item) => path === `/api/sessions/${item.id}/exercises`)) {
        const historical = historyData[0]
        if (input.confirmCorrection) {
          historyData = [{ ...historical, exercises: historical.exercises.map((exercise) => exercise.id === input.slotId ? { ...exercise, exerciseId: chosen!.id, name: chosen!.name, slotName: chosen!.name } : exercise) }]
        } else if (input.exerciseId) {
          historyData = [{ ...historical, exercises: [...historical.exercises, { ...session.exercises[0], id: 'history-added', name: chosen!.name, slotName: chosen!.name, exerciseId: chosen!.id, routineSlotId: null, skipped: false, sets: Array.from({ length: input.sets ?? 3 }, (_, index) => ({ ...set, id: `history-added-set-${index}` })) }] }]
        }
        return historyData[0]
      }
      if (input.exerciseId === null) {
        active = {
          ...active!,
          exercises: active!.exercises.map((exercise) =>
            exercise.id === input.slotId ? { ...exercise, skipped: input.skip !== false } : exercise,
          ),
        }
      } else if (input.confirmCorrection) {
        active = {
          ...active!,
          exercises: active!.exercises.map((exercise) =>
            exercise.id === input.slotId ? { ...exercise, exerciseId: chosen!.id, name: chosen!.name } : exercise,
          ),
        }
      } else {
        const source = input.slotId ? active!.exercises.find((exercise) => exercise.id === input.slotId) : null
        active = {
          ...active!,
          exercises: [
            ...active!.exercises.map((exercise) => exercise.id === input.slotId && !exercise.sets.some(set => set.completed || set.weightKg !== null || set.reps !== null) ? { ...exercise, skipped: true } : exercise),
            {
              ...session.exercises[0],
              id: `added-${active!.exercises.length}`,
              name: chosen!.name,
              slotName: chosen!.name,
              routineSlotId: null,
              exerciseId: chosen!.id,
              skipped: false,
              sets: Array.from({ length: input.sets ?? source?.sets.length ?? 3 }, (_, index) => ({ ...set, id: `added-set-${index}` })),
            },
          ],
        }
      }
      return active
    }
    if (path.endsWith('/choice')) {
      const input = JSON.parse(String(options?.body))
      const choice = exercises.find((exercise) => exercise.id === input.exerciseId)!
      active = {
        ...active!,
        exercises: active!.exercises.map((exercise) => exercise.id === path.split('/').at(-2)
          ? { ...exercise, exerciseId: choice.id, name: choice.name, kind: choice.kind, oneRepMaxKg: choice.oneRepMaxKg, skipped: false }
          : exercise),
      }
      return active
    }
    if (path.includes('/sets/') && historyData.some((item) => path.startsWith(`/api/sessions/${item.id}/sets/`))) {
      const historical = historyData[0]
      const setId = path.split('/').at(-1)
      const input = JSON.parse(String(options?.body))
      historyData = [{
        ...historical,
        exercises: historical.exercises.map((exercise) => ({
          ...exercise,
          sets: exercise.sets.map((savedSet) => savedSet.id === setId ? { ...savedSet, ...input } : savedSet),
        })),
      }]
      return historyData[0]
    }
    if (path.includes('/sets/')) {
      const setId = path.split('/').at(-1)
      const input = JSON.parse(String(options?.body))
      active = {
        ...active!,
        exercises: active!.exercises.map(exercise => ({
          ...exercise,
          sets: exercise.sets.map(savedSet => savedSet.id === setId ? { ...savedSet, ...input } : savedSet),
        })),
      }
      return active
    }
    throw new Error(`Unexpected test request: ${path}`)
  })
})

async function openApp() {
  const view = render(<App />)
  await screen.findByRole('heading', { name: 'Training overview' })
  return view
}
function navigate(label: string) {
  fireEvent.click(
    within(
      screen.getByRole('navigation', { name: 'Main navigation' }),
    ).getByRole('button', { name: label }),
  )
}

describe('Training studio', () => {
  it('keeps a date-only workout on the same local calendar day', () => {
    expect(dayKey(sessionDate({ workoutDate: '2026-11-30', completedAt: date, startedAt: date }))).toBe('2026-11-30')
  })

  it('shows real account totals and starts the selected routine', async () => {
    await openApp()
    expect(screen.getByLabelText('12').textContent).toBe('12')
    expect(screen.getByLabelText('4').textContent).toBe('4')
    fireEvent.click(screen.getByRole('button', { name: 'Start Upper body A' }))
    await screen.findByText('Workout in progress')
    expect(api).toHaveBeenCalledWith('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ routineId: 'routine-1' }),
    })
    expect(screen.getByLabelText('Total load (kg)')).toBeTruthy()
  })

  it('selects and switches routine variations in place without skipping the slot', async () => {
    active = {
      ...structuredClone(session),
      exercises: [{
        ...structuredClone(session.exercises[0]),
        name: 'Incline press',
        slotName: 'Incline press',
        exerciseId: null,
        oneRepMaxKg: null,
      }],
    }
    await openApp()
    const choice = screen.getByRole('combobox', { name: 'Choose your exercise for this workout' })

    fireEvent.change(choice, { target: { value: 'machine' } })
    await waitFor(() => expect(active!.exercises[0]).toMatchObject({
      name: 'Machine incline press', exerciseId: 'machine', skipped: false,
    }))
    expect(active!.exercises).toHaveLength(1)
    expect(active!.exercises[0].sets).toEqual([set])
    expect(screen.queryByText('Skipped from this workout')).toBeNull()
    expect(screen.getByLabelText('Total load (kg)')).toBeTruthy()

    fireEvent.change(choice, { target: { value: 'cable' } })
    await waitFor(() => expect(active!.exercises[0]).toMatchObject({
      name: 'Cable incline press', exerciseId: 'cable', skipped: false,
    }))
    expect(active!.exercises).toHaveLength(1)
    expect(active!.exercises[0].sets).toEqual([set])
    expect(api).toHaveBeenCalledWith('/api/sessions/session-1/exercises/slot-1/choice', {
      method: 'PUT', body: JSON.stringify({ exerciseId: 'machine' }),
    })
    expect(api).toHaveBeenCalledWith('/api/sessions/session-1/exercises/slot-1/choice', {
      method: 'PUT', body: JSON.stringify({ exerciseId: 'cable' }),
    })
  })

  it('creates a training block from the Blocks navigation and starts its planned routine', async () => {
    await openApp()
    navigate('Blocks')
    fireEvent.change(screen.getByLabelText('Block name'), { target: { value: 'Four week base' } })
    fireEvent.change(screen.getByLabelText('Length'), { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create training block' }))
    await screen.findByRole('heading', { name: 'Four week base' })
    const createCall = api.mock.calls.find(([path, options]) => path === '/api/training-blocks' && options?.method === 'POST')!
    const input = JSON.parse(String(createCall[1]?.body))
    expect(input.weeks).toBe(4)
    expect(input.weeklySchedule).toEqual([{ routineId: 'routine-1', dayOffset: 0 }])
    expect(screen.getByRole('progressbar', { name: 'Four week base progress' }).getAttribute('aria-valuemax')).toBe('4')
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    await screen.findByText('Workout in progress')
    expect(api).toHaveBeenCalledWith('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ blockSessionId: 'block-session-1' }),
    })
  })

  it('shows pending date shifts before rescheduling a missed block session', async () => {
    const scheduleDates = ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21']
    trainingBlocks = [{
      id: 'move-block', name: 'Four week base', weeks: 4, startDate: '2026-11-30', endDate: '2026-12-27',
      scheduleVersion: 1, completedSessions: 0, totalSessions: 4, nextSessionId: 'planned-1',
      sessions: Array.from({ length: 4 }, (_, index) => ({
        id: `planned-${index + 1}`, routineId: routine.id, routineName: routine.name, weekNumber: index + 1,
        programOrder: index, plannedDate: scheduleDates[index],
        scheduledDate: scheduleDates[index],
        workoutSessionId: null, completed: false, inProgress: false, isNext: index === 0, canStart: index === 0,
      })),
    }]
    await openApp()
    navigate('Blocks')
    fireEvent.click(screen.getByText('View the full schedule'))
    fireEvent.click(screen.getByRole('button', { name: 'Move' }))
    fireEvent.change(screen.getByLabelText('New local date'), { target: { value: '2026-12-07' } })
    fireEvent.click(screen.getByRole('button', { name: 'Review move' }))
    const confirmation = await screen.findByRole('dialog', { name: 'Keep the block in order?' })
    expect(confirmation.textContent).toContain('Dec 7')
    expect(confirmation.textContent).toContain('Dec 8')
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Confirm date changes' }))
    await waitFor(() => expect(trainingBlocks[0].sessions[0].scheduledDate).toBe('2026-12-07'))
    expect(trainingBlocks[0].sessions[1].scheduledDate).toBe('2026-12-08')
    const confirmCall = api.mock.calls.filter(([path, options]) => path.endsWith('/reschedule') && options?.method === 'POST').at(-1)!
    expect(JSON.parse(String(confirmCall[1]?.body))).toMatchObject({ newDate: '2026-12-07', confirmChanges: true, expectedScheduleVersion: 1 })
  })

  it('saves account logging preferences and restores them after a reload', async () => {
    const view = await openApp()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    const rpe = screen.getByRole('switch', { name: 'Show RPE while logging' }) as HTMLInputElement
    const rir = screen.getByRole('switch', { name: 'Show RIR while logging' }) as HTMLInputElement
    fireEvent.click(rpe)
    await waitFor(() => expect(rpe.checked).toBe(false))
    await waitFor(() => expect(rir.disabled).toBe(false))
    fireEvent.click(rir)
    await waitFor(() => expect(rir.checked).toBe(false))
    expect(api).toHaveBeenCalledWith('/api/me/workout-settings', {
      method: 'PUT',
      body: JSON.stringify({ showRpe: false, showRir: true }),
    })
    expect(api).toHaveBeenLastCalledWith('/api/me/workout-settings', {
      method: 'PUT',
      body: JSON.stringify({ showRpe: false, showRir: false }),
    })
    view.unmount()
    await openApp()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    expect((screen.getByRole('switch', { name: 'Show RPE while logging' }) as HTMLInputElement).checked).toBe(false)
    expect((screen.getByRole('switch', { name: 'Show RIR while logging' }) as HTMLInputElement).checked).toBe(false)
  })

  it('keeps the active logger focused on weight, reps and save while preserving the timer and hidden effort values', async () => {
    active = structuredClone(session)
    active.exercises[0].sets[0] = { ...set, rpe: 8, rir: 2 }
    workoutSettings = { showRpe: false, showRir: false }
    performanceData = {
      sessionId: 'session-1',
      exercises: [{ workoutExerciseId: 'slot-1', exerciseId: 'cable', name: 'Cable incline press', kind: 'strength', weightBasis: 'total', sessions: [], bestByReps: [] }],
    }
    await openApp()
    expect(screen.queryByLabelText('RPE')).toBeNull()
    expect(screen.queryByLabelText('RIR')).toBeNull()
    expect(screen.getByText('Optional effort and tempo')).toBeTruthy()
    const weight = screen.getByLabelText('Total load (kg)') as HTMLInputElement
    const reps = screen.getByLabelText('Reps / 8') as HTMLInputElement
    expect(weight.getAttribute('inputmode')).toBe('decimal')
    expect(reps.getAttribute('inputmode')).toBe('numeric')
    weight.focus()
    expect(document.activeElement).toBe(weight)
    fireEvent.change(weight, { target: { value: '65' } })
    reps.focus()
    expect(document.activeElement).toBe(reps)
    fireEvent.change(reps, { target: { value: '8' } })
    fireEvent.click(screen.getByRole('button', { name: 'Start rest timer at 1:30' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save set 1' }))
    await waitFor(() => expect(api.mock.calls.some(([path, options]) => path === '/api/sessions/session-1/sets/set-1' && options?.method === 'PUT')).toBe(true))
    const saveCall = api.mock.calls.find(([path, options]) => path === '/api/sessions/session-1/sets/set-1' && options?.method === 'PUT')!
    const payload = JSON.parse(String(saveCall[1]?.body))
    expect(payload.weightKg).toBe(65)
    expect(payload.reps).toBe(8)
    expect(payload.rpe).toBe(8)
    expect(payload.rir).toBe(2)
    expect(api.mock.calls.filter(([path]) => path === '/api/sessions/session-1/performance')).toHaveLength(1)
    expect(screen.getByRole('button', { name: /Pause rest timer/ })).toBeTruthy()
    expect((screen.getByLabelText('Total load (kg)') as HTMLInputElement).value).toBe('65')
  })

  it('shows previous performance at the exact rep count and only plots matching history', async () => {
    active = structuredClone(session)
    performanceData = {
      sessionId: 'session-1',
      exercises: [{
        workoutExerciseId: 'slot-1', exerciseId: 'cable', name: 'Cable incline press', kind: 'strength', weightBasis: 'total',
        sessions: [
          { date: '2026-11-25', sets: [{ weightKg: 100, reps: 1, weightBasis: 'total', durationSeconds: null }, { weightKg: 62, reps: 8, weightBasis: 'total', durationSeconds: null }] },
          { date: '2026-11-18', sets: [{ weightKg: 70, reps: 8, weightBasis: 'total', durationSeconds: null }] },
        ],
        bestByReps: [{ reps: 1, weightKg: 100, weightBasis: 'total' }, { reps: 8, weightKg: 70, weightBasis: 'total' }],
      }],
    }
    await openApp()
    await screen.findByText(/Last \(total load\): 62 kg × 8/)
    expect(screen.getByText(/Best @8: 70 kg/)).toBeTruthy()
    fireEvent.click(screen.getByText('Show 8-rep trend'))
    const points = screen.getAllByRole('button', { name: /kilograms.*by 8 reps/ })
    expect(points).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /100 kilograms.*by 1 reps/ })).toBeNull()
    fireEvent.click(points[0])
    expect(screen.getByText(/70 kg \(total load\) × 8 reps/)).toBeTruthy()
  })

  it('labels a different-rep fallback and keeps the rep-matched best separate', async () => {
    active = structuredClone(session)
    performanceData = {
      sessionId: 'session-1',
      exercises: [{
        workoutExerciseId: 'slot-1', exerciseId: 'cable', name: 'Cable incline press', kind: 'strength', weightBasis: 'total',
        sessions: [
          { date: '2026-11-25', sets: [{ weightKg: 100, reps: 1, weightBasis: 'total', durationSeconds: null }] },
          { date: '2026-11-18', sets: [{ weightKg: 70, reps: 8, weightBasis: 'total', durationSeconds: null }] },
        ],
        bestByReps: [{ reps: 1, weightKg: 100, weightBasis: 'total' }, { reps: 8, weightKg: 70, weightBasis: 'total' }],
      }],
    }
    await openApp()
    await screen.findByText(/Last \(total load\): 100 kg × 1 \(different reps\)/)
    expect(screen.getByText(/Best @8: 70 kg/)).toBeTruthy()
  })

  it('keeps an empty history state light and gives cardio a non-weight performance summary', async () => {
    active = structuredClone(session)
    performanceData = {
      sessionId: 'session-1',
      exercises: [{ workoutExerciseId: 'slot-1', exerciseId: 'cable', name: 'Cable incline press', kind: 'strength', weightBasis: 'total', sessions: [], bestByReps: [] }],
    }
    await openApp()
    await screen.findByText('No previous sets recorded')
    fireEvent.click(screen.getByText('Show 8-rep trend'))
    expect(screen.getByText('No completed sets at 8 reps yet.')).toBeTruthy()
    expect(screen.queryByText(/ kg × /)).toBeNull()
  })

  it('shows cardio history without a weight or rep trend', async () => {
    active = structuredClone(session)
    active.exercises[0] = {
      ...active.exercises[0],
      name: 'Stationary bike',
      exerciseId: 'bike',
      kind: 'cardio',
      options: [{ id: 'bike-option', exerciseId: 'bike', name: 'Stationary bike', kind: 'cardio', weightBasis: 'total', oneRepMaxKg: null, oneRepMaxWeightBasis: 'total' }],
      sets: [{ ...set, targetDurationSeconds: 600 }],
    }
    performanceData = {
      sessionId: 'session-1',
      exercises: [{
        workoutExerciseId: 'slot-1', exerciseId: 'bike', name: 'Stationary bike', kind: 'cardio', weightBasis: 'total',
        sessions: [{ date: '2026-11-25', sets: [{ weightKg: null, reps: null, weightBasis: 'total', durationSeconds: 600 }] }],
        bestByReps: [],
      }],
    }
    await openApp()
    await screen.findByText('Last: 1 interval · 10:00')
    expect(screen.queryByText(/Show .* trend/)).toBeNull()
    expect(screen.queryByLabelText('Total load (kg)')).toBeNull()
    expect(screen.queryByLabelText('Reps / 8')).toBeNull()
  })

  it('opens Review on a compact factual snapshot without calling the model', async () => {
    await openApp()
    navigate('Training review')
    await screen.findByRole('heading', { name: 'How did training go?' })
    expect(screen.getByRole('heading', { name: 'Plan and logged activity' })).toBeTruthy()
    const summary = screen.getByLabelText('Weekly training summary')
    expect(summary.textContent).toMatch(/1\s*completed session/i)
    expect(summary.textContent).toMatch(/1\s*swap recorded/i)
    expect(summary.textContent).toMatch(/0\s*explicit skips/i)
    expect(screen.getByText('Suggested questions').closest('[hidden]')).toBeTruthy()
    expect(screen.queryByLabelText('Ask about your training records')).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Saved conversations' })).toBeNull()
    const call = api.mock.calls.find(([path]) => path.startsWith('/api/review/snapshot?'))
    expect(call).toBeTruthy()
    const query = new URLSearchParams(call![0].split('?')[1])
    expect(query.get('startDate')).toBe(initialReviewRange().startDate)
    expect(query.get('endDate')).toBe(initialReviewRange().endDate)
    expect(api.mock.calls.some(([path]) => path.endsWith('/messages'))).toBe(false)
    expect(reviewModelCalls).toBe(0)

    fireEvent.click(screen.getByText('See session details'))
    expect(screen.getByText(/Logged replacement/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ask about this week' }))
    expect(screen.getByLabelText('Ask about your training records')).toBeTruthy()
    fireEvent.click(screen.getByText('How chat uses your data'))
    expect(screen.getByText(/limited set of computed totals/i)).toBeTruthy()
    expect(reviewModelCalls).toBe(0)
  })

  it('updates the visible date range and calls AI only after a focused starter is sent', async () => {
    await openApp()
    navigate('Training review')
    await screen.findByRole('heading', { name: 'Plan and logged activity' })
    fireEvent.click(screen.getByRole('button', { name: 'Change dates' }))
    fireEvent.change(screen.getByLabelText('Review start date'), { target: { value: '2026-11-30' } })
    fireEvent.change(screen.getByLabelText('Review end date'), { target: { value: '2026-12-02' } })
    fireEvent.click(screen.getByRole('button', { name: 'Update range' }))
    await waitFor(() => expect(screen.getAllByText('Nov 30, 2026 – Dec 2, 2026').length).toBeGreaterThan(0))
    expect(api.mock.calls.some(([path]) => path.startsWith('/api/review/snapshot?startDate=2026-11-30&endDate=2026-12-02'))).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /Saved reviews & prompts/ }))
    fireEvent.click(screen.getByRole('button', { name: 'How did I do against my plan?' }))
    await screen.findByText('Your records show one completed session. [E1]')
    expect(reviewModelCalls).toBe(1)
    expect(api.mock.calls.some(([path, options]) => path.endsWith('/messages') && options?.method === 'POST')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Nov 30 · Workout' }))
    await screen.findByRole('heading', { name: 'Recent workouts' })
    expect(api.mock.calls.some(([path]) => path === `/api/sessions/${reviewSessionId}/history`)).toBe(true)
  })

  it('reopens a saved review with its stored scope and deletes its conversation', async () => {
    const message = { id: 'message-1', sequence: 1, scopeVersion: 1, role: 'assistant' as const, content: 'One completed workout is in this range.', createdAt: date, evidence: [] }
    savedReview = makeSavedReview('2026-11-24', '2026-11-30', [message])
    savedReviewList = [savedReview.conversation]
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    try {
      await openApp()
      navigate('Training review')
      await screen.findByRole('heading', { name: 'Plan and logged activity' })
      fireEvent.click(screen.getByRole('button', { name: /Saved reviews & prompts/ }))
      fireEvent.change(screen.getByRole('combobox', { name: 'Saved conversations' }), { target: { value: savedReview!.conversation.id } })
      await screen.findByText('One completed workout is in this range.')
      expect(screen.getAllByText('Nov 24, 2026 – Nov 30, 2026').length).toBeGreaterThan(0)
      expect(screen.getByLabelText('Ask about your training records')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: /Saved reviews & prompts/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Delete saved review' }))
      await waitFor(() => expect(api.mock.calls.some(([path, options]) => path.endsWith('/review-1111') && options?.method === 'DELETE')).toBe(true))
    } finally {
      confirm.mockRestore()
    }
  })

  it('shows one basis-aware strength chart with only same-rep comparisons', async () => {
    await openApp()
    navigate('Progress')
    await screen.findByRole('heading', { name: 'Am I getting stronger?' })
    await screen.findByRole('img', { name: /Cable incline press, best load at 8 reps, total load, 12 weeks/ })
    expect(screen.getByText(/Latest 65 kg × 8 .* \+2\.5 kg vs .* at the same reps/)).toBeTruthy()
    expect(screen.getByText('Completed set history').closest('details')?.open).toBe(false)
    expect(screen.queryByText('Completed workouts')).toBeNull()
    expect(api.mock.calls.filter(([path]) => path === '/api/exercises/cable/progress')).toHaveLength(1)

    fireEvent.change(screen.getByLabelText('Chart date range'), { target: { value: '4w' } })
    expect(api.mock.calls.filter(([path]) => path === '/api/exercises/cable/progress')).toHaveLength(1)
    fireEvent.click(screen.getByText(/See details/))
    expect(screen.getByText('Completed set history')).toBeTruthy()
    expect(screen.getByText(/60 kg · total load × 8 reps/)).toBeTruthy()
  })

  it('keeps sparse strength history factual and shows a lightweight empty state', async () => {
    progressData = { ...progressData, points: [progressData.points[0]] }
    const app = await openApp()
    navigate('Progress')
    await screen.findByRole('img', { name: /Cable incline press, best load at 8 reps/ })
    expect(screen.getByText(/there is no earlier same-rep comparison in this range/i)).toBeTruthy()
    expect(screen.queryByText(/vs .* at the same reps/)).toBeNull()

    app.unmount()
    progressData = { ...progressData, points: [], history: [] }
    await openApp()
    navigate('Progress')
    await screen.findByText('No completed Cable incline press sets are in this date range.')
    expect(screen.queryByRole('img', { name: /Cable incline press, best load/ })).toBeNull()
  })

  it('combines exercise search and type filters and can clear an empty result', async () => {
    await openApp()
    navigate('Exercise library')
    fireEvent.change(
      screen.getByRole('searchbox', { name: 'Search exercises' }),
      { target: { value: 'incline' } },
    )
    expect(screen.getAllByRole('article')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /Cardio/ }))
    expect(
      screen.getByRole('heading', { name: 'No matching movements' }),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getAllByRole('article')).toHaveLength(4)
  })

  it('saves multiple movement choices from the new routine dialog', async () => {
    await openApp()
    fireEvent.click(screen.getByRole('button', { name: 'New routine' }))
    const dialog = screen.getByRole('dialog', { name: 'Routine editor' })
    fireEvent.change(within(dialog).getByLabelText('Routine name'), {
      target: { value: 'Chest and back' },
    })
    fireEvent.change(within(dialog).getByLabelText('Movement label'), {
      target: { value: 'Incline chest press' },
    })
    fireEvent.change(within(dialog).getByLabelText('Choice 1'), {
      target: { value: 'Cable incline press' },
    })
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Add exercise choice/ }),
    )
    fireEvent.change(within(dialog).getByLabelText('Choice 2'), {
      target: { value: 'Machine incline press' },
    })
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Save routine' }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const call = api.mock.calls.find(
      ([path, options]) =>
        path === '/api/routines' && options?.method === 'POST',
    )!
    const payload = JSON.parse(String(call[1]?.body))
    expect(payload.name).toBe('Chest and back')
    expect(payload.exercises[0].name).toBe('Incline chest press')
    expect(
      payload.exercises[0].options.map(
        (e: { exerciseId: string }) => e.exerciseId,
      ),
    ).toEqual(['cable', 'machine'])
    expect(document.body.style.overflow).toBe('')
  })

  it('keeps save errors inside the dialog and handles native cancellation', async () => {
    failExerciseSave = true
    await openApp()
    navigate('Exercise library')
    const opener = screen.getByRole('button', { name: 'Add exercise' })
    opener.focus()
    fireEvent.click(opener)
    const dialog = screen.getByRole('dialog', { name: 'Exercise editor' })
    fireEvent.change(within(dialog).getByLabelText('Exercise name'), {
      target: { value: 'Cable incline press' },
    })
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Save exercise' }),
    )
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'already in your library',
    )
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.body.style.overflow).toBe('')
  })

  it('keeps the rest timer running when a set is completed and saved', async () => {
    active = structuredClone(session)
    await openApp()
    vi.useFakeTimers()
    fireEvent.click(
      screen.getByRole('button', { name: 'Start rest timer at 1:30' }),
    )
    act(() => vi.advanceTimersByTime(2_000))
    expect(
      screen.getByRole('button', { name: 'Pause rest timer at 1:28' }),
    ).toBeTruthy()
    vi.useRealTimers()
    fireEvent.click(screen.getByRole('button', { name: 'Add exercise' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create exercise' }))
    const creationDialog = screen.getByRole('dialog', { name: 'Exercise editor' })
    fireEvent.change(within(creationDialog).getByLabelText('Exercise name'), {
      target: { value: 'Cable fly' },
    })
    fireEvent.click(within(creationDialog).getByRole('button', { name: 'Save exercise' }))
    await screen.findByRole('heading', { name: 'Cable fly' })
    expect(screen.getByRole('button', { name: /Pause rest timer/ })).toBeTruthy()
    fireEvent.change(screen.getAllByLabelText('Total load (kg)')[0], {
      target: { value: '60' },
    })
    fireEvent.change(screen.getAllByLabelText('Reps / 8')[0], {
      target: { value: '8' },
    })
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Complete' })[0])
    })
    expect(screen.getByRole('button', { name: /Pause rest timer/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: '✓ Done' })).toBeTruthy()
  })

  it('replaces an unlogged planned exercise from the library without changing its routine', async () => {
    active = structuredClone(session)
    await openApp()
    fireEvent.click(screen.getByRole('button', { name: 'Replace exercise' }))
    const picker = screen.getByRole('dialog', { name: 'Replace planned exercise' })
    fireEvent.change(within(picker).getByLabelText('Choose from your library'), { target: { value: 'machine' } })
    fireEvent.click(within(picker).getByRole('button', { name: 'Use this exercise' }))
    await waitFor(() => expect(active!.exercises).toHaveLength(2))
    expect(active!.exercises[0].skipped).toBe(true)
    expect(active!.exercises[0].sets[0].completed).toBe(false)
    expect(active!.exercises[1].exerciseId).toBe('machine')
    expect(api).toHaveBeenCalledWith('/api/sessions/session-1/exercises', {
      method: 'POST',
      body: JSON.stringify({ slotId: 'slot-1', exerciseId: 'machine', sets: 3 }),
    })
    expect((await request<Routine[]>('/api/routines'))[0].exercises[0].options.map((option) => option.exerciseId)).toEqual(['cable', 'machine'])
  })

  it('skips an unlogged planned exercise and can restore it', async () => {
    active = structuredClone(session)
    await openApp()
    fireEvent.click(screen.getByRole('button', { name: 'Skip exercise' }))
    await waitFor(() => expect(active!.exercises[0].skipped).toBe(true))
    expect(screen.getByRole('button', { name: 'Restore exercise' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Restore exercise' }))
    await waitFor(() => expect(active!.exercises[0].skipped).toBe(false))
  })

  it('keeps logged sets on the original movement when adding a replacement separately', async () => {
    active = {
      ...structuredClone(session),
      exercises: [{ ...session.exercises[0], sets: [{ ...set, weightKg: 60, reps: 8, completed: true }] }],
    }
    await openApp()
    fireEvent.click(screen.getByRole('button', { name: 'Replace exercise' }))
    const picker = screen.getByRole('dialog', { name: 'Replace planned exercise' })
    fireEvent.change(within(picker).getByLabelText('Choose from your library'), { target: { value: 'machine' } })
    fireEvent.click(within(picker).getByRole('button', { name: 'Use this exercise' }))
    await waitFor(() => expect(active!.exercises).toHaveLength(2))
    expect(active!.exercises[0]).toMatchObject({ exerciseId: 'cable', sets: [{ weightKg: 60, reps: 8, completed: true }] })
    expect(active!.exercises[1].exerciseId).toBe('machine')
  })

  it('edits a completed workout date, adds a missed exercise, and corrects a recorded choice without losing its sets', async () => {
    const completed = structuredClone(session)
    completed.completedAt = date
    completed.workoutDate = '2026-12-01'
    completed.exercises[0].sets[0] = { ...set, weightKg: 60, reps: 8, completed: true }
    historyData = [completed]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await openApp()
    navigate('History')
    fireEvent.click(screen.getByText('Upper body A'))
    fireEvent.click(screen.getByRole('button', { name: 'Edit workout' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit historical workout' })
    fireEvent.change(within(dialog).getByLabelText('Workout date'), { target: { value: '2026-11-30' } })
    fireEvent.change(within(dialog).getByLabelText('Exercise', { selector: 'select' }), { target: { value: 'row' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add exercise' }))
    const missedExerciseHeading = await within(dialog).findByRole('heading', { name: /Chest-supported row/, level: 3 })
    const missedExerciseSection = missedExerciseHeading.closest('section')!
    fireEvent.change(within(missedExerciseSection).getAllByLabelText('Total load (kg)')[0], { target: { value: '15' } })
    fireEvent.change(within(missedExerciseSection).getAllByLabelText('Reps / 8')[0], { target: { value: '12' } })
    fireEvent.click(within(missedExerciseSection).getAllByRole('button', { name: 'Complete' })[0])
    await waitFor(() => expect(historyData[0].exercises[1].sets[0]).toMatchObject({ weightKg: 15, reps: 12, completed: true }))
    const originalExerciseHeading = within(dialog).getByRole('heading', { name: /Cable incline press/, level: 3 })
    fireEvent.change(within(originalExerciseHeading.closest('section')!).getByLabelText('Correct exercise'), { target: { value: 'machine' } })
    await waitFor(() => expect(historyData[0].exercises[0].exerciseId).toBe('machine'))
    expect(historyData[0].exercises[0].sets[0].completed).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save workout' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit historical workout' })).toBeNull())
    expect(historyData[0].workoutDate).toBe('2026-11-30')
    expect(historyData[0].exercises).toHaveLength(2)
    expect(api).toHaveBeenCalledWith('/api/sessions/session-1/exercises', { method: 'POST', body: JSON.stringify({ slotId: null, exerciseId: 'row', sets: 3 }) })
  })

  it('charts completed sets only and lets the user inspect 7 or 28 days', () => {
    const finished: WorkoutSession = {
      ...session,
      completedAt: date,
      exercises: [
        {
          ...session.exercises[0],
          sets: [
            { ...set, completed: true },
            { ...set, id: 'not-done' },
          ],
        },
      ],
    }
    render(<TrainingChart history={[finished]} />)
    const day = screen.getByRole('button', {
      name: /1 completed sets, 1 workouts/,
    })
    fireEvent.click(day)
    expect(screen.getByText(/1 completed sets across 1 workout/)).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(9)
    fireEvent.click(screen.getByRole('button', { name: '28 days' }))
    expect(screen.getAllByRole('button')).toHaveLength(30)
    expect(
      screen
        .getByRole('button', { name: '28 days' })
        .getAttribute('aria-pressed'),
    ).toBe('true')
  })
})
