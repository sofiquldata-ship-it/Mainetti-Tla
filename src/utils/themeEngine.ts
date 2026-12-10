import { ErpSettings, ErpThemeConfig } from '../types/erp';

export interface ErpThemePreset {
  id: string;
  name: string;
  description: string;
  theme: ErpThemeConfig;
}

export const DEFAULT_ERP_THEME: ErpThemeConfig = {
  presetId: 'mainetti-crimson',
  primaryColor: '#9E1B32',
  primaryHoverColor: '#7D1527',
  primarySoftColor: '#F9EBEE',
  sidebarBgColor: '#9E1B32',
  sidebarActiveColor: '#B32841',
  sectionHeaderBg: '#F3FAF6',
  sectionBorderColor: '#D1FAE5',
  sectionStepBg: '#10B981',
};

export const ERP_THEME_PRESETS: ErpThemePreset[] = [
  {
    id: 'mainetti-crimson',
    name: 'Executive Crimson',
    description: 'Signature crimson brand with emerald section accents',
    theme: { ...DEFAULT_ERP_THEME },
  },
  {
    id: 'corporate-royal',
    name: 'Corporate Royal Blue',
    description: 'Classic blue action controls with deep navy sidebar',
    theme: {
      presetId: 'corporate-royal',
      primaryColor: '#1D4ED8',
      primaryHoverColor: '#1E40AF',
      primarySoftColor: '#EFF6FF',
      sidebarBgColor: '#0F172A',
      sidebarActiveColor: '#1D4ED8',
      sectionHeaderBg: '#F8FAFC',
      sectionBorderColor: '#CBD5E1',
      sectionStepBg: '#1D4ED8',
    },
  },
  {
    id: 'emerald-industrial',
    name: 'Emerald Industrial',
    description: 'Manufacturing forest green with crisp slate neutral borders',
    theme: {
      presetId: 'emerald-industrial',
      primaryColor: '#047857',
      primaryHoverColor: '#065F46',
      primarySoftColor: '#ECFDF5',
      sidebarBgColor: '#064E3B',
      sidebarActiveColor: '#059669',
      sectionHeaderBg: '#F0FDF4',
      sectionBorderColor: '#BBF7D0',
      sectionStepBg: '#047857',
    },
  },
  {
    id: 'slate-navy',
    name: 'Slate Steel',
    description: 'High-contrast charcoal slate for austere factory terminals',
    theme: {
      presetId: 'slate-navy',
      primaryColor: '#1E293B',
      primaryHoverColor: '#0F172A',
      primarySoftColor: '#F1F5F9',
      sidebarBgColor: '#0F172A',
      sidebarActiveColor: '#334155',
      sectionHeaderBg: '#F8FAFC',
      sectionBorderColor: '#CBD5E1',
      sectionStepBg: '#334155',
    },
  },
  {
    id: 'indigo-modern',
    name: 'Indigo Enterprise',
    description: 'Deep indigo navigation paired with vivid cobalt controls',
    theme: {
      presetId: 'indigo-modern',
      primaryColor: '#4338CA',
      primaryHoverColor: '#3730A3',
      primarySoftColor: '#EEF2FF',
      sidebarBgColor: '#1E1B4B',
      sidebarActiveColor: '#4338CA',
      sectionHeaderBg: '#F5F7FF',
      sectionBorderColor: '#C7D2FE',
      sectionStepBg: '#4338CA',
    },
  },
  {
    id: 'amber-copper',
    name: 'Copper & Slate',
    description: 'Warm burnt amber actions with dark steel navigation',
    theme: {
      presetId: 'amber-copper',
      primaryColor: '#B45309',
      primaryHoverColor: '#92400E',
      primarySoftColor: '#FFFBEB',
      sidebarBgColor: '#1E293B',
      sidebarActiveColor: '#B45309',
      sectionHeaderBg: '#FFFBEB',
      sectionBorderColor: '#FDE68A',
      sectionStepBg: '#D97706',
    },
  },
];

