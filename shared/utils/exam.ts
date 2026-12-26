import { z } from 'zod'
import { fkMessage } from './hints'

// Exam content model: an exam is a list of blocks. Used by the editor, the API, the MCP server,
// the student view (via toStudentContent) and the PDF.

export const BLOCK_TYPES = ['text', 'table', 'schema-answer', 'sql-answer', 'freetext'] as const

export const EXAM_TEMPLATES = ['blank', 'normalization'] as const

export const LIMITS = {
  title: 200,
  markdown: 20_000,
  label: 200,
  cell: 500,
  columns: 30,
  rows: 50,
  tables: 20,
  blocks: 100,
  freetext: 20_000,
  sql: 10_000,
}

const blockId = z.string().trim().min(1).max(40)
const cell = z.string().max(LIMITS.cell, `Maximal ${LIMITS.cell} Zeichen pro Zelle`)
const label = z.string().trim().max(LIMITS.label)

const rowsMatchColumns = (t: { columns: unknown[], rows: unknown[][] }) => t.rows.every(r => r.length === t.columns.length)
const rowsMatchColumnsError = { message: 'Jede Zeile braucht genau eine Zelle pro Spalte' }

/** A table given in the task (e.g. the unnormalized table). Columns are plain names. */
export const givenTableSchema = z.object({
  columns: z.array(cell).min(1, 'Mindestens eine Spalte').max(LIMITS.columns),
  rows: z.array(z.array(cell)).max(LIMITS.rows),
}).refine(rowsMatchColumns, rowsMatchColumnsError)

/** Cardinality of the relationship a foreign key creates, seen from the referenced table ("Abteilung 1:n Bestellung"). */
export const CARDINALITIES = ['1:1', '1:n'] as const

export type Cardinality = (typeof CARDINALITIES)[number]

export const schemaColumnSchema = z.object({
  name: z.string().max(100),
  pk: z.boolean().default(false),
  fk: z.object({
    table: z.string().max(100),
    column: z.string().max(100),
    // Optional without default: parsing old answers must not add keys (submission hashes, released snapshots)
    cardinality: z.enum(CARDINALITIES).optional(),
  }).nullable().default(null),
})

/** A relational table as built by students (and in solutions): name, keys, data. */
export const schemaTableSchema = z.object({
  name: z.string().max(100),
  columns: z.array(schemaColumnSchema).max(LIMITS.columns),
  rows: z.array(z.array(cell)).max(LIMITS.rows),
}).refine(rowsMatchColumns, rowsMatchColumnsError)

export const schemaTablesSchema = z.array(schemaTableSchema).max(LIMITS.tables)

/** "4 Punkte", "1 Punkt", "2,5 Punkte" (English: "4 points") */
export function pointsLabel(points: number, lang: 'de' | 'en' = 'de'): string {
  const n = points.toLocaleString(lang === 'en' ? 'en-GB' : 'de-DE', { maximumFractionDigits: 1 })
  if (lang === 'en') return `${n} ${points === 1 ? 'point' : 'points'}`
  return `${n} ${points === 1 ? 'Punkt' : 'Punkte'}`
}

/** The one translatable text of a block: Markdown, table caption or answer label. */
export function translatableText(b: Block | StudentBlockLike): string {
  if (b.type === 'text') return b.markdown
  if (b.type === 'table') return b.caption
  return b.label
}
type StudentBlockLike = { type: 'text', markdown: string } | { type: 'table', caption: string } | { type: AnswerBlockType, label: string }

const RTL_LANGUAGES = new Set(['ar', 'fa', 'he', 'ur', 'ps', 'ckb', 'dv', 'yi', 'ug', 'sd', 'prs', 'ks'])
export const isRtl = (code: string) => RTL_LANGUAGES.has(code.split('-')[0]!)

/** Name of a language, by default in German ("Ukrainisch"); `inLocale = code` gives the native name ("українська"). */
export function languageName(code: string, inLocale = 'de'): string {
  try {
    return new Intl.DisplayNames([inLocale], { type: 'language' }).of(code) ?? code
  }
  catch {
    return code
  }
}

