import type { Component } from "vue";

import type { TTab } from "@/types/ui";

export type LayoutName = "Auth" | "Focus" | "Owner" | "Cashier" | "Rider" | "Staff";

export type TShellItem = {
  label: string;
  to: string;
  match: readonly string[];
  icon: Component;
  activeIcon: Component;
  children?: TTab[];
};

export type TNavItem = {
  label: string;
  icon: Component;
  activeIcon: Component;
  links: readonly TTab[];
  children?: readonly TTab[];
};
