import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, TouchEvent } from 'react'
import './App.css'

type MissionStatus = 'backlog' | 'active' | 'done'
type MissionCategory = 'Producto' | 'Crecimiento' | 'IA' | 'Salud' | 'Operaciones'
type MobileTab = 'home' | 'board' | 'plan' | 'actions'
type MissionKind = 'single' | 'routine'

interface Mission {
  id: string
  title: string
  kind: MissionKind
  category: MissionCategory
  impact: number
  urgency: number
  complexity: number
  confidence: number
  energy: number
  effortHours: number
  missedCount: number
  status: MissionStatus
  dueDate: string
  notes: string
  createdAt: string
  completedAt?: string
  routineDaysPerWeek?: number
  routineHoursPerSession?: number
  routineSessionDates?: string[]
  lastRoutineDebtWeek?: string
}

interface ScoredMission extends Mission {
  score: number
}

interface Weights {
  impact: number
  urgency: number
  confidence: number
  complexity: number
  energy: number
}

interface FocusEntry {
  date: string
  minutes: number
}

interface ComposerForm {
  title: string
  kind: MissionKind
  category: MissionCategory
  impact: number
  urgency: number
  complexity: number
  confidence: number
  energy: number
  effortHours: string
  dueDate: string
  notes: string
  routineDaysPerWeek: number
  routineHoursPerSession: string
}

interface PlannerSettings {
  weeklyCapacityHours: number
  maxActiveMissions: number
  riskTolerance: number
  focusMultiplier: number
}

interface SprintPlan {
  selected: ScoredMission[]
  deferred: ScoredMission[]
  totalHours: number
  capacityHours: number
  usageRatio: number
  throughputHours: number
  projectedDays: number
  projectedEta: string
  confidence: number
  expectedScore: number
  bottleneck: string
}

interface StoredState {
  missions: Mission[]
  weights: Weights
  focusHistory: FocusEntry[]
  completedSessions: number
  plannerSettings: PlannerSettings
  lastMissedReviewDate: string
}

const STORAGE_KEY = 'nexus-command-center-v1'
const SESSION_PRESETS = [25, 50, 90]
const STATUS_ORDER: MissionStatus[] = ['backlog', 'active', 'done']

const STATUS_LABELS: Record<MissionStatus, string> = {
  backlog: 'Backlog Estratégico',
  active: 'En Ejecución',
  done: 'Completado',
}

const STATUS_SHORT_LABELS: Record<MissionStatus, string> = {
  backlog: 'Backlog',
  active: 'Activo',
  done: 'Done',
}

const MOBILE_TABS: Array<{ id: MobileTab; label: string }> = [
  { id: 'home', label: 'Inicio' },
  { id: 'board', label: 'Board' },
  { id: 'plan', label: 'Plan' },
  { id: 'actions', label: 'Acciones' },
]

const CATEGORY_LIST: MissionCategory[] = [
  'Producto',
  'Crecimiento',
  'IA',
  'Salud',
  'Operaciones',
]

const CATEGORY_ACCENT: Record<MissionCategory, string> = {
  Producto: '#00d1ff',
  Crecimiento: '#ff8a23',
  IA: '#33f08f',
  Salud: '#ffd84d',
  Operaciones: '#ff5f77',
}

const CATEGORY_INDEX: Record<MissionCategory, number> = {
  Producto: 0,
  Crecimiento: 1,
  IA: 2,
  Salud: 3,
  Operaciones: 4,
}

const DEFAULT_WEIGHTS: Weights = {
  impact: 1.2,
  urgency: 1.1,
  confidence: 0.8,
  complexity: 0.7,
  energy: 0.5,
}

const DEFAULT_PLANNER_SETTINGS: PlannerSettings = {
  weeklyCapacityHours: 34,
  maxActiveMissions: 4,
  riskTolerance: 6,
  focusMultiplier: 1,
}

const WEIGHT_LABELS: Record<keyof Weights, string> = {
  impact: 'Impacto',
  urgency: 'Urgencia',
  confidence: 'Confianza',
  complexity: 'Complejidad',
  energy: 'Costo energético',
}

const WEIGHT_HINTS: Record<keyof Weights, string> = {
  impact: 'Premia iniciativas de alto retorno.',
  urgency: 'Sube elementos con fecha crítica.',
  confidence: 'Favorece apuestas con evidencia.',
  complexity: 'Penaliza riesgo de implementación.',
  energy: 'Reduce tareas que drenan enfoque.',
}

const PLANNER_HINTS: Record<keyof PlannerSettings, string> = {
  weeklyCapacityHours: 'Horas reales que puedes ejecutar esta semana sin sobrecarga.',
  maxActiveMissions: 'Cantidad máxima de frentes abiertos al mismo tiempo.',
  riskTolerance: 'Nivel de complejidad que aceptas en el sprint actual.',
  focusMultiplier: 'Escala tu capacidad según foco esperado para esta semana.',
}

const COMPOSER_HINTS: Record<'impact' | 'urgency' | 'complexity' | 'confidence' | 'energy', string> = {
  impact: 'Qué tanto resultado de negocio puede generar esta misión.',
  urgency: 'Qué tan costoso es retrasarla en este momento.',
  complexity: 'Dificultad técnica/operativa para completarla.',
  confidence: 'Nivel de certeza de que la apuesta funcionará.',
  energy: 'Esfuerzo mental y desgaste que exige sostenerla.',
}

const dayMs = 1000 * 60 * 60 * 24

const todayISO = (): string => new Date().toISOString().slice(0, 10)

const addDaysISO = (offset: number): string => {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return date.toISOString().slice(0, 10)
}

const uid = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

const clamp = (value: number, min: number, max: number): number => {
  if (value < min) return min
  if (value > max) return max
  return value
}

const isISODateString = (value: unknown): value is string => {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

const toDate = (isoDate: string): Date => new Date(`${isoDate}T00:00:00`)

const addDaysToISO = (isoDate: string, offset: number): string => {
  const date = toDate(isoDate)
  date.setDate(date.getDate() + offset)
  return date.toISOString().slice(0, 10)
}

const daysBetweenInclusive = (fromISO: string, toISO: string): number => {
  const from = toDate(fromISO)
  const to = toDate(toISO)
  const diff = to.getTime() - from.getTime()
  return Math.floor(diff / dayMs) + 1
}

const getWeekStartISO = (isoDate: string): string => {
  const date = toDate(isoDate)
  const weekdayFromMonday = (date.getDay() + 6) % 7
  date.setDate(date.getDate() - weekdayFromMonday)
  return date.toISOString().slice(0, 10)
}

const isMissionStatus = (value: string | undefined): value is MissionStatus => {
  return value === 'backlog' || value === 'active' || value === 'done'
}

const estimateEffortHours = (complexity: number, energy: number): number => {
  const estimate = Math.round(complexity * 1.8 + energy * 1.2)
  return clamp(estimate, 1, 40)
}

const computeRoutineWeeklyEffort = (daysPerWeek: number, hoursPerSession: number): number => {
  return Number((daysPerWeek * hoursPerSession).toFixed(2))
}

const parseEditableNumber = (rawValue: string): number | null => {
  const normalized = rawValue.trim().replace(',', '.')
  if (!normalized) return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

const getRoutineTarget = (mission: Mission): number => {
  if (mission.kind !== 'routine') return 0
  return clamp(Math.round(mission.routineDaysPerWeek ?? 1), 1, 7)
}

const getRoutineSessionsInRange = (
  mission: Mission,
  rangeStartISO: string,
  rangeEndISO: string,
): number => {
  if (mission.kind !== 'routine' || !Array.isArray(mission.routineSessionDates)) return 0
  return mission.routineSessionDates.reduce((acc, sessionISO) => {
    if (sessionISO >= rangeStartISO && sessionISO <= rangeEndISO) return acc + 1
    return acc
  }, 0)
}

const getRoutineSessionsThisWeek = (mission: Mission, referenceISO = todayISO()): number => {
  if (mission.kind !== 'routine') return 0
  const weekStart = getWeekStartISO(referenceISO)
  const weekEnd = addDaysToISO(weekStart, 6)
  return getRoutineSessionsInRange(mission, weekStart, weekEnd)
}

const getRoutinePendingSessions = (mission: Mission, referenceISO = todayISO()): number => {
  if (mission.kind !== 'routine' || mission.status === 'done') return 0
  const target = getRoutineTarget(mission)
  const completed = getRoutineSessionsThisWeek(mission, referenceISO)
  return Math.max(0, target - completed)
}

const normalizeMission = (mission: Partial<Mission>): Mission => {
  const kind: MissionKind = mission.kind === 'routine' ? 'routine' : 'single'
  const normalizedEffort = (() => {
    if (typeof mission.effortHours === 'number' && Number.isFinite(mission.effortHours)) {
      return mission.effortHours > 0 ? Number(mission.effortHours.toFixed(2)) : 1
    }
    return estimateEffortHours(Number(mission.complexity ?? 4), Number(mission.energy ?? 4))
  })()

  const routineDaysPerWeek = kind === 'routine' ? clamp(Math.round(mission.routineDaysPerWeek ?? 5), 1, 7) : undefined
  const routineHoursPerSession =
    kind === 'routine'
      ? typeof mission.routineHoursPerSession === 'number' && Number.isFinite(mission.routineHoursPerSession)
        ? mission.routineHoursPerSession > 0
          ? Number(mission.routineHoursPerSession.toFixed(2))
          : 1
        : 1
      : undefined

  const effortHours =
    kind === 'routine' && routineDaysPerWeek && routineHoursPerSession
      ? computeRoutineWeeklyEffort(routineDaysPerWeek, routineHoursPerSession)
      : normalizedEffort

  return {
    id: mission.id ?? uid(),
    title: mission.title ?? 'Misión sin título',
    kind,
    category: (mission.category as MissionCategory) ?? 'Producto',
    impact: clamp(Math.round(mission.impact ?? 6), 1, 10),
    urgency: clamp(Math.round(mission.urgency ?? 6), 1, 10),
    complexity: clamp(Math.round(mission.complexity ?? 5), 1, 10),
    confidence: clamp(Math.round(mission.confidence ?? 6), 1, 10),
    energy: clamp(Math.round(mission.energy ?? 5), 1, 10),
    effortHours,
    missedCount: Math.max(0, Math.round(mission.missedCount ?? 0)),
    status: isMissionStatus(mission.status) ? mission.status : 'backlog',
    dueDate: isISODateString(mission.dueDate) ? mission.dueDate : addDaysISO(7),
    notes: mission.notes ?? '',
    createdAt: isISODateString(mission.createdAt) ? mission.createdAt : todayISO(),
    completedAt: isISODateString(mission.completedAt) ? mission.completedAt : undefined,
    routineDaysPerWeek,
    routineHoursPerSession,
    routineSessionDates:
      kind === 'routine' && Array.isArray(mission.routineSessionDates)
        ? mission.routineSessionDates.filter((date) => isISODateString(date)).slice(-365)
        : undefined,
    lastRoutineDebtWeek: typeof mission.lastRoutineDebtWeek === 'string' ? mission.lastRoutineDebtWeek : undefined,
  }
}

const reconcileMissedDebt = (
  missions: Mission[],
  lastReviewDate: string | undefined,
  reviewDate = todayISO(),
): Mission[] => {
  const nextReview = reviewDate
  const nextStartFromLast = lastReviewDate ? addDaysToISO(lastReviewDate, 1) : null
  const currentWeekStart = getWeekStartISO(nextReview)
  const previousWeekStart = addDaysToISO(currentWeekStart, -7)
  const previousWeekEnd = addDaysToISO(previousWeekStart, 6)

  return missions.map((mission) => {
    let missedCount = mission.missedCount
    let lastRoutineDebtWeek = mission.lastRoutineDebtWeek

    if (mission.kind === 'routine' && mission.status !== 'done' && mission.createdAt <= previousWeekStart) {
      if (lastRoutineDebtWeek !== previousWeekStart) {
        const target = getRoutineTarget(mission)
        const completed = getRoutineSessionsInRange(mission, previousWeekStart, previousWeekEnd)
        missedCount += Math.max(0, target - completed)
        lastRoutineDebtWeek = previousWeekStart
      }
    }

    if (mission.kind === 'single' && mission.status !== 'done' && mission.dueDate < nextReview) {
      const overdueStart = addDaysToISO(mission.dueDate, 1)
      const countingStart = nextStartFromLast && nextStartFromLast > overdueStart ? nextStartFromLast : overdueStart
      if (countingStart <= nextReview) {
        missedCount += Math.max(0, daysBetweenInclusive(countingStart, nextReview))
      }
    }

    if (missedCount === mission.missedCount && lastRoutineDebtWeek === mission.lastRoutineDebtWeek) {
      return mission
    }

    return {
      ...mission,
      missedCount,
      lastRoutineDebtWeek,
    }
  })
}

const isTypingTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

const daysUntil = (isoDate: string): number => {
  const dueDate = new Date(`${isoDate}T00:00:00`)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = dueDate.getTime() - today.getTime()
  return Math.ceil(diff / dayMs)
}

const formatShortDate = (isoDate: string): string => {
  const date = new Date(`${isoDate}T00:00:00`)
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
  }).format(date)
}

