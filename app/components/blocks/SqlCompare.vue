<script setup lang="ts">
// Teacher (verification page): runs answer and model solution on the given tables and compares the results.
const props = defineProps<{ tables: SqlTable[], answer: string, solution: string }>()

const verdict = ref<SqlComparison | null>(null)
const run = shallowRef<SqlRun | null>(null)

const VERDICTS: Record<Exclude<SqlComparison, 'unknown' | 'empty'>, { icon: string, color: string, text: string }> = {
  same: { icon: 'i-lucide-check', color: 'text-success', text: 'Gleiches Ergebnis wie die Musterlösung' },
  order: { icon: 'i-lucide-info', color: 'text-warning', text: 'Gleiche Zeilen, aber andere Reihenfolge als die Musterlösung' },
  different: { icon: 'i-lucide-x', color: 'text-error', text: 'Anderes Ergebnis als die Musterlösung' },
  error: { icon: 'i-lucide-x', color: 'text-error', text: 'Lässt sich nicht ausführen' },
}
const shown = computed(() => (verdict.value && verdict.value !== 'unknown' && verdict.value !== 'empty' ? VERDICTS[verdict.value] : null))

watch(() => [props.tables, props.answer, props.solution] as const, async ([tables, answer, solution], _, onCleanup) => {
  let stale = false
  onCleanup(() => (stale = true))
  verdict.value = null
  run.value = null
  if (!tables.length || !answer.trim() || !solution.trim()) return
  try {
    const expected = await runSqlInWorker(tables, solution)
    const actual = await runSqlInWorker(tables, answer)
    if (stale) return
    run.value = actual
    verdict.value = compareSqlRuns(actual, expected, solution)
  }
  catch {
    // Timeout or engine not available: no comparison, the teacher grades by reading
  }
}, { immediate: true })
</script>

<template>
  <div
    v-if="shown && run"
    class="rounded-lg border border-default p-3 text-sm flex flex-col gap-2"
  >
    <p class="flex gap-2 font-medium">
      <UIcon
        :name="shown.icon"
        class="size-4 shrink-0 mt-0.5"
        :class="shown.color"
      />
      {{ shown.text }}
    </p>
    <p class="text-xs text-muted">
      Beides wurde mit den Tabellen der Prüfung ausgeführt (SQLite). Nur ein Hinweis, die Bewertung liegt bei dir.
    </p>
    <details>
      <summary class="cursor-pointer text-muted">
        Ergebnis der Antwort anzeigen
      </summary>
      <BlocksSqlRunView
        :run="run"
        class="mt-2"
      />
    </details>
  </div>
</template>
