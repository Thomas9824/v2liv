import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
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
    <main className="app-shell relative flex min-h-[100svh] items-center justify-center overflow-hidden px-4 py-8">
      <div className="app-grain" aria-hidden="true" />
      <Card className="relative z-10 w-full max-w-sm">
        <CardHeader className="items-center pb-5 pt-8 text-center">
          <div className="accent-panel flex h-12 w-12 items-center justify-center font-mono text-xs font-bold tracking-widest">
            V2L
          </div>
          <p className="eyebrow mt-5">Espace sécurisé</p>
          <CardTitle className="mt-2 text-base">V2Liv — espace privé</CardTitle>
          <p className="mt-1 text-xs text-zinc-500">
            Connectez-vous avec votre compte V2Liv personnel.
          </p>
        </CardHeader>
        <CardContent className="space-y-4 pb-6">
          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block space-y-1.5 text-xs font-medium text-zinc-700">
              Adresse e-mail
              <Input
                type="email"
                autoComplete="username"
                inputMode="email"
                autoCapitalize="none"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="block space-y-1.5 text-xs font-medium text-zinc-700">
              Mot de passe
              <Input
                type="password"
                autoComplete="current-password"
                required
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
              className="h-11 w-full"
            >
              {submitting ? 'Connexion…' : 'Se connecter'}
            </Button>
          </form>
          <p className="border-t border-zinc-950/[0.07] pt-3 text-center text-[11px] leading-relaxed text-zinc-500">
            Chaque compte dispose de ses propres données. Les comptes sont
            créés par l’administrateur Supabase.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
