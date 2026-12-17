import type { TRoleRef } from "@wrs/contract/role";

import { deleteRole } from "@/services/role";

export function useDeleteRole() {
  const { confirm } = useConfirm();
  const roleStore = useRoleStore();
  const toast = useToast();
  const { run, isRunning, error } = useAction(deleteRole, { inline: ["role.in_use"] });

  async function confirmAndDelete(role: TRoleRef): Promise<boolean> {
    const isConfirmed = await confirm({
      title: "Delete role",
      message: `Delete "${role.name}"? This cannot be undone.`,
      confirmLabel: "Delete",
      variant: "danger",
    });

    if (!isConfirmed) {
      return false;
    }

    await run(role.id);

    if (error.value != null) {
      if (error.value.code === "role.in_use") {
        const details = error.value.details;

        const employeeCount =
          typeof details === "object" && details != null && "employeeCount" in details && typeof details.employeeCount === "number"
            ? details.employeeCount
            : undefined;

        const message =
          employeeCount != null && !error.value.message.includes(String(employeeCount)) ? `${error.value.message} (${employeeCount})` : error.value.message;

        toast.show(message, "error");
      }

      return false;
    }

    await roleStore.refresh();
    toast.show("Role deleted");

    return true;
  }

  return { confirmAndDelete, isDeleting: isRunning };
}