const formatLongDate = (isoDate: string): string => {
  const date = new Date(`${isoDate}T00:00:00`)
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

const formatClock = (totalSeconds: number): string => {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
}

const scoreMission = (mission: Mission, weights: Weights): number => {
  const dueInDays = daysUntil(mission.dueDate)
  const dueBoost =
    mission.kind === 'routine' ? 6 : dueInDays <= 0 ? 22 : dueInDays <= 2 ? 14 : dueInDays <= 5 ? 8 : 0
  const missedPenalty = mission.missedCount * 1.6
  const routineGapPenalty = mission.kind === 'routine' ? getRoutinePendingSessions(mission) * 3.4 : 0
  const routineConsistencyBonus =
    mission.kind === 'routine' && getRoutinePendingSessions(mission) === 0 ? 4 : 0

  const weighted =
    mission.impact * (weights.impact * 12) +
    mission.urgency * (weights.urgency * 10) +
    mission.confidence * (weights.confidence * 7) -
    mission.complexity * (weights.complexity * 6) -
    mission.energy * (weights.energy * 5) +
    dueBoost +
    routineConsistencyBonus -
    missedPenalty -
    routineGapPenalty

  return clamp(Math.round(weighted), 0, 100)
}

const rationaleFor = (mission: Mission): string => {
  const signals: string[] = []
  const due = daysUntil(mission.dueDate)

  if (mission.impact >= 8) signals.push('impacto alto')
  if (mission.urgency >= 8) signals.push('urgencia crítica')
  if (mission.confidence >= 8) signals.push('confianza fuerte')
  if (due <= 2) signals.push('deadline inminente')
  if (mission.complexity >= 8) signals.push('complejidad elevada')
  if (mission.energy >= 8) signals.push('carga energética alta')
  if (mission.kind === 'routine') {
    const pending = getRoutinePendingSessions(mission)
    signals.push(`rutina ${getRoutineSessionsThisWeek(mission)}/${getRoutineTarget(mission)} esta semana`)
    if (pending > 0) signals.push(`${pending} sesiones pendientes`)
  }
  if (mission.missedCount > 0) signals.push(`deuda histórica ${mission.missedCount}`)

  if (!signals.length) return 'balance sólido para ejecución de bajo riesgo'
  return signals.join(' · ')
}

interface PlannerStateCache {
  adjustedScore: number
  pickedIds: string[]
  categoryMask: number
  riskLoad: number
}

const buildSprintPlan = (
  missions: ScoredMission[],
  settings: PlannerSettings,
  throughputHours: number,
): SprintPlan => {
  const candidates = missions
    .filter((mission) => mission.status !== 'done')
    .sort((a, b) => b.score - a.score || a.dueDate.localeCompare(b.dueDate))

  const capacity = Math.max(6, Math.round(settings.weeklyCapacityHours))
  const maxActive = Math.max(1, Math.round(settings.maxActiveMissions))

  if (!candidates.length) {
    return {
      selected: [],
      deferred: [],
      totalHours: 0,
      capacityHours: capacity,
      usageRatio: 0,
      throughputHours,
      projectedDays: 0,
      projectedEta: todayISO(),
      confidence: 0,
      expectedScore: 0,
      bottleneck: 'No hay misiones pendientes para planificar.',
    }
  }

  const routineCandidates = candidates
    .filter((mission) => mission.kind === 'routine')
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))

  const strategicCandidates = candidates.filter((mission) => mission.kind !== 'routine')

  const routineHours = routineCandidates.reduce(
    (acc, mission) => acc + clamp(Math.round(mission.effortHours), 1, capacity),
    0,
  )
  const planningCapacity = Math.max(0, capacity - routineHours)

  if (!strategicCandidates.length || planningCapacity <= 0) {
    const selected = routineCandidates
    const deferred = strategicCandidates
    const totalHours = selected.reduce((acc, mission) => acc + mission.effortHours, 0)
    const usageRatio = totalHours / capacity
    const expectedScore = Math.round(selected.reduce((acc, mission) => acc + mission.score, 0))
    const debtLoad = selected.reduce(
      (acc, mission) => acc + mission.missedCount + getRoutinePendingSessions(mission),
      0,
    )
    const projectedDays = totalHours ? Math.max(1, Math.ceil((totalHours / Math.max(throughputHours, 1)) * 7)) : 0

    let bottleneck = 'El plan queda concentrado en rutinas semanales.'
    if (routineHours > capacity) {
      bottleneck =
        'Las rutinas exceden tu capacidad semanal. Reduce frecuencia/duración o sube capacidad.'
    } else if (routineHours > capacity * 0.6) {
      bottleneck = 'Las rutinas consumen gran parte del sprint; el margen para nuevos frentes es bajo.'
    }

    return {
      selected,
      deferred,
      totalHours,
      capacityHours: capacity,
      usageRatio,
      throughputHours,
      projectedDays,
      projectedEta: projectedDays ? addDaysISO(projectedDays) : todayISO(),
      confidence: clamp(Math.round(78 - Math.max(0, usageRatio - 1) * 38 - debtLoad * 2), 12, 97),
      expectedScore,
      bottleneck,
    }
  }

  let states = new Map<string, PlannerStateCache>()
  states.set('0|0', {
    adjustedScore: 0,
    pickedIds: [],
    categoryMask: 0,
    riskLoad: 0,
  })

  for (const mission of strategicCandidates) {
    const effort = clamp(Math.round(mission.effortHours), 1, planningCapacity)
    const next = new Map(states)

    for (const [key, state] of states) {
      const [hoursRaw, countRaw] = key.split('|')
      const usedHours = Number(hoursRaw)
      const usedCount = Number(countRaw)

      const nextHours = usedHours + effort
      const nextCount = usedCount + 1

      if (nextHours > planningCapacity || nextCount > maxActive) continue

      const due = daysUntil(mission.dueDate)
      const dueBonus = due <= 0 ? 8 : due <= 2 ? 5 : due <= 5 ? 2.5 : 0

      const categoryBit = 1 << CATEGORY_INDEX[mission.category]
      const diversityBonus = state.categoryMask & categoryBit ? 0 : 2.4

      const riskGap = Math.max(0, mission.complexity - settings.riskTolerance)
      const riskPenalty = riskGap * 2.2
      const fatiguePenalty = Math.max(0, mission.energy - 7) * 1.2
      const confidenceBonus = mission.confidence >= 8 ? 1.4 : mission.confidence <= 4 ? -0.8 : 0
      const missedPenalty = mission.missedCount * 0.9

      const missionValue =
        mission.score + dueBonus + diversityBonus + confidenceBonus - riskPenalty - fatiguePenalty - missedPenalty

      const nextScore = state.adjustedScore + missionValue
      const nextRisk = state.riskLoad + riskGap
      const nextKey = `${nextHours}|${nextCount}`

      const existing = next.get(nextKey)
      if (!existing || nextScore > existing.adjustedScore) {
        next.set(nextKey, {
          adjustedScore: nextScore,
          pickedIds: [...state.pickedIds, mission.id],
          categoryMask: state.categoryMask | categoryBit,
          riskLoad: nextRisk,
        })
      }
    }

    states = next
  }

  let bestState: PlannerStateCache | null = null
  let bestObjective = Number.NEGATIVE_INFINITY

  for (const [key, state] of states) {
    const [hoursRaw, countRaw] = key.split('|')
    const usedHours = Number(hoursRaw)
    const usedCount = Number(countRaw)
    if (!usedCount) continue

    const softCapacityPenalty = Math.max(0, usedHours - planningCapacity * 0.92) * 3.4
    const objective = state.adjustedScore - state.riskLoad * 2 - softCapacityPenalty

    if (objective > bestObjective) {
      bestObjective = objective
      bestState = state
      continue
    }

    if (objective === bestObjective && bestState) {
      if (state.adjustedScore > bestState.adjustedScore) {
        bestState = state
      }
    }
  }

  if (!bestState) {
    const totalHours = routineCandidates.reduce((acc, mission) => acc + mission.effortHours, 0)
    const usageRatio = totalHours / capacity
    const expectedScore = Math.round(routineCandidates.reduce((acc, mission) => acc + mission.score, 0))

    return {
      selected: routineCandidates,
      deferred: strategicCandidates,
      totalHours,
      capacityHours: capacity,
      usageRatio,
      throughputHours,
      projectedDays: totalHours ? Math.max(1, Math.ceil((totalHours / Math.max(throughputHours, 1)) * 7)) : 0,
      projectedEta: totalHours ? addDaysISO(Math.max(1, Math.ceil((totalHours / Math.max(throughputHours, 1)) * 7))) : todayISO(),
      confidence: clamp(Math.round(72 - Math.max(0, usageRatio - 1) * 38), 12, 97),
      expectedScore,
      bottleneck:
        'No hay capacidad restante para nuevas misiones; ajusta capacidad o reduce rutina/alcance.',
    }
  }

  const selectedSet = new Set(bestState.pickedIds)

  const selectedStrategic = strategicCandidates
    .filter((mission) => selectedSet.has(mission.id))
    .sort((a, b) => b.score - a.score || a.dueDate.localeCompare(b.dueDate))

  const selected = [...routineCandidates, ...selectedStrategic]
  const deferred = strategicCandidates.filter((mission) => !selectedSet.has(mission.id))
  const totalHours = selected.reduce((acc, mission) => acc + mission.effortHours, 0)
  const usageRatio = totalHours / capacity
  const expectedScore = Math.round(selected.reduce((acc, mission) => acc + mission.score, 0))

  const avgConfidence = selected.reduce((acc, mission) => acc + mission.confidence, 0) / selected.length
  const avgRiskGap =
    selected.reduce((acc, mission) => acc + Math.max(0, mission.complexity - settings.riskTolerance), 0) /
      selected.length

  const debtLoad = selected.reduce(
    (acc, mission) =>
      acc + mission.missedCount + (mission.kind === 'routine' ? getRoutinePendingSessions(mission) : 0),
    0,
  )

  const projectedDays = Math.max(1, Math.ceil((totalHours / Math.max(throughputHours, 1)) * 7))
  const projectedEta = addDaysISO(projectedDays)

  const confidence = clamp(
    Math.round(
      49 +
        avgConfidence * 4.7 -
        avgRiskGap * 8 -
        Math.max(0, usageRatio - 1) * 40 -
        Math.max(0, totalHours - throughputHours) * 0.8 -
        debtLoad * 2,
    ),
    12,
    97,
  )

  let bottleneck = 'Plan equilibrado para avanzar sin saturar el sistema.'
  if (routineHours > capacity * 0.6) {
    bottleneck = 'Las rutinas ocupan gran parte del sprint; cuida no sobredimensionar frentes nuevos.'
  } else if (totalHours > throughputHours * 1.1) {
    bottleneck = 'El plan exige más horas que tu throughput reciente; recorta alcance o eleva foco diario.'
  } else if (avgRiskGap > 1.1) {
    bottleneck = 'La complejidad está por encima de la tolerancia definida; protege el sprint con buffers.'
  } else if (debtLoad > 0) {
    bottleneck = 'Hay deuda de ejecución acumulada; prioriza limpieza antes de abrir más iniciativas.'
  } else if (selected.some((mission) => mission.energy >= 8)) {
    bottleneck = 'Hay tareas energéticamente pesadas; alterna bloques intensos con tareas de recuperación.'
  }

  return {
    selected,
    deferred,
    totalHours,
    capacityHours: capacity,
    usageRatio,
    throughputHours,
    projectedDays,
    projectedEta,
    confidence,
    expectedScore,
    bottleneck,
  }
}

