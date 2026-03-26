# UPS Rating Integration (TypeScript)

Backend/service-layer module that wraps the UPS Rating API and returns normalized shipping rate quotes.

## What this repo implements

- Rate shopping: accept a normalized domain `RateRequest` and return `RateQuote[]`.
- UPS OAuth 2.0 client-credentials: cached token acquisition with retry behavior around expiry.
- Runtime validation and structured error handling so invalid input or malformed upstream responses fail safely.
- Integration tests using `nock` with realistic stubbed OAuth + rating payloads.

## Architecture (by responsibility)

- Domain models: `src/domain/models.ts` (`RateRequest`, `RateQuote`, `Address`, `Parcel`)
- Validation: `src/core/validation.ts`
- HTTP + errors: `src/core/http.ts` and `src/core/errors.ts`
- Carrier boundary: `src/carriers/carrier.interface.ts` (`getRates(req: RateRequest): Promise<RateQuote[]>`)
- Orchestration/aggregation: `src/services/rate.service.ts`
- UPS implementation: `src/carriers/ups/`
  - `ups.auth.ts`: token provider
  - `ups.mapper.ts`: domain <-> UPS payload mapping
  - `ups.client.ts`: rate-shopping flow (map -> call -> parse -> map errors)

## Prerequisites

- Node.js
- pnpm

## Install

```bash
pnpm install
```

## Configure

Copy the environment template and fill in values if you want to run against UPS:

```bash
cp .env.example .env
```

Note: the test suite uses `nock`, so real UPS credentials are not required for `pnpm test`.

## Run Tests

```bash
pnpm test
```

## Run the Example Server (local)

There is a small Express endpoint wired in `src/app.ts`:

- `POST /rates`

Start locally (development-only):

```bash
pnpm exec ts-node-dev --respawn --transpile-only src/app.ts
```

Example request body (domain `RateRequest`):

```json
{
  "shipper": { "countryCode": "US", "postalCode": "10001", "city": "NY" },
  "recipient": { "countryCode": "US", "postalCode": "90001", "city": "LA" },
  "parcels": [{ "weight": 1, "length": 10, "width": 10, "height": 10 }],
  "serviceCode": "03"
}
```

## Extending to Other Carriers

`RateService` already supports multiple carriers by aggregating quotes from an array of `Carrier` implementations.

To add a new carrier (FedEx/USPS/DHL or others):

1. Create `src/carriers/<carrier>/`.
2. Implement `<carrier>.client.ts` (provider API call) and `<carrier>.mapper.ts` (map `RateRequest` <-> provider payloads).
3. (Optional) Implement `<carrier>.auth.ts` if authentication is required.
4. Register the carrier when constructing `RateService` in `src/app.ts`.

Example wiring:

```ts
const rateService = new RateService([ups, fedex /*, usps, dhl */]);
```

The external API payload remains the same domain `RateRequest`—carrier-specific details stay inside the carrier module.
