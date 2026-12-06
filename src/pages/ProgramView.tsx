import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { Program, ProgramExercise } from '../types'
import { describeTarget } from '../lib/format'

type Item = ProgramExercise & { duration_seconds?: number | null }

/** Страница программы: упражнения по порядку, с картинками */
export default function ProgramView() {
  const { id } = useParams()
  const [program, setProgram] = useState<Program | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!id) return
    async function load(programId: string) {
      const [{ data: prog }, { data: rows }] = await Promise.all([
        supabase.from('programs').select('*').eq('id', programId).maybeSingle(),
        supabase
          .from('program_exercises')
          .select('*, exercise:exercises(*)')
          .eq('program_id', programId)
          .order('order_index'),
      ])
      setProgram((prog as Program | null) ?? null)
      setItems((rows as unknown as Item[]) ?? [])
      setLoading(false)
    }
    load(id)
  }, [id])

  if (loading) return <p className="text-muted">Загрузка…</p>

  if (!program) {
    return (
      <div>
        <p className="text-muted mb-4">Программа не найдена.</p>
        <Link to="/programs" className="text-sm text-muted hover:text-ink">
          ← К списку программ
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-2xl">
      <Link to="/programs" className="text-sm text-muted hover:text-ink">
        ← К списку программ
      </Link>

      <div className="flex items-start justify-between gap-3 mt-3 mb-1">
        <h1 className="text-2xl font-semibold break-words">{program.name}</h1>
        <Link
          to={`/programs/${program.id}/edit`}
          className="text-sm border border-line px-3 py-1.5 rounded-sm hover:bg-surface shrink-0"
        >
          Изменить
        </Link>
      </div>
      {program.notes && <p className="text-sm text-muted mb-1 break-words">{program.notes}</p>}
      <p className="text-xs text-muted mb-5">Упражнений: {items.length}</p>

      {items.length === 0 ? (
        <p className="text-sm text-muted">
          В программе пока нет упражнений.{' '}
          <Link to={`/programs/${program.id}/edit`} className="text-ink underline">
            Добавить
          </Link>
        </p>
      ) : (
        <ol className="grid gap-2">
          {items.map((item, idx) => (
            <li key={item.id}>
              <Link
                to={`/exercises/${item.exercise_id}`}
                className="flex items-center gap-3 bg-surface border border-line rounded-sm p-2 hover:shadow-sm transition-shadow"
              >
                {/* пропорции 16:9 — как у фото, подготовленного в редакторе, чтобы ничего не обрезалось */}
                <div
                  className="w-[168px] shrink-0 bg-base rounded-sm overflow-hidden"
                  style={{ aspectRatio: '16 / 9' }}
                >
                  {item.exercise?.image_url ? (
                    <img
                      src={item.exercise.image_url}
                      alt={item.exercise.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-muted text-[10px] text-center px-1">
                      нет фото
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-medium text-sm break-words">
                    <span className="text-xs text-muted mr-1.5">{idx + 1}.</span>
                    {item.exercise?.name}
                  </p>
                  <p className="text-xs text-muted mt-0.5">
                    {describeTarget(item)} · отдых {item.rest_seconds} сек
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}