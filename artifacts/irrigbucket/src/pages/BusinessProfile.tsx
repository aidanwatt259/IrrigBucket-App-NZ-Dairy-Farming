import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { motion } from 'framer-motion';
import { ArrowLeft, Check, Droplet, ImagePlus, Loader2, Menu, Trash2 } from 'lucide-react';
import { ApiError } from '@workspace/api-client-react';
import { useAuth } from '@workspace/replit-auth-web';
import { SideMenu } from '@/components/layout/SideMenu';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { BrandingHeader } from '@/components/report/BrandingHeader';
import {
  EMPTY_PROFILE, fetchBusinessProfile, readCachedProfile, resizeLogo, saveBusinessProfile,
  type BusinessProfile as Profile,
} from '@/lib/businessProfile';

type TextField = Exclude<keyof Profile, 'logo'>;

const FIELDS: { key: TextField; label: string; placeholder: string; type?: string; hint?: string; full?: boolean }[] = [
  { key: 'businessName', label: 'Business name', placeholder: 'e.g. AgWater Consulting', full: true },
  { key: 'contactName', label: 'Your name', placeholder: 'e.g. Jo Bloggs', hint: 'Also prefills the assessor name on new tests.' },
  { key: 'phone', label: 'Phone', placeholder: '027 123 4567', type: 'tel' },
  { key: 'email', label: 'Email', placeholder: 'jo@example.co.nz', type: 'email' },
  { key: 'website', label: 'Website', placeholder: 'www.example.co.nz', type: 'url' },
];

export default function BusinessProfile() {
  const [, setLocation] = useLocation();
  const { isAuthenticated, isLoading: authLoading, login } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [form, setForm] = useState<Profile>(() => readCachedProfile() ?? EMPTY_PROFILE);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchBusinessProfile().then(setForm).catch(() => {});
  }, [isAuthenticated]);

  const update = (key: TextField, value: string) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value || null }));
  };

  const onPickLogo = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const logo = await resizeLogo(file);
      setSaved(false);
      setForm((f) => ({ ...f, logo }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't use that image.");
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      setForm(await saveBusinessProfile(form));
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        setError((err.data as { error?: string } | null)?.error ?? "Couldn't save those details.");
      } else if (err instanceof ApiError && err.status === 401) {
        setError('Your session has expired. Log in again to save.');
      } else {
        setError("Couldn't save right now. Check your connection and try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="fixed top-[var(--offline-banner-h,0px)] left-0 right-0 z-50 w-full bg-white border-b border-border/50 shadow-sm">
        <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={() => setLocation('/')} aria-label="Back">
                <ArrowLeft className="w-5 h-5" />
              </Button>
              <div className="bg-primary/10 p-2 rounded-xl text-primary">
                <Droplet className="w-5 h-5 fill-primary" />
              </div>
              <span className="font-display font-bold text-xl tracking-tight">Business profile</span>
            </div>
            <button
              onClick={() => setMenuOpen(true)}
              className="p-2 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>
      <SideMenu open={menuOpen} onClose={() => setMenuOpen(false)} />

      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pt-[calc(5.5rem+var(--offline-banner-h,0px))] pb-16">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div>
            <h1 className="text-3xl font-display font-extrabold tracking-tight">Your branding on reports</h1>
            <p className="text-muted-foreground mt-1">
              These details appear at the top of every report you produce, on the PDF, and on links you share with farmers.
            </p>
          </div>

          {!authLoading && !isAuthenticated && (
            <Card className="p-6 space-y-3">
              <p className="font-semibold">Log in to set up your business profile</p>
              <p className="text-sm text-muted-foreground">Your branding is saved to your account so it follows you across devices.</p>
              <Button onClick={() => login()}>Log in</Button>
            </Card>
          )}

          <form onSubmit={onSave} className="grid gap-6 lg:grid-cols-[1fr_minmax(0,320px)]">
            <Card className="p-6 space-y-5">
              <div className="space-y-2">
                <Label>Logo</Label>
                <div className="flex items-center gap-4">
                  <div className="h-20 w-40 rounded-md border bg-slate-50 flex items-center justify-center overflow-hidden">
                    {form.logo ? (
                      <img src={form.logo} alt="Logo preview" className="max-h-full max-w-full object-contain" />
                    ) : (
                      <ImagePlus className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <input
                      ref={fileInput}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => void onPickLogo(e.target.files?.[0])}
                      data-testid="upload-logo"
                    />
                    <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                      {form.logo ? 'Change logo' : 'Upload logo'}
                    </Button>
                    {form.logo && (
                      <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => { setSaved(false); setForm((f) => ({ ...f, logo: null })); }}>
                        <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Remove
                      </Button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">PNG or JPEG. It's shrunk to fit a report header automatically.</p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {FIELDS.map((f) => (
                  <div key={f.key} className={`space-y-1.5 ${f.full ? 'sm:col-span-2' : ''}`}>
                    <Label htmlFor={`bp-${f.key}`}>{f.label}</Label>
                    <Input
                      id={`bp-${f.key}`}
                      type={f.type ?? 'text'}
                      value={form[f.key] ?? ''}
                      placeholder={f.placeholder}
                      onChange={(e) => update(f.key, e.target.value)}
                      data-testid={`bp-${f.key}`}
                    />
                    {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
                  </div>
                ))}
              </div>

              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

              <div className="flex items-center gap-3">
                <Button type="submit" disabled={saving || !isAuthenticated} data-testid="save-profile">
                  {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : saved ? <Check className="w-4 h-4 mr-2" /> : null}
                  {saved ? 'Saved' : 'Save'}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setLocation('/')}>Back</Button>
              </div>
            </Card>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Preview</p>
              <Card className="p-5 bg-white overflow-hidden" data-testid="branding-preview">
                <div className="border-b-2 border-slate-800 pb-3 space-y-3">
                  <BrandingHeader branding={form} />
                  {!form.businessName && !form.logo && !form.contactName && (
                    <p className="text-xs text-slate-400 italic">Add a name or logo to see it here.</p>
                  )}
                  <div>
                    <p className="text-lg font-bold tracking-tight text-slate-900">RESULTS</p>
                    <p className="text-[10px] text-slate-500">Irrigation Performance Report · tested with IrrigBucket</p>
                  </div>
                </div>
                <div className="mt-3 space-y-1.5">
                  <div className="h-2 w-3/4 rounded bg-slate-100" />
                  <div className="h-2 w-1/2 rounded bg-slate-100" />
                </div>
              </Card>
            </div>
          </form>
        </motion.div>
      </main>
    </div>
  );
}
