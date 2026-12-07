import { Select } from 'antd';
import { useCompanies } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';

/** Company filter / picker. Rendered only for corporate administrators. */
export function CompanySelect({
  value,
  onChange,
  allowClear = true,
  placeholder = 'All companies',
  style,
}: {
  value?: string;
  onChange?: (value: string | undefined) => void;
  allowClear?: boolean;
  placeholder?: string;
  style?: React.CSSProperties;
}) {
  const { hasRole } = useAuth();
  const isCorporate = hasRole('CORPORATE_ADMIN');
  const companies = useCompanies(isCorporate);
  if (!isCorporate) return null;
  return (
    <Select
      aria-label="Company"
      style={{ minWidth: 200, ...style }}
      allowClear={allowClear}
      placeholder={placeholder}
      value={value}
      onChange={(v) => onChange?.(v ?? undefined)}
      loading={companies.isLoading}
      options={(companies.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
    />
  );
}
