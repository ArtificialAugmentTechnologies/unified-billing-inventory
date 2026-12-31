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
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter a valid Gmail')
    .refine((v) => v.endsWith('@gmail.com'), 'Enter a valid Gmail'),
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

export const PARTY_CATEGORIES = ['BUYER', 'SELLER', 'BOTH'] as const;
export const DRCR = ['DR', 'CR'] as const;

export const ledgerInputSchema = z.object({
  name: ledgerNameSchema,
  category: z.enum(PARTY_CATEGORIES),
  addressLine1: z.string().trim().min(1).max(300),
  city: optionalText(100),
  pin: optionalText(20),
  stateCode: optionalText(64),
  country: z.string().trim().min(1).max(100).default('India'),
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
  email: z.preprocess(emptyToUndef, z.string().trim().email().optional()),
  areaId: z.string().uuid().optional(),
  priceListId: z.string().uuid().optional(),
  openingBalance: z.object({ amount: moneyString, type: z.enum(DRCR) }).default({ amount: '0', type: 'DR' }),
}).superRefine((v, ctx) => {
  if (v.country.trim().toUpperCase() === 'INDIA' && v.pin && !/^\d{6}$/.test(v.pin)) {
    ctx.addIssue({ code: 'custom', path: ['pin'], message: 'PIN must be 6 digits' });
  }
});
export type LedgerInput = z.infer<typeof ledgerInputSchema>;

export const ledgerSchema = z.object({
  id: z.string().uuid(),
  name: ledgerNameSchema,
  category: z.enum(PARTY_CATEGORIES),
  addressLine1: z.string(),
  city: z.string().optional(),
  pin: z.string().optional(),
  stateCode: z.string().optional(),
  country: z.string(),
  gstin: z.string().optional(),
  mobile: z.string(),
  whatsappNumber: z.string().optional(),
  whatsappConsent: z.boolean(),
  doNotRemind: z.boolean(),
  email: z.string().optional(),
  areaId: z.string().uuid().optional(),
  priceListId: z.string().uuid().optional(),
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

// ---------- Bills (Sales & Purchases) ----------
export const SALES_DOC_TYPES = [
  'SALE_GST',
  'SALE_HARDWARE',
  'SALE_EXPORT',
  'ESTIMATE',
  'QUOTATION',
  'SALES_ORDER',
  'DELIVERY_CHALLAN',
  'SALE_RETURN',
] as const;

export const PURCHASE_DOC_TYPES = [
  'PURCHASE',
  'PURCHASE_RETURN',
  'PURCHASE_ORDER',
  'INWARD',
  'RCM',
] as const;

export const QUOTATION_DOC_TYPES = ['QUOTATION', 'ESTIMATE'] as const;
export const isQuotationDocType = (docType: string): boolean =>
  docType === 'QUOTATION' || docType === 'ESTIMATE';

export const ALL_BILL_DOC_TYPES = [...SALES_DOC_TYPES, ...PURCHASE_DOC_TYPES] as const;

export const transportDetailsSchema = z
  .object({
    orderNo: optionalText(60),
    orderDate: optionalText(20),
    lrNo: optionalText(60),
    lrDate: optionalText(20),
    dispatchedThrough: optionalText(80),
    vehicleNo: optionalText(30),
    deliveryNote: optionalText(80),
    termsOfPayment: optionalText(80),
    destination: optionalText(80),
    billOfLading: optionalText(80),
    placeOfSupply: optionalText(80),
    ewayBillNo: optionalText(40),
    referenceNo: optionalText(60),
    otherReference: optionalText(80),
  })
  .optional();

export const billLineInputSchema = z.object({
  itemId: z.string().uuid(),
  description: z.string().trim().min(1).max(200),
  hsn: z.string().trim().regex(/^\d{4,8}$/, 'HSN must be 4-8 digits'),
  gstPercent: z.string().regex(/^\d{1,2}(\.\d{1,2})?$/),
  qty: qtyString,
  unitId: z.string().uuid(),
  rate: moneyString,
  discountPct: z.string().regex(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/).default('0'),
  discountAmt: moneyString.optional(),
  barcodes: z.array(z.string().trim().min(1).max(100)).max(5000).optional(),
});

export const billInputSchema = z.object({
  docType: z.enum(ALL_BILL_DOC_TYPES),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  partyId: z.string().uuid(),
  shipToId: z.string().uuid().optional().nullable(),
  counter: z.string().trim().min(1).max(40).default('Main Counter'),
  saleType: z.enum(['RETAIL', 'WHOLESALE', 'EXPORT']).default('WHOLESALE'),
  creditCash: z.enum(['CREDIT', 'CASH']).default('CREDIT'),
  supplierBillNo: optionalText(60),
  supplierBillDate: z.preprocess(emptyToUndef, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  freight: moneyString.default('0'),
  otherCharges: moneyString.default('0'),
  received: moneyString.default('0'),
  validUntil: z.preprocess(emptyToUndef, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  convertedFromId: z.string().uuid().optional().nullable(),
  transport: transportDetailsSchema,
  lines: z.array(billLineInputSchema).min(1, 'At least one line item is required').max(200),
});
export type BillInput = z.infer<typeof billInputSchema>;

export const cancelBillSchema = z.object({
  reason: z.string().trim().min(2, 'Cancellation reason is required').max(300),
});

export const markQuotationLostSchema = z.object({
  reason: optionalText(300),
});

export const generateBarcodesSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(5000, 'Max 5,000 barcodes per batch'),
});
export type GenerateBarcodesInput = z.infer<typeof generateBarcodesSchema>;

// ---------- Stock & Production ----------
export const stockAdjustmentSchema = z.object({
  itemId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  qty: qtyString,
  rate: moneyString.default('0'),
  note: z.string().trim().min(1).max(200),
});

export const bomInputSchema = z.object({
  items: z.array(z.object({ rawItemId: z.string().uuid(), qtyPerUnit: qtyString })).max(50),
});

export const productionInputSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  finishedItemId: z.string().uuid(),
  qtyProduced: qtyString,
  saleRate: moneyString.optional(),
  note: optionalText(200),
  inputs: z
    .array(
      z.object({
        rawItemId: z.string().uuid(),
        qtyConsumed: qtyString,
        rate: moneyString.optional(),
      }),
    )
    .min(1)
    .max(50),
});

// ---------- Vouchers ----------
export const VOUCHER_DOC_TYPES = [
  'RECEIPT',
  'PAYMENT',
  'JOURNAL',
  'CONTRA',
  'DEBIT_NOTE',
  'CREDIT_NOTE',
] as const;

export const voucherInputSchema = z.object({
  docType: z.enum(VOUCHER_DOC_TYPES),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  narration: optionalText(300),
  lines: z
    .array(
      z.object({
        ledgerId: z.string().uuid(),
        type: z.enum(DRCR),
        amount: moneyString,
      }),
    )
    .min(2),
  allocations: z
    .array(
      z.object({
        billId: z.string().uuid(),
        amount: moneyString,
      }),
    )
    .optional(),
});
