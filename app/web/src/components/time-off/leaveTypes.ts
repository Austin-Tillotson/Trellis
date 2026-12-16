// The leave types as the web shows them: their order, names and colours. The values match the
// API's LeaveType and LeaveStatus enums, so generated query types can be passed straight in.

export type LeaveTypeName = 'VACATION' | 'SICK' | 'PERSONAL';
export type LeaveStatusName = 'PENDING' | 'APPROVED' | 'DENIED' | 'CANCELLED';

/** Every type, in the order the API lists balances (and the request form offers them). */
export const LEAVE_TYPES: readonly LeaveTypeName[] = ['VACATION', 'SICK', 'PERSONAL'];

/** Each type's colour, as one of the shared tones (vacation = accent, sick = red, personal = green). */
export type LeaveTone = 'accent' | 'danger' | 'success';

export const LEAVE_TYPE_INFO: Readonly<Record<LeaveTypeName, { name: string; tone: LeaveTone }>> = {
  VACATION: { name: 'Vacation', tone: 'accent' },
  SICK: { name: 'Sick', tone: 'danger' },
  PERSONAL: { name: 'Personal', tone: 'success' },
};