// ISO 639-1 plus a few languages common among refugees in Germany (Sorani, Kurmanji, Dari). Any other BCP 47 code
// is valid in the data model too (e.g. via MCP); this list only feeds the editor's picker.
export const LANGUAGE_CODES = ('aa ab af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cv cy da '
  + 'dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ig ii ik io is '
  + 'it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my '
  + 'na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq '
  + 'sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi wa wo xh yi yo za zh zu ckb kmr prs').split(' ')

// Maximum points of an answer block (half points allowed). Shown to students next to the task.
const pointsValueSchema = z.number().min(0.5, 'Mindestens 0,5 Punkte').max(100, 'Höchstens 100 Punkte').multipleOf(0.5, 'Nur ganze oder halbe Punkte')
const pointsSchema = pointsValueSchema.optional()

export const textBlockSchema = z.object({
  id: blockId,
  type: z.literal('text'),
  markdown: z.string().max(LIMITS.markdown),
})

export const tableBlockSchema = z.object({
  id: blockId,
  type: z.literal('table'),
  caption: label.default(''),
  // Name of the table for `sql-answer` blocks; without it the table is only shown. Optional without default (see above).
  sqlName: z.string().max(64).regex(/^[\p{L}_][\p{L}\p{N}_]*$/u, 'SQL-Tabellenname: nur Buchstaben, Ziffern und _, nicht mit einer Ziffer am Anfang').optional(),
  table: givenTableSchema,
})

export const schemaAnswerBlockSchema = z.object({
  id: blockId,
  type: z.literal('schema-answer'),
  label: label.default(''),
  // Offers "Tabellen aus vorherigem Schritt übernehmen" from this earlier schema-answer block
  copyFrom: blockId.nullable().default(null),
  // Students must give a cardinality for every FK; shows the relational diagram. Optional for the same reason as above.
  askCardinality: z.boolean().optional(),
  points: pointsSchema,
  solution: schemaTablesSchema.nullable().default(null),
})

/** Students write SQL. It runs in the browser against all given tables that have an `sqlName`. */
export const sqlAnswerBlockSchema = z.object({
  id: blockId,
  type: z.literal('sql-answer'),
  label: label.default(''),
  // Students can run their SQL and see its result (not whether it is correct)
  allowRun: z.boolean().optional(),
  points: pointsSchema,
  solution: z.string().max(LIMITS.sql).nullable().default(null),
})

export const freetextBlockSchema = z.object({
  id: blockId,
  type: z.literal('freetext'),
  label: label.default(''),
  maxLength: z.number().int().min(10).max(LIMITS.freetext).nullable().default(null),
  points: pointsSchema,
  solution: z.string().max(LIMITS.freetext).nullable().default(null),
})

export const blockSchema = z.discriminatedUnion('type', [
  textBlockSchema,
  tableBlockSchema,
  schemaAnswerBlockSchema,
  sqlAnswerBlockSchema,
  freetextBlockSchema,
])

// ---------- Translations of the task texts (optional, shown below the German original) ----------

/** BCP 47 language code ("uk", "ar", "pt-BR"). German is the original and can't be a translation. */
export const languageCodeSchema = z.string()
  .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, 'Ungültiger Sprachcode')
  .refine(c => c !== 'de' && !c.startsWith('de-'), 'Deutsch ist die Originalsprache')

/** Per language: the translated title and one text per block (text: Markdown, table: caption, answer: label). */
export const translationSchema = z.object({
  title: z.string().max(LIMITS.title).default(''),
  blocks: z.record(blockId, z.string().max(LIMITS.markdown)).default({}),
})

export const MAX_TRANSLATIONS = 10

const translationsSchema = z.record(languageCodeSchema, translationSchema)
  .refine(t => Object.keys(t).length <= MAX_TRANSLATIONS, `Höchstens ${MAX_TRANSLATIONS} Sprachen`)

export type Translation = z.output<typeof translationSchema>

