import { Component, type ReactNode } from 'react';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';

/** Shown when a view could not be downloaded, instead of a blank application. */
export class LoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Card>
        <CardContent className="p-6 text-sm">
          <p className="font-semibold tracking-tight">Cette page n’a pas pu s’afficher</p>
          <p className="mt-1 text-xs text-[var(--muted)]">Vérifiez votre connexion, puis rechargez.</p>
          <Button className="mt-4" onClick={() => window.location.reload()}>
            Recharger
          </Button>
        </CardContent>
      </Card>
    );
  }
}
