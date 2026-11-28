import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useOrganization } from '../lib/organization-context';

interface BrandingConfig {
  logo_url: string;
  primary_color: string;
  company_name: string;
}

interface BrandingContextType {
  branding: BrandingConfig;
  loading: boolean;
}

const API = import.meta.env.VITE_API_URL || '';

const DEFAULT_BRANDING: BrandingConfig = {
  logo_url: '',
  primary_color: '#7c3aed',
  company_name: '',
};

const BrandingContext = createContext<BrandingContextType>({
  branding: DEFAULT_BRANDING,
  loading: false,
});

export function useBranding() {
  return useContext(BrandingContext);
}

function hexToHSL(hex: string): string {
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const r = parseInt(hex.substring(0, 2), 16) / 255;
  const g = parseInt(hex.substring(2, 4), 16) / 255;
  const b = parseInt(hex.substring(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

export function BrandingProvider({ children }: { children: ReactNode }) {
  const { currentOrganization } = useOrganization();
  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!currentOrganization?.id) return;
    let cancelled = false;
    setLoading(true);
    // Under ENFORCE_AUTH the branding endpoint requires the session token.
    let token: string | null = null;
    try { token = sessionStorage.getItem('pern_auth_token'); } catch { /* storage unavailable */ }
    fetch(`${API}/api/organizations/${currentOrganization.id}/branding`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(res => res.ok ? res.json() : DEFAULT_BRANDING)
      .then(data => {
        if (cancelled) return;
        setBranding({
          logo_url: data.logo_url || '',
          primary_color: data.primary_color || '#7c3aed',
          company_name: data.company_name || '',
        });
        setLoading(false);
      })
      .catch(() => { if (!cancelled) { setBranding(DEFAULT_BRANDING); setLoading(false); } });
    return () => { cancelled = true; };
  }, [currentOrganization?.id]);

  // Apply CSS variables whenever branding changes
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--brand-primary', branding.primary_color || '#7c3aed');
    root.style.setProperty('--brand-primary-hsl', hexToHSL(branding.primary_color || '#7c3aed'));
    if (branding.logo_url) {
      root.style.setProperty('--brand-logo', `url(${branding.logo_url})`);
    } else {
      root.style.setProperty('--brand-logo', 'none');
    }
  }, [branding]);

  return (
    <BrandingContext.Provider value={{ branding, loading }}>
      {children}
    </BrandingContext.Provider>
  );
}
