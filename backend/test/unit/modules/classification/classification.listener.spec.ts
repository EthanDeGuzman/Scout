import { Logger } from '@nestjs/common';
import { EmailsSyncedEvent } from '../../../../src/common/events/emails-synced.event';
import { ClassificationListener } from '../../../../src/modules/classification/classification.listener';
import {
  ClassificationService,
  ClassifyPendingSummary,
} from '../../../../src/modules/classification/classification.service';

const summary = (found: number): ClassifyPendingSummary => ({
  found,
  classified: found,
  failed: 0,
});

/** A promise we resolve by hand, to hold a batch open. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('ClassificationListener', () => {
  const classifyPending = jest.fn();
  let listener: ClassificationListener;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    classifyPending.mockResolvedValue(summary(2));
    listener = new ClassificationListener({
      classifyPending,
    } as unknown as ClassificationService);
  });

  afterEach(() => jest.restoreAllMocks());

  it('classifies the pending emails of the user whose sync finished', async () => {
    await listener.handleEmailsSynced(new EmailsSyncedEvent('user-1', 2));

    expect(classifyPending).toHaveBeenCalledTimes(1);
    expect(classifyPending).toHaveBeenCalledWith('user-1');
  });

  it('runs a second batch when a sync finishes during the first, and only one more', async () => {
    const first = deferred<ClassifyPendingSummary>();
    classifyPending
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(summary(1));

    const running = listener.handleEmailsSynced(
      new EmailsSyncedEvent('user-1', 1),
    );
    await tick();
    // Two more syncs finish while the first batch is still working.
    await listener.handleEmailsSynced(new EmailsSyncedEvent('user-1', 1));
    await listener.handleEmailsSynced(new EmailsSyncedEvent('user-1', 1));
    expect(classifyPending).toHaveBeenCalledTimes(1); // never two at once

    first.resolve(summary(1));
    await running;

    expect(classifyPending).toHaveBeenCalledTimes(2);
  });

  it('never runs two batches at the same time for one user', async () => {
    let active = 0;
    let maxActive = 0;
    classifyPending.mockImplementation(async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      await tick();
      active--;
      return summary(1);
    });

    await Promise.all([
      listener.handleEmailsSynced(new EmailsSyncedEvent('user-1', 1)),
      listener.handleEmailsSynced(new EmailsSyncedEvent('user-1', 1)),
      listener.handleEmailsSynced(new EmailsSyncedEvent('user-1', 1)),
    ]);

    expect(maxActive).toBe(1);
  });

  it('does not make one user wait for another', async () => {
    const first = deferred<ClassifyPendingSummary>();
    classifyPending.mockReturnValueOnce(first.promise);

    const running = listener.handleEmailsSynced(
      new EmailsSyncedEvent('user-1', 1),
    );
    await tick();
    await listener.handleEmailsSynced(new EmailsSyncedEvent('user-2', 1));

    expect(classifyPending).toHaveBeenCalledWith('user-2');
    first.resolve(summary(1));
    await running;
  });

  it('logs and swallows an error, leaving the emails pending', async () => {
    classifyPending.mockRejectedValue(new Error('AI service is unavailable'));

    await expect(
      listener.handleEmailsSynced(new EmailsSyncedEvent('user-1', 1)),
    ).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('AI service is unavailable'),
    );
  });

  it('can run again after an error', async () => {
    classifyPending
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(summary(1));

    await listener.handleEmailsSynced(new EmailsSyncedEvent('user-1', 1));
    await listener.handleEmailsSynced(new EmailsSyncedEvent('user-1', 1));

    expect(classifyPending).toHaveBeenCalledTimes(2);
  });

  it('does not repeat the batch forever when nothing new arrives', async () => {
    await listener.handleEmailsSynced(new EmailsSyncedEvent('user-1', 0));

    expect(classifyPending).toHaveBeenCalledTimes(1);
  });
});
