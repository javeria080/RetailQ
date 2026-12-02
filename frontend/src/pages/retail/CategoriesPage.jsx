/**
 * RETAILQ - Categories Management Page
 */
import { Chip } from '@mui/material';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import { categoriesApi } from '../../api/retail.api';
import useSelectOptions from '../../hooks/useSelectOptions';
import { formatDate } from '../../utils/retailConstants';

function CategoriesPage() {
  const { options: categoryOptions } = useSelectOptions(categoriesApi.list);

  const config = {
    title: 'Categories',
    description: 'Organize your product catalog into categories and subcategories.',
    resource: 'categories',
    entityLabel: 'Category',
    api: categoriesApi,
    defaultSortBy: 'name',
    emptyValues: { name: '', description: '', parentId: '', isActive: true },
    columns: [
      { key: 'name', label: 'Name', sortable: true },
      { key: 'description', label: 'Description' },
      {
        key: 'parent',
        label: 'Parent Category',
        render: (row) => row.parent?.name || '—',
      },
      {
        key: 'isActive',
        label: 'Status',
        render: (row) => (
          <Chip
            size="small"
            label={row.isActive ? 'Active' : 'Inactive'}
            color={row.isActive ? 'success' : 'default'}
          />
        ),
        exportValue: (row) => (row.isActive ? 'Active' : 'Inactive'),
      },
      { key: 'createdAt', label: 'Created', sortable: true, render: (row) => formatDate(row.createdAt) },
    ],
    formFields: [
      { name: 'name', label: 'Category Name', type: 'text', required: true, fullWidth: true },
      { name: 'description', label: 'Description', type: 'textarea', fullWidth: true },
      {
        name: 'parentId',
        label: 'Parent Category',
        type: 'select',
        fullWidth: true,
        options: categoryOptions,
        placeholder: 'None (top-level category)',
      },
      { name: 'isActive', label: 'Active', type: 'checkbox' },
    ],
    beforeSubmit: (values) => ({
      ...values,
      name: typeof values.name === 'string' ? values.name.trim() : values.name,
      description:
        typeof values.description === 'string' && values.description.trim() ? values.description.trim() : null,
      parentId: values.parentId || null,
    }),
  };

  return <ResourcePage config={config} />;
}

export default CategoriesPage;
