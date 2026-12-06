import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { ProgramExercise } from '../types'
import { describeTarget } from '../lib/format'

// В программе упражнение задаётся либо повторениями, либо длительностью
type Item = ProgramExercise & { duration_seconds?: number | null }

// Для выпадающего списка нужны только id и название
interface ExerciseOption {
  id: string
  name: string
}

export default function ProgramForm() {
  const { id } = useParams() // id программы, если редактируем существующую
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [programId, setProgramId] = useState<string | null>(id ?? null)
  const [nameError, setNameError] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [allExercises, setAllExercises] = useState<ExerciseOption[]>([])
  const [items, setItems] = useState<Item[]>([])

  // Поля формы добавления нового упражнения в программу
  const [selectedExerciseId, setSelectedExerciseId] = useState('')
  const [mode, setMode] = useState<'reps' | 'time'>('reps')
  const [sets, setSets] = useState(3)
  const [reps, setReps] = useState(12)
  const [minutes, setMinutes] = useState(1)
  const [seconds, setSeconds] = useState(0)
  const [weight, setWeight] = useState<string>('')
  const [restSeconds, setRestSeconds] = useState(60)

  const durationTotal = Math.max(0, minutes) * 60 + Math.max(0, seconds)
  const canAdd = !!selectedExerciseId && (mode === 'reps' || durationTotal > 0)

  useEffect(() => {
    supabase.from('exercises').select('id, name').order('name').then(({ data }) => {
      setAllExercises(data ?? [])
    })
  }, [])

  useEffect(() => {
    if (!programId) return
    supabase.from('programs').select('*').eq('id', programId).single().then(({ data }) => {
      if (data) {
        setName(data.name)
        setNotes(data.notes ?? '')
      }
    })
    loadItems(programId)
  }, [programId])

  async function loadItems(pid: string) {
    const { data } = await supabase
      .from('program_exercises')
      .select('*, exercise:exercises(*)')
      .eq('program_id', pid)
      .order('order_index')
    setItems((data as unknown as Item[]) ?? [])
  }

  // Создание новой программы — только по явному нажатию кнопки
  async function handleCreate() {
    if (!name.trim()) {
      setNameError(true)
      return
    }
    setNameError(false)
    const { data: userData } = await supabase.auth.getUser()
    const userId = userData.user?.id
    if (!userId) return

    const { data, error } = await supabase
      .from('programs')
      .insert({ user_id: userId, name, notes })
      .select()
      .single()
    if (error || !data) return
    setProgramId(data.id)
    navigate(`/programs/${data.id}/edit`, { replace: true })
  }

  // Сохранение изменений названия/заметок уже существующей программы
  async function handleSaveEdit() {
    if (!programId) return
    if (!name.trim()) {
      setNameError(true)
      return
    }
    setNameError(false)
    await supabase.from('programs').update({ name, notes }).eq('id', programId)
    setJustSaved(true)
    setTimeout(() => setJustSaved(false), 2000)
  }

  function handleCancel() {
    navigate('/programs')
  }

  async function addExercise() {
    if (!canAdd || !programId) return
    setError(null)

    // следующий порядковый номер = максимальный + 1 (после удалений в нумерации бывают пропуски)
    const nextIndex = items.length > 0 ? Math.max(...items.map((i) => i.order_index)) + 1 : 0

    const { data, error } = await supabase
      .from('program_exercises')
      .insert({
        program_id: programId,
        exercise_id: selectedExerciseId,
        sets,
        reps: mode === 'time' ? 0 : reps,
        // поле передаём только для упражнений «на время»
        ...(mode === 'time' ? { duration_seconds: durationTotal } : {}),
        weight: weight ? Number(weight) : null,
        rest_seconds: restSeconds,
        order_index: nextIndex,
      })
      .select('*, exercise:exercises(*)')
      .single()

    if (error || !data) {
      setError(`Не удалось добавить упражнение: ${error?.message ?? 'неизвестная ошибка'}`)
      return
    }
    setItems((prev) => [...prev, data as unknown as Item])
    setSelectedExerciseId('')
    setWeight('')
  }

  async function removeItem(itemId: string) {
    await supabase.from('program_exercises').delete().eq('id', itemId)
    setItems((prev) => prev.filter((i) => i.id !== itemId))
  }

  async function move(index: number, direction: -1 | 1) {
    const newItems = [...items]
    const target = index + direction
    if (target < 0 || target >= newItems.length) return
    ;[newItems[index], newItems[target]] = [newItems[target], newItems[index]]
    setItems(newItems)
    await Promise.all(
      newItems.map((item, idx) =>
        supabase.from('program_exercises').update({ order_index: idx }).eq('id', item.id)
      )
    )
  }

  const segmentClass = (active: boolean) =>
    `flex-1 text-sm px-3 py-2 rounded-sm border transition-colors ${
      active ? 'bg-ink border-ink text-white' : 'bg-surface border-line text-muted hover:text-ink'
    }`

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold mb-6">
        {programId ? 'Редактировать программу' : 'Новая программа'}
      </h1>

      <div className="grid gap-4 mb-8 bg-surface border border-line rounded-sm p-4">
        <div>
          <label className="block text-sm mb-1">Название программы</label>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              if (nameError) setNameError(false)
            }}
            placeholder="напр. Ноги и пресс"
            className={`w-full border rounded-sm px-3 py-2 bg-base ${nameError ? 'border-red-500' : 'border-line'}`}
          />
          {nameError && <p className="text-red-600 text-xs mt-1">Введите название программы</p>}
        </div>
        <div>
          <label className="block text-sm mb-1">Заметки (необязательно)</label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full border border-line rounded-sm px-3 py-2 bg-base"
          />
        </div>
        <div className="flex items-center gap-3">
          {programId ? (
            <button
              type="button"
              onClick={handleSaveEdit}
              className="bg-ink text-white px-4 py-2 rounded-sm text-sm hover:opacity-90"
            >
              Сохранить
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCreate}
              className="bg-ink text-white px-4 py-2 rounded-sm text-sm hover:opacity-90"
            >
              Создать программу
            </button>
          )}
          <button type="button" onClick={handleCancel} className="text-sm text-muted hover:text-ink px-2">
            Отмена
          </button>
          {justSaved && <span className="text-xs text-green-600">Сохранено</span>}
        </div>
      </div>

      {!programId && (
        <p className="text-muted text-sm">
          Сначала создайте программу — после этого появится возможность добавлять в неё упражнения.
        </p>
      )}

      {programId && (
        <>
          <h2 className="font-medium mb-3">Упражнения в программе</h2>

          {items.length > 0 && (
            <div className="grid gap-2 mb-5">
              {items.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 bg-surface border border-line rounded-sm p-3"
                >
                  <div className="min-w-0">
                    <span className="font-medium">{item.exercise?.name}</span>
                    <span className="text-xs text-muted ml-2">
                      {describeTarget(item)} · отдых {item.rest_seconds} сек
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-sm shrink-0">
                    <button onClick={() => move(idx, -1)} className="text-muted hover:text-ink" title="Выше">↑</button>
                    <button onClick={() => move(idx, 1)} className="text-muted hover:text-ink" title="Ниже">↓</button>
                    <button onClick={() => removeItem(item.id)} className="text-red-600 hover:underline">Убрать</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="bg-base border border-dashed border-line rounded-sm p-4">
            <h3 className="text-sm font-medium mb-3">Добавить упражнение</h3>
            <div className="grid sm:grid-cols-2 gap-3 mb-3">
              <select
                value={selectedExerciseId}
                onChange={(e) => setSelectedExerciseId(e.target.value)}
                className="border border-line rounded-sm px-3 py-2 bg-surface sm:col-span-2"
              >
                <option value="">— выбрать упражнение —</option>
                {allExercises.map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.name}</option>
                ))}
              </select>

              <div className="sm:col-span-2">
                <span className="block text-xs text-muted mb-1">Как выполняется</span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setMode('reps')} className={segmentClass(mode === 'reps')}>
                    На повторения
                  </button>
                  <button type="button" onClick={() => setMode('time')} className={segmentClass(mode === 'time')}>
                    На время
                  </button>
                </div>
              </div>

              <label className="text-xs text-muted">
                Подходы
                <input
                  type="number"
                  min={1}
                  value={sets}
                  onChange={(e) => setSets(Number(e.target.value))}
                  className="w-full border border-line rounded-sm px-3 py-2 bg-surface mt-1"
                />
              </label>

              {mode === 'reps' ? (
                <label className="text-xs text-muted">
                  Повторения
                  <input
                    type="number"
                    min={1}
                    value={reps}
                    onChange={(e) => setReps(Number(e.target.value))}
                    className="w-full border border-line rounded-sm px-3 py-2 bg-surface mt-1"
                  />
                </label>
              ) : (
                <div className="text-xs text-muted">
                  Время на один подход
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    <label className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        value={minutes}
                        onChange={(e) => setMinutes(Number(e.target.value))}
                        className="w-full border border-line rounded-sm px-3 py-2 bg-surface"
                      />
                      <span>мин</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        value={seconds}
                        onChange={(e) => setSeconds(Number(e.target.value))}
                        className="w-full border border-line rounded-sm px-3 py-2 bg-surface"
                      />
                      <span>сек</span>
                    </label>
                  </div>
                </div>
              )}

              <label className="text-xs text-muted">
                Вес, кг (необязательно)
                <input
                  type="number"
                  min={0}
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full border border-line rounded-sm px-3 py-2 bg-surface mt-1"
                />
              </label>
              <label className="text-xs text-muted">
                Отдых, сек
                <input
                  type="number"
                  min={0}
                  value={restSeconds}
                  onChange={(e) => setRestSeconds(Number(e.target.value))}
                  className="w-full border border-line rounded-sm px-3 py-2 bg-surface mt-1"
                />
              </label>
            </div>

            {mode === 'time' && durationTotal === 0 && (
              <p className="text-xs text-red-600 mb-3">Укажите время больше нуля.</p>
            )}
            {error && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-sm px-3 py-2 mb-3">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={addExercise}
              disabled={!canAdd}
              className="bg-ink text-white px-4 py-2 rounded-sm text-sm hover:opacity-90 disabled:opacity-50"
            >
              Добавить в программу
            </button>
          </div>

          <button onClick={() => navigate('/programs')} className="mt-6 text-sm text-muted hover:text-ink">
            ← Готово, вернуться к списку программ
          </button>
        </>
      )}
    </div>
  )
}
