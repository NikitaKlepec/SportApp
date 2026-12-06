import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { Program } from '../types'

// 1 упражнение, 2–4 упражнения, 5+ упражнений
function exercisesWord(n: number) {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return 'упражнение'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'упражнения'
  return 'упражнений'
}

export default function Programs() {
  const [programs, setPrograms] = useState<Program[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const { data: progData } = await supabase.from('programs').select('*').order('name')
      setPrograms(progData ?? [])

      if (progData && progData.length > 0) {
        const { data: peData } = await supabase
          .from('program_exercises')
          .select('program_id')
          .in('program_id', progData.map((p) => p.id))
        const map: Record<string, number> = {}
        ;(peData ?? []).forEach((row: { program_id: string }) => {
          map[row.program_id] = (map[row.program_id] ?? 0) + 1
        })
        setCounts(map)
      }
      setLoading(false)
    }
    load()
  }, [])

  async function deleteProgram(id: string) {
    if (!confirm('Удалить программу? Она также пропадёт из календаря и из тех тренировок, куда была добавлена.')) return
    await supabase.from('programs').delete().eq('id', id)
    setPrograms((prev) => prev.filter((p) => p.id !== id))
  }

  if (loading) return <p className="text-muted">Загрузка…</p>

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold">Программы</h1>
        <Link to="/programs/new" className="bg-ink text-white text-sm px-4 py-2 rounded-sm hover:opacity-90">
          + Новая программа
        </Link>
      </div>

      {programs.length === 0 ? (
        <p className="text-muted">
          Пока нет ни одной программы. Программа — это набор упражнений с подходами и
          повторениями. Её можно назначить на день в календаре или включить в тренировку,
          собранную из нескольких программ.
        </p>
      ) : (
        <div className="grid gap-3">
          {programs.map((p) => {
            const n = counts[p.id] ?? 0
            return (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 bg-surface border border-line rounded-sm hover:shadow-sm transition-shadow"
              >
                <Link to={`/programs/${p.id}`} className="flex-1 min-w-0 p-4">
                  <h3 className="font-medium break-words">{p.name}</h3>
                  <span className="text-xs text-muted">
                    {n} {exercisesWord(n)}
                  </span>
                  {p.notes && <p className="text-xs text-muted mt-1 break-words">{p.notes}</p>}
                </Link>
                <div className="flex gap-3 text-sm pr-4 shrink-0">
                  <Link to={`/programs/${p.id}/edit`} className="text-ink hover:underline">
                    Изменить
                  </Link>
                  <button onClick={() => deleteProgram(p.id)} className="text-red-600 hover:underline">
                    Удалить
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
