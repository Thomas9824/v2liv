import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { Button } from './ui/button';
import { Input } from './ui/input';

interface AuthScreenProps {
  initialError?: string | null;
}

export function AuthScreen({ initialError }: AuthScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError('Connexion refusée. Vérifiez vos identifiants et vos droits d’accès.');
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? `Connexion impossible : ${caught.message}`
          : 'Connexion impossible. Réessayez plus tard.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-screen">
      <section className="auth-brand accent-panel">
        <p className="font-display text-lg font-semibold">V2Liv</p>
        <p className="font-display auth-title">Ce que vos courses rapportent.</p>
      </section>
      <section className="auth-form">
        <div className="w-full max-w-sm">
          <h1 className="font-display mb-7 text-2xl font-semibold text-[var(--ink)]">Connexion</h1>
          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="flex flex-col gap-2 text-[13px] font-medium text-[var(--ink)]">
              Adresse e-mail
              <Input
                type="email"
                autoComplete="username"
                inputMode="email"
                autoCapitalize="none"
                required
                className="sm:h-11 sm:text-sm"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-2 text-[13px] font-medium text-[var(--ink)]">
              Mot de passe
              <Input
                type="password"
                autoComplete="current-password"
                required
                className="sm:h-11 sm:text-sm"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            {(error || initialError) && (
              <p role="alert" className="rounded-lg border border-red-900/10 bg-red-50 p-3 text-xs text-red-800">
                {error ?? initialError}
              </p>
            )}
            <Button
              type="submit"
              disabled={submitting}
              className="h-12 w-full text-sm sm:h-12"
            >
              {submitting ? 'Connexion…' : 'Se connecter'}
            </Button>
          </form>
          <p className="mt-6 text-xs text-[var(--muted)]">
            Les comptes sont créés par l’administrateur.
          </p>
        </div>
      </section>
    </main>
  );
}
