<script setup lang="ts">
useHead({ title: 'Anmelden · exam' })

const route = useRoute()
const { loggedIn } = useUserSession()

const redirect = safeRedirectPath(route.query.redirect)
if (loggedIn.value) await navigateTo(redirect)

// Codes from server/routes/auth/oidc.get.ts
const ERRORS: Record<string, string> = {
  'config': 'Die Anmeldung ist noch nicht eingerichtet. Bitte wende dich an deinen Admin.',
  'cancelled': 'Die Anmeldung wurde abgebrochen oder abgelehnt.',
  'no-email': 'In deinem Konto ist keine gültige E-Mail-Adresse hinterlegt.',
  'email-unverified': 'Zu deiner E-Mail-Adresse gibt es bereits ein Konto. Damit es verknüpft werden kann, muss die Adresse beim Anmeldedienst verifiziert sein.',
  'email-taken': 'Deine E-Mail-Adresse gehört bereits zu einem anderen Konto. Bitte wende dich an deinen Admin.',
  'inactive': 'Dein Konto ist deaktiviert. Bitte wende dich an deinen Admin.',
}
const error = computed(() => {
  const code = route.query.error
  if (typeof code !== 'string') return undefined
  return Object.hasOwn(ERRORS, code) ? ERRORS[code] : 'Anmeldung fehlgeschlagen. Bitte versuche es erneut.'
})
</script>

<template>
  <div class="w-full max-w-sm flex flex-col items-center gap-8">
    <NuxtLink to="/">
      <AppLogo size="lg" />
    </NuxtLink>

    <UCard class="w-full shadow-xl">
      <template #header>
        <h1 class="text-lg font-semibold">
          Lehrer-Login
        </h1>
      </template>

      <div class="flex flex-col gap-4">
        <UAlert
          v-if="error"
          icon="i-lucide-triangle-alert"
          color="error"
          variant="subtle"
          :description="error"
        />
        <UButton
          :to="`/auth/oidc?redirect=${encodeURIComponent(redirect)}`"
          external
          icon="i-lucide-log-in"
          size="lg"
          block
        >
          Anmelden
        </UButton>
      </div>
    </UCard>
  </div>
</template>
