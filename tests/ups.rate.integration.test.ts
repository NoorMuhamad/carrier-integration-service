import { UPSClient } from '../src/carriers/ups/ups.client';
import nock from 'nock';
import { config } from '../src/core/config';

const tokenUrl = new URL(config.ups.authUrl);
const tokenHost = `${tokenUrl.protocol}//${tokenUrl.host}`;
const tokenPath = tokenUrl.pathname;

const rateUrl = new URL(`${config.ups.baseUrl.replace(/\/+$/, '')}/rating/v1/Rate`);
const rateHost = `${rateUrl.protocol}//${rateUrl.host}`;
const ratePath = rateUrl.pathname;

describe('UPS Rate Integration', () => {
  beforeAll(() => {
    nock.disableNetConnect();
  });

  afterEach(() => {
    nock.cleanAll();
  });

  afterAll(() => {
    nock.enableNetConnect();
  });

  it('builds correct RateRequest and maps RateResponse', async () => {
    const mockTokenResponse = { access_token: 'token-1', expires_in: 3600 };
    const mockRateResponse = {
      RateResponse: {
        RatedShipment: [
          {
            Service: { Code: '03' },
            TotalCharges: { MonetaryValue: '10.00', CurrencyCode: 'USD' },
          },
        ],
      },
    };

    // OAuth token stub
    nock(tokenHost)
      .post(tokenPath)
      .reply(200, mockTokenResponse);

    let receivedBody: any;
    nock(rateHost)
      .post(ratePath, (body) => {
        receivedBody = body;
        return true;
      })
      .reply(200, mockRateResponse);

    const client = new UPSClient();
    const rates = await client.getRates({
      shipper: { countryCode: 'US', postalCode: '10001', city: 'NY', stateProvinceCode: 'NY' },
      recipient: { countryCode: 'US', postalCode: '90001', city: 'LA', stateProvinceCode: 'CA' },
      parcels: [{ weight: 1, length: 10, width: 11, height: 12 }],
      serviceCode: '03',
    });

    expect(rates).toHaveLength(1);
    expect(rates[0].carrier).toBe('UPS');
    expect(rates[0].service).toBe('03');
    expect(rates[0].amount).toBe(10);
    expect(rates[0].currency).toBe('USD');

    // Verify request payload built from domain models
    expect(receivedBody.RateRequest.Request.RequestOption).toBe('Rate');
    expect(receivedBody.RateRequest.Shipment.Shipper.Address.CountryCode).toBe('US');
    expect(receivedBody.RateRequest.Shipment.ShipTo.Address.PostalCode).toBe('90001');

    const shipmentCharge = receivedBody.RateRequest.Shipment.PaymentDetails.ShipmentCharge[0];
    expect(shipmentCharge.Service.Code).toBe('03');

    const pkg = shipmentCharge.Package[0];
    expect(pkg.PackageWeight.UnitOfMeasurement.Code).toBe('KGS');
    expect(pkg.PackageWeight.Weight).toBe('1');
    expect(pkg.Dimensions.UnitOfMeasurement.Code).toBe('CM');
    expect(pkg.Dimensions.Length).toBe('10');
    expect(pkg.Dimensions.Width).toBe('11');
    expect(pkg.Dimensions.Height).toBe('12');
  });

  it('reuses cached OAuth token for subsequent requests', async () => {
    const mockTokenResponse = { access_token: 'token-reuse', expires_in: 3600 };
    const mockRateResponse = {
      RateResponse: { RatedShipment: [{ Service: { Code: '03' }, TotalCharges: { MonetaryValue: '5.50', CurrencyCode: 'USD' } }] },
    };

    let tokenCalls = 0;
    nock(tokenHost)
      .post(tokenPath)
      .reply(() => {
        tokenCalls += 1;
        return [200, mockTokenResponse];
      });

    nock(rateHost)
      .post(ratePath)
      .twice()
      .reply(200, mockRateResponse);

    const client = new UPSClient();

    await client.getRates({
      shipper: { countryCode: 'US', postalCode: '10001', city: 'NY' },
      recipient: { countryCode: 'US', postalCode: '90001', city: 'LA' },
      parcels: [{ weight: 1, length: 10, width: 10, height: 10 }],
    });

    await client.getRates({
      shipper: { countryCode: 'US', postalCode: '10001', city: 'NY' },
      recipient: { countryCode: 'US', postalCode: '90001', city: 'LA' },
      parcels: [{ weight: 1, length: 10, width: 10, height: 10 }],
    });

    expect(tokenCalls).toBe(1);
  });

  it('refreshes OAuth token after expiry', async () => {
    const { config } = await import('../src/core/config');
    config.ups.tokenExpiryBufferMs = 0;

    let nowMs = 1_000;
    const { UpsOAuthClientCredentialsProvider } = await import('../src/carriers/ups/ups.auth');
    const { HttpClient } = await import('../src/core/http');
    const http = new HttpClient();
    const authProvider = new UpsOAuthClientCredentialsProvider(http, () => nowMs);
    const client = new UPSClient(authProvider, http);

    const mockRateResponse = {
      RateResponse: { RatedShipment: [{ Service: { Code: '03' }, TotalCharges: { MonetaryValue: '7.00', CurrencyCode: 'USD' } }] },
    };

    nock(rateHost).post(ratePath).twice().reply(200, mockRateResponse);

    let tokenCalls = 0;
    nock(tokenHost)
      .post(tokenPath)
      .twice()
      .reply(() => {
        tokenCalls += 1;
        const token = tokenCalls === 1 ? 'token-1' : 'token-2';
        return [200, { access_token: token, expires_in: 1 }];
      });

    await client.getRates({
      shipper: { countryCode: 'US', postalCode: '10001', city: 'NY' },
      recipient: { countryCode: 'US', postalCode: '90001', city: 'LA' },
      parcels: [{ weight: 1, length: 10, width: 10, height: 10 }],
    });

    // Advance beyond expiry
    nowMs = 3_000;

    await client.getRates({
      shipper: { countryCode: 'US', postalCode: '10001', city: 'NY' },
      recipient: { countryCode: 'US', postalCode: '90001', city: 'LA' },
      parcels: [{ weight: 1, length: 10, width: 10, height: 10 }],
    });

    expect(tokenCalls).toBe(2);
  });

  it('returns structured error for OAuth auth failures', async () => {
    const mockTokenError = { error: 'invalid_client' };

    nock(tokenHost)
      .post(tokenPath)
      .reply(401, mockTokenError);

    const client = new UPSClient();

    await expect(
      client.getRates({
        shipper: { countryCode: 'US', postalCode: '10001', city: 'NY' },
        recipient: { countryCode: 'US', postalCode: '90001', city: 'LA' },
        parcels: [{ weight: 1, length: 10, width: 10, height: 10 }],
      })
    ).rejects.toMatchObject({
      code: 'UPS_AUTH_FAILED',
      status: 401,
    });
  });

  it('returns structured error for UPS rate limiting (429)', async () => {
    nock(tokenHost)
      .post(tokenPath)
      .reply(200, { access_token: 'token', expires_in: 3600 });

    nock(rateHost)
      .post(ratePath)
      .reply(429, { errors: [{ message: 'Rate Limit Exceeded' }] });

    const client = new UPSClient();

    await expect(
      client.getRates({
        shipper: { countryCode: 'US', postalCode: '10001', city: 'NY' },
        recipient: { countryCode: 'US', postalCode: '90001', city: 'LA' },
        parcels: [{ weight: 1, length: 10, width: 10, height: 10 }],
      })
    ).rejects.toMatchObject({
      code: 'UPS_RATE_LIMITED',
      status: 429,
    });
  });

  it('returns structured error for malformed UPS responses', async () => {
    nock(tokenHost)
      .post(tokenPath)
      .reply(200, { access_token: 'token', expires_in: 3600 });

    nock(rateHost)
      .post(ratePath)
      .reply(200, { RateResponse: { RatedShipment: { not: 'an array' } } });

    const client = new UPSClient();

    await expect(
      client.getRates({
        shipper: { countryCode: 'US', postalCode: '10001', city: 'NY' },
        recipient: { countryCode: 'US', postalCode: '90001', city: 'LA' },
        parcels: [{ weight: 1, length: 10, width: 10, height: 10 }],
      })
    ).rejects.toMatchObject({
      code: 'UPS_MALFORMED_RESPONSE',
    });
  });

  it('returns structured error for malformed JSON from UPS', async () => {
    nock(tokenHost)
      .post(tokenPath)
      .reply(200, { access_token: 'token', expires_in: 3600 });

    nock(rateHost)
      .post(ratePath)
      .reply(200, '{ this is not valid JSON', { 'Content-Type': 'application/json' });

    const client = new UPSClient();

    await expect(
      client.getRates({
        shipper: { countryCode: 'US', postalCode: '10001', city: 'NY' },
        recipient: { countryCode: 'US', postalCode: '90001', city: 'LA' },
        parcels: [{ weight: 1, length: 10, width: 10, height: 10 }],
      })
    ).rejects.toMatchObject({
      code: 'UPS_MALFORMED_RESPONSE',
    });
  });

  it('returns structured error for timeouts', async () => {
    const { config } = await import('../src/core/config');
    config.ups.httpTimeoutMs = 10;

    nock(tokenHost)
      .post(tokenPath)
      .reply(200, { access_token: 'token', expires_in: 3600 });

    nock(rateHost)
      .post(ratePath)
      .delay(50)
      .reply(200, {
        RateResponse: { RatedShipment: [{ Service: { Code: '03' }, TotalCharges: { MonetaryValue: '10.00', CurrencyCode: 'USD' } }] },
      });

    const client = new UPSClient();

    await expect(
      client.getRates({
        shipper: { countryCode: 'US', postalCode: '10001', city: 'NY' },
        recipient: { countryCode: 'US', postalCode: '90001', city: 'LA' },
        parcels: [{ weight: 1, length: 10, width: 10, height: 10 }],
      })
    ).rejects.toMatchObject({
      code: 'UPS_TIMEOUT',
    });
  });
});