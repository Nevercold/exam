<script setup lang="ts">
import type { DropdownMenuItem, TableColumn } from '@nuxt/ui'

definePageMeta({ layout: 'dashboard', middleware: 'admin' })
useHead({ title: 'Benutzer · exam' })

const UAvatar = resolveComponent('UAvatar')
const UBadge = resolveComponent('UBadge')
const UButton = resolveComponent('UButton')
const UDropdownMenu = resolveComponent('UDropdownMenu')

const { user: me } = useUserSession()
const toast = useToast()

const { data: users, refresh } = await useFetch('/api/admin/users', { default: () => [] })
type Row = NonNullable<typeof users.value>[number]

// --- Aktionen ---
async function patchUser(row: Row, body: { active: boolean }) {
  try {
    await $fetch(`/api/admin/users/${row.id}`, { method: 'PATCH', body })
    await refresh()
  }
  catch (err) {
    toast.add({ title: errorMessage(err), color: 'error' })
  }
}

function rowActions(row: Row): DropdownMenuItem[][] {
  const self = row.id === me.value?.id
  return [
    [
      {
        label: row.active ? 'Deaktivieren' : 'Aktivieren',
        icon: row.active ? 'i-lucide-user-x' : 'i-lucide-user-check',
        color: row.active ? 'error' : undefined,
        disabled: self,
        onSelect: () => patchUser(row, { active: !row.active }),
      },
    ],
  ]
}

function status(row: Row) {
  if (!row.active) return { label: 'Deaktiviert', color: 'neutral' as const }
  if (!row.linked) return { label: 'Noch nicht angemeldet', color: 'warning' as const }
  return { label: 'Aktiv', color: 'success' as const }
}

const columns: TableColumn<Row>[] = [
  {
    accessorKey: 'name',
    header: 'Name',
    cell: ({ row }) => h('div', { class: 'flex items-center gap-3' }, [
      h(UAvatar, { src: row.original.picture ?? undefined, alt: row.original.name }),
      h('div', { class: 'flex flex-col' }, [
        h('span', { class: 'font-medium text-highlighted' }, row.original.name),
        h('span', { class: 'text-muted text-xs' }, row.original.email),
      ]),
    ]),
  },
  {
    id: 'role',
    header: 'Rolle',
    cell: ({ row }) => row.original.isAdmin
      ? h(UBadge, { label: 'Admin', variant: 'subtle', color: 'primary' })
      : 'Lehrkraft',
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => h(UBadge, { variant: 'subtle', ...status(row.original) }),
  },
  {
    id: 'actions',
    meta: { class: { td: 'text-right' } },
    cell: ({ row }) => h(UDropdownMenu, { items: rowActions(row.original), content: { align: 'end' } }, () =>
      h(UButton, { 'icon': 'i-lucide-ellipsis-vertical', 'color': 'neutral', 'variant': 'ghost', 'aria-label': 'Aktionen' }),
    ),
  },
]
</script>

<template>
  <UDashboardPanel id="users">
    <template #header>
      <UDashboardNavbar title="Benutzer">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <p class="text-sm text-muted">
        Konten entstehen bei der ersten Anmeldung. Name, E-Mail, Profilbild und Admin-Rolle kommen vom Anmeldedienst und werden bei jeder Anmeldung aktualisiert.
      </p>
      <UTable
        :data="users"
        :columns="columns"
        class="w-full"
      />
    </template>
  </UDashboardPanel>
</template>
