<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Einstellungen · exam' })

const { user } = useUserSession()
</script>

<template>
  <UDashboardPanel id="settings">
    <template #header>
      <UDashboardNavbar title="Einstellungen">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <div class="max-w-xl w-full mx-auto flex flex-col gap-6">
        <UPageCard
          title="Profil"
          variant="subtle"
        >
          <UAvatar
            :src="user?.picture ?? undefined"
            :alt="user?.name"
            size="3xl"
          />
          <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt class="text-muted">
              Name
            </dt>
            <dd>{{ user?.name }}</dd>
            <dt class="text-muted">
              E-Mail
            </dt>
            <dd>{{ user?.email }}</dd>
            <dt class="text-muted">
              Rolle
            </dt>
            <dd>{{ user?.isAdmin ? 'Admin' : 'Lehrkraft' }}</dd>
          </dl>
        </UPageCard>

        <ApiTokens />
      </div>
    </template>
  </UDashboardPanel>
</template>
