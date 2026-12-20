import { useMutation } from '@apollo/client/react';
import type { AdminEmployeeRecordFieldsFragment, EmployeeInput } from '../../gql/graphql';
import { forgetOrgData } from './adminCache';
import {
  AdminEmployeeFormOptionsQuery,
  AdminEmployeeQuery,
  CreateEmployeeMutation,
  UpdateEmployeeMutation,
} from './queries';

/**
 * Saves an employee: adds one when `id` is undefined, else replaces their record. Either way the
 * cached lists that could show the change are dropped (see {@link forgetOrgData}) and the
 * locations offered are refetched (a new one may be in use); a new person's record is cached
 * under their ID too, so their edit page opens without loading.
 */
export function useSaveEmployee(id: string | undefined) {
  const [create, { loading: creating }] = useMutation(CreateEmployeeMutation);
  const [update, { loading: updating }] = useMutation(UpdateEmployeeMutation);

  const save = async (input: EmployeeInput): Promise<AdminEmployeeRecordFieldsFragment> => {
    if (id === undefined) {
      const { data } = await create({
        variables: { input },
        refetchQueries: [AdminEmployeeFormOptionsQuery],
        update: (cache, { data: result }) => {
          forgetOrgData(cache);
          if (!result) return;
          cache.writeQuery({
            query: AdminEmployeeQuery,
            variables: { id: result.createEmployee.id },
            data: { adminEmployee: result.createEmployee },
          });
        },
      });
      if (!data) throw new Error('No employee came back.');
      return data.createEmployee;
    }
    const { data } = await update({
      variables: { id, input },
      refetchQueries: [AdminEmployeeFormOptionsQuery],
      update: (cache) => forgetOrgData(cache),
    });
    if (!data) throw new Error('No employee came back.');
    return data.updateEmployee;
  };

  return { save, saving: creating || updating };
}