const buildSeedMissions = (): Mission[] => {
  const templates: Omit<Mission, 'id' | 'createdAt'>[] = [
    {
      title: 'Lanzar experimento de onboarding con IA contextual',
      kind: 'single',
      category: 'IA',
      impact: 9,
      urgency: 8,
      complexity: 6,
      confidence: 8,
      energy: 6,
      effortHours: 18,
      missedCount: 0,
      status: 'active',
      dueDate: addDaysISO(2),
      notes: 'Objetivo: aumentar activación en primeras 24h.',
    },
    {
      title: 'Diseñar versión móvil del flujo de captura de ideas',
      kind: 'single',
      category: 'Producto',
      impact: 8,
      urgency: 7,
      complexity: 5,
      confidence: 7,
      energy: 5,
      effortHours: 14,
      missedCount: 0,
      status: 'backlog',
      dueDate: addDaysISO(5),
      notes: 'Priorizar velocidad de registro y cero fricción.',
    },
    {
      title: 'Sistema de feedback semanal con score de usuarios',
      kind: 'single',
      category: 'Crecimiento',
      impact: 7,
      urgency: 6,
      complexity: 5,
      confidence: 9,
      energy: 4,
      effortHours: 12,
      missedCount: 0,
      status: 'backlog',
      dueDate: addDaysISO(8),
      notes: 'Cruzar NPS con cohortes de activación.',
    },
    {
      title: 'Protocolo anti-burnout para sprints de alto ritmo',
      kind: 'single',
      category: 'Salud',
      impact: 8,
      urgency: 5,
      complexity: 4,
      confidence: 8,
      energy: 3,
      effortHours: 10,
      missedCount: 0,
      status: 'active',
      dueDate: addDaysISO(10),
      notes: 'Checklist diario de recuperación y enfoque.',
    },
    {
      title: 'Pipeline operativo para despliegues sin fricción',
      kind: 'single',
      category: 'Operaciones',
      impact: 7,
      urgency: 7,
      complexity: 7,
      confidence: 7,
      energy: 7,
      effortHours: 20,
      missedCount: 0,
      status: 'done',
      dueDate: addDaysISO(-3),
      notes: 'Automatizar validaciones pre-release.',
      completedAt: addDaysISO(-1),
    },
    {
      title: 'Estudiar inglés',
      kind: 'routine',
      category: 'Crecimiento',
      impact: 8,
      urgency: 7,
      complexity: 2,
      confidence: 9,
      energy: 4,
      effortHours: 6,
      missedCount: 0,
      status: 'active',
      dueDate: addDaysISO(7),
      notes: 'Rutina de mejora continua de comunicación.',
      routineDaysPerWeek: 6,
      routineHoursPerSession: 1,
      routineSessionDates: [],
    },
  ]

  return templates.map((mission, index) => ({
    ...mission,
    id: uid(),
    createdAt: addDaysISO(-(index + 2)),
  }))
}

const defaultComposerForm = (): ComposerForm => ({
  title: '',
  kind: 'single',
  category: 'Producto',
  impact: 8,
  urgency: 6,
  complexity: 4,
  confidence: 7,
  energy: 5,
  effortHours: '12',
  dueDate: addDaysISO(7),
  notes: '',
  routineDaysPerWeek: 6,
  routineHoursPerSession: '1',
})

const buildDefaultState = (): StoredState => ({
  missions: reconcileMissedDebt(buildSeedMissions(), todayISO(), todayISO()),
  weights: DEFAULT_WEIGHTS,
  focusHistory: [],
  completedSessions: 0,
  plannerSettings: DEFAULT_PLANNER_SETTINGS,
  lastMissedReviewDate: todayISO(),
})

const readStoredState = (): StoredState => {
  if (typeof window === 'undefined') return buildDefaultState()

  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) return buildDefaultState()

  try {
    const parsed = JSON.parse(raw) as Partial<StoredState>

    if (!parsed || !Array.isArray(parsed.missions)) return buildDefaultState()

    const normalizedMissions = parsed.missions.map((mission) => normalizeMission(mission))
    const reviewDate = todayISO()
    const lastMissedReviewDate =
      typeof parsed.lastMissedReviewDate === 'string' ? parsed.lastMissedReviewDate : undefined
    const missions = reconcileMissedDebt(normalizedMissions, lastMissedReviewDate, reviewDate)

    return {
      missions,
      weights: {
        ...DEFAULT_WEIGHTS,
        ...(parsed.weights ?? {}),
      },
      focusHistory: Array.isArray(parsed.focusHistory) ? parsed.focusHistory : [],
      completedSessions:
        typeof parsed.completedSessions === 'number' ? parsed.completedSessions : 0,
      plannerSettings: {
        ...DEFAULT_PLANNER_SETTINGS,
        ...(parsed.plannerSettings ?? {}),
      },
      lastMissedReviewDate: reviewDate,
    }
  } catch {
    return buildDefaultState()
  }
}

const computeStreak = (history: FocusEntry[]): number => {
  const activeDays = new Set(history.filter((entry) => entry.minutes > 0).map((entry) => entry.date))

  if (!activeDays.size) return 0

  const cursor = new Date()
  if (!activeDays.has(todayISO())) {
    cursor.setDate(cursor.getDate() - 1)
  }

  let streak = 0
  while (true) {
    const key = cursor.toISOString().slice(0, 10)
    if (!activeDays.has(key)) break
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }

  return streak
}

