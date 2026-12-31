// # Per-company default values for Sales Addons (Transport, Freight & Other Charges)
// Stored locally per company so defaults auto-fill new bills without altering
// existing database records or backend GST / accounting calculations.

export interface AddonDefaults {
  defaultFreight: string;
  defaultOtherCharges: string;
  dispatchedThrough: string;
  vehicleNo: string;
  termsOfPayment: string;
  deliveryNote: string;
  autoFillFromParty: boolean;
}

export const EMPTY_ADDON_DEFAULTS: AddonDefaults = {
  defaultFreight: '0',
  defaultOtherCharges: '0',
  dispatchedThrough: '',
  vehicleNo: '',
  termsOfPayment: '',
  deliveryNote: '',
  autoFillFromParty: true,
};

function storageKey(company?: string | null): string {
  return `ubi_addon_defaults_${(company ?? 'DEFAULT').toUpperCase()}`;
}

export function loadAddonDefaults(company?: string | null): AddonDefaults {
  try {
    const raw = window.localStorage.getItem(storageKey(company));
    if (!raw) return { ...EMPTY_ADDON_DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<AddonDefaults>;
    return {
      defaultFreight: typeof parsed.defaultFreight === 'string' && parsed.defaultFreight.trim() !== '' ? parsed.defaultFreight : '0',
      defaultOtherCharges:
        typeof parsed.defaultOtherCharges === 'string' && parsed.defaultOtherCharges.trim() !== '' ? parsed.defaultOtherCharges : '0',
      dispatchedThrough: typeof parsed.dispatchedThrough === 'string' ? parsed.dispatchedThrough : '',
      vehicleNo: typeof parsed.vehicleNo === 'string' ? parsed.vehicleNo : '',
      termsOfPayment: typeof parsed.termsOfPayment === 'string' ? parsed.termsOfPayment : '',
      deliveryNote: typeof parsed.deliveryNote === 'string' ? parsed.deliveryNote : '',
      autoFillFromParty: parsed.autoFillFromParty !== false,
    };
  } catch {
    return { ...EMPTY_ADDON_DEFAULTS };
  }
}

export function saveAddonDefaults(company: string | null | undefined, next: AddonDefaults): void {
  try {
    window.localStorage.setItem(storageKey(company), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

const INDIA_STATE_NAMES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

export function formatPlaceOfSupply(stateCode?: string | null): string {
  const code = (stateCode ?? '').trim();
  if (!code) return '';
  const name = INDIA_STATE_NAMES[code];
  return name ? `${name} (${code})` : code;
}