export const examContentSchema = z.object({
  title: z.string().trim().min(1, 'Titel fehlt').max(LIMITS.title),
  template: z.enum(EXAM_TEMPLATES).default('blank'),
  blocks: z.array(blockSchema).max(LIMITS.blocks),
  // Optional without default (see the notes on schemaColumnSchema)
  translations: translationsSchema.optional(),
}).superRefine((content, ctx) => {
  const seen = new Map<string, number>()
  const sqlNames = new Set<string>()
  content.blocks.forEach((b, i) => {
    if (seen.has(b.id)) ctx.addIssue({ code: 'custom', path: ['blocks', i, 'id'], message: `Block-ID "${b.id}" ist doppelt` })
    if (b.type === 'schema-answer' && b.copyFrom !== null) {
      const source = seen.get(b.copyFrom)
      if (source === undefined || content.blocks[source]?.type !== 'schema-answer') {
        ctx.addIssue({ code: 'custom', path: ['blocks', i, 'copyFrom'], message: 'Kann nur von einem früheren Tabellen-Antwortblock übernehmen' })
      }
    }
    if (b.type === 'table' && b.sqlName) {
      const name = b.sqlName.toLowerCase()
      if (sqlNames.has(name)) ctx.addIssue({ code: 'custom', path: ['blocks', i, 'sqlName'], message: `SQL-Tabellenname "${b.sqlName}" ist doppelt` })
      sqlNames.add(name)
      const columns = b.table.columns.map(c => c.trim().toLowerCase())
      if (columns.some(c => !c) || new Set(columns).size !== columns.length) {
        ctx.addIssue({ code: 'custom', path: ['blocks', i, 'table'], message: `Tabelle "${b.sqlName}" ist für SQL freigegeben: Jede Spalte braucht einen eigenen Namen` })
      }
    }
    seen.set(b.id, i)
  })
})

export type Block = z.output<typeof blockSchema>
export type BlockType = Block['type']
export type ExamContent = z.output<typeof examContentSchema>
export type ExamContentInput = z.input<typeof examContentSchema>
export type GivenTable = z.output<typeof givenTableSchema>
export type SchemaColumn = z.output<typeof schemaColumnSchema>
export type SchemaTable = z.output<typeof schemaTableSchema>

// ---------- Student view: content without solutions ----------

// Explicit allow-lists: a new solution field never leaks by accident.
const studentBlockSchema = z.discriminatedUnion('type', [
  textBlockSchema,
  tableBlockSchema,
  schemaAnswerBlockSchema.pick({ id: true, type: true, label: true, copyFrom: true, askCardinality: true, points: true }),
  sqlAnswerBlockSchema.pick({ id: true, type: true, label: true, allowRun: true, points: true }),
  freetextBlockSchema.pick({ id: true, type: true, label: true, maxLength: true, points: true }),
])

export const studentContentSchema = z.object({
  title: z.string(),
  blocks: z.array(studentBlockSchema),
  // Only task texts (title, Markdown, captions, labels), never solutions
  translations: translationsSchema.optional(),
})

export type StudentBlock = z.output<typeof studentBlockSchema>
export type StudentContent = z.output<typeof studentContentSchema>

/** Strips solutions (and anything else not explicitly allowed). The only way content reaches students. */
export function toStudentContent(content: ExamContent): StudentContent {
  return studentContentSchema.parse({
    title: content.title,
    blocks: content.blocks,
    ...(content.translations ? { translations: content.translations } : {}),
  })
}

// ---------- Answers ----------

export const answerSchemas = {
  'schema-answer': schemaTablesSchema,
  'sql-answer': z.string().max(LIMITS.sql),
  'freetext': z.string().max(LIMITS.freetext),
} as const

export type AnswerBlockType = keyof typeof answerSchemas
export type Answers = Record<string, SchemaTable[] | string>

export const isAnswerBlock = (b: { type: string }): b is { type: AnswerBlockType } => b.type in answerSchemas

/** Validates answers against the exam's answer blocks; unknown or invalid entries are dropped. */
export function sanitizeAnswers(blocks: StudentBlock[], raw: unknown): Answers {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const result: Answers = {}
  for (const b of blocks) {
    if (!isAnswerBlock(b) || !(b.id in input)) continue
    const parsed = answerSchemas[b.type].safeParse(input[b.id])
    if (parsed.success) result[b.id] = parsed.data
  }
  return result
}

// ---------- Points of a run (set afterwards, e.g. when forgotten before the run) ----------

/** Maximum points per answer block; null removes them. Points aren't part of the signed hash. */
export const runPointsSchema = z.object({
  points: z.record(blockId, pointsValueSchema.nullable()),
})

export type RunPoints = z.output<typeof runPointsSchema>['points']

