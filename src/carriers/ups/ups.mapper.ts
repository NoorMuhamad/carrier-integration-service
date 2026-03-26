import { RateQuote, RateRequest } from '../../domain/models';
import { AppError } from '../../core/errors';

function toNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) return Number(val);
  return undefined;
}

function addressToUpsAddress(address: RateRequest['shipper']): any {
  const addressLines =
    address.addressLines && address.addressLines.length > 0
      ? address.addressLines
      : [
          // UPS expects non-empty AddressLine entries in most practical payloads.
          // We fall back to city so the request stays structurally valid.
          `${address.city}`,
        ];

  const upsAddress: any = {
    AddressLine: addressLines,
    City: address.city,
    PostalCode: address.postalCode,
    CountryCode: address.countryCode,
  };

  if (address.stateProvinceCode) {
    upsAddress.StateProvinceCode = address.stateProvinceCode;
  }

  return upsAddress;
}

function parcelToUpsPackage(parcel: RateRequest['parcels'][number]): any {
  return {
    PackagingType: {
      Code: '02',
      Description: 'Packaging',
    },
    Dimensions: {
      UnitOfMeasurement: {
        Code: 'CM',
        Description: 'Centimeters',
      },
      Length: parcel.length.toString(),
      Width: parcel.width.toString(),
      Height: parcel.height.toString(),
    },
    PackageWeight: {
      UnitOfMeasurement: {
        Code: 'KGS',
        Description: 'Kilograms',
      },
      Weight: parcel.weight.toString(),
    },
  };
}

export function mapToUpsRequest(req: RateRequest): unknown {
  const serviceCode = req.serviceCode ?? '03';
  const numOfPieces = req.parcels.length.toString();
  const customerContext = `${req.shipper.postalCode}-${req.recipient.postalCode}-${req.parcels.length}`;

  return {
    RateRequest: {
      Request: {
        RequestOption: 'Rate',
        SubVersion: '2409',
        TransactionReference: {
          CustomerContext: customerContext,
        },
      },
      Shipment: {
        Shipper: {
          Name: req.shipper.city,
          ShipperNumber: '',
          Address: addressToUpsAddress(req.shipper),
        },
        ShipTo: {
          Name: req.recipient.city,
          Address: addressToUpsAddress(req.recipient),
        },
        PaymentDetails: {
          ShipmentCharge: [
            {
              Type: '01',
              BillShipper: {
                AccountNumber: '',
              },
              Service: {
                Code: serviceCode,
                Description: '',
              },
              NumOfPieces: numOfPieces,
              Package: req.parcels.map(parcelToUpsPackage),
            },
          ],
        },
      },
    },
  };
}

function parseEstimatedDays(service: any): number | undefined {
  // Best-effort mapping (UPS returns transit time info under TimeInTransit for some subversions).
  const t = service?.TimeInTransit;
  const businessDays = toNumber(t?.BusinessTransitDays);
  if (businessDays !== undefined) return businessDays;
  const transitDays = toNumber(t?.TransitDays);
  if (transitDays !== undefined) return transitDays;
  return undefined;
}

export function mapFromUpsResponse(data: unknown): RateQuote[] {
  const obj = data as any;
  const wrapper = obj?.RateResponse ?? obj;
  const ratedShipments = wrapper?.RatedShipment;

  if (!Array.isArray(ratedShipments)) {
    throw new AppError('Invalid UPS response shape', 'UPS_MALFORMED_RESPONSE', 502, { ratedShipments });
  }

  return ratedShipments.map((s: any): RateQuote => {
    const serviceCode = s?.Service?.Code;
    const currency = s?.TotalCharges?.CurrencyCode;
    const monetaryValue = toNumber(s?.TotalCharges?.MonetaryValue);

    if (!serviceCode || !currency || monetaryValue === undefined) {
      throw new AppError('Invalid UPS response data', 'UPS_MALFORMED_RESPONSE', 502, { shipment: s });
    }

    return {
      carrier: 'UPS',
      service: String(serviceCode),
      amount: monetaryValue,
      currency: String(currency),
      estimatedDays: parseEstimatedDays(s),
    };
  });
}