<script setup lang="ts">
// Output of an SQL run: result tables, affected rows, the changed tables, or the database's error message.
const props = defineProps<{ run: SqlRun, lang?: UiLang }>()
const tx = computed(() => UI_TEXT[props.lang ?? 'de'])

type View = { title: string, columns: string[], rows: (string | null)[][] }
const text = (v: unknown) => (v === null ? null : String(v))

const outputs = computed(() => props.run.results.map((r): string | View => {
  if (r.type === 'changed') return tx.value.sqlChanged(r.count)
  if (r.type === 'done') return tx.value.sqlDone
  return { title: tx.value.sqlRows(r.total, r.rows.length), columns: r.columns, rows: r.rows.map(row => row.map(text)) }
}))

const changedTables = computed(() => props.run.changed.map((name): string | View => {
  const t = props.run.state[name.toLowerCase()]
  return t ? { title: tx.value.sqlTableAfter(name), columns: t.columns, rows: t.rows.map(row => row.map(text)) } : tx.value.sqlDropped(name)
}))

const views = computed(() => [...outputs.value, ...changedTables.value])
</script>

<template>
  <div class="flex flex-col gap-3 text-sm">
    <template
      v-for="(v, i) in views"
      :key="i"
    >
      <p v-if="typeof v === 'string'">
        {{ v }}
      </p>
      <figure
        v-else
        class="flex flex-col gap-1"
      >
        <figcaption class="text-muted">
          {{ v.title }}
        </figcaption>
        <div class="overflow-auto max-h-80 rounded-lg border border-default">
          <table class="border-collapse">
            <thead class="bg-elevated sticky top-0">
              <tr>
                <th
                  v-for="(c, ci) in v.columns"
                  :key="ci"
                  class="px-3 py-1.5 text-left font-semibold border-b border-default whitespace-nowrap"
                >
                  {{ c }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(row, ri) in v.rows"
                :key="ri"
              >
                <td
                  v-for="(cell, ci) in row"
                  :key="ci"
                  class="px-3 py-1.5 align-top border-b border-default max-w-md"
                  :class="{ 'text-muted italic': cell === null }"
                >
                  {{ cell ?? 'NULL' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </figure>
    </template>
    <div
      v-if="run.error !== null"
      class="rounded-lg bg-error/10 p-3"
    >
      <p class="font-medium text-error">
        {{ tx.sqlError }}
      </p>
      <p class="font-mono break-words">
        {{ run.error }}
      </p>
    </div>
  </div>
</template>
