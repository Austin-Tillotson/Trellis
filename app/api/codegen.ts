// GraphQL Codegen: generates TypeScript types for resolvers from the schema (schema-first).
import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  schema: 'src/graphql/schema.graphql',
  generates: {
    'src/generated/resolvers-types.ts': {
      plugins: ['typescript', 'typescript-resolvers'],
      config: {
        contextType: '../graphql/context#GraphQLContext',
        useTypeImports: true,
        enumsAsTypes: true,
        // Custom scalars and the TypeScript type each one is (see graphql/scalars.ts).
        scalars: { Date: 'string' },
        // Resolvers for these types receive database rows, not the GraphQL shape. Fields that
        // don't exist on the row (displayName, department, ...) then need their own resolvers.
        mappers: {
          Department: '../db/schema#DepartmentRow',
          Employee: '../db/schema#EmployeeRow',
          Skill: '../db/schema#SkillRow',
          EmployeeConnection: '../employees/directory#EmployeePage',
          Holiday: '../db/schema#HolidayRow',
          LeaveRequest: '../db/schema#LeaveRequestRow',
          LeaveRequestPreview: '../time-off/requests#RequestPreview',
          Absence: '../time-off/absences#AbsenceRow',
          Announcement: '../db/schema#AnnouncementRow',
          AnnouncementConnection: '../announcements/feed#AnnouncementPage',
          AdminEmployee: '../db/schema#EmployeeRow',
          AdminEmployeeConnection: '../admin/employee-list#AdminEmployeePage',
          DeactivationImpact: '../admin/employee-status#DeactivationImpactRow',
        },
      },
    },
  },
};

export default config;
