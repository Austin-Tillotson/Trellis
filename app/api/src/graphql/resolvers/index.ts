// Combines each feature's resolvers into the single map Apollo Server needs.
// Add a feature by importing its resolvers and spreading them into the matching root type.
import type { Resolvers } from '../../generated/resolvers-types';
import { employeeResolvers } from './employee';
import { healthResolvers } from './health';
import { meResolvers } from './me';

export const resolvers: Resolvers = {
  Query: {
    ...healthResolvers.Query,
    ...employeeResolvers.Query,
    ...meResolvers.Query,
  },
  EmployeeConnection: employeeResolvers.EmployeeConnection,
  Employee: employeeResolvers.Employee,
};
