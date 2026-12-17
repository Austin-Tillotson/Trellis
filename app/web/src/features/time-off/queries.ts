import { graphql } from '../../gql';
import { ViewerQuery } from '../viewer/queries';

/**
 * The signed-in person's balances for a year (this year when left out), in the order VACATION,
 * SICK, PERSONAL. Cached per year.
 */
export const MyLeaveBalancesQuery = graphql(`
  query MyLeaveBalances($year: Int) {
    myLeaveBalances(year: $year) {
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

/** Cancels one of the signed-in person's pending requests. */
export const CancelTimeOffRequestMutation = graphql(`
  mutation CancelTimeOffRequest($id: ID!) {
    cancelTimeOffRequest(id: $id) {
      ...MyLeaveRequestFields
    }
  }
`);

/**
 * Who the signed-in person's requests go to: their manager (the API's approver), for the note's
 * placeholder before the preview has run. Null for the CEO, whose requests are approved
 * automatically.
 */
export const RequestApproverQuery = graphql(`
  query RequestApprover {
    me {
      id
      manager {
        id
        preferredFirstName
        displayName
      }
    }
  }
`);

/** What a request would cost and whether it's allowed, without saving it. */
export const LeaveRequestPreviewQuery = graphql(`
  query LeaveRequestPreview($input: LeaveRequestInput!) {
    leaveRequestPreview(input: $input) {
      days
      holidays {
        id
        date
        name
      }
      remainingAfter
      teammatesOut {
        id
        employee {
          id
          displayName
        }
        startDate
        endDate
      }
      approver {
        id
        preferredFirstName
        displayName
      }
      problems {
        field
        message
      }
    }
  }
`);

/** Sends a request: pending for the approver, or approved straight away when there is none. */
export const RequestTimeOffMutation = graphql(`
  mutation RequestTimeOff($input: LeaveRequestInput!) {
    requestTimeOff(input: $input) {
      ...MyLeaveRequestFields
      approver {
        id
        preferredFirstName
        displayName
      }
    }
  }
`);

/** The fields an approval card shows: who, what, their note and what approving would mean. */
export const ApprovalFields = graphql(`
  fragment ApprovalFields on LeaveRequest {
    id
    employee {
      id
      preferredFirstName
      displayName
      initials
      avatarColor
    }
    type
    startDate
    endDate
    startsMidday
    endsMidday
    days
    note
    submittedAt
    impact {
      remainingAfter
      allowance
      busiestDate
      teamIn
      teamSize
      overlapsYourLeave
    }
  }
`);

/** Pending requests waiting on the signed-in person, oldest first. */
export const ApprovalQueueQuery = graphql(`
  query ApprovalQueue {
    approvalQueue {
      ...ApprovalFields
    }
  }
`);

/** The signed-in person's latest decisions, newest first (the API's default of 10). */
export const RecentDecisionsQuery = graphql(`
  query RecentDecisions {
    recentDecisions {
      id
      employee {
        id
        displayName
        initials
        avatarColor
      }
      type
      startDate
      endDate
      status
      decidedAt
    }
  }
`);

/** Approves a request waiting on the signed-in person, with no note. */
export const ApproveTimeOffRequestMutation = graphql(`
  mutation ApproveTimeOffRequest($id: ID!) {
    approveTimeOffRequest(id: $id) {
      id
      status
    }
  }
`);

/** Denies a request waiting on the signed-in person; the reason is required. */
export const DenyTimeOffRequestMutation = graphql(`
  mutation DenyTimeOffRequest($id: ID!, $reason: String!) {
    denyTimeOffRequest(id: $id, reason: $reason) {
      id
      status
    }
  }
`);

/** The queries a decision changes: the queue, Recently decided and the count (in the viewer). */
export const AFTER_DECISION = [ApprovalQueueQuery, RecentDecisionsQuery, ViewerQuery];
