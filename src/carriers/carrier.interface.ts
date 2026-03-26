import { RateQuote, RateRequest } from '../domain/models';

export interface Carrier {
  /**
   * Stable identifier for the carrier (e.g. "UPS", "FedEx").
   * Used for logging and for building normalized quotes.
   */
  carrierId: string;
  getRates(req: RateRequest): Promise<RateQuote[]>;
}