function App() {
  const initialState = useMemo(() => readStoredState(), [])

  const [missions, setMissions] = useState<Mission[]>(initialState.missions)
  const [weights, setWeights] = useState<Weights>(initialState.weights)
  const [focusHistory, setFocusHistory] = useState<FocusEntry[]>(initialState.focusHistory)
  const [completedSessions, setCompletedSessions] = useState<number>(
    initialState.completedSessions,
  )
  const [plannerSettings, setPlannerSettings] = useState<PlannerSettings>(
    initialState.plannerSettings,
  )
  const [lastMissedReviewDate, setLastMissedReviewDate] = useState<string>(
    initialState.lastMissedReviewDate,
  )

  const [composerOpen, setComposerOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [draggedMissionId, setDraggedMissionId] = useState<string | null>(null)
  const [dragTarget, setDragTarget] = useState<MissionStatus | null>(null)
  const [touchDragging, setTouchDragging] = useState(false)
  const [mobileTab, setMobileTab] = useState<MobileTab>('home')
  const [isMobileLayout, setIsMobileLayout] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia('(max-width: 760px)').matches
  })

  const [sessionMinutes, setSessionMinutes] = useState(50)
  const [secondsLeft, setSecondsLeft] = useState(50 * 60)
  const [timerRunning, setTimerRunning] = useState(false)

  const [composer, setComposer] = useState<ComposerForm>(defaultComposerForm)
  const importInputRef = useRef<HTMLInputElement | null>(null)

  const scoredMissions = useMemo<ScoredMission[]>(() => {
    return missions.map((mission) => ({
      ...mission,
      score: scoreMission(mission, weights),
    }))
  }, [missions, weights])

  const priorities = useMemo<ScoredMission[]>(() => {
    return scoredMissions
      .filter((mission) => mission.status !== 'done')
      .sort((a, b) => b.score - a.score || a.dueDate.localeCompare(b.dueDate))
  }, [scoredMissions])

  const missionsByStatus = useMemo<Record<MissionStatus, ScoredMission[]>>(() => {
    return {
      backlog: scoredMissions
        .filter((mission) => mission.status === 'backlog')
        .sort((a, b) => b.score - a.score),
      active: scoredMissions
        .filter((mission) => mission.status === 'active')
        .sort((a, b) => b.score - a.score),
      done: scoredMissions
        .filter((mission) => mission.status === 'done')
        .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')),
    }
  }, [scoredMissions])

  const doneThisWeek = useMemo(() => {
    const start = new Date()
    start.setDate(start.getDate() - 6)
    return scoredMissions.filter((mission) => {
      if (mission.status !== 'done' || !mission.completedAt) return false
      const completed = new Date(`${mission.completedAt}T00:00:00`)
      return completed >= new Date(start.getFullYear(), start.getMonth(), start.getDate())
    })
  }, [scoredMissions])

  const focusTodayMinutes = useMemo(() => {
    return focusHistory.find((entry) => entry.date === todayISO())?.minutes ?? 0
  }, [focusHistory])

  const focusStreak = useMemo(() => computeStreak(focusHistory), [focusHistory])

  const routinePendingSessions = useMemo(() => {
    return missions.reduce((acc, mission) => acc + getRoutinePendingSessions(mission), 0)
  }, [missions])

  const executionDebt = useMemo(() => {
    const missedBacklog = missions.reduce((acc, mission) => acc + mission.missedCount, 0)
    return missedBacklog + routinePendingSessions
  }, [missions, routinePendingSessions])

  const portfolioScore = useMemo(() => {
    if (!priorities.length) return 0
    const weighted = priorities.reduce((acc, mission, index) => {
      const priorityFactor = Math.max(1, priorities.length - index)
      return acc + mission.score * priorityFactor
    }, 0)
    const divisor = priorities.reduce((acc, _, index) => acc + Math.max(1, priorities.length - index), 0)
    return Math.round(weighted / divisor)
  }, [priorities])

  const weeklyImpact = doneThisWeek.reduce((acc, mission) => acc + mission.impact, 0)

  const executionLoad =
    missionsByStatus.active.reduce((acc, mission) => acc + mission.complexity + mission.energy, 0) +
    missionsByStatus.backlog.length * 2

  const systemHealth = clamp(
    Math.round(
      90 +
        doneThisWeek.length * 4 -
        Math.max(0, executionLoad - 45) -
        Math.max(0, priorities.length - 8) * 3 -
        executionDebt * 2,
    ),
    10,
    100,
  )

  const focusThroughputHours = useMemo(() => {
    const recentWindow = 14
    let totalMinutes = 0
    let activeDays = 0

    for (let offset = 0; offset < recentWindow; offset += 1) {
      const date = new Date()
      date.setDate(date.getDate() - offset)
      const iso = date.toISOString().slice(0, 10)
      const minutes = focusHistory.find((entry) => entry.date === iso)?.minutes ?? 0
      totalMinutes += minutes
      if (minutes > 0) activeDays += 1
    }

    const baselineDailyMinutes = activeDays ? totalMinutes / activeDays : 95
    const normalizedDailyMinutes = clamp(Math.round(baselineDailyMinutes), 45, 240)
    const weeklyHours = (normalizedDailyMinutes * 7) / 60
    return clamp(Number((weeklyHours * plannerSettings.focusMultiplier).toFixed(1)), 6, 70)
  }, [focusHistory, plannerSettings.focusMultiplier])

  const sprintPlan = useMemo(() => {
    return buildSprintPlan(scoredMissions, plannerSettings, focusThroughputHours)
  }, [scoredMissions, plannerSettings, focusThroughputHours])

  const hasMissions = missions.length > 0

  const insightData = useMemo(() => {
    const focusMap = new Map(focusHistory.map((entry) => [entry.date, entry.minutes]))
    const deliveryMap = new Map<string, number>()

    for (const mission of scoredMissions) {
      if (mission.status === 'done' && mission.completedAt) {
        deliveryMap.set(
          mission.completedAt,
          (deliveryMap.get(mission.completedAt) ?? 0) + mission.score,
        )
      }
    }

    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date()
      date.setDate(date.getDate() - (6 - index))
      const iso = date.toISOString().slice(0, 10)
      return {
        iso,
        label: new Intl.DateTimeFormat('es-ES', { weekday: 'short' })
          .format(date)
          .replace('.', ''),
        focus: focusMap.get(iso) ?? 0,
        delivery: deliveryMap.get(iso) ?? 0,
      }
    })
  }, [focusHistory, scoredMissions])

  const chartGeometry = useMemo(() => {
    const width = 620
    const height = 200
    const slot = width / insightData.length
    const maxFocus = Math.max(...insightData.map((point) => point.focus), 1)
    const maxDelivery = Math.max(...insightData.map((point) => point.delivery), 1)

    const focusPoints = insightData.map((point, index) => {
      const x = index * slot + slot / 2
      const y = height - (point.focus / maxFocus) * (height - 12) - 6
      return { x, y }
    })

    const linePath = focusPoints
      .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
      .join(' ')

    const areaPath = focusPoints.length
      ? `${linePath} L ${focusPoints[focusPoints.length - 1].x} ${height} L ${focusPoints[0].x} ${height} Z`
      : ''

    const deliveryBars = insightData.map((point, index) => {
      const x = index * slot + slot * 0.2
      const widthValue = slot * 0.6
      const barHeight = (point.delivery / maxDelivery) * (height - 4)
      return {
        x,
        y: height - barHeight,
        width: widthValue,
        height: barHeight,
      }
    })

    return {
      width,
      height,
      areaPath,
      linePath,
      focusPoints,
      deliveryBars,
    }
  }, [insightData])

  const completeFocusSession = useCallback((minutes: number): void => {
    const today = todayISO()

    setFocusHistory((previous) => {
      const map = new Map(previous.map((entry) => [entry.date, entry.minutes]))
      map.set(today, (map.get(today) ?? 0) + minutes)
      return Array.from(map.entries())
        .map(([date, loggedMinutes]) => ({ date, minutes: loggedMinutes }))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-45)
    })

    setCompletedSessions((previous) => previous + 1)
    setTimerRunning(false)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const media = window.matchMedia('(max-width: 760px)')
    const onChange = (): void => setIsMobileLayout(media.matches)

    onChange()
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    }

    media.addListener(onChange)
    return () => media.removeListener(onChange)
  }, [])

  useEffect(() => {
    const today = todayISO()
    if (lastMissedReviewDate === today) return

    setMissions((previous) => reconcileMissedDebt(previous, lastMissedReviewDate, today))
    setLastMissedReviewDate(today)
  }, [lastMissedReviewDate])

  useEffect(() => {
    if (!timerRunning) return

    const intervalId = window.setInterval(() => {
      setSecondsLeft((previous) => {
        if (previous <= 1) {
          window.clearInterval(intervalId)
          completeFocusSession(sessionMinutes)
          return sessionMinutes * 60
        }
        return previous - 1
      })
    }, 1000)

    return () => window.clearInterval(intervalId)
  }, [timerRunning, completeFocusSession, sessionMinutes])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const payload: StoredState = {
      missions,
      weights,
      focusHistory,
      completedSessions,
      plannerSettings,
      lastMissedReviewDate,
    }

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  }, [missions, weights, focusHistory, completedSessions, plannerSettings, lastMissedReviewDate])

  const completeTopPriority = useCallback((): void => {
    const top = priorities.find((mission) => mission.kind !== 'routine')
    if (!top) return

    setMissions((previous) =>
      previous.map((mission) =>
        mission.id === top.id
          ? {
              ...mission,
              status: 'done',
              completedAt: todayISO(),
            }
          : mission,
      ),
    )
  }, [priorities])

  const applySprintPlan = useCallback((): void => {
    const selectedIds = new Set(sprintPlan.selected.map((mission) => mission.id))
    if (!selectedIds.size) return

    setMissions((previous) =>
      previous.map((mission) => {
        if (mission.status === 'done') return mission

        if (selectedIds.has(mission.id)) {
          return {
            ...mission,
            status: 'active',
            completedAt: undefined,
          }
        }

        return {
          ...mission,
          status: 'backlog',
          completedAt: undefined,
        }
      }),
    )
  }, [sprintPlan.selected])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((previous) => !previous)
        return
      }

      if (isTypingTarget(event.target)) return

      if (event.key.toLowerCase() === 'n') {
        event.preventDefault()
        setComposerOpen(true)
      }

      if (event.key.toLowerCase() === 'a') {
        event.preventDefault()
        completeTopPriority()
      }

      if (event.key.toLowerCase() === 'p') {
        event.preventDefault()
        applySprintPlan()
      }

      if (event.key === 'Escape') {
        setComposerOpen(false)
        setPaletteOpen(false)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [completeTopPriority, applySprintPlan])

  const moveMission = (missionId: string, nextStatus: MissionStatus): void => {
    const today = todayISO()
    setMissions((previous) =>
      previous.map((mission) => {
        if (mission.id !== missionId) return mission

        if (mission.kind === 'routine' && nextStatus === 'done') {
          return {
            ...mission,
            status: 'active',
            completedAt: undefined,
            routineSessionDates: [...(mission.routineSessionDates ?? []), today].slice(-365),
          }
        }

        if (nextStatus === 'done') {
          return {
            ...mission,
            status: nextStatus,
            completedAt: today,
          }
        }

        return {
          ...mission,
          status: nextStatus,
          completedAt: undefined,
        }
      }),
    )
  }

  const logRoutineSession = useCallback((missionId: string): void => {
    const today = todayISO()
    setMissions((previous) =>
      previous.map((mission) => {
        if (mission.id !== missionId || mission.kind !== 'routine') return mission
        return {
          ...mission,
          status: 'active',
          completedAt: undefined,
          routineSessionDates: [...(mission.routineSessionDates ?? []), today].slice(-365),
        }
      }),
    )
  }, [])

  const deleteMission = useCallback((missionId: string): void => {
    setMissions((previous) => previous.filter((mission) => mission.id !== missionId))
  }, [])

  const requestDeleteMission = useCallback(
    (mission: Mission): void => {
      if (
        typeof window !== 'undefined' &&
        !window.confirm(`¿Borrar la misión "${mission.title}"? Esta acción no se puede deshacer.`)
      ) {
        return
      }

      deleteMission(mission.id)
    },
    [deleteMission],
  )

  const clearCompletedMissions = useCallback((): void => {
    setMissions((previous) => previous.filter((mission) => mission.status !== 'done'))
  }, [])

  const clearAllAndStartEmpty = useCallback((): void => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm('Se borrarán todas las misiones y sesiones. ¿Quieres continuar?')
    ) {
      return
    }

    setMissions([])
    setWeights(DEFAULT_WEIGHTS)
    setFocusHistory([])
    setCompletedSessions(0)
    setPlannerSettings(DEFAULT_PLANNER_SETTINGS)
    setTimerRunning(false)
    setSessionMinutes(50)
    setSecondsLeft(50 * 60)
    setComposer(defaultComposerForm())
    setPaletteOpen(false)
    setComposerOpen(false)
    setTouchDragging(false)
    setDraggedMissionId(null)
    setDragTarget(null)
    setMobileTab('home')
    setLastMissedReviewDate(todayISO())

    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_KEY)
    }
  }, [])

  const getDropStatusFromTouch = (x: number, y: number): MissionStatus | null => {
    if (typeof document === 'undefined') return null
    const target = document.elementFromPoint(x, y)
    if (!target) return null

    const dropColumn = target.closest('[data-drop-status]')
    if (!(dropColumn instanceof HTMLElement)) return null

    const status = dropColumn.dataset.dropStatus
    return isMissionStatus(status) ? status : null
  }

  const startTouchDrag = (event: TouchEvent<HTMLElement>, missionId: string): void => {
    const target = event.target
    if (target instanceof HTMLElement && target.closest('button')) return
    setDraggedMissionId(missionId)
    setTouchDragging(true)
  }

  const moveTouchDrag = (event: TouchEvent<HTMLElement>): void => {
    if (!draggedMissionId) return
    const touchPoint = event.touches[0]
    if (!touchPoint) return

    const status = getDropStatusFromTouch(touchPoint.clientX, touchPoint.clientY)
    setDragTarget(status)
    event.preventDefault()
  }

  const endTouchDrag = (): void => {
    if (draggedMissionId && dragTarget) {
      moveMission(draggedMissionId, dragTarget)
    }

    setDraggedMissionId(null)
    setDragTarget(null)
    setTouchDragging(false)
  }

  const cancelTouchDrag = (): void => {
    setDraggedMissionId(null)
    setDragTarget(null)
    setTouchDragging(false)
  }

  const submitMission = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()

    const title = composer.title.trim()
    if (!title) return

    const isRoutine = composer.kind === 'routine'
    const routineDaysPerWeek = clamp(Math.round(composer.routineDaysPerWeek), 1, 7)
    const parsedRoutineHours = parseEditableNumber(composer.routineHoursPerSession)
    const parsedEffortHours = parseEditableNumber(composer.effortHours)

    if (isRoutine && (!parsedRoutineHours || parsedRoutineHours <= 0)) {
      if (typeof window !== 'undefined') {
        window.alert('Define una cantidad válida de horas por sesión para la rutina.')
      }
      return
    }

    if (!isRoutine && (!parsedEffortHours || parsedEffortHours <= 0)) {
      if (typeof window !== 'undefined') {
        window.alert('Define una cantidad válida de esfuerzo estimado.')
      }
      return
    }

    const routineHoursPerSession = parsedRoutineHours ? Number(parsedRoutineHours.toFixed(2)) : 1
    const effortHours = isRoutine
      ? computeRoutineWeeklyEffort(routineDaysPerWeek, routineHoursPerSession)
      : Number((parsedEffortHours ?? 1).toFixed(2))

    const mission: Mission = {
      id: uid(),
      title,
      kind: composer.kind,
      category: composer.category,
      impact: composer.impact,
      urgency: composer.urgency,
      complexity: composer.complexity,
      confidence: composer.confidence,
      energy: composer.energy,
      effortHours,
      missedCount: 0,
      status: isRoutine ? 'active' : 'backlog',
      dueDate: composer.dueDate,
      notes: composer.notes.trim(),
      createdAt: todayISO(),
      routineDaysPerWeek: isRoutine ? routineDaysPerWeek : undefined,
      routineHoursPerSession: isRoutine ? routineHoursPerSession : undefined,
      routineSessionDates: isRoutine ? [] : undefined,
    }

    setMissions((previous) => [mission, ...previous])
    setComposer(defaultComposerForm())
    setComposerOpen(false)
  }

  const resetPlatform = (): void => {
    const fresh = buildDefaultState()
    setMissions(fresh.missions)
    setWeights(fresh.weights)
    setFocusHistory([])
    setCompletedSessions(0)
    setPlannerSettings(fresh.plannerSettings)
    setLastMissedReviewDate(fresh.lastMissedReviewDate)
    setTimerRunning(false)
    setSessionMinutes(50)
    setSecondsLeft(50 * 60)
    setComposer(defaultComposerForm())
    setPaletteOpen(false)
    setComposerOpen(false)
    setTouchDragging(false)
    setDraggedMissionId(null)
    setDragTarget(null)
    setMobileTab('home')
  }

  const openImportDialog = useCallback((): void => {
    importInputRef.current?.click()
  }, [])

  const exportAllData = useCallback(async (): Promise<void> => {
    if (typeof window === 'undefined') return

    const payload: StoredState = {
      missions,
      weights,
      focusHistory,
      completedSessions,
      plannerSettings,
      lastMissedReviewDate,
    }

    const serialized = JSON.stringify(payload, null, 2)
    const fileName = `nexus-forge-backup-${todayISO()}.json`
    const savePicker = (
      window as Window & {
        showSaveFilePicker?: (options?: unknown) => Promise<{
          createWritable: () => Promise<{
            write: (content: string) => Promise<void>
            close: () => Promise<void>
          }>
        }>
      }
    ).showSaveFilePicker

    try {
      if (savePicker) {
        const handle = await savePicker({
          suggestedName: fileName,
          types: [
            {
              description: 'Backup JSON',
              accept: { 'application/json': ['.json'] },
            },
          ],
        })
        const writable = await handle.createWritable()
        await writable.write(serialized)
        await writable.close()
        return
      }
    } catch {
      return
    }

    const blob = new Blob([serialized], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.click()
    URL.revokeObjectURL(url)
  }, [
    missions,
    weights,
    focusHistory,
    completedSessions,
    plannerSettings,
    lastMissedReviewDate,
  ])

  const importAllData = useCallback(
    async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
      const file = event.target.files?.[0]
      if (!file) return

      try {
        const raw = await file.text()
        const parsed = JSON.parse(raw) as Partial<StoredState>

        if (!parsed || !Array.isArray(parsed.missions)) {
          throw new Error('Formato inválido')
        }

        if (
          typeof window !== 'undefined' &&
          !window.confirm('Se reemplazarán todos los datos actuales por el backup. ¿Continuar?')
        ) {
          return
        }

        const reviewDate = todayISO()
        const importedMissions = reconcileMissedDebt(
          parsed.missions.map((mission) => normalizeMission(mission)),
          typeof parsed.lastMissedReviewDate === 'string' ? parsed.lastMissedReviewDate : undefined,
          reviewDate,
        )

        setMissions(importedMissions)
        setWeights({
          ...DEFAULT_WEIGHTS,
          ...(parsed.weights ?? {}),
        })
        setFocusHistory(Array.isArray(parsed.focusHistory) ? parsed.focusHistory : [])
        setCompletedSessions(typeof parsed.completedSessions === 'number' ? parsed.completedSessions : 0)
        setPlannerSettings({
          ...DEFAULT_PLANNER_SETTINGS,
          ...(parsed.plannerSettings ?? {}),
        })
        setLastMissedReviewDate(reviewDate)
        setTimerRunning(false)
        setSecondsLeft(sessionMinutes * 60)
      } catch {
        if (typeof window !== 'undefined') {
          window.alert('No se pudo importar el archivo. Verifica que sea un backup JSON válido.')
        }
      } finally {
        event.target.value = ''
      }
    },
    [sessionMinutes],
  )

  const commands = [
    {
      id: 'new-mission',
      title: 'Crear nueva misión',
      subtitle: 'Abre el compositor estratégico',
      action: () => setComposerOpen(true),
    },
    {
      id: 'autopilot',
      title: 'Autopilot: completar misión top',
      subtitle: 'Mueve a completado la prioridad #1',
      action: completeTopPriority,
    },
    {
      id: 'apply-sprint',
      title: 'Aplicar sprint recomendado',
      subtitle: 'Activa automáticamente las misiones óptimas',
      action: applySprintPlan,
    },
    {
      id: 'export-all',
      title: 'Exportar todos los datos',
      subtitle: 'Genera backup completo en JSON',
      action: exportAllData,
    },
    {
      id: 'import-all',
      title: 'Importar backup',
      subtitle: 'Restaura estado completo desde JSON',
      action: openImportDialog,
    },
    {
      id: 'reset-weights',
      title: 'Reiniciar pesos del motor',
      subtitle: 'Vuelve a calibración base',
      action: () => setWeights(DEFAULT_WEIGHTS),
    },
    {
      id: 'reset-planner',
      title: 'Reiniciar planner',
      subtitle: 'Capacidad, riesgo y WIP a valores base',
      action: () => setPlannerSettings(DEFAULT_PLANNER_SETTINGS),
    },
    {
      id: 'reset-platform',
      title: 'Regenerar demo',
      subtitle: 'Restaura estado inicial con datos semilla',
      action: resetPlatform,
    },
    {
      id: 'clear-done',
      title: 'Borrar completadas',
      subtitle: 'Elimina todo lo que está en Done',
      action: clearCompletedMissions,
    },
    {
      id: 'clear-all',
      title: 'Empezar de cero',
      subtitle: 'Borra todo y deja la app vacía',
      action: clearAllAndStartEmpty,
    },
  ]

  const quickActions: Array<{
    id: string
    label: string
    description: string
    className: string
    action: () => void
    disabled?: boolean
  }> = [
    {
      id: 'create-mission',
      label: 'Crear misión',
      description: 'Abre el formulario para una misión única o una rutina semanal.',
      className: 'accent-btn',
      action: () => setComposerOpen(true),
    },
    {
      id: 'complete-top',
      label: 'Completar #1',
      description: 'Marca como done la prioridad estratégica más alta (no rutina).',
      className: 'ghost-btn',
      action: completeTopPriority,
    },
    {
      id: 'apply-sprint',
      label: 'Aplicar sprint',
      description: 'Activa automáticamente el lineup recomendado por el planner.',
      className: 'ghost-btn',
      action: applySprintPlan,
    },
    {
      id: 'export-data',
      label: 'Exportar datos',
      description: 'Guarda un backup completo de tu estado actual.',
      className: 'ghost-btn',
      action: () => {
        void exportAllData()
      },
    },
    {
      id: 'import-data',
      label: 'Importar datos',
      description: 'Reemplaza tu estado con un backup JSON previamente exportado.',
      className: 'ghost-btn',
      action: openImportDialog,
    },
    {
      id: 'clear-done',
      label: 'Borrar completadas',
      description: 'Limpia la columna Done y conserva lo pendiente.',
      className: 'ghost-btn',
      action: clearCompletedMissions,
      disabled: !missionsByStatus.done.length,
    },
    {
      id: 'reset-demo',
      label: 'Regenerar demo',
      description: 'Restaura el estado de ejemplo con datos semilla.',
      className: 'ghost-btn',
      action: resetPlatform,
    },
    {
      id: 'reset-all',
      label: 'Borrar todo',
      description: 'Elimina todos tus datos locales y deja la app vacía.',
      className: 'danger-btn',
      action: clearAllAndStartEmpty,
      disabled: !hasMissions && !focusHistory.length,
    },
  ]

  const showHome = !isMobileLayout || mobileTab === 'home'
  const showBoard = !isMobileLayout || mobileTab === 'board'
  const showPlan = !isMobileLayout || mobileTab === 'plan'
  const showActions = !isMobileLayout || mobileTab === 'actions'
  const showWorkspace = !isMobileLayout || mobileTab !== 'actions'

  return (
    <div className="app-shell">
      <div className="ambient ambient-a" />
      <div className="ambient ambient-b" />
      <div className="ambient ambient-c" />

      <header className="top-bar reveal">
        <div className="brand-block">
          <p className="eyebrow">NEXUS FORGE // STRATEGY OPERATING SYSTEM</p>
          <h1>Orquesta producto, foco y ejecución desde un solo núcleo.</h1>
          <p className="lead">
            Motor de decisiones en tiempo real, tablero táctico drag & drop, simulador what-if y
            panel de rendimiento semanal con planificación automática de sprint.
          </p>
          <div className="shortcut-strip">
            <span>Ctrl/Cmd + K: comandos</span>
            <span>N: nueva misión</span>
            <span>A: autopilot</span>
            <span>P: aplicar sprint</span>
          </div>
        </div>

        <div className="top-actions">
          <button className="ghost-btn" type="button" onClick={() => void exportAllData()}>
            Exportar datos
          </button>
          <button className="ghost-btn" type="button" onClick={openImportDialog}>
            Importar datos
          </button>
          <button className="ghost-btn" type="button" onClick={resetPlatform}>
            Regenerar demo
          </button>
          <button className="danger-btn" type="button" onClick={clearAllAndStartEmpty}>
            Empezar de cero
          </button>
          <button className="accent-btn" type="button" onClick={() => setComposerOpen(true)}>
            Nueva misión
          </button>
        </div>
      </header>

      <input
        ref={importInputRef}
        className="hidden-file-input"
        type="file"
        accept="application/json,.json"
        onChange={(event) => {
          void importAllData(event)
        }}
      />

      {isMobileLayout && (
        <nav className="mobile-tabs reveal delay-1" aria-label="Navegación móvil">
          {MOBILE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`mobile-tab-btn ${mobileTab === tab.id ? 'is-active' : ''}`}
              onClick={() => {
                if (tab.id === 'actions') {
                  setComposerOpen(false)
                  setPaletteOpen(false)
                }
                setMobileTab(tab.id)
              }}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      )}

      {showHome && <section className="kpi-grid reveal delay-1">
        <article className="kpi-card">
          <p className="kpi-label">Puntaje de Portafolio</p>
          <p className="kpi-value">{portfolioScore}</p>
          <p className="kpi-note">Lectura sintética del backlog activo.</p>
        </article>

        <article className="kpi-card">
          <p className="kpi-label">Deuda de Ejecución</p>
          <p className="kpi-value">{executionDebt}</p>
          <p className="kpi-note">Incluye incumplimientos históricos y rutinas pendientes de la semana.</p>
        </article>

        <article className="kpi-card">
          <p className="kpi-label">Foco Hoy</p>
          <p className="kpi-value">{focusTodayMinutes}m</p>
          <p className="kpi-note">Racha actual: {focusStreak} días.</p>
        </article>

        <article className="kpi-card">
          <p className="kpi-label">Salud del Sistema</p>
          <p className="kpi-value">{systemHealth}%</p>
          <p className="kpi-note">
            Throughput: {focusThroughputHours.toFixed(1)}h/semana · impacto semanal: {weeklyImpact}.
          </p>
        </article>
      </section>}

      {isMobileLayout && showActions && (
        <section className="mobile-actions-shell reveal delay-2">
          <article className="panel">
            <div className="panel-head">
              <div>
                <p className="panel-kicker">Acciones Rápidas</p>
                <h2>Control total desde móvil</h2>
              </div>
            </div>
            <div className="mobile-actions-grid">
              {quickActions.map((quickAction) => (
                <article key={quickAction.id} className="action-tile">
                  <button
                    className={quickAction.className}
                    type="button"
                    onClick={quickAction.action}
                    disabled={quickAction.disabled}
                  >
                    {quickAction.label}
                  </button>
                  <p>{quickAction.description}</p>
                </article>
              ))}
            </div>
          </article>
        </section>
      )}

      {showWorkspace && <section className="workspace-grid reveal delay-2">
        {showHome && <article className="panel radar-panel">
          <div className="panel-head">
            <div>
              <p className="panel-kicker">Mapa de Decisión</p>
              <h2>Radar de impacto vs complejidad</h2>
            </div>
            <p className="panel-caption">Cada punto representa una misión activa o pendiente.</p>
          </div>

          <div className="radar-shell">
            <svg viewBox="0 0 100 100" role="img" aria-label="Radar de prioridades">
              <rect x="1" y="1" width="98" height="98" rx="6" />
              <line x1="0" y1="50" x2="100" y2="50" />
              <line x1="50" y1="0" x2="50" y2="100" />
              <line x1="0" y1="0" x2="100" y2="100" className="guide" />
              <line x1="100" y1="0" x2="0" y2="100" className="guide" />

              {priorities.slice(0, 12).map((mission) => {
                const x = mission.complexity * 9 + 5
                const y = 95 - mission.impact * 9
                const radius = 2.6 + mission.score / 23

                return (
                  <g key={mission.id}>
                    <circle
                      cx={x}
                      cy={y}
                      r={radius}
                      fill={CATEGORY_ACCENT[mission.category]}
                      style={{ opacity: 0.82 }}
                    />
                    <title>{`${mission.title} (${mission.score})`}</title>
                  </g>
                )
              })}
            </svg>

            <div className="radar-legend">
              <span>Impacto alto</span>
              <span>Complejidad alta</span>
            </div>
          </div>
        </article>}

        {showHome && <article className="panel autopilot-panel">
          <div className="panel-head">
            <div>
              <p className="panel-kicker">Autopilot</p>
              <h2>Siguientes movimientos</h2>
            </div>
            <button className="mini-accent" type="button" onClick={completeTopPriority}>
              Ejecutar #1
            </button>
          </div>

          <div className="autopilot-list">
            {priorities.slice(0, 3).map((mission, index) => (
              <article key={mission.id} className="autopilot-item">
                <div className="autopilot-topline">
                  <span className="rank">#{index + 1}</span>
                  <span className="score">Score {mission.score}</span>
                </div>
                <h3>{mission.title}</h3>
                <p>{rationaleFor(mission)}</p>
                <div className="autopilot-meta">
                  <span style={{ color: CATEGORY_ACCENT[mission.category] }}>{mission.category}</span>
                  <span>
                    {mission.kind === 'routine'
                      ? `Rutina ${getRoutineSessionsThisWeek(mission)}/${getRoutineTarget(mission)} · ${mission.effortHours}h/sem`
                      : `Vence ${formatShortDate(mission.dueDate)} · ${mission.effortHours}h`}
                  </span>
                </div>
              </article>
            ))}
            {!priorities.length && <p className="empty-copy">No hay misiones por priorizar.</p>}
          </div>
        </article>}

        {showBoard && <article className="panel board-panel">
          <div className="panel-head">
            <div>
              <p className="panel-kicker">Execution Board</p>
              <h2>Flujo de trabajo con drag & drop</h2>
            </div>
            <div className="board-head-actions">
              <p className="panel-caption">
                Arrastra tareas entre columnas. En móvil: mantén pulsada la tarjeta y suéltala sobre otra
                columna.
              </p>
              <button
                className="ghost-btn"
                type="button"
                onClick={clearCompletedMissions}
                disabled={!missionsByStatus.done.length}
              >
                Borrar completadas
              </button>
            </div>
          </div>

          <p className="mobile-board-tip">
            Si prefieres, usa los botones de mover rápido dentro de cada tarjeta.
          </p>

          {touchDragging && (
            <p className="touch-drag-tip">Modo arrastre activo: desliza y suelta sobre la columna destino.</p>
          )}

          <div className="board-columns">
            {STATUS_ORDER.map((status) => (
              <section
                key={status}
                data-drop-status={status}
                className={`status-column ${dragTarget === status ? 'is-over' : ''}`}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragTarget(status)
                }}
                onDragLeave={() => setDragTarget((current) => (current === status ? null : current))}
                onDrop={(event) => {
                  event.preventDefault()
                  if (draggedMissionId) moveMission(draggedMissionId, status)
                  setDraggedMissionId(null)
                  setDragTarget(null)
                }}
              >
                <div className="column-head">
                  <h3>{STATUS_LABELS[status]}</h3>
                  <span>{missionsByStatus[status].length}</span>
                </div>

                {missionsByStatus[status].map((mission) => (
                  <article
                    key={mission.id}
                    className="mission-card"
                    draggable
                    onDragStart={() => setDraggedMissionId(mission.id)}
                    onDragEnd={() => {
                      setDraggedMissionId(null)
                      setDragTarget(null)
                    }}
                    onTouchStart={(event) => startTouchDrag(event, mission.id)}
                    onTouchMove={moveTouchDrag}
                    onTouchEnd={endTouchDrag}
                    onTouchCancel={cancelTouchDrag}
                  >
                    <div className="mission-title-row">
                      <h4>{mission.title}</h4>
                      <div className="mission-title-actions">
                        <span className="score-chip">{mission.score}</span>
                        <button
                          type="button"
                          className="delete-mission-btn"
                          onClick={(event) => {
                            event.stopPropagation()
                            requestDeleteMission(mission)
                          }}
                        >
                          Borrar
                        </button>
                      </div>
                    </div>
                    <p>{mission.notes || 'Sin nota adicional.'}</p>
                    <div className="mission-meta">
                      <span
                        className="chip"
                        style={{
                          backgroundColor: `${CATEGORY_ACCENT[mission.category]}1f`,
                          borderColor: `${CATEGORY_ACCENT[mission.category]}80`,
                          color: CATEGORY_ACCENT[mission.category],
                        }}
                      >
                        {mission.category}
                      </span>
                      <span>
                        {mission.kind === 'routine'
                          ? `${getRoutineSessionsThisWeek(mission)}/${getRoutineTarget(mission)} sesiones · ${mission.effortHours}h/sem`
                          : `${mission.effortHours}h · ${formatShortDate(mission.dueDate)}`}
                      </span>
                    </div>

                    {mission.kind === 'routine' && mission.status !== 'done' && (
                      <button
                        type="button"
                        className="routine-log-btn"
                        onClick={(event) => {
                          event.stopPropagation()
                          logRoutineSession(mission.id)
                        }}
                      >
                        Registrar sesión de hoy
                      </button>
                    )}

                    <div className="mobile-move-row">
                      {STATUS_ORDER.filter((nextStatus) =>
                        mission.kind === 'routine' ? nextStatus !== 'done' : true,
                      ).map((nextStatus) => (
                        <button
                          key={`${mission.id}-${nextStatus}`}
                          type="button"
                          className={`mini-move-btn ${mission.status === nextStatus ? 'is-current' : ''}`}
                          disabled={mission.status === nextStatus}
                          onClick={(event) => {
                            event.stopPropagation()
                            moveMission(mission.id, nextStatus)
                          }}
                        >
                          {STATUS_SHORT_LABELS[nextStatus]}
                        </button>
                      ))}
                    </div>
                  </article>
                ))}
              </section>
            ))}
          </div>
        </article>}

        {showPlan && <article className="panel lab-panel">
          <div className="panel-head">
            <div>
              <p className="panel-kicker">What-if Engine</p>
              <h2>Ajusta el motor de decisión</h2>
            </div>
          </div>

          <div className="weights-block">
            {(Object.entries(weights) as Array<[keyof Weights, number]>).map(([key, value]) => (
              <label key={key} className="weight-row">
                <div className="weight-head">
                  <span>{WEIGHT_LABELS[key]}</span>
                  <strong>{value.toFixed(1)}</strong>
                </div>
                <input
                  type="range"
                  min="0.3"
                  max="1.8"
                  step="0.1"
                  value={value}
                  onChange={(event) => {
                    const parsed = Number(event.target.value)
                    setWeights((previous) => ({ ...previous, [key]: parsed }))
                  }}
                />
                <small>{WEIGHT_HINTS[key]}</small>
              </label>
            ))}
          </div>

          <div className="focus-shell">
            <div className="focus-topline">
              <h3>Focus Reactor</h3>
              <span>{completedSessions} sesiones completadas</span>
            </div>

            <div className="preset-row">
              {SESSION_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={preset === sessionMinutes ? 'active' : ''}
                  onClick={() => {
                    setSessionMinutes(preset)
                    if (!timerRunning) setSecondsLeft(preset * 60)
                  }}
                >
                  {preset}m
                </button>
              ))}
            </div>

            <p className="timer-display">{formatClock(secondsLeft)}</p>

            <div className="timer-actions">
              <button
                type="button"
                className="mini-accent"
                onClick={() => setTimerRunning((previous) => !previous)}
              >
                {timerRunning ? 'Pausar' : 'Iniciar'}
              </button>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => {
                  setTimerRunning(false)
                  setSecondsLeft(sessionMinutes * 60)
                }}
              >
                Reiniciar
              </button>
            </div>
          </div>
        </article>}

        {showPlan && <article className="panel planner-panel">
          <div className="panel-head">
            <div>
              <p className="panel-kicker">Quantum Sprint Planner</p>
              <h2>Plan automático con capacidad real</h2>
            </div>
            <button className="mini-accent" type="button" onClick={applySprintPlan}>
              Aplicar sprint
            </button>
          </div>

          <div className="planner-controls">
            <label className="planner-control">
              <div className="weight-head">
                <span>Capacidad semanal</span>
                <strong>{plannerSettings.weeklyCapacityHours}h</strong>
              </div>
              <input
                type="range"
                min="12"
                max="70"
                step="1"
                value={plannerSettings.weeklyCapacityHours}
                onChange={(event) =>
                  setPlannerSettings((previous) => ({
                    ...previous,
                    weeklyCapacityHours: Number(event.target.value),
                  }))
                }
              />
              <small>{PLANNER_HINTS.weeklyCapacityHours}</small>
            </label>

            <label className="planner-control">
              <div className="weight-head">
                <span>Límite de WIP</span>
                <strong>{plannerSettings.maxActiveMissions}</strong>
              </div>
              <input
                type="range"
                min="1"
                max="8"
                step="1"
                value={plannerSettings.maxActiveMissions}
                onChange={(event) =>
                  setPlannerSettings((previous) => ({
                    ...previous,
                    maxActiveMissions: Number(event.target.value),
                  }))
                }
              />
              <small>{PLANNER_HINTS.maxActiveMissions}</small>
            </label>

            <label className="planner-control">
              <div className="weight-head">
                <span>Tolerancia al riesgo</span>
                <strong>{plannerSettings.riskTolerance}</strong>
              </div>
              <input
                type="range"
                min="1"
                max="10"
                step="1"
                value={plannerSettings.riskTolerance}
                onChange={(event) =>
                  setPlannerSettings((previous) => ({
                    ...previous,
                    riskTolerance: Number(event.target.value),
                  }))
                }
              />
              <small>{PLANNER_HINTS.riskTolerance}</small>
            </label>

            <label className="planner-control">
              <div className="weight-head">
                <span>Multiplicador de foco</span>
                <strong>{plannerSettings.focusMultiplier.toFixed(1)}x</strong>
              </div>
              <input
                type="range"
                min="0.6"
                max="1.5"
                step="0.1"
                value={plannerSettings.focusMultiplier}
                onChange={(event) =>
                  setPlannerSettings((previous) => ({
                    ...previous,
                    focusMultiplier: Number(event.target.value),
                  }))
                }
              />
              <small>{PLANNER_HINTS.focusMultiplier}</small>
            </label>
          </div>

          <div className="planner-metrics">
            <article>
              <p>Horas planificadas</p>
              <strong>
                {sprintPlan.totalHours}h / {sprintPlan.capacityHours}h
              </strong>
            </article>
            <article>
              <p>Uso de capacidad</p>
              <strong>{Math.round(sprintPlan.usageRatio * 100)}%</strong>
            </article>
            <article>
              <p>ETA del sprint</p>
              <strong>{formatLongDate(sprintPlan.projectedEta)}</strong>
            </article>
            <article>
              <p>Confianza</p>
              <strong>{sprintPlan.confidence}%</strong>
            </article>
          </div>

          <p className="planner-bottleneck">{sprintPlan.bottleneck}</p>

          <div className="planner-list-grid">
            <div className="planner-list-shell">
              <h3>Lineup recomendado</h3>
              <div className="planner-list">
                {sprintPlan.selected.map((mission, index) => (
                  <article key={mission.id} className="planner-item">
                    <div>
                      <span className="rank">#{index + 1}</span>
                      <h4>{mission.title}</h4>
                    </div>
                    <p>
                      {mission.kind === 'routine'
                        ? `Rutina ${getRoutineSessionsThisWeek(mission)}/${getRoutineTarget(mission)} · ${mission.effortHours}h/sem · score ${mission.score}`
                        : `${mission.effortHours}h · score ${mission.score} · ${mission.category}`}
                    </p>
                  </article>
                ))}
                {!sprintPlan.selected.length && (
                  <p className="empty-copy">No hay plan viable con la configuración actual.</p>
                )}
              </div>
            </div>

            <div className="planner-list-shell">
              <h3>En espera</h3>
              <div className="planner-list">
                {sprintPlan.deferred.slice(0, 4).map((mission) => (
                  <article key={mission.id} className="planner-item muted">
                    <div>
                      <h4>{mission.title}</h4>
                    </div>
                    <p>
                      {mission.kind === 'routine'
                        ? `Rutina ${mission.effortHours}h/sem · score ${mission.score}`
                        : `${mission.effortHours}h · score ${mission.score}`}
                    </p>
                  </article>
                ))}
                {!sprintPlan.deferred.length && (
                  <p className="empty-copy">No hay tareas diferidas.</p>
                )}
              </div>
            </div>
          </div>
        </article>}

        {showHome && <article className="panel insights-panel">
          <div className="panel-head">
            <div>
              <p className="panel-kicker">Insights</p>
              <h2>Ritmo de foco y entrega (7 días)</h2>
            </div>
            <p className="panel-caption">Barras = delivery score, línea = minutos de foco.</p>
          </div>

          <div className="insight-chart-shell">
            <svg
              viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height + 24}`}
              role="img"
              aria-label="Gráfica semanal de ejecución"
            >
              <defs>
                <linearGradient id="focusArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#00d1ff" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#00d1ff" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {chartGeometry.deliveryBars.map((bar, index) => (
                <rect
                  key={`${insightData[index].iso}-bar`}
                  x={bar.x}
                  y={bar.y}
                  width={bar.width}
                  height={bar.height}
                  rx={6}
                  fill="#ff8a2360"
                  stroke="#ff8a23"
                  strokeOpacity="0.55"
                />
              ))}

              <path d={chartGeometry.areaPath} fill="url(#focusArea)" />
              <path d={chartGeometry.linePath} fill="none" stroke="#00d1ff" strokeWidth="2.4" />

              {chartGeometry.focusPoints.map((point, index) => (
                <circle key={`${insightData[index].iso}-dot`} cx={point.x} cy={point.y} r={4} fill="#00d1ff" />
              ))}
            </svg>

            <div className="insight-labels">
              {insightData.map((point) => (
                <span key={point.iso}>{point.label}</span>
              ))}
            </div>
          </div>
        </article>}
      </section>}

      {composerOpen && (
        <div className="modal-backdrop" onClick={() => setComposerOpen(false)}>
          <article className="modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <h2>Nueva misión o rutina</h2>
              <button type="button" className="ghost-btn" onClick={() => setComposerOpen(false)}>
                Cerrar
              </button>
            </div>

            <form className="composer-form" onSubmit={submitMission}>
              <label className="field full-width">
                <span>Título</span>
                <input
                  type="text"
                  value={composer.title}
                  onChange={(event) =>
                    setComposer((previous) => ({ ...previous, title: event.target.value }))
                  }
                  placeholder="Ej: automatizar soporte con agentes IA"
                  required
                />
              </label>

              <label className="field">
                <span>Tipo</span>
                <select
                  value={composer.kind}
                  onChange={(event) => {
                    const nextKind = event.target.value as MissionKind
                    setComposer((previous) => {
                      const parsedRoutineHours = parseEditableNumber(previous.routineHoursPerSession)
                      const weeklyEffort =
                        parsedRoutineHours && parsedRoutineHours > 0
                          ? computeRoutineWeeklyEffort(previous.routineDaysPerWeek, parsedRoutineHours)
                          : null

                      return {
                        ...previous,
                        kind: nextKind,
                        effortHours:
                          nextKind === 'routine'
                            ? weeklyEffort === null
                              ? ''
                              : String(weeklyEffort)
                            : previous.effortHours,
                      }
                    })
                  }}
                >
                  <option value="single">Misión puntual</option>
                  <option value="routine">Rutina semanal</option>
                </select>
              </label>

              <label className="field">
                <span>Categoría</span>
                <select
                  value={composer.category}
                  onChange={(event) =>
                    setComposer((previous) => ({
                      ...previous,
                      category: event.target.value as MissionCategory,
                    }))
                  }
                >
                  {CATEGORY_LIST.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Fecha objetivo</span>
                <input
                  type="date"
                  value={composer.dueDate}
                  onChange={(event) =>
                    setComposer((previous) => ({ ...previous, dueDate: event.target.value }))
                  }
                />
              </label>

              <label className="field">
                <span>Impacto ({composer.impact})</span>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={composer.impact}
                  onChange={(event) =>
                    setComposer((previous) => ({ ...previous, impact: Number(event.target.value) }))
                  }
                />
                <small className="field-hint">{COMPOSER_HINTS.impact}</small>
              </label>

              <label className="field">
                <span>Urgencia ({composer.urgency})</span>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={composer.urgency}
                  onChange={(event) =>
                    setComposer((previous) => ({ ...previous, urgency: Number(event.target.value) }))
                  }
                />
                <small className="field-hint">{COMPOSER_HINTS.urgency}</small>
              </label>

              <label className="field">
                <span>Complejidad ({composer.complexity})</span>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={composer.complexity}
                  onChange={(event) =>
                    setComposer((previous) => ({ ...previous, complexity: Number(event.target.value) }))
                  }
                />
                <small className="field-hint">{COMPOSER_HINTS.complexity}</small>
              </label>

              <label className="field">
                <span>Confianza ({composer.confidence})</span>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={composer.confidence}
                  onChange={(event) =>
                    setComposer((previous) => ({ ...previous, confidence: Number(event.target.value) }))
                  }
                />
                <small className="field-hint">{COMPOSER_HINTS.confidence}</small>
              </label>

              <label className="field">
                <span>Energía requerida ({composer.energy})</span>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={composer.energy}
                  onChange={(event) =>
                    setComposer((previous) => ({ ...previous, energy: Number(event.target.value) }))
                  }
                />
                <small className="field-hint">{COMPOSER_HINTS.energy}</small>
              </label>

              {composer.kind === 'routine' && (
                <>
                  <label className="field">
                    <span>Días por semana ({composer.routineDaysPerWeek})</span>
                    <input
                      type="range"
                      min="1"
                      max="7"
                      step="1"
                      value={composer.routineDaysPerWeek}
                      onChange={(event) =>
                        setComposer((previous) => {
                          const routineDaysPerWeek = clamp(Number(event.target.value), 1, 7)
                          const parsedRoutineHours = parseEditableNumber(previous.routineHoursPerSession)
                          return {
                            ...previous,
                            routineDaysPerWeek,
                            effortHours:
                              parsedRoutineHours && parsedRoutineHours > 0
                                ? String(computeRoutineWeeklyEffort(routineDaysPerWeek, parsedRoutineHours))
                                : '',
                          }
                        })
                      }
                    />
                    <small className="field-hint">
                      Frecuencia semanal de la rutina (ej: inglés 6 días/semana).
                    </small>
                  </label>

                  <label className="field">
                    <span>Horas por sesión</span>
                    <input
                      type="number"
                      step="any"
                      value={composer.routineHoursPerSession}
                      onChange={(event) =>
                        setComposer((previous) => {
                          const routineHoursPerSession = event.target.value
                          const parsedRoutineHours = parseEditableNumber(routineHoursPerSession)
                          return {
                            ...previous,
                            routineHoursPerSession,
                            effortHours:
                              parsedRoutineHours && parsedRoutineHours > 0
                                ? String(
                                    computeRoutineWeeklyEffort(
                                      previous.routineDaysPerWeek,
                                      parsedRoutineHours,
                                    ),
                                  )
                                : '',
                          }
                        })
                      }
                    />
                    <small className="field-hint">
                      Duración promedio por sesión. El esfuerzo semanal se calcula automáticamente.
                    </small>
                  </label>
                </>
              )}

              <label className="field">
                <span>Esfuerzo estimado (horas)</span>
                <input
                  type="number"
                  step="any"
                  value={composer.effortHours}
                  disabled={composer.kind === 'routine'}
                  onChange={(event) =>
                    setComposer((previous) => ({
                      ...previous,
                      effortHours: event.target.value,
                    }))
                  }
                />
                <small className="field-hint">
                  {composer.kind === 'routine'
                    ? 'Horas semanales reservadas para la rutina (días por semana x horas por sesión).'
                    : 'Horas aproximadas de ejecución efectiva para completar la misión.'}
                </small>
              </label>

              <label className="field full-width">
                <span>Nota táctica</span>
                <textarea
                  rows={3}
                  value={composer.notes}
                  onChange={(event) =>
                    setComposer((previous) => ({ ...previous, notes: event.target.value }))
                  }
                  placeholder="Qué resultado concreto esperas lograr"
                />
              </label>

              <div className="modal-actions full-width">
                <button type="button" className="ghost-btn" onClick={() => setComposer(defaultComposerForm())}>
                  Limpiar
                </button>
                <button type="submit" className="accent-btn">
                  Guardar misión
                </button>
              </div>
            </form>
          </article>
        </div>
      )}

      {paletteOpen && (
        <div className="modal-backdrop" onClick={() => setPaletteOpen(false)}>
          <article className="command-card" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <h2>Command Deck</h2>
              <button type="button" className="ghost-btn" onClick={() => setPaletteOpen(false)}>
                Cerrar
              </button>
            </div>

            <div className="command-list">
              {commands.map((command) => (
                <button
                  key={command.id}
                  type="button"
                  className="command-item"
                  onClick={() => {
                    command.action()
                    setPaletteOpen(false)
                  }}
                >
                  <strong>{command.title}</strong>
                  <span>{command.subtitle}</span>
                </button>
              ))}
            </div>
          </article>
        </div>
      )}
    </div>
  )
}

export default App
