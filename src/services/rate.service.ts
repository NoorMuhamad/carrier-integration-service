import { Carrier } from '../carriers/carrier.interface';
import { RateQuote, RateRequest } from '../domain/models';
import { parseRateRequest } from '../core/validation';

export class RateService {
  constructor(private readonly carriers: Carrier[]) {}

  async getRates(req: unknown): Promise<RateQuote[]> {
    const parsed = parseRateRequest(req);
    return (await Promise.all(this.carriers.map(c => c.getRates(parsed as RateRequest)))).flat();
  }
}