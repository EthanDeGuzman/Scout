import { NotFoundException } from '@nestjs/common';
import { PutProfileRequestDto } from '../../../../src/modules/profile/dto/put-profile-request.dto';
import { ProfileResponseDto } from '../../../../src/modules/profile/dto/profile-response.dto';
import { ProfileRepository } from '../../../../src/modules/profile/profile.repository';
import { ProfileService } from '../../../../src/modules/profile/profile.service';
import { ReplyTone } from '../../../../src/modules/profile/reply-tone.enum';

const profile: ProfileResponseDto = {
  id: 'p1',
  fullName: 'Alex Doe',
  currentTitle: 'Engineer',
  yearsExperience: 4,
  summary: 'Backend engineer.',
  skills: ['TypeScript'],
  preferredTitles: [],
  preferredLocations: [],
  preferredTone: ReplyTone.PROFESSIONAL,
  updatedAt: new Date(),
};

describe('ProfileService', () => {
  let findByUser: jest.Mock;
  let upsert: jest.Mock;
  let service: ProfileService;

  beforeEach(() => {
    findByUser = jest.fn();
    upsert = jest.fn();
    service = new ProfileService({
      findByUser,
      upsert,
    } as unknown as ProfileRepository);
  });

  it('returns the profile', async () => {
    findByUser.mockResolvedValue(profile);

    await expect(service.get('u1')).resolves.toBe(profile);
    expect(findByUser).toHaveBeenCalledWith('u1');
  });

  it('throws NotFoundException when there is no profile', async () => {
    findByUser.mockResolvedValue(null);

    await expect(service.get('u1')).rejects.toThrow(NotFoundException);
  });

  it('saves through the repository on put', async () => {
    upsert.mockResolvedValue(profile);
    const dto = { fullName: 'Alex Doe' } as PutProfileRequestDto;

    await expect(service.put('u1', dto)).resolves.toBe(profile);
    expect(upsert).toHaveBeenCalledWith('u1', dto);
  });
});