/** Returns the content with the given points; other blocks and unknown IDs are left alone. */
export function withPoints(content: ExamContent, points: RunPoints): ExamContent {
  return {
    ...content,
    blocks: content.blocks.map((b) => {
      if (b.type === 'text' || b.type === 'table' || !(b.id in points)) return b
      const next = { ...b }
      const p = points[b.id]
      // Delete instead of undefined: keeps the stored JSON identical to a block that never had points
      if (p === null || p === undefined) delete next.points
      else next.points = p
      return next
    }),
  }
}

// ---------- Helpers ----------

/** "KundenNr, Name; Ort" (also tabs/new lines from a spreadsheet) → ["KundenNr", "Name", "Ort"] */
export function splitColumnNames(text: string): string[] {
  return text.split(/[,;\t\n]+/).map(s => s.trim().slice(0, 100)).filter(Boolean)
}

/**
 * Adds several columns at once. A fresh table (only one unnamed, empty column) is replaced; the first column of a
 * table without columns becomes the PK (same default as before); a table without rows gets one empty row.
 */
export function addColumns(t: SchemaTable, names: string[]): void {
  const fresh = t.columns.length === 1 && !t.columns[0]!.name.trim() && !t.columns[0]!.fk && t.rows.every(r => !r[0]?.trim())
  if (fresh) {
    t.columns = []
    t.rows = []
  }
  for (const name of names) {
    if (t.columns.length >= LIMITS.columns) break
    t.columns.push({ name, pk: t.columns.length === 0, fk: null })
    for (const r of t.rows) r.push('')
  }
  if (t.rows.length === 0 && t.columns.length > 0) t.rows.push(t.columns.map(() => ''))
}

/** "Tabellen aus vorherigem Schritt übernehmen": a deep copy incl. keys and cardinalities. Pass raw (non-proxy) data. */
export function copySchemaTables(tables: SchemaTable[]): SchemaTable[] {
  return structuredClone(tables)
}

export function newBlockId(existing: { id: string }[]): string {
  const ids = new Set(existing.map(b => b.id))
  for (let n = existing.length + 1; ; n++) if (!ids.has(`b${n}`)) return `b${n}`
}

export function emptyBlock(type: BlockType, id: string): Block {
  switch (type) {
    case 'text': return { id, type, markdown: '' }
    case 'table': return { id, type, caption: '', table: { columns: ['Spalte 1'], rows: [['']] } }
    case 'schema-answer': return { id, type, label: '', copyFrom: null, solution: null }
    case 'sql-answer': return { id, type, label: '', allowRun: true, solution: null }
    case 'freetext': return { id, type, label: '', maxLength: null, solution: null }
  }
}

export const BLOCK_LABELS: Record<BlockType, string> = {
  'text': 'Text',
  'table': 'Vorgegebene Tabelle',
  'schema-answer': 'Antwort: Tabellen',
  'sql-answer': 'Antwort: SQL',
  'freetext': 'Antwort: Freitext',
}

/** Starting content for a new exam. The normalization template follows LF 8.2 (1NF → 2NF → 3NF). */
export function templateContent(template: (typeof EXAM_TEMPLATES)[number], title = 'Neue Prüfung'): ExamContent {
  if (template === 'blank') {
    return { title, template, blocks: [{ id: 'b1', type: 'text', markdown: '' }] }
  }
  const steps = [
    ['1NF', 'Bringe die Tabelle in die **1. Normalform**: Jedes Attribut ist atomar, keine Wiederholungsgruppen.'],
    ['2NF', 'Bringe die Tabellen in die **2. Normalform**: Jedes Nicht-Schlüssel-Attribut hängt vom gesamten Primärschlüssel ab.'],
    ['3NF', 'Bringe die Tabellen in die **3. Normalform**: keine transitiven Abhängigkeiten.'],
  ] as const
  const blocks: Block[] = [
    {
      id: 'intro',
      type: 'text',
      markdown: '## Szenario\n\nBeschreibe hier das Szenario.\n\nGib in jedem Schritt **alle** Tabellen mit Namen, Spalten und vollständigen Datenzeilen an, auch wenn sie sich nicht ändern. Kennzeichne Primär- (PK) und Fremdschlüssel (FK) und begründe kurz, welches Problem der Schritt behebt bzw. warum keine Änderung nötig ist.',
    },
    { id: 'given', type: 'table', caption: 'Unnormalisierte Tabelle', table: { columns: ['Spalte 1'], rows: [['']] } },
  ]
  steps.forEach(([nf, text], i) => {
    const key = nf.toLowerCase()
    blocks.push(
      { id: `${key}-task`, type: 'text', markdown: `## ${nf}\n\n${text}` },
      {
        id: `${key}-tables`,
        type: 'schema-answer',
        label: `Tabellen in ${nf}`,
        copyFrom: i === 0 ? null : `${steps[i - 1]![0].toLowerCase()}-tables`,
        // The relational model with cardinalities is asked for in the final step
        ...(nf === '3NF' ? { askCardinality: true } : {}),
        solution: null,
      },
      { id: `${key}-reason`, type: 'freetext', label: `Begründung ${nf}`, maxLength: null, solution: null },
    )
  })
  return { title, template, blocks }
}

