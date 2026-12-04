export type ExerciseKind = 'strength' | 'bodyweight' | 'cardio'
export type ExerciseWeightBasis = 'total' | 'perSide' | 'addedPlates'

export function weightBasisLabel(basis: ExerciseWeightBasis): string {
  if (basis === 'perSide') return 'per side / per dumbbell'
  if (basis === 'addedPlates') return 'added plates only'
  return 'total load'
}

export type WorkoutLoggingSettings = {
  showRpe: boolean
  showRir: boolean
}

export type WorkoutPerformanceSet = {
  reps: number | null
  weightKg: number | null
  weightBasis: ExerciseWeightBasis
  durationSeconds: number | null
}

export type WorkoutPerformance = {
  sessionId: string
  exercises: {
    workoutExerciseId: string
    exerciseId: string | null
    name: string
    kind: ExerciseKind
    weightBasis: ExerciseWeightBasis
    sessions: { date: string; sets: WorkoutPerformanceSet[] }[]
    bestByReps: { reps: number; weightKg: number; weightBasis: ExerciseWeightBasis }[]
  }[]
}

export type ExerciseDefinition = {
  id: string
  name: string
  kind: ExerciseKind
  weightBasis: ExerciseWeightBasis
  oneRepMaxKg: number | null
  oneRepMaxWeightBasis: ExerciseWeightBasis
  weightBasisVersion: number
  createdAt: string
}

export type ExerciseLibraryInput = {
  name: string
  kind: ExerciseKind
  oneRepMaxKg: number | null
  weightBasis: ExerciseWeightBasis
  oneRepMaxWeightBasis: ExerciseWeightBasis
  basisConversion?: WeightBasisConversionConfirmation
}

export type WeightBasisConversionExample = { beforeKg: number; afterKg: number }

export type ExerciseWeightBasisPreview = {
  weightBasisVersion: number
  affectedSetCount: number
  affectedWorkoutCount: number
  fingerprint: string
  oneRepMaxBeforeKg: number | null
  oneRepMaxAfterKg: number | null
  oneRepMaxWeightBasis: ExerciseWeightBasis
  examples: WeightBasisConversionExample[]
}

export type WeightBasisConversionConfirmation = {
  expectedWeightBasisVersion: number
  expectedSetCount: number
  expectedFingerprint: string
}

export type BodyweightEntry = {
  id: string
  weightKg: number
  measuredOn: string
  createdAt: string
}

export type RoutineExercise = {
  id: string
  groupId: string | null
  groupType: 'superset' | 'tri-set' | 'giant set' | null
  name: string
  exerciseId: string | null
  options: { exerciseId: string | null; name: string; kind: ExerciseKind; weightBasis: ExerciseWeightBasis }[]
  sets: number
  targetReps: number
  section: 'work' | 'warmup' | 'cooldown'
  targetTempo: string | null
  targetHeartRateMin: number | null
  targetHeartRateMax: number | null
  targetResistanceLevel: number | null
  targetRpm: number | null
  targetDurationSeconds: number | null
}

export type Routine = {
  id: string
  name: string
  createdAt: string
  exercises: RoutineExercise[]
}

export type WorkoutSet = {
  id: string
  order: number
  targetReps: number
  weightKg: number | null
  weightBasis: ExerciseWeightBasis
  bodyMassKg: number | null
  reps: number | null
  rpe: number | null
  rir: number | null
  actualTempo: string | null
  estimatedOneRmKg: number | null
  percentageOfOneRm: number | null
  targetDurationSeconds: number | null
  durationSeconds: number | null
  heartRateBpm: number | null
  resistanceLevel: number | null
  rpm: number | null
  completed: boolean
}

export type WorkoutSetInput = {
  weightKg: number | null
  reps: number | null
  completed: boolean
  rpe: number | null
  rir: number | null
  actualTempo: string | null
  durationSeconds: number | null
  heartRateBpm: number | null
  resistanceLevel: number | null
  rpm: number | null
}

export type WorkoutSession = {
  id: string
  routineId: string | null
  trainingBlockSessionId?: string | null
  name: string
  startedAt: string
  completedAt: string | null
  workoutDate: string | null
  excludedFromStats: boolean
  notes: string
  rating: number | null
  ratingNote: string
  durationSeconds: number
  metrics: { totalReps: number; tonnageKg: number | null; tonnageComplete: boolean }
  exercises: {
    id: string
    name: string
    groupId: string | null
    skipped: boolean
    groupType: 'superset' | 'tri-set' | 'giant set' | null
    slotName: string
    order: number
    routineSlotId: string | null
    exerciseId: string | null
    kind: ExerciseKind
    weightBasis: ExerciseWeightBasis
    oneRepMaxKg: number | null
    oneRepMaxWeightBasis: ExerciseWeightBasis
    section: 'work' | 'warmup' | 'cooldown'
    targetTempo: string | null
    targetHeartRateMin: number | null
    targetHeartRateMax: number | null
    targetResistanceLevel: number | null
    targetRpm: number | null
    options: { id: string; exerciseId: string | null; name: string; kind: ExerciseKind; weightBasis: ExerciseWeightBasis; oneRepMaxKg: number | null; oneRepMaxWeightBasis: ExerciseWeightBasis }[]
    sets: WorkoutSet[]
  }[]
}

