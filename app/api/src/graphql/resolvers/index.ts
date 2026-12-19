// Combines each feature's resolvers into the single map Apollo Server needs.
// Add a feature by importing its resolvers and spreading them into the matching root type.
import type { Resolvers } from '../../generated/resolvers-types';
import { adminResolvers } from './admin';
import { announcementResolvers } from './announcements';
import { employeeResolvers } from './employee';
import { healthResolvers } from './health';
import { meResolvers } from './me';
import { profileResolvers } from './profile';
import { timeOffResolvers } from './time-off';
import { DateScalar } from '../scalars';

export const resolvers: Resolvers = {
  Date: DateScalar,
  Query: {
    ...healthResolvers.Query,
    ...employeeResolvers.Query,
    ...meResolvers.Query,
    ...timeOffResolvers.Query,
    ...announcementResolvers.Query,
    ...adminResolvers.Query,
  },
  Mutation: {
    ...profileResolvers.Mutation,
    ...timeOffResolvers.Mutation,
    ...announcementResolvers.Mutation,
    ...adminResolvers.Mutation,
  },
  EmployeeConnection: employeeResolvers.EmployeeConnection,
  Employee: employeeResolvers.Employee,
  LeaveRequest: timeOffResolvers.LeaveRequest,
  LeaveRequestPreview: timeOffResolvers.LeaveRequestPreview,
  Absence: timeOffResolvers.Absence,
  Announcement: announcementResolvers.Announcement,
  AdminEmployeeConnection: adminResolvers.AdminEmployeeConnection,
  AdminEmployee: adminResolvers.AdminEmployee,
};
