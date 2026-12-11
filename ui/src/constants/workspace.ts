import type { TWorkspace } from "@wrs/contract/auth";

import {
  IconCalculator,
  IconCalculatorFill,
  IconCamera,
  IconCameraFill,
  IconCashRegister,
  IconCashRegisterFill,
  IconClipboardText,
  IconClipboardTextFill,
  IconCube,
  IconCubeFill,
  IconGear,
  IconGearFill,
  IconIdentificationBadge,
  IconIdentificationBadgeFill,
  IconNotebook,
  IconNotebookFill,
  IconPackage,
  IconPackageFill,
  IconReceipt,
  IconReceiptFill,
  IconSquaresFour,
  IconSquaresFourFill,
  IconStamp,
  IconStampFill,
  IconTruck,
  IconTruckFill,
  IconUserCircle,
  IconUserCircleFill,
  IconUsers,
  IconUsersFill,
  IconWallet,
  IconWalletFill,
} from "@/components";
import { REPORTS } from "@/constants/reports";
import { OWNER_TABS, ROUTES, type TNavItem } from "@/types";

const REPORT_TABS = [
  { label: "Daily digest", to: ROUTES.OWNER.DIGEST },
  ...REPORTS.map((report) => ({ label: report.title, to: ROUTES.OWNER.REPORT(report.slug) })),
];

export const WORKSPACE_NAV: Record<TWorkspace, readonly TNavItem[]> = {
  owner: [
    {
      label: "Dashboard",
      icon: IconSquaresFour,
      activeIcon: IconSquaresFourFill,
      links: [{ label: "Dashboard", to: ROUTES.OWNER.INDEX }],
    },
    {
      label: "Approvals",
      icon: IconStamp,
      activeIcon: IconStampFill,
      links: OWNER_TABS.APPROVALS,
    },
    {
      label: "Sales",
      icon: IconReceipt,
      activeIcon: IconReceiptFill,
      links: [{ label: "Sales", to: ROUTES.OWNER.SALES }],
    },
    {
      label: "Trips",
      icon: IconTruck,
      activeIcon: IconTruckFill,
      links: [{ label: "Trips", to: ROUTES.OWNER.TRIPS }],
    },
    {
      label: "Customers",
      icon: IconUsers,
      activeIcon: IconUsersFill,
      links: [{ label: "Customers", to: ROUTES.OWNER.CUSTOMERS.INDEX }],
    },
    {
      label: "Receivables",
      icon: IconNotebook,
      activeIcon: IconNotebookFill,
      links: [{ label: "Receivables", to: ROUTES.OWNER.RECEIVABLES.INDEX }],
    },
    {
      label: "Containers",
      icon: IconCube,
      activeIcon: IconCubeFill,
      links: OWNER_TABS.CONTAINERS,
    },
    {
      label: "Inventory",
      icon: IconPackage,
      activeIcon: IconPackageFill,
      links: OWNER_TABS.INVENTORY,
    },
    {
      label: "Money",
      icon: IconWallet,
      activeIcon: IconWalletFill,
      links: OWNER_TABS.MONEY,
    },
    {
      label: "Receipts",
      icon: IconCamera,
      activeIcon: IconCameraFill,
      links: OWNER_TABS.RECEIPTS,
    },
    {
      label: "People",
      icon: IconIdentificationBadge,
      activeIcon: IconIdentificationBadgeFill,
      links: OWNER_TABS.PEOPLE,
    },
    {
      label: "Reports",
      icon: IconClipboardText,
      activeIcon: IconClipboardTextFill,
      links: [{ label: "Reports", to: ROUTES.OWNER.REPORTS }],
      children: REPORT_TABS,
    },
    {
      label: "Settings",
      icon: IconGear,
      activeIcon: IconGearFill,
      links: OWNER_TABS.SETTINGS,
      children: OWNER_TABS.SETTINGS,
    },
  ],
  cashier: [
    {
      label: "Sell",
      icon: IconCashRegister,
      activeIcon: IconCashRegisterFill,
      links: [{ label: "Sell", to: ROUTES.CASHIER.SELL }],
    },
    {
      label: "Trips",
      icon: IconTruck,
      activeIcon: IconTruckFill,
      links: [{ label: "Trips", to: ROUTES.CASHIER.TRIPS.INDEX }],
    },
    {
      label: "Count",
      icon: IconCalculator,
      activeIcon: IconCalculatorFill,
      links: [{ label: "Count", to: ROUTES.CASHIER.COUNT }],
    },
    {
      label: "Stock",
      icon: IconPackage,
      activeIcon: IconPackageFill,
      links: [{ label: "Stock", to: ROUTES.CASHIER.STOCK }],
    },
    {
      label: "Logs",
      icon: IconClipboardText,
      activeIcon: IconClipboardTextFill,
      links: [{ label: "Logs", to: ROUTES.STAFF.LOGS }],
    },
    {
      label: "Me",
      icon: IconUserCircle,
      activeIcon: IconUserCircleFill,
      links: [{ label: "Me", to: ROUTES.ME.INDEX }],
    },
  ],
  rider: [
    {
      label: "Trips",
      icon: IconTruck,
      activeIcon: IconTruckFill,
      links: [{ label: "Trips", to: ROUTES.RIDER.INDEX }],
    },
    {
      label: "Customers",
      icon: IconUsers,
      activeIcon: IconUsersFill,
      links: [{ label: "Customers", to: ROUTES.RIDER.CUSTOMERS }],
    },
    {
      label: "Me",
      icon: IconUserCircle,
      activeIcon: IconUserCircleFill,
      links: [{ label: "Me", to: ROUTES.ME.INDEX }],
    },
  ],
  staff: [
    {
      label: "Logs",
      icon: IconClipboardText,
      activeIcon: IconClipboardTextFill,
      links: [{ label: "Logs", to: ROUTES.STAFF.LOGS }],
    },
    {
      label: "Me",
      icon: IconUserCircle,
      activeIcon: IconUserCircleFill,
      links: [{ label: "Me", to: ROUTES.ME.INDEX }],
    },
  ],
};
