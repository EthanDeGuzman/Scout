import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AIProvider } from '../../../../src/ai/ai-provider.interface';
import { HealthService } from '../../../../src/modules/health/health.service';

describe('HealthService', () => {
  let query: jest.Mock;
  let checkHealth: jest.Mock;
  let service: HealthService;

  beforeEach(() => {
    query = jest.fn();
    checkHealth = jest.fn();
    service = new HealthService(
      { query } as unknown as DataSource,
      {
        checkHealth,
      } as unknown as AIProvider,
    );
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('returns true when SELECT 1 succeeds', async () => {
    query.mockResolvedValue([{ '?column?': 1 }]);

    await expect(service.checkDatabase()).resolves.toBe(true);
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('returns false when the query fails', async () => {
    query.mockRejectedValue(new Error('connection refused'));

    await expect(service.checkDatabase()).resolves.toBe(false);
  });

  it('returns false when the query hangs past the timeout', async () => {
    jest.useFakeTimers();
    query.mockReturnValue(new Promise(() => {})); // never settles

    const result = service.checkDatabase();
    await jest.advanceTimersByTimeAsync(2000);

    await expect(result).resolves.toBe(false);
  });

  it('reports the AI provider status', async () => {
    checkHealth.mockResolvedValue('model_missing');

    await expect(service.checkAi()).resolves.toBe('model_missing');
  });
});
