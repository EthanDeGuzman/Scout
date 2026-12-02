import { EmailsSyncedEvent } from '../../../../src/common/events/emails-synced.event';
import { ClassificationListener } from '../../../../src/modules/classification/classification.listener';
import { ClassificationService } from '../../../../src/modules/classification/classification.service';

describe('ClassificationListener', () => {
  it('runs the pending batch for the user whose sync finished', async () => {
    const runPending = jest.fn().mockResolvedValue(undefined);
    const listener = new ClassificationListener({
      runPending,
    } as unknown as ClassificationService);

    await listener.handleEmailsSynced(new EmailsSyncedEvent('user-1', 2));

    expect(runPending).toHaveBeenCalledTimes(1);
    expect(runPending).toHaveBeenCalledWith('user-1');
  });
});
