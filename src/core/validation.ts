import { AppError } from './errors';

export type ValidationIssue = {
  path: string;
  message: string;
};


function toFiniteNumber(n: unknown): number | undefined {
  if (typeof n === 'number' && Number.isFinite(n)) return n;
  if (typeof n === 'string' && n.trim() !== '' && Number.isFinite(Number(n))) return Number(n);
  return undefined;
}

function collectIssues(issues: ValidationIssue[], path: string, condition: boolean, message: string) {
  if (!condition) issues.push({ path, message });
}

export function parseAddress(input: unknown): {
  countryCode: string;
  postalCode: string;
  city: string;
  stateProvinceCode?: string;
  addressLines?: string[];
} {
  const issues: ValidationIssue[] = [];
  const obj = input as Record<string, unknown> | null;

  if (!obj || typeof obj !== 'object') {
    throw new AppError('Invalid address', 'INVALID_REQUEST', 400, { issues: [{ path: '', message: 'Expected object' }] });
  }

  const countryCode = typeof obj.countryCode === 'string' ? obj.countryCode.trim() : '';
  const postalCode = typeof obj.postalCode === 'string' ? obj.postalCode.trim() : '';
  const city = typeof obj.city === 'string' ? obj.city.trim() : '';
  const stateProvinceCode = typeof obj.stateProvinceCode === 'string' ? obj.stateProvinceCode.trim() : undefined;

  collectIssues(issues, 'countryCode', countryCode.length >= 2, 'countryCode must be a non-empty string');
  collectIssues(issues, 'postalCode', postalCode.length >= 1, 'postalCode must be a non-empty string');
  collectIssues(issues, 'city', city.length >= 1, 'city must be a non-empty string');

  const addressLinesRaw = obj.addressLines;
  let addressLines: string[] | undefined = undefined;
  if (addressLinesRaw !== undefined) {
    if (!Array.isArray(addressLinesRaw) || addressLinesRaw.some(v => typeof v !== 'string' || v.trim() === '')) {
      issues.push({ path: 'addressLines', message: 'addressLines must be a string array' });
    } else {
      addressLines = addressLinesRaw.map(v => v.trim());
    }
  }

  if (issues.length) {
    throw new AppError('Invalid address', 'INVALID_REQUEST', 400, { issues });
  }

  return {
    countryCode,
    postalCode,
    city,
    ...(stateProvinceCode ? { stateProvinceCode } : {}),
    ...(addressLines ? { addressLines } : {}),
  };
}

export function parseParcel(input: unknown): {
  weight: number;
  length: number;
  width: number;
  height: number;
} {
  const issues: ValidationIssue[] = [];
  const obj = input as Record<string, unknown> | null;
  if (!obj || typeof obj !== 'object') {
    throw new AppError('Invalid parcel', 'INVALID_REQUEST', 400, { issues: [{ path: '', message: 'Expected object' }] });
  }

  const weight = toFiniteNumber(obj.weight);
  const length = toFiniteNumber(obj.length);
  const width = toFiniteNumber(obj.width);
  const height = toFiniteNumber(obj.height);

  collectIssues(issues, 'weight', typeof weight === 'number' && weight > 0, 'weight must be a positive number (kg)');
  collectIssues(issues, 'length', typeof length === 'number' && length > 0, 'length must be a positive number (cm)');
  collectIssues(issues, 'width', typeof width === 'number' && width > 0, 'width must be a positive number (cm)');
  collectIssues(issues, 'height', typeof height === 'number' && height > 0, 'height must be a positive number (cm)');

  if (issues.length) {
    throw new AppError('Invalid parcel', 'INVALID_REQUEST', 400, { issues });
  }

  return { weight: weight as number, length: length as number, width: width as number, height: height as number };
}

export function parseRateRequest(input: unknown): {
  shipper: ReturnType<typeof parseAddress>;
  recipient: ReturnType<typeof parseAddress>;
  parcels: Array<ReturnType<typeof parseParcel>>;
  serviceCode?: string;
} {
  const issues: ValidationIssue[] = [];
  const obj = input as Record<string, unknown> | null;

  if (!obj || typeof obj !== 'object') {
    throw new AppError('Invalid rate request', 'INVALID_REQUEST', 400, { issues: [{ path: '', message: 'Expected object' }] });
  }

  const shipperVal = obj.shipper;
  const recipientVal = obj.recipient;
  const parcelsVal = obj.parcels;
  const serviceCodeVal = obj.serviceCode;

  let shipper: ReturnType<typeof parseAddress> | undefined;
  let recipient: ReturnType<typeof parseAddress> | undefined;
  try {
    shipper = parseAddress(shipperVal);
  } catch (e: any) {
    issues.push({ path: 'shipper', message: e?.message || 'Invalid shipper' });
  }

  try {
    recipient = parseAddress(recipientVal);
  } catch (e: any) {
    issues.push({ path: 'recipient', message: e?.message || 'Invalid recipient' });
  }

  if (!Array.isArray(parcelsVal) || parcelsVal.length === 0) {
    issues.push({ path: 'parcels', message: 'parcels must be a non-empty array' });
  }

  let parcels: Array<ReturnType<typeof parseParcel>> = [];
  if (Array.isArray(parcelsVal)) {
    for (let i = 0; i < parcelsVal.length; i++) {
      try {
        parcels.push(parseParcel(parcelsVal[i]));
      } catch (e: any) {
        issues.push({ path: `parcels[${i}]`, message: e?.message || 'Invalid parcel' });
      }
    }
  }

  let serviceCode: string | undefined;
  if (serviceCodeVal !== undefined) {
    if (typeof serviceCodeVal !== 'string' || serviceCodeVal.trim() === '') {
      issues.push({ path: 'serviceCode', message: 'serviceCode must be a non-empty string when provided' });
    } else {
      serviceCode = serviceCodeVal.trim();
    }
  }

  if (issues.length) {
    throw new AppError('Invalid rate request', 'INVALID_REQUEST', 400, { issues });
  }

  return {
    shipper: shipper as ReturnType<typeof parseAddress>,
    recipient: recipient as ReturnType<typeof parseAddress>,
    parcels,
    ...(serviceCode ? { serviceCode } : {}),
  };
}

