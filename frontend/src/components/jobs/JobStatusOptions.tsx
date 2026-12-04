import { NativeSelectOption } from "@/components/ui/native-select";
import { JOB_STATUS_VALUES, JOB_STATUSES } from "@/domain/jobStatus";

// One <option> per job status, in pipeline order. Goes inside a NativeSelect.
export function JobStatusOptions() {
  return JOB_STATUS_VALUES.map((status) => (
    <NativeSelectOption key={status} value={status}>
      {JOB_STATUSES[status].label}
    </NativeSelectOption>
  ));
}