export type TrainingBlockSession = {
  id: string
  routineId: string | null
  routineName: string
  weekNumber: number
  programOrder: number
  plannedDate: string
  scheduledDate: string
  workoutSessionId: string | null
  completed: boolean
  inProgress: boolean
  isNext: boolean
  canStart: boolean
}

export type TrainingBlock = {
  id: string
  name: string
  weeks: number
  startDate: string
  endDate: string
  scheduleVersion: number
  completedSessions: number
  totalSessions: number
  nextSessionId: string | null
  sessions: TrainingBlockSession[]
}

export type TrainingBlockRescheduleChange = {
  sessionId: string
  routineName: string
  fromDate: string
  toDate: string
  isRequestedSession: boolean
}

export type TrainingBlockRescheduleResponse = {
  block: TrainingBlock
  applied: boolean
  confirmationRequired: boolean
  message: string | null
  changes: TrainingBlockRescheduleChange[]
}

export type Stats = {
  workouts: number
  weeklySets: number
  bests: { exerciseId: string | null; exercise: string; weightBasis: ExerciseWeightBasis | null; weightKg: number }[]
  personalRecords: {
    exerciseId: string | null
    exercise: string
    weightBasis: ExerciseWeightBasis | null
    heaviestSetKg: number | null
    mostReps: number | null
    mostRepsAtKg: number | null
    estimatedOneRmKg: number | null
  }[]
  sessionTonnageRecordKg: number | null
}

export type ExerciseProgress = {
  exerciseId: string
  name: string
  weightBasis: ExerciseWeightBasis
  points: {
    date: string
    weightBasis: ExerciseWeightBasis
    bestLoadKg: number | null
    totalReps: number
    estimatedOneRmKg: number | null
    volumeKg: number | null
    volumeComplete: boolean
    sets: { reps: number | null; weightKg: number | null; weightBasis: ExerciseWeightBasis }[]
  }[]
  history: {
    date: string
    sets: { reps: number | null; weightKg: number | null; weightBasis: ExerciseWeightBasis }[]
  }[]
}

export type ReviewRangeMetrics = {
  workouts: number
  completedSets: number
  tonnageKg: number | null
  tonnageComplete: boolean
  durationSeconds: number
  averageRating: number | null
  averageRpe: number | null
}

export type ReviewWorkoutCard = {
  sessionId: string
  date: string
  name: string
  completedSets: number
  totalReps: number
  tonnageKg: number | null
  tonnageComplete: boolean
  routineBased: boolean
}

export type ReviewPlanComparison = {
  sessionId: string
  date: string
  routineName: string
  loggedAsPlanned: number
  replacements: number
  explicitSkips: number
  noCompletedSetRecorded: number
  movements: { planned: string; logged: string | null; plannedSets: number; targetReps: number | null; status: string }[]
}

export type ReviewSnapshot = {
  startDate: string
  endDate: string
  current: ReviewRangeMetrics
  previous: ReviewRangeMetrics
  workouts: ReviewWorkoutCard[]
  planComparisons: ReviewPlanComparison[]
}

export type ReviewConversationSummary = {
  id: string
  title: string
  startDate: string
  endDate: string
  timeZoneId: string
  updatedAt: string
}

export type ReviewEvidenceReference = { evidenceId: string; sessionId: string | null; label: string }
export type ReviewChatMessage = {
  id: string
  sequence: number
  scopeVersion: number
  role: 'user' | 'assistant' | 'event'
  content: string
  createdAt: string
  evidence: ReviewEvidenceReference[]
}
export type ReviewConversationData = {
  conversation: ReviewConversationSummary
  snapshot: ReviewSnapshot
  messages: ReviewChatMessage[]
}
export type ReviewChatSendResult = {
  conversation: ReviewConversationData
  errorCode: string | null
  errorMessage: string | null
}

export type RoutineInput = {
  name: string
  exercises: {
    id?: string | null
    groupId?: string | null
    name: string
    exerciseId?: string | null
    options: { name: string; exerciseId?: string | null }[]
    sets: number
    targetReps: number
    section: 'work' | 'warmup' | 'cooldown'
    targetTempo?: string | null
    targetHeartRateMin?: number | null
    targetHeartRateMax?: number | null
    targetResistanceLevel?: number | null
    targetRpm?: number | null
    targetDurationSeconds?: number | null
  }[]
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  })

  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const validation = body?.errors && Object.values(body.errors).flat().join(' ')
    throw new ApiError(validation || body?.message || body?.title || `Request failed (${response.status}).`, response.status)
  }

  if (response.status === 204) return null as T
  const body = await response.text()
  return (body ? JSON.parse(body) : null) as T
}

export const json = (value: unknown) => JSON.stringify(value)
