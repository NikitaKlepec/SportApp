import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { fetchDayPlan, DayPlan, PlanItem } from '../lib/dayPlan'
import { localDateStr } from '../lib/dates'
import { describeTarget, formatClock } from '../lib/format'

type Phase = 'loading' | 'exercise' | 'resting' | 'empty' | 'done'
type TimerStatus = 'idle' | 'running' | 'paused' | 'finished'

export default function Workout() {
  const navigate = useNavigate()
  const [phase, setPhase] = useState<Phase>('loading')
  const [plan, setPlan] = useState<DayPlan | null>(null)
  const [index, setIndex] = useState(0)
  const [logId, setLogId] = useState<string | null>(null)
  const [saveWarning, setSaveWarning] = useState<string | null>(null)

  // Фактически введённые значения для текущего упражнения
  const [actualSets, setActualSets] = useState(0)
  const [actualReps, setActualReps] = useState(0)
  const [actualDuration, setActualDuration] = useState(0)
  const [actualWeight, setActualWeight] = useState<string>('')

  // Таймер отдыха между упражнениями
  const [secondsLeft, setSecondsLeft] = useState(0)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Таймер самого упражнения «на время» (считает по часам, поэтому не «отстаёт»,
  // если вкладка ненадолго ушла в фон)
  const [exStatus, setExStatus] = useState<TimerStatus>('idle')
  const [exLeft, setExLeft] = useState(0)
  const endAtRef = useRef(0)

  const items: PlanItem[] = plan?.items ?? []
  const current: PlanItem | undefined = items[index]
  const sectionCount = plan?.sections.length ?? 0
  const multi = sectionCount > 1
  const isTimed = !!current?.duration_seconds

  useEffect(() => {
    async function init() {
      const { data: userData } = await supabase.auth.getUser()
      const uid = userData.user?.id
      if (!uid) {
        setPhase('empty')
        return
      }

      const today = localDateStr()
      const p = await fetchDayPlan(today)
      if (!p || p.items.length === 0) {
        setPhase('empty')
        return
      }
      setPlan(p)

      // находим или создаём лог тренировки на сегодня
      const { data: existingLog } = await supabase
        .from('workout_logs')
        .select('*')
        .eq('date', today)
        .maybeSingle()

      let currentLogId = existingLog?.id
      if (!currentLogId) {
        const { data: newLog } = await supabase
          .from('workout_logs')
          .insert({ user_id: uid, calendar_entry_id: p.entryId, date: today, status: 'in_progress' })
          .select()
          .single()
        currentLogId = newLog?.id
      }
      setLogId(currentLogId ?? null)

      prefillFor(p.items[0])
      setPhase('exercise')
    }
    init()
  }, [])

  function prefillFor(item: PlanItem) {
    setActualSets(item.sets)
    setActualReps(item.reps)
    setActualDuration(item.duration_seconds ?? 0)
    setActualWeight(item.weight ? String(item.weight) : '')
    setExLeft(item.duration_seconds ?? 0)
    setExStatus('idle')
  }

  // Таймер отдыха
  useEffect(() => {
    if (phase !== 'resting') return
    if (secondsLeft <= 0) {
      goToNext()
      return
    }
    timerRef.current = setInterval(() => setSecondsLeft((s) => s - 1), 1000)
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [phase, secondsLeft])

  // Таймер упражнения «на время»
  useEffect(() => {
    if (exStatus !== 'running') return
    const id = setInterval(() => {
      const left = Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000))
      setExLeft(left)
      if (left <= 0) {
        setExStatus('finished')
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([300, 150, 300])
        }
      }
    }, 250)
    return () => clearInterval(id)
  }, [exStatus])

  function startExTimer() {
    endAtRef.current = Date.now() + exLeft * 1000
    setExStatus('running')
  }

  function pauseExTimer() {
    setExLeft(Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000)))
    setExStatus('paused')
  }

  function resetExTimer() {
    setExLeft(current?.duration_seconds ?? 0)
    setExStatus('idle')
  }

  async function saveCurrentEntry() {
    if (!logId || !current) return
    const { error } = await supabase.from('workout_log_entries').insert({
      log_id: logId,
      exercise_id: current.exercise_id,
      actual_sets: actualSets,
      actual_reps: isTimed ? null : actualReps,
      // поле передаём только для упражнений «на время»
      ...(isTimed ? { actual_duration_seconds: actualDuration } : {}),
      actual_weight: actualWeight ? Number(actualWeight) : null,
      order_index: index,
    })
    setSaveWarning(error ? `Не удалось сохранить результат упражнения «${current.exercise?.name}»: ${error.message}` : null)
  }

  async function handleDoneExercise() {
    if (!current) return
    setExStatus('idle') // чтобы таймер упражнения не «сработал» на экране отдыха
    await saveCurrentEntry()
    const isLast = index >= items.length - 1
    if (isLast) {
      await finishWorkout()
      return
    }
    if (current.rest_seconds > 0) {
      setSecondsLeft(current.rest_seconds)
      setPhase('resting')
    } else {
      goToNext()
    }
  }

  function goToNext() {
    const nextIndex = index + 1
    if (nextIndex >= items.length) {
      finishWorkout()
      return
    }
    setIndex(nextIndex)
    prefillFor(items[nextIndex])
    setPhase('exercise')
  }

  async function finishWorkout() {
    if (logId) {
      await supabase
        .from('workout_logs')
        .update({ status: 'done', completed_at: new Date().toISOString() })
        .eq('id', logId)
    }
    setPhase('done')
  }

  async function handleSkip() {
    if (!confirm('Прервать тренировку? Прогресс по уже выполненным упражнениям сохранится.')) return
    if (logId) {
      await supabase.from('workout_logs').update({ status: 'skipped' }).eq('id', logId)
    }
    navigate('/')
  }

  if (phase === 'loading') return <p className="text-muted">Загрузка…</p>

  if (phase === 'done') {
    return (
      <div className="max-w-md text-center py-12">
        <div className="text-4xl mb-4">✓</div>
        <h1 className="text-2xl font-semibold mb-2">Тренировка завершена</h1>
        <p className="text-muted mb-6">Отличная работа. Данные сохранены в истории.</p>
        {saveWarning && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-sm px-3 py-2 mb-6">
            {saveWarning}
          </p>
        )}
        <button onClick={() => navigate('/')} className="bg-accent text-ink px-5 py-2 rounded-sm font-medium">
          На главную
        </button>
      </div>
    )
  }

  if (phase === 'empty' || !current) {
    return (
      <div className="max-w-md">
        <p className="text-muted mb-4">На сегодня не назначена тренировка с упражнениями.</p>
        <button onClick={() => navigate('/calendar')} className="bg-ink text-white px-4 py-2 rounded-sm text-sm">
          Перейти в календарь
        </button>
      </div>
    )
  }

  if (phase === 'resting') {
    const next = items[index + 1]
    const partChanges = !!next && multi && next.sectionIndex !== current.sectionIndex
    return (
      <div className="max-w-md text-center py-12">
        <p className="text-muted mb-2">Отдых</p>
        <div className="text-6xl font-display font-semibold mb-6">{secondsLeft}</div>
        {next && <p className="text-sm text-muted mb-2">Дальше: {next.exercise?.name}</p>}
        {partChanges && next && (
          <p className="text-xs font-medium inline-block bg-accent px-2 py-0.5 rounded-full mb-6">
            Следующая часть: {next.sectionName}
          </p>
        )}
        {!partChanges && <div className="mb-4" />}
        {saveWarning && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-sm px-3 py-2 mb-4">
            {saveWarning}
          </p>
        )}
        <div>
          <button
            onClick={() => {
              if (timerRef.current) clearInterval(timerRef.current)
              goToNext()
            }}
            className="text-sm border border-line px-4 py-2 rounded-sm hover:bg-surface"
          >
            Пропустить отдых
          </button>
        </div>
      </div>
    )
  }

  // phase === 'exercise'
  return (
    <div className="max-w-md">
      {multi && (
        <p className="text-xs font-medium inline-block bg-accent px-2 py-0.5 rounded-full mb-2">
          Часть {current.sectionIndex + 1} из {sectionCount} · {current.sectionName}
        </p>
      )}
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-muted">
          Упражнение {index + 1} из {items.length}
        </span>
        <button onClick={handleSkip} className="text-xs text-muted hover:text-red-600">
          Прервать тренировку
        </button>
      </div>
      <h1 className="text-2xl font-semibold mb-4">{current.exercise?.name}</h1>

      {current.exercise?.image_url && (
        <img
          src={current.exercise.image_url}
          alt={current.exercise.name}
          className="w-full rounded-sm border border-line mb-4"
        />
      )}

      <p className="text-sm text-muted mb-4">План: {describeTarget(current)}</p>

      {saveWarning && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-sm px-3 py-2 mb-4">
          {saveWarning}
        </p>
      )}

      {isTimed && (
        <div className="mb-4 bg-surface border border-line rounded-sm p-4 text-center">
          <div
            className={`text-5xl font-display font-semibold mb-3 ${
              exStatus === 'finished' ? 'text-green-600' : ''
            }`}
          >
            {formatClock(exLeft)}
          </div>
          {exStatus === 'finished' && <p className="text-sm text-muted mb-3">Время вышло</p>}
          <div className="flex justify-center gap-2">
            {exStatus === 'idle' && (
              <button onClick={startExTimer} className="bg-ink text-white text-sm px-5 py-2 rounded-sm hover:opacity-90">
                Старт
              </button>
            )}
            {exStatus === 'running' && (
              <>
                <button onClick={pauseExTimer} className="bg-ink text-white text-sm px-5 py-2 rounded-sm hover:opacity-90">
                  Пауза
                </button>
                <button onClick={resetExTimer} className="text-sm border border-line px-4 py-2 rounded-sm hover:bg-base">
                  Сначала
                </button>
              </>
            )}
            {exStatus === 'paused' && (
              <>
                <button onClick={startExTimer} className="bg-ink text-white text-sm px-5 py-2 rounded-sm hover:opacity-90">
                  Продолжить
                </button>
                <button onClick={resetExTimer} className="text-sm border border-line px-4 py-2 rounded-sm hover:bg-base">
                  Сначала
                </button>
              </>
            )}
            {exStatus === 'finished' && (
              <button onClick={resetExTimer} className="text-sm border border-line px-4 py-2 rounded-sm hover:bg-base">
                Заново
              </button>
            )}
          </div>
          {current.sets > 1 && (
            <p className="text-xs text-muted mt-3">
              Подходов по плану: {current.sets}. Запускайте таймер на каждый подход.
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-3 gap-3 mb-6">
        <label className="text-xs text-muted">
          Подходы
          <input
            type="number"
            min={0}
            value={actualSets}
            onChange={(e) => setActualSets(Number(e.target.value))}
            className="w-full border border-line rounded-sm px-3 py-2 bg-surface mt-1"
          />
        </label>
        {isTimed ? (
          <label className="text-xs text-muted">
            Секунд на подход
            <input
              type="number"
              min={0}
              value={actualDuration}
              onChange={(e) => setActualDuration(Number(e.target.value))}
              className="w-full border border-line rounded-sm px-3 py-2 bg-surface mt-1"
            />
          </label>
        ) : (
          <label className="text-xs text-muted">
            Повторения
            <input
              type="number"
              min={0}
              value={actualReps}
              onChange={(e) => setActualReps(Number(e.target.value))}
              className="w-full border border-line rounded-sm px-3 py-2 bg-surface mt-1"
            />
          </label>
        )}
        <label className="text-xs text-muted">
          Вес, кг
          <input
            type="number"
            min={0}
            value={actualWeight}
            onChange={(e) => setActualWeight(e.target.value)}
            className="w-full border border-line rounded-sm px-3 py-2 bg-surface mt-1"
          />
        </label>
      </div>

      <button
        onClick={handleDoneExercise}
        className="w-full bg-accent text-ink py-3 rounded-sm font-medium hover:opacity-90"
      >
        {index >= items.length - 1 ? 'Завершить тренировку' : 'Готово, дальше отдых'}
      </button>
    </div>
  )
}
