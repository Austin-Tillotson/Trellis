import { graphql } from '../../gql';

/** The signed-in person's balances for this year, in the order VACATION, SICK, PERSONAL. */
export const MyLeaveBalancesQuery = graphql(`
  query MyLeaveBalances {
    myLeaveBalances {
      type
      year
      allowance
      used
      pending
      remaining
    }
  }
`);

/** The fields a row of My requests shows. */
export const MyLeaveRequestFields = graphql(`
  fragment MyLeaveRequestFields on LeaveRequest {
    id
    type
    startDate
    endDate
    startsMidday
    endsMidday
    days
    note
    status
    approver {
      id
      preferredFirstName
    }
    decidedBy {
      id
      displayName
    }
    decisionNote
    cancelledAt
    submittedAt
    canCancel
  }
`);

/** The signed-in person's requests, in every status: upcoming, past or all. */
export const MyLeaveRequestsQuery = graphql(`
  query MyLeaveRequests($when: LeaveRequestsWhen!) {
    myLeaveRequests(when: $when) {
      ...MyLeaveRequestFields
    }
  }
`);

/** Company holidays between two dates, inclusive, sorted by date. */
export const HolidaysQuery = graphql(`
  query Holidays($from: Date!, $to: Date!) {
    holidays(from: $from, to: $to) {
      id
      date
      name
    }
  }
`);

/**
 * How many requests wait on the signed-in person, for the Approvals tab's count. Only asked for
 * people who see that tab.
 */
export const PendingApprovalCountQuery = graphql(`
  query PendingApprovalCount {
    pendingApprovalCount
  }
`);

/** Cancels one of the signed-in person's pending requests. */
export const CancelTimeOffRequestMutation = graphql(`
  mutation CancelTimeOffRequest($id: ID!) {
    cancelTimeOffRequest(id: $id) {
      ...MyLeaveRequestFields
    }
  }
`);
