import { z } from "zod";
import { idSchema, isoDateSchema, isoDateTimeSchema, moneySchema, pageQuerySchema, trimmedTextSchema } from "./common.ts";
import { permissionSchema } from "./permission.ts";
import { roleRefSchema } from "./role.ts";
import {
  DEDUCTION_CAP_PCT,
  NAME_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PHONE_MAX_LENGTH,
  PTO_DAYS_MAX,
  QUOTA_MAX,
  USERNAME_MAX_LENGTH,
} from "./rules/employeeLimits.ts";

export const payFrequencySchema = z.enum(["daily", "weekly", "semi_monthly", "monthly"]);
export const rateBasisSchema = z.enum(["per_day", "per_period"]);

export const employeeSchema = z.object({
  id: idSchema,
  username: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  phone: z.string().nullable(),
  hireDate: isoDateSchema,
  active: z.boolean(),
  role: roleRefSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const employeeListQuerySchema = pageQuerySchema.extend({
  roleId: idSchema.optional(),
  active: z.enum(["active", "inactive", "all"]).optional(),
});

export const employeeOptionSchema = z.object({ id: idSchema, name: z.string() });

export const employeeOptionsQuerySchema = z.object({
  permission: permissionSchema.optional(),
  scope: z.enum(["all", "available_for_trip"]).optional(),
});

export const employeeCreateSchema = z.object({
  firstName: trimmedTextSchema({ min: 1, max: NAME_MAX_LENGTH }),
  lastName: trimmedTextSchema({ min: 1, max: NAME_MAX_LENGTH }),
  phone: trimmedTextSchema({ max: PHONE_MAX_LENGTH }).optional(),
  username: trimmedTextSchema({ min: 1, max: USERNAME_MAX_LENGTH }),
  password: z.string().min(PASSWORD_MIN_LENGTH),
  roleId: idSchema,
  hireDate: isoDateSchema,
});

export const employeeUpdateSchema = z.object({
  firstName: trimmedTextSchema({ min: 1, max: NAME_MAX_LENGTH }).optional(),
  lastName: trimmedTextSchema({ min: 1, max: NAME_MAX_LENGTH }).optional(),
  phone: trimmedTextSchema({ max: PHONE_MAX_LENGTH }).optional(),
  roleId: z.never().optional(),
  active: z.boolean().optional(),
  hireDate: isoDateSchema.optional(),
});

export const employeeAccessSchema = z.object({
  employeeId: idSchema,
  employeeName: z.string(),
  role: roleRefSchema,
  rolePermissions: z.array(permissionSchema),
  permissions: z.array(permissionSchema),
  grants: z.array(permissionSchema),
  removals: z.array(permissionSchema),
});

export const employeeAccessBodySchema = z.object({
  roleId: idSchema,
  permissions: z.array(permissionSchema),
});

export const employeePasswordBodySchema = z.object({ password: z.string().min(PASSWORD_MIN_LENGTH) });

const restWeekdaySchema = z.number().int().min(0).max(6);

export const payPlanSchema = z.object({
  id: idSchema,
  employeeId: idSchema,
  employeeName: z.string(),
  frequency: payFrequencySchema,
  rateBasis: rateBasisSchema,
  baseRate: moneySchema,
  quota: z.number().int().nullable(),
  incentivePerContainer: moneySchema.nullable(),
  deductionCapPct: z.number().nullable(),
  restWeekday: restWeekdaySchema.nullable(),
  ptoDaysOverride: z.number().int().nullable(),
  maxLoanAmountOverride: moneySchema.nullable(),
  effectiveFrom: isoDateSchema,
  effectiveTo: isoDateSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const payPlanCreateSchema = z.object({
  frequency: payFrequencySchema,
  rateBasis: rateBasisSchema,
  baseRate: moneySchema.min(0),
  quota: z.number().int().min(0).max(QUOTA_MAX).optional(),
  incentivePerContainer: moneySchema.min(0).optional(),
  deductionCapPct: z.number().min(DEDUCTION_CAP_PCT.min).max(DEDUCTION_CAP_PCT.max).optional(),
  restWeekday: restWeekdaySchema.optional(),
  ptoDaysOverride: z.number().int().min(0).max(PTO_DAYS_MAX).optional(),
  maxLoanAmountOverride: moneySchema.min(0).optional(),
  effectiveFrom: isoDateSchema,
});

export const ptoBalanceSchema = z.object({
  year: z.number().int(),
  allowance: z.number().int(),
  used: z.number().int(),
  remaining: z.number().int(),
});

export const absenceSchema = z.object({
  id: idSchema,
  employeeId: idSchema,
  employeeName: z.string(),
  from: isoDateSchema,
  to: isoDateSchema,
  days: z.number().int(),
  createdByName: z.string(),
  createdAt: isoDateTimeSchema,
});

export const employeeDetailSchema = employeeSchema.extend({
  currentPlan: payPlanSchema.nullable(),
  planHistory: z.array(payPlanSchema),
  pto: ptoBalanceSchema,
  absences: z.array(absenceSchema),
});

export const coverageProposalSchema = z.object({
  assignments: z.array(z.object({ customerId: idSchema, customerName: z.string(), coveringRiderId: idSchema, coveringRiderName: z.string() })),
  riders: z.array(employeeOptionSchema),
});

export const absencePreviewBodySchema = z.object({ employeeId: idSchema, from: isoDateSchema, to: isoDateSchema });

export const absenceCreateSchema = absencePreviewBodySchema.extend({
  coverage: z.array(z.object({ customerId: idSchema, coveringRiderId: idSchema })),
});

export type TPayFrequency = z.infer<typeof payFrequencySchema>;
export type TRateBasis = z.infer<typeof rateBasisSchema>;
export type TEmployee = z.infer<typeof employeeSchema>;
export type TEmployeeListQuery = z.infer<typeof employeeListQuerySchema>;
export type TEmployeeOption = z.infer<typeof employeeOptionSchema>;
export type TEmployeeOptionsQuery = z.infer<typeof employeeOptionsQuerySchema>;
export type TEmployeeCreate = z.infer<typeof employeeCreateSchema>;
export type TEmployeeUpdate = z.infer<typeof employeeUpdateSchema>;
export type TEmployeeAccess = z.infer<typeof employeeAccessSchema>;
export type TEmployeeAccessBody = z.infer<typeof employeeAccessBodySchema>;
export type TEmployeePasswordBody = z.infer<typeof employeePasswordBodySchema>;
export type TPayPlan = z.infer<typeof payPlanSchema>;
export type TPayPlanCreate = z.infer<typeof payPlanCreateSchema>;
export type TPtoBalance = z.infer<typeof ptoBalanceSchema>;
export type TAbsence = z.infer<typeof absenceSchema>;
export type TEmployeeDetail = z.infer<typeof employeeDetailSchema>;
export type TCoverageProposal = z.infer<typeof coverageProposalSchema>;
export type TAbsencePreviewBody = z.infer<typeof absencePreviewBodySchema>;
export type TAbsenceCreate = z.infer<typeof absenceCreateSchema>;
