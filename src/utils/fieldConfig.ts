import { ErpSettings, ErpUser } from '../types/erp';

export interface FormFieldDefinition {
  key: string;
  label: string;
  module:
    | 'Customer PI'
    | 'Purchase Order'
    | 'Delivery Challan'
    | 'Customer Master'
    | 'Supplier Master'
    | 'Warehouse & Vehicle';
  defaultMandatory?: boolean;
}

export interface ResolvedFieldRule {
  hidden: boolean;
  readOnly: boolean;
  mandatory: boolean;
}

export const CONFIGURABLE_ERP_FIELDS: FormFieldDefinition[] = [
  // Customer PI (matches customer-pi:header:<key>)
  { key: 'customer-pi:header:piNumber', label: 'PI Number (Auto)', module: 'Customer PI', defaultMandatory: true },
  { key: 'customer-pi:header:piDate', label: 'PI Date', module: 'Customer PI', defaultMandatory: false },
  { key: 'customer-pi:header:invoiceTo', label: 'Invoice To', module: 'Customer PI', defaultMandatory: true },
  { key: 'customer-pi:header:deliveryTo', label: 'Delivery To', module: 'Customer PI', defaultMandatory: false },
  { key: 'customer-pi:header:paymentTerms', label: 'Payment Terms', module: 'Customer PI', defaultMandatory: false },
  { key: 'customer-pi:header:shippingTerm', label: 'Shipping Term', module: 'Customer PI', defaultMandatory: false },
  { key: 'customer-pi:header:shippingMode', label: 'Shipping Mode', module: 'Customer PI', defaultMandatory: false },
  { key: 'customer-pi:header:leadTimeDays', label: 'Lead Time (Days)', module: 'Customer PI', defaultMandatory: false },
  { key: 'customer-pi:header:estCompletion', label: 'Est. Completion', module: 'Customer PI', defaultMandatory: false },
  { key: 'customer-pi:header:salesperson', label: 'Salesperson', module: 'Customer PI', defaultMandatory: false },

  // Purchase Order (matches po-issue:header-form-v2:<key>)
  { key: 'po-issue:header-form-v2:piRef', label: 'Reference PI', module: 'Purchase Order', defaultMandatory: false },
  { key: 'po-issue:header-form-v2:poNumber', label: 'PO Number (Auto)', module: 'Purchase Order', defaultMandatory: true },
  { key: 'po-issue:header-form-v2:poDate', label: 'PO Date', module: 'Purchase Order', defaultMandatory: true },
  { key: 'po-issue:header-form-v2:expectedDeliveryDate', label: 'Expected Delivery Date', module: 'Purchase Order', defaultMandatory: false },
  { key: 'po-issue:header-form-v2:currency', label: 'Currency', module: 'Purchase Order', defaultMandatory: false },
  { key: 'po-issue:header-form-v2:conversionRate', label: 'USD → BDT Rate', module: 'Purchase Order', defaultMandatory: false },

  // Delivery Challan (matches delivery-challan:header-form:<key>)
  { key: 'delivery-challan:header-form:selectedPi', label: 'Select Customer PI', module: 'Delivery Challan', defaultMandatory: true },
  { key: 'delivery-challan:header-form:challanGatePass', label: 'Challan No', module: 'Delivery Challan', defaultMandatory: true },
  { key: 'delivery-challan:header-form:deliveryDate', label: 'Delivery Date', module: 'Delivery Challan', defaultMandatory: true },
  { key: 'delivery-challan:header-form:vehicleNo', label: 'Vehicle / Van No', module: 'Delivery Challan', defaultMandatory: true },
  { key: 'delivery-challan:header-form:cartonCount', label: 'Carton / Box', module: 'Delivery Challan', defaultMandatory: false },
  { key: 'delivery-challan:header-form:remarks', label: 'Dispatch Remarks', module: 'Delivery Challan', defaultMandatory: false },

  // Customer Master (matches master-data:customers-form:<key>)
  { key: 'master-data:customers-form:name', label: 'Customer Name', module: 'Customer Master', defaultMandatory: true },
  { key: 'master-data:customers-form:city', label: 'City / Industrial Zone', module: 'Customer Master', defaultMandatory: false },
  { key: 'master-data:customers-form:contactPerson', label: 'Contact Person', module: 'Customer Master', defaultMandatory: false },
  { key: 'master-data:customers-form:phoneEmail', label: 'Phone & Email', module: 'Customer Master', defaultMandatory: false },
  { key: 'master-data:customers-form:billingAddress', label: 'Billing Address', module: 'Customer Master', defaultMandatory: false },
  { key: 'master-data:customers-form:deliveryAddress', label: 'Factory Delivery Address', module: 'Customer Master', defaultMandatory: false },
  { key: 'master-data:customers-form:binNo', label: 'BIN Number', module: 'Customer Master', defaultMandatory: false },
  { key: 'master-data:customers-form:tinNo', label: 'TIN Number', module: 'Customer Master', defaultMandatory: false },
  { key: 'master-data:customers-form:creditLimitCurrency', label: 'Credit Limit (USD) & Currency', module: 'Customer Master', defaultMandatory: false },
  { key: 'master-data:customers-form:status', label: 'Customer Status', module: 'Customer Master', defaultMandatory: false },
  { key: 'master-data:customers-form:paymentTerms', label: 'Default Payment Terms', module: 'Customer Master', defaultMandatory: false },

  // Supplier Master (matches master-data:suppliers-form:<key>)
  { key: 'master-data:suppliers-form:name', label: 'Supplier Name', module: 'Supplier Master', defaultMandatory: true },
  { key: 'master-data:suppliers-form:address', label: 'Factory / Office Address', module: 'Supplier Master', defaultMandatory: false },
  { key: 'master-data:suppliers-form:approvalStatus', label: 'Approval Status', module: 'Supplier Master', defaultMandatory: false },
  { key: 'master-data:suppliers-form:contactPhone', label: 'Contact Person & Phone', module: 'Supplier Master', defaultMandatory: false },
  { key: 'master-data:suppliers-form:email', label: 'Primary Email', module: 'Supplier Master', defaultMandatory: false },
  { key: 'master-data:suppliers-form:binTin', label: 'BIN & TIN', module: 'Supplier Master', defaultMandatory: false },
  { key: 'master-data:suppliers-form:bank', label: 'Bank Name & Account', module: 'Supplier Master', defaultMandatory: false },
  { key: 'master-data:suppliers-form:routingLeadTime', label: 'Bank Routing & Lead Time', module: 'Supplier Master', defaultMandatory: false },
  { key: 'master-data:suppliers-form:paymentTerms', label: 'Payment Terms', module: 'Supplier Master', defaultMandatory: false },
  { key: 'master-data:suppliers-form:rating', label: 'Supplier Rating', module: 'Supplier Master', defaultMandatory: false },

  // Warehouse & Vehicle (matches master-data:warehouses-form:* & master-data:vehicles-form:*)
  { key: 'master-data:warehouses-form:code', label: 'Warehouse Code', module: 'Warehouse & Vehicle', defaultMandatory: false },
  { key: 'master-data:warehouses-form:name', label: 'Warehouse Name', module: 'Warehouse & Vehicle', defaultMandatory: true },
  { key: 'master-data:warehouses-form:address', label: 'Warehouse Address', module: 'Warehouse & Vehicle', defaultMandatory: false },
  { key: 'master-data:warehouses-form:rackManager', label: 'Default Rack & Manager', module: 'Warehouse & Vehicle', defaultMandatory: false },
  { key: 'master-data:warehouses-form:status', label: 'Warehouse Status', module: 'Warehouse & Vehicle', defaultMandatory: false },
  { key: 'master-data:vehicles-form:vehicleNumber', label: 'Vehicle Number', module: 'Warehouse & Vehicle', defaultMandatory: true },
  { key: 'master-data:vehicles-form:vehicleType', label: 'Vehicle Type', module: 'Warehouse & Vehicle', defaultMandatory: false },
  { key: 'master-data:vehicles-form:capacityKg', label: 'Vehicle Capacity (Kg)', module: 'Warehouse & Vehicle', defaultMandatory: false },
  { key: 'master-data:vehicles-form:driver', label: 'Driver Name & Phone', module: 'Warehouse & Vehicle', defaultMandatory: false },
  { key: 'master-data:vehicles-form:ownershipType', label: 'Ownership Type', module: 'Warehouse & Vehicle', defaultMandatory: false },
];

