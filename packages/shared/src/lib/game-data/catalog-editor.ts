export type CatalogEditorFieldType =
  'text' | 'number' | 'boolean' | 'select' | 'object' | 'list' | 'map' | 'json';

export interface CatalogEditorOption {
  value: string | number;
  label: string;
}

export interface CatalogEditorField {
  key: string;
  label: string;
  type: CatalogEditorFieldType;
  required?: boolean;
  nullable?: boolean;
  reference?: string;
  options?: CatalogEditorOption[];
  fields?: CatalogEditorField[];
  item?: CatalogEditorField;
}

export interface CatalogEditorCollection {
  key: string;
  label: string;
  keyFields: string[];
  orderable?: boolean;
  fields: CatalogEditorField[];
}

export interface CatalogEditorDomain {
  key: string;
  label: string;
  collections: CatalogEditorCollection[];
}

export interface CatalogEditorSchema {
  domains: CatalogEditorDomain[];
  references: Record<string, CatalogEditorOption[]>;
}

export type CatalogEditorEntry = Record<string, unknown>;
