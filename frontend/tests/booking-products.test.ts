import { afterEach, expect, it, vi } from 'vitest';
import { apiClient } from '../src/lib/axios';
import { fetchTicketProducts } from '../src/features/booking/api';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('loads day, week and month passes with their published prices for booking', async () => {
  vi.stubEnv('VITE_PRODUCT_CODE_SINGLE', 'SINGLE_TRIP');
  vi.stubEnv('VITE_PRODUCT_CODE_DAY', 'DAY');
  vi.stubEnv('VITE_PRODUCT_CODE_WEEK', 'WEEK');
  vi.stubEnv('VITE_PRODUCT_CODE_MONTHLY', 'MONTH');
  const getSpy = vi.spyOn(apiClient, 'get');
  for (const [code, amount] of [['DAY', 30000], ['WEEK', 150000], ['MONTH', 500000]] as const) {
    getSpy.mockResolvedValueOnce({
      data: { product: { id: code, code, name: code, productType: code }, baseAmountMinor: amount },
    });
  }

  const products = await fetchTicketProducts();

  expect(products.map((product) => product.type)).toEqual(['SINGLE_TRIP', 'DAY', 'WEEK', 'MONTH']);
  expect(products.slice(1).map((product) => product.basePriceMinor)).toEqual([30000, 150000, 500000]);
  expect(getSpy).toHaveBeenCalledTimes(3);
});
