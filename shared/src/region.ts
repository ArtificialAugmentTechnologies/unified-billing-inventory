export const REGIONS = ['PRIMARY', 'SECONDARY', 'THIRD'] as const;
export type Region = (typeof REGIONS)[number];

export const TAX_MODES = ['CGST_SGST', 'IGST', 'EXEMPT'] as const;
export type TaxMode = (typeof TAX_MODES)[number];

/** Company home state: Tamil Nadu (GST state code 33). */
export const HOME_STATE_CODE = '33';

/**
 * BR-06: Primary = inside Tamil Nadu, Secondary = another Indian state, Third = outside India.
 * The home state code is a parameter so it is not hardcoded in callers.
 */
export function deriveRegion(
  country: string,
  stateCode: string | null | undefined,
  homeStateCode: string = HOME_STATE_CODE,
): Region {
  if (country.trim().toUpperCase() !== 'INDIA') return 'THIRD';
  return stateCode === homeStateCode ? 'PRIMARY' : 'SECONDARY';
}

/** Default mapping seeded into RegionTaxRule (pending CA confirmation, Q-07). */
export const DEFAULT_REGION_TAX_MODE: Record<Region, TaxMode> = {
  PRIMARY: 'CGST_SGST',
  SECONDARY: 'IGST',
  THIRD: 'EXEMPT',
};
