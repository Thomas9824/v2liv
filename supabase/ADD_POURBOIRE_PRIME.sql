-- Part de pourboire et de prime revenant à chaque course, déjà incluse dans "Gain réel (€)".
ALTER TABLE public.livraisons
  ADD COLUMN IF NOT EXISTS "Pourboire (€)" numeric,
  ADD COLUMN IF NOT EXISTS "Prime (€)" numeric;

NOTIFY pgrst, 'reload schema';
