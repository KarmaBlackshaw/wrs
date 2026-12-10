import type { TCustomerType } from "@wrs/contract/pricing";

import type { TOption } from "@/types/ui";

export const CUSTOMER_TYPE_LABEL: Record<TCustomerType, string> = {
  retail: "Retail",
  wholesale: "Wholesale",
};

export const CUSTOMER_TYPE_OPTIONS: TOption<TCustomerType>[] = [
  { value: "retail", label: CUSTOMER_TYPE_LABEL.retail },
  { value: "wholesale", label: CUSTOMER_TYPE_LABEL.wholesale },
];

export const TIER_AUDIENCE_OPTIONS: TOption<string>[] = [
  { value: "everyone", label: "Everyone" },
  { value: "retail", label: CUSTOMER_TYPE_LABEL.retail },
  { value: "wholesale", label: CUSTOMER_TYPE_LABEL.wholesale },
];
