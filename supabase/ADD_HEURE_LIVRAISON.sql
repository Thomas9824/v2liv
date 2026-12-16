-- Heure de fin de livraison affichée sur la capture ("HH:MM").
ALTER TABLE public.livraisons
  ADD COLUMN IF NOT EXISTS "Heure livraison" text
  CHECK ("Heure livraison" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

NOTIFY pgrst, 'reload schema';
