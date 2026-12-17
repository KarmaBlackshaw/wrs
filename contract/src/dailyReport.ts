import { z } from "zod";
import { idSchema, isoDateSchema, isoDateTimeSchema, moneySchema } from "./common.ts";
import { paymentTypeSchema, saleSourceSchema } from "./sale.ts";

export const dailyReportQuerySchema = z.object({ date: isoDateSchema.optional() });

const countSchema = z.number().int().min(0);

export const dailySalesByChannelSchema = z.object({
  channel: saleSourceSchema,
  transactions: countSchema,
  units: countSchema,
  amount: moneySchema,
});

export const dailySalesByPaymentSchema = z.object({
  paymentType: paymentTypeSchema,
  transactions: countSchema,
  amount: moneySchema,
});

export const dailySalesByProductSchema = z.object({
  productId: idSchema,
  parentId: idSchema.nullable(),
  name: z.string(),
  variationLabel: z.string().nullable(),
  walkInQty: countSchema,
  deliveryQty: countSchema,
  qty: countSchema,
  walkInAmount: moneySchema,
  deliveryAmount: moneySchema,
  amount: moneySchema,
});

export const dailySalesByEmployeeSchema = z.object({
  employeeId: idSchema,
  name: z.string(),
  transactions: countSchema,
  units: countSchema,
  amount: moneySchema,
});

export const dailySalesReportSchema = z.object({
  date: isoDateSchema,
  totals: z.object({ transactions: countSchema, units: countSchema, amount: moneySchema }),
  byChannel: z.array(dailySalesByChannelSchema),
  byPayment: z.array(dailySalesByPaymentSchema),
  byProduct: z.array(dailySalesByProductSchema),
  byCashier: z.array(dailySalesByEmployeeSchema),
  byRider: z.array(dailySalesByEmployeeSchema),
});

const salesByMethodSchema = z.object({
  count: countSchema,
  cash: moneySchema,
  eWallet: moneySchema,
  credit: moneySchema,
  total: moneySchema,
});

const collectionsSchema = z.object({
  count: countSchema,
  cash: moneySchema,
  eWallet: moneySchema,
  total: moneySchema,
});

const drawerTermsSchema = z.object({
  openingCash: moneySchema,
  cashWalkIns: moneySchema,
  cashDeposits: moneySchema,
  cashPayments: moneySchema,
  riderRemittances: moneySchema,
  drawerExpenses: moneySchema,
  depositRefunds: moneySchema,
  voidRefunds: moneySchema,
  expectedCash: moneySchema,
  containersOut: countSchema,
  containersIn: countSchema,
});

export const dailyClosingSessionSchema = drawerTermsSchema.extend({
  id: idSchema,
  cashierId: idSchema,
  cashierName: z.string(),
  openedAt: isoDateTimeSchema,
  closedAt: isoDateTimeSchema.nullable(),
  countedCash: moneySchema.nullable(),
  variance: moneySchema.nullable(),
  walkInSales: salesByMethodSchema,
  collections: collectionsSchema,
});

export const dailyClosingStationSchema = drawerTermsSchema.extend({
  sessions: countSchema,
  openSessions: countSchema,
  walkInSales: salesByMethodSchema,
  deliverySales: salesByMethodSchema,
  collections: collectionsSchema,
  ownerCollections: collectionsSchema,
  ownerExpenses: moneySchema,
  countedCash: moneySchema,
  variance: moneySchema,
});

export const dailyClosingContainerSchema = z.object({
  containerType: z.string(),
  openingFull: countSchema,
  openingEmpty: countSchema,
  out: countSchema,
  in: countSchema,
  closingFull: countSchema,
  closingEmpty: countSchema,
});

export const dailyClosingReportSchema = z.object({
  date: isoDateSchema,
  sessions: z.array(dailyClosingSessionSchema),
  station: dailyClosingStationSchema,
  containers: z.array(dailyClosingContainerSchema),
});

export type TDailyReportQuery = z.infer<typeof dailyReportQuerySchema>;
export type TDailySalesByChannel = z.infer<typeof dailySalesByChannelSchema>;
export type TDailySalesByPayment = z.infer<typeof dailySalesByPaymentSchema>;
export type TDailySalesByProduct = z.infer<typeof dailySalesByProductSchema>;
export type TDailySalesByEmployee = z.infer<typeof dailySalesByEmployeeSchema>;
export type TDailySalesReport = z.infer<typeof dailySalesReportSchema>;
export type TDailyClosingSession = z.infer<typeof dailyClosingSessionSchema>;
export type TDailyClosingStation = z.infer<typeof dailyClosingStationSchema>;
export type TDailyClosingContainer = z.infer<typeof dailyClosingContainerSchema>;
export type TDailyClosingReport = z.infer<typeof dailyClosingReportSchema>;