export function normalizeHex(hex: string | undefined, fallback: string): string {
  const clean = (hex || '').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^#[0-9A-Fa-f]{3}$/.test(clean)) {
    const r = clean[1];
    const g = clean[2];
    const b = clean[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const norm = normalizeHex(hex, '#9E1B32').slice(1);
  return [
    parseInt(norm.slice(0, 2), 16),
    parseInt(norm.slice(2, 4), 16),
    parseInt(norm.slice(4, 6), 16),
  ];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function darkenHex(hex: string, ratio = 0.2): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return rgbToHex(r * (1 - ratio), g * (1 - ratio), b * (1 - ratio));
}

export function lightenHexToTint(hex: string, mixWithWhite = 0.9): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return rgbToHex(
    r + (255 - r) * mixWithWhite,
    g + (255 - g) * mixWithWhite,
    b + (255 - b) * mixWithWhite
  );
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgbTuple(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const bright = Math.max(lumA, lumB);
  const dark = Math.min(lumA, lumB);
  return (bright + 0.05) / (dark + 0.05);
}

export function getContrastTextHex(bgHex: string): '#FFFFFF' | '#0F172A' {
  return getContrastRatio(bgHex, '#FFFFFF') >= 4.2 ? '#FFFFFF' : '#0F172A';
}

export function resolveErpTheme(theme?: Partial<ErpThemeConfig>): ErpThemeConfig {
  const primaryColor = normalizeHex(theme?.primaryColor, DEFAULT_ERP_THEME.primaryColor);
  return {
    presetId: theme?.presetId || DEFAULT_ERP_THEME.presetId,
    primaryColor,
    primaryHoverColor: normalizeHex(theme?.primaryHoverColor, darkenHex(primaryColor, 0.2)),
    primarySoftColor: normalizeHex(theme?.primarySoftColor, lightenHexToTint(primaryColor, 0.9)),
    sidebarBgColor: normalizeHex(theme?.sidebarBgColor, DEFAULT_ERP_THEME.sidebarBgColor),
    sidebarActiveColor: normalizeHex(theme?.sidebarActiveColor, DEFAULT_ERP_THEME.sidebarActiveColor),
    sectionHeaderBg: normalizeHex(theme?.sectionHeaderBg, DEFAULT_ERP_THEME.sectionHeaderBg),
    sectionBorderColor: normalizeHex(theme?.sectionBorderColor, DEFAULT_ERP_THEME.sectionBorderColor),
    sectionStepBg: normalizeHex(theme?.sectionStepBg, DEFAULT_ERP_THEME.sectionStepBg),
  };
}

export function resolveCompanyIdentity(settings: ErpSettings) {
  const companyName = (settings.companyName || '').trim() || 'Mainetti TLA Solutions Bangladesh Pvt. Ltd.';
  const shortBrandName = (settings.shortBrandName || '').trim() || companyName.split(/\s+/).slice(0, 2).join(' ') || 'Mainetti TLA';
  const appSubtitle = (settings.appSubtitle || '').trim() || 'Ops ERP';
  const companyAddress = (settings.companyAddress || '').trim() || 'House 32, Road 10, Sector 4, Uttara, Dhaka-1230, Bangladesh';
  const storeAddress = (settings.dhamraiStoreAddress || '').trim() || companyAddress;
  const factoryCountry = (settings.factoryCountry || '').trim() || 'BANGLADESH';
  const officePhone = (settings.officePhone || '').trim() || '+8802-8419621';
  const officeEmail = (settings.officeEmail || '').trim() || '';
  const websiteUrl = (settings.websiteUrl || '').trim() || '';
  const authorizedSignatory = (settings.authorizedSignatory || '').trim() || 'Authorised Signatory';
  const binNo = (settings.binNo || '').trim() || '—';
  const tinNo = (settings.tinNo || '').trim() || '—';

  return {
    companyName,
    shortBrandName,
    appSubtitle,
    companyAddress,
    storeAddress,
    factoryCountry,
    officePhone,
    officeEmail,
    websiteUrl,
    authorizedSignatory,
    binNo,
    tinNo,
  };
}

export function applyErpThemeToDom(settings: ErpSettings, overrideTheme?: ErpThemeConfig): void {
  if (typeof document === 'undefined') return;
  const theme = resolveErpTheme(overrideTheme || settings.theme);
  const root = document.documentElement;
  const primaryContrast = getContrastTextHex(theme.primaryColor);
  const sidebarContrast = getContrastTextHex(theme.sidebarBgColor);
  const sidebarActiveContrast = getContrastTextHex(theme.sidebarActiveColor);

  root.style.setProperty('--erp-primary', theme.primaryColor);
  root.style.setProperty('--erp-primary-hover', theme.primaryHoverColor);
  root.style.setProperty('--erp-primary-soft', theme.primarySoftColor);
  root.style.setProperty('--erp-primary-contrast', primaryContrast);
  root.style.setProperty('--erp-sidebar-bg', theme.sidebarBgColor);
  root.style.setProperty('--erp-sidebar-border', darkenHex(theme.sidebarBgColor, 0.22));
  root.style.setProperty('--erp-sidebar-active', theme.sidebarActiveColor);
  root.style.setProperty('--erp-sidebar-text', sidebarContrast);
  root.style.setProperty('--erp-sidebar-active-text', sidebarActiveContrast);
  root.style.setProperty('--erp-section-bg', theme.sectionHeaderBg);
  root.style.setProperty('--erp-section-border', theme.sectionBorderColor);
  root.style.setProperty('--erp-section-step', theme.sectionStepBg);

  const identity = resolveCompanyIdentity(settings);
  document.title = `${identity.companyName} — ${identity.appSubtitle}`;
}

const ERP_THEME_STORAGE_KEY = 'mainetti_erp_ui_theme_v1';

export function loadPersistedErpTheme(): ErpThemeConfig | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(ERP_THEME_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ErpThemeConfig>;
    if (!parsed || typeof parsed !== 'object') return null;
    return resolveErpTheme(parsed);
  } catch {
    return null;
  }
}

export function savePersistedErpTheme(theme?: Partial<ErpThemeConfig>): ErpThemeConfig {
  const resolved = resolveErpTheme(theme);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(ERP_THEME_STORAGE_KEY, JSON.stringify(resolved));
    }
  } catch {
    // ignore storage quota errors
  }
  return resolved;
}

