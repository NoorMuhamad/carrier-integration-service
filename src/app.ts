import { RateService } from './services/rate.service';
import { UPSClient } from './carriers/ups/ups.client';
import express from 'express';

const app = express();
app.use(express.json());

const ups = new UPSClient();
const rateService = new RateService([ups]);

app.post('/rates', async (req, res) => {
  try {
    const rates = await rateService.getRates(req.body);
    res.json(rates);
  } catch (e: any) {
    const status = typeof e?.status === 'number' ? e.status : 500;
    if (typeof e?.toJSON === 'function') {
      res.status(status).json(e.toJSON());
      return;
    }
    res.status(status).json({ error: { message: e?.message ?? 'Unknown error', code: e?.code } });
  }
});

app.listen(3000, () => console.log('Server running'));