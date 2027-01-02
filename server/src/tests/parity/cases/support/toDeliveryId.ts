export const toDeliveryId = (n: number) => `00000000-0000-4000-a720-${String(n).padStart(12, "0")}`;