export function isAdminRole(user: ErpUser | undefined | null): boolean {
  if (!user) return false;
  return user.role === 'Super Admin' || user.role === 'ERP Administrator';
}

export function stripTrailingAsterisk(label: string): string {
  return label.replace(/\s*\*$/, '').trim();
}

export function getFieldRule(
  settings: ErpSettings | undefined,
  fieldKey: string,
  defaultMandatory = false
): ResolvedFieldRule {
  const raw = settings?.fieldCustomizations?.[fieldKey];
  return {
    hidden: Boolean(raw?.hidden),
    readOnly: Boolean(raw?.readOnly),
    mandatory: typeof raw?.mandatory === 'boolean' ? raw.mandatory : defaultMandatory,
  };
}

export function isFieldHidden(settings: ErpSettings | undefined, fieldKey: string): boolean {
  return getFieldRule(settings, fieldKey).hidden;
}

export function isFieldReadOnly(settings: ErpSettings | undefined, fieldKey: string): boolean {
  return getFieldRule(settings, fieldKey).readOnly;
}

export function isFieldMandatory(
  settings: ErpSettings | undefined,
  fieldKey: string,
  defaultVal = false
): boolean {
  return getFieldRule(settings, fieldKey, defaultVal).mandatory;
}

export function formatFieldLabel(
  baseLabel: string,
  settings: ErpSettings | undefined,
  fieldKey: string,
  defaultMandatory = false
): string {
  const clean = stripTrailingAsterisk(baseLabel);
  return isFieldMandatory(settings, fieldKey, defaultMandatory) ? `${clean} *` : clean;
}

/**
 * Checks all visible mandatory entry fields inside a form/container.
 * Focuses the first missing field and returns its label if empty, or null if valid.
 */
export function validateMandatoryDomFields(container: HTMLElement | null): string | null {
  if (!container) return null;
  const mandatoryNodes = container.querySelectorAll<HTMLElement>('[data-field-mandatory="true"]');
  for (const node of mandatoryNodes) {
    if (node.getAttribute('data-field-readonly') === 'true') continue;
    // Skip hidden/collapsed sections (offsetParent === null for display:none)
    if (node.offsetParent === null) continue;

    const controls = Array.from(
      node.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        'input, select, textarea'
      )
    );
    if (controls.length === 0) continue;

    const activeControls = controls.filter(
      (ctrl) =>
        ctrl.type !== 'hidden' &&
        !ctrl.disabled &&
        ctrl.offsetParent !== null
    );
    if (activeControls.length === 0) continue;

    const hasValue = activeControls.some((ctrl) => {
      if (ctrl instanceof HTMLInputElement && (ctrl.type === 'checkbox' || ctrl.type === 'radio')) {
        return ctrl.checked;
      }
      return ctrl.value.trim().length > 0;
    });

    if (!hasValue) {
      activeControls[0].focus();
      return node.getAttribute('data-field-label') || 'Required Field';
    }
  }
  return null;
}