export type ExamWarning = { blockId?: string, message: string }

/** Editor/MCP warnings that don't block saving but should be fixed before release. */
export function examWarnings(content: ExamContent): ExamWarning[] {
  const warnings: ExamWarning[] = []
  for (const b of content.blocks) {
    if (isAnswerBlock(b) && (b as { solution: unknown }).solution === null) {
      warnings.push({ blockId: b.id, message: `Antwortblock "${(b as { label: string }).label || b.id}" hat keine Musterlösung` })
    }
  }
  if (!content.blocks.some(isAnswerBlock)) warnings.push({ message: 'Die Prüfung hat keinen Antwortblock' })

  // Points are optional, but half-scored exams give wrong totals
  const scored = content.blocks.filter(b => b.type !== 'text' && b.type !== 'table')
  if (scored.some(b => b.points !== undefined)) {
    for (const b of scored) {
      if (b.points === undefined) warnings.push({ blockId: b.id, message: `Antwortblock "${b.label || b.id}" hat keine Punktzahl` })
    }
  }

  if (!content.blocks.some(b => b.type === 'table' && b.sqlName)) {
    for (const b of content.blocks) {
      if (b.type === 'sql-answer' && b.allowRun) {
        warnings.push({ blockId: b.id, message: `„${b.label || b.id}“ lässt sich nicht ausführen: Keine vorgegebene Tabelle hat einen SQL-Namen` })
      }
    }
  }

  for (const b of content.blocks) {
    if (b.type !== 'schema-answer' || !b.solution) continue
    const name = b.label || b.id
    const fks = b.solution.flatMap(t => t.columns.filter(c => c.fk).map(c => ({ table: t.name.trim() || '?', column: c.name, fk: c.fk! })))
    for (const { table, column, fk } of fks) {
      // Missing cardinalities are reported below as a whole
      const message = fkMessage(b.solution, column, fk)
      if (message) warnings.push({ blockId: b.id, message: `Musterlösung „${name}“, Tabelle „${table}“: ${message}` })
    }
    if (!b.askCardinality) continue
    const missing = fks.filter(f => !f.fk.cardinality)
    if (missing.length === fks.length) {
      warnings.push({ blockId: b.id, message: `In „${name}“ werden Kardinalitäten abgefragt, die Musterlösung enthält aber keine` })
    }
    else {
      for (const f of missing) {
        warnings.push({ blockId: b.id, message: `Musterlösung „${name}“: Kardinalität fehlt bei ${f.table}.${f.column.trim() || '?'}` })
      }
    }
  }

  for (const [lang, tr] of Object.entries(content.translations ?? {})) {
    const missing = content.blocks.filter(b => translatableText(b).trim() && !tr.blocks[b.id]?.trim()).length
      + (tr.title.trim() ? 0 : 1)
    if (missing) {
      warnings.push({ message: `Übersetzung ${languageName(lang)}: ${missing === 1 ? '1 Text fehlt' : `${missing} Texte fehlen`}` })
    }
  }

  if (content.template === 'normalization') {
    const given = content.blocks.find(b => b.type === 'table')
    if (!given) {
      warnings.push({ message: 'Die unnormalisierte Ausgangstabelle fehlt' })
    }
    else {
      const { columns, rows } = given.table
      if (columns.length < 8) warnings.push({ blockId: given.id, message: `Ausgangstabelle hat ${columns.length} Spalten (mindestens 8)` })
      if (rows.length < 3 || rows.length > 5) warnings.push({ blockId: given.id, message: `Ausgangstabelle hat ${rows.length} Datenzeilen (3–5)` })
    }
  }
  return warnings
}
