<script setup lang="ts">
// SQL editor with an optional "run" button. Students see what their query returns, never whether it is correct.
const sql = defineModel<string>({ required: true })
const props = defineProps<{ tables: SqlTable[], allowRun?: boolean, disabled?: boolean, lang?: UiLang, ariaLabel?: string }>()
const tx = computed(() => UI_TEXT[props.lang ?? 'de'])

const run = shallowRef<SqlRun | null>(null)
const failure = ref<string | null>(null)
const running = ref(false)
// The result belongs to the text that was run; it's marked once the text changes
const ranSql = ref('')
const canRun = computed(() => !!props.allowRun && props.tables.length > 0)

onMounted(() => {
  if (canRun.value) preloadSql()
})

async function execute() {
  if (!canRun.value || running.value || !sql.value.trim()) return
  running.value = true
  failure.value = null
  ranSql.value = sql.value
  try {
    run.value = await runSqlInWorker(props.tables, sql.value)
  }
  catch (err) {
    run.value = null
    failure.value = (err as Error).message === 'timeout' ? tx.value.sqlTimeout : tx.value.sqlUnavailable
  }
  finally {
    running.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <UTextarea
      v-model="sql"
      :rows="4"
      autoresize
      :maxlength="LIMITS.sql"
      :disabled="disabled"
      :aria-label="ariaLabel"
      placeholder="SELECT …"
      spellcheck="false"
      autocapitalize="off"
      autocomplete="off"
      autocorrect="off"
      class="w-full"
      :ui="{ base: 'font-mono' }"
      @keydown.ctrl.enter.prevent="execute()"
      @keydown.meta.enter.prevent="execute()"
    />
    <div
      v-if="canRun"
      class="flex flex-wrap items-center gap-x-3 gap-y-2"
    >
      <UButton
        icon="i-lucide-play"
        size="sm"
        variant="soft"
        :loading="running"
        :disabled="!sql.trim()"
        @click="execute()"
      >
        {{ tx.sqlRun }}
      </UButton>
      <span class="text-xs text-muted">{{ tx.sqlRunHelp }}</span>
    </div>
    <div
      v-if="canRun && (run || failure)"
      aria-live="polite"
      class="flex flex-col gap-2"
    >
      <p
        v-if="ranSql !== sql"
        class="text-xs text-warning"
      >
        {{ tx.sqlOutdated }}
      </p>
      <UAlert
        v-if="failure"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :title="failure"
      />
      <BlocksSqlRunView
        v-if="run"
        :run="run"
        :lang="lang"
      />
    </div>
  </div>
</template>
