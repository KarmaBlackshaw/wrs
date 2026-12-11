<script setup lang="ts">
import type { TRoleDetail } from "@wrs/contract/role";

import { ROUTES } from "@/types";

definePage({ meta: { layout: "Focus", title: "New role", permissions: ["staff.roles"] } });

const router = useRouter();

function onSaved(role: TRoleDetail) {
  router.replace(ROUTES.OWNER.PEOPLE.ROLES.DETAIL(role.id));
}

function onCancel() {
  router.push(ROUTES.OWNER.PEOPLE.ROLES.INDEX);
}
</script>

<template>
  <RoleEditor @saved="onSaved" @cancel="onCancel" />
</template>
