import type { CompanyCode, Region, TaxMode } from '@ubi/shared';

export interface MeDto {
  email: string;
  selectedCompany: CompanyCode | null;
  idleMinutes: number;
}

export interface CompanySummaryDto {
  code: CompanyCode;
  name: string;
  financialYear: string;
  chipColor: string;
}

export interface CompanyProfileDto {
  id: number;
  code: CompanyCode;
  name: string;
  addressLines: string[];
  email: string | null;
  phones: string[];
  gstin: string | null;
  stateCode: string;
  bankName: string | null;
  bankAccount: string | null;
  bankIfsc: string | null;
  bankBranch: string | null;
  terms: string | null;
  logoDataUrl: string | null;
  chipColor: string;
}

export interface LedgerDto {
  id: string;
  name: string;
  category: 'BUYER' | 'SELLER';
  region: Region;
  addressLine1: string;
  addressLine2?: string;
  addressLine3?: string;
  addressLine4?: string;
  city?: string;
  pin?: string;
  stateCode?: string;
  country: string;
  gstin?: string;
  mobile: string;
  whatsappNumber?: string;
  whatsappConsent: boolean;
  doNotRemind: boolean;
  preferredLanguage: 'EN' | 'TA';
  email?: string;
  creditDays?: number;
  creditLimit?: string;
  areaId?: string;
  priceListId?: string;
  isActive: boolean;
  hasTransactions: boolean;
  openingBalance: { amount: string; type: 'DR' | 'CR' };
  updatedAt: string;
}

export interface ItemDto {
  id: string;
  code: string;
  name: string;
  printName?: string;
  itemType: 'FINISHED' | 'RAW' | 'TRADING';
  unitId: string;
  unit: string;
  groupId?: string;
  group?: string;
  hsn: string;
  gstPercent: string;
  purchaseRate: string;
  costRate: string;
  saleRate: string;
  mrp: string;
  minStock: string;
  packing?: string;
  isActive: boolean;
  hasTransactions: boolean;
  openingStock: string;
  updatedAt: string;
}

export interface SimpleMasterDto {
  id: string;
  name?: string;
  code?: string;
}

export interface TaxRateDto {
  id: string;
  percent: string;
  label: string;
  isActive: boolean;
}

export interface RegionTaxRuleDto {
  region: Region;
  taxMode: TaxMode;
  notes: string | null;
}

export interface NumberSeriesDto {
  id: string;
  docType: string;
  financialYearId: string;
  prefix: string;
  format: string;
  padding: number;
  nextNumber: number;
}

export interface AuditLogDto {
  id: string;
  entity: string;
  entityId: string;
  action: string;
  staffName: string | null;
  reason: string | null;
  before: unknown;
  after: unknown;
  createdAt: string;
}
