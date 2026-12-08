import { useState } from 'react';
import { Autocomplete, TextField } from '@mui/material';
import { useApiQuery } from '../api/hooks';

export default function TenantPicker({ value, onChange, branchId, label = 'Tenant', required, disabled }) {
  const [search, setSearch] = useState('');
  const { data, isFetching } = useApiQuery('tenants', '/tenants', {
    search,
    branch_id: branchId,
    size: 25,
    status: undefined,
  });
  const options = (data?.items || []).filter((t) => t.status !== 'vacated');

  return (
    <Autocomplete
      options={options}
      loading={isFetching}
      value={options.find((t) => t.id === value?.id) || value || null}
      onChange={(_, tenant) => onChange(tenant)}
      onInputChange={(_, text, reason) => reason === 'input' && setSearch(text)}
      getOptionLabel={(t) => `${t.full_name}${t.room_number ? ` · Room ${t.room_number}-${t.bed_label}` : ''}`}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      filterOptions={(x) => x}
      disabled={disabled}
      renderInput={(params) => <TextField {...params} label={label} required={required} placeholder="Search by name or phone" />}
    />
  );
}
