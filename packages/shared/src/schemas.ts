import { z } from 'zod';
import { REGIONS } from './region';

export const moneyString = z
  .string()
  .trim()
  .regex(/^-?\d{1,12}(\.\d{1,2})?$/, 'Invalid amount');
export const qtyString = z
  .string()
  .trim()
  .regex(/^-?\d{1,11}(\.\d{1,3})?$/, 'Invalid quantity');

const emptyToUndef = (v: unknown): unknown => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optionalText = (max: number) => z.preprocess(emptyToUndef, z.string().trim().max(max).optional());

// ---------- Auth ----------
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10).max(200),
});

export const COMPANY_CODES = ['ANGALAMMAN', 'BHAGAVATHI'] as const;
export type CompanyCode = (typeof COMPANY_CODES)[number];
export const companyCodeSchema = z.enum(COMPANY_CODES);

export const companySummarySchema = z.object({
  code: companyCodeSchema,
  name: z.string(),
  financialYear: z.string(),
  chipColor: z.string(),
});
export type CompanySummary = z.infer<typeof companySummarySchema>;

// ---------- Ledger ----------
export const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** BR-04: ledger names are always upper case. */
export const ledgerNameSchema = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .max(120)
  .transform((s) => s.toUpperCase());

export const gstinSchema = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
  z
    .string()
    .refine((s) => s === '' || s === 'URD' || GSTIN_REGEX.test(s), 'Invalid GSTIN')
    .optional(),
);

export const PARTY_CATEGORIES = ['BUYER', 'SELLER'] as const;
export const DRCR = ['DR', 'CR'] as const;

export const ledgerInputSchema = z.object({
  name: ledgerNameSchema,
  category: z.enum(PARTY_CATEGORIES),
  addressLine1: z.string().trim().min(1).max(120),
  addressLine2: optionalText(120),
  addressLine3: optionalText(120),
  addressLine4: optionalText(120),
  city: optionalText(80),
  pin: z.preprocess(emptyToUndef, z.string().regex(/^\d{6}$/, 'PIN must be 6 digits').optional()),
  stateCode: optionalText(3),
  country: z.string().trim().min(1).max(60).default('India'),
  gstin: gstinSchema,
  mobile: z.string().trim().min(5).max(20),
  whatsappNumber: z.preprocess(
    emptyToUndef,
    z
      .string()
      .trim()
      .regex(/^\+\d{8,15}$/, 'Use international format, e.g. +919876543210')
      .optional(),
  ),
  whatsappConsent: z.boolean().default(false),
  doNotRemind: z.boolean().default(false),
  preferredLanguage: z.enum(['EN', 'TA']).default('EN'),
  email: z.preprocess(emptyToUndef, z.string().trim().email().optional()),
  creditDays: z.number().int().min(0).max(365).optional(),
  creditLimit: moneyString.optional(),
  areaId: z.string().uuid().optional(),
  priceListId: z.string().uuid().optional(),
  openingBalance: z.object({ amount: moneyString, type: z.enum(DRCR) }).default({ amount: '0', type: 'DR' }),
});
export type LedgerInput = z.infer<typeof ledgerInputSchema>;

export const ledgerSchema = ledgerInputSchema
  .omit({ openingBalance: true })
  .extend({
    id: z.string().uuid(),
    region: z.enum(REGIONS),
    isActive: z.boolean(),
    hasTransactions: z.boolean(),
    openingBalance: z.object({ amount: moneyString, type: z.enum(DRCR) }),
  });
export type Ledger = z.infer<typeof ledgerSchema>;

// ---------- Item ----------
export const ITEM_TYPES = ['FINISHED', 'RAW', 'TRADING'] as const;

export const itemInputSchema = z.object({
  code: z.string().trim().min(1).max(40).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(160),
  printName: optionalText(160),
  itemType: z.enum(ITEM_TYPES),
  unitId: z.string().uuid(),
  groupId: z.string().uuid().optional(),
  hsn: z.string().trim().regex(/^\d{4,8}$/, 'HSN/SAC must be 4-8 digits'),
  gstPercent: z.string().regex(/^\d{1,2}(\.\d{1,2})?$/, 'Invalid GST %'),
  purchaseRate: moneyString.default('0'),
  costRate: moneyString.default('0'),
  saleRate: moneyString.default('0'),
  mrp: moneyString.default('0'),
  minStock: qtyString.default('0'),
  packing: optionalText(60),
  isActive: z.boolean().default(true),
  openingStock: qtyString.default('0'),
});
export type ItemInput = z.infer<typeof itemInputSchema>;

// ---------- Common ----------
export const idParamSchema = z.object({ id: z.string().uuid() });
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
});

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
