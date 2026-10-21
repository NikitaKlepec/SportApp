/** 45 -> "45 сек", 60 -> "1 мин", 90 -> "1 мин 30 сек" */
export function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  if (m === 0) return `${s} сек`
  if (s === 0) return `${m} мин`
  return `${m} мин ${s} сек`
}

/** 75 -> "1:15" (для крупного таймера) */
export function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

interface TargetLike {
  sets: number
  reps: number
  weight: number | null
  duration_seconds?: number | null
}

/** "3×12", "2×1 мин"; с весом: "3×12 · 20 кг" */
export function describeTarget(item: TargetLike): string {
  const core = item.duration_seconds
    ? `${item.sets}×${formatDuration(item.duration_seconds)}`
    : `${item.sets}×${item.reps}`
  return item.weight ? `${core} · ${item.weight} кг` : core
}
