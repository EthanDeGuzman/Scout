import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateJobRequestDto } from './create-job-request.dto';

// Every field optional, with the same validation and transforms as create.
// Omitted = unchanged. Send null on an optional text field to clear it.
// sourceEmailId is set at creation and can't be changed.
export class UpdateJobRequestDto extends PartialType(
  OmitType(CreateJobRequestDto, ['sourceEmailId'] as const),
) {}
