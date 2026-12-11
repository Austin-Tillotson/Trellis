import type { RefObject } from 'react';
import { Button } from '../../components/ui/Button';
import { SearchField } from '../../components/ui/SearchField';
import { Select, type SelectOption } from '../../components/ui/Select';
import { Tag } from '../../components/ui/Tag';
import { countLabel, type ActiveFilter, type FilterOptions } from './directoryFilter';
import styles from './DirectoryFilters.module.css';
import type { DirectoryParamsState } from './useDirectoryParams';

type DirectoryFiltersProps = {
  params: DirectoryParamsState;
  /** The choices, once loaded; the selects are empty until then. */
  options: FilterOptions | undefined;
  activeFilters: readonly ActiveFilter[];
  /** Matches for the current filters, once loaded. */
  totalCount: number | undefined;
  /** The search box, where focus goes when a tag's button disappears. */
  searchRef: RefObject<HTMLInputElement | null>;
  /** Clears the search and filters, and moves focus to the search box. */
  onClearAll: () => void;
};

/**
 * The directory's search box and filters, the active filters as removable tags, and the number
 * of matches. Everything reads from and writes to the URL through `params`. Removing a tag takes
 * its button away, so focus moves to the search box instead of getting lost.
 */
export function DirectoryFilters({
  params,
  options,
  activeFilters,
  totalCount,
  searchRef,
  onClearAll,
}: DirectoryFiltersProps) {
  const departments: SelectOption[] =
    options?.departments.map(({ department, count }) => ({
      value: department.slug,
      label: `${department.name} (${count})`,
    })) ?? [];
  const locations: SelectOption[] =
    options?.locations.map(({ name, count }) => ({ value: name, label: `${name} (${count})` })) ??
    [];
  const skills: SelectOption[] =
    options?.skills.map(({ skill, count }) => ({
      value: skill.id,
      label: `${skill.name} (${count})`,
    })) ?? [];

  return (
    <div className={styles['directory-filters']}>
      <SearchField
        ref={searchRef}
        label="Search employees"
        placeholder="Search by name, title or skill"
        value={params.q ?? ''}
        onChange={params.setSearch}
        className={styles['directory-filters__search']}
      />
      <Select
        label="Department"
        hideLabel
        className={styles['directory-filters__select']}
        placeholder="All departments"
        options={departments}
        value={selectValue(params.department, departments)}
        onChange={(value) => params.setFilter('department', value)}
      />
      <Select
        label="Location"
        hideLabel
        className={styles['directory-filters__select']}
        placeholder="All locations"
        options={locations}
        value={selectValue(params.location, locations)}
        onChange={(value) => params.setFilter('location', value)}
      />
      <Select
        label="Skill"
        hideLabel
        className={styles['directory-filters__select']}
        placeholder="All skills"
        options={skills}
        value={selectValue(params.skill, skills)}
        onChange={(value) => params.setFilter('skill', value)}
      />
      {activeFilters.length > 0 && (
        <ul className={styles['directory-filters__tags']} aria-label="Active filters">
          {activeFilters.map((filter) => (
            <li key={filter.key}>
              <Tag
                tone="accent"
                onRemove={() => {
                  params.setFilter(filter.key, '');
                  searchRef.current?.focus();
                }}
              >
                {filter.label}
              </Tag>
            </li>
          ))}
          <li>
            <Button variant="ghost" size="sm" onClick={onClearAll}>
              Clear all
            </Button>
          </li>
        </ul>
      )}
      <p className={styles['directory-filters__count']} aria-live="polite">
        {totalCount === undefined ? '' : countLabel(totalCount)}
      </p>
    </div>
  );
}

/**
 * The select's value: the URL's, if it's one of the choices. Otherwise the placeholder, since a
 * native select can't show a value it has no option for.
 */
function selectValue(value: string | undefined, options: readonly SelectOption[]): string {
  return value !== undefined && options.some((option) => option.value === value) ? value : '';
}
