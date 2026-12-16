import { Eye, EyeOff, PanelLeft, Search } from 'lucide-react';
import { Button } from './ui/button';

interface AppHeaderProps {
  title: string;
  email: string;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  hideAmounts: boolean;
  onToggleHide: () => void;
}

export function AppHeader({
  title,
  email,
  sidebarCollapsed,
  onToggleSidebar,
  onOpenSearch,
  onOpenSettings,
  hideAmounts,
  onToggleHide,
}: AppHeaderProps) {
  const hideLabel = hideAmounts ? 'Afficher les montants' : 'Masquer les montants';
  const sidebarLabel = sidebarCollapsed ? 'Déplier le menu' : 'Réduire le menu';
  return (
    <header className="app-topbar sticky top-0 z-20 flex items-center justify-between gap-2 pl-4 pr-2 sm:px-5 md:static md:shrink-0">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleSidebar}
          aria-label={sidebarLabel}
          aria-expanded={!sidebarCollapsed}
          title={`${sidebarLabel} (⌘B)`}
          className="-ml-2 hidden md:inline-flex"
        >
          <PanelLeft size={16} strokeWidth={1.7} />
        </Button>
        <h1 key={title} className="page-title truncate">
          {title}
        </h1>
      </div>

      <div className="flex shrink-0 items-center md:gap-2">
        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenSearch}
          aria-label="Rechercher"
          className="sm:h-11 sm:w-11 md:hidden"
        >
          <Search size={20} strokeWidth={1.7} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleHide}
          aria-pressed={hideAmounts}
          title={hideLabel}
          aria-label={hideLabel}
          className="sm:h-11 sm:w-11 md:h-9 md:w-9"
        >
          {hideAmounts ? (
            <EyeOff className="h-5 w-5 md:h-4 md:w-4" strokeWidth={1.7} />
          ) : (
            <Eye className="h-5 w-5 md:h-4 md:w-4" strokeWidth={1.7} />
          )}
        </Button>
        <button
          type="button"
          onClick={onOpenSettings}
          title={email}
          aria-label={`Compte ${email}, ouvrir les réglages`}
          className="flex h-11 w-11 cursor-pointer items-center justify-center md:h-9 md:w-9"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-semibold uppercase text-[var(--accent-ink)]">
            {email.charAt(0) || '?'}
          </span>
        </button>
      </div>
    </header>
  );
}
