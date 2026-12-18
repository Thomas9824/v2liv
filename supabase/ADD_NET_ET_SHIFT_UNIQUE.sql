-- 1. Un seul shift par jour et par utilisateur : les journées qui en ont plusieurs sont regroupées.
-- 2. La situation déclarée (page « Net ») et les frais de réparation.
-- À lancer dans l'éditeur SQL de Supabase AVANT de déployer l'app. Peut être relancé sans risque.
BEGIN;

-- Personne n'ajoute de shift pendant le regroupement.
LOCK TABLE public.planning IN SHARE ROW EXCLUSIVE MODE;

-- Copie des lignes d'origine des journées regroupées, invisible depuis l'app.
CREATE TABLE IF NOT EXISTS public.planning_avant_regroupement AS
  SELECT * FROM public.planning WITH NO DATA;
ALTER TABLE public.planning_avant_regroupement ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.planning_avant_regroupement FROM PUBLIC, anon, authenticated;

INSERT INTO public.planning_avant_regroupement
SELECT p.*
FROM public.planning p
WHERE EXISTS (
  SELECT 1 FROM public.planning other
  WHERE other.user_id = p.user_id AND other."Date" = p."Date" AND other.id <> p.id
);

-- La première ligne de la journée reçoit le total des heures, les autres disparaissent.
UPDATE public.planning p
SET "Heure" = total.heures
FROM (
  SELECT min(id) AS id, sum("Heure") AS heures
  FROM public.planning
  GROUP BY user_id, "Date"
  HAVING count(*) > 1
) total
WHERE p.id = total.id;

DELETE FROM public.planning p
USING public.planning first
WHERE first.user_id = p.user_id AND first."Date" = p."Date" AND first.id < p.id;

-- Une première version de ce script utilisait un déclencheur.
DROP TRIGGER IF EXISTS v2liv_one_shift_per_day_insert ON public.planning;
DROP TRIGGER IF EXISTS v2liv_one_shift_per_day_update ON public.planning;
DROP FUNCTION IF EXISTS public.v2liv_one_shift_per_day();

CREATE UNIQUE INDEX IF NOT EXISTS planning_one_shift_per_day_idx
  ON public.planning (user_id, "Date");

CREATE TABLE IF NOT EXISTS public.profil_fiscal (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  regime text NOT NULL CHECK (regime IN ('bic_commercial', 'bic_artisan', 'bnc', 'autre')),
  frequence text NOT NULL CHECK (frequence IN ('mensuelle', 'trimestrielle')),
  impot text NOT NULL CHECK (impot IN ('liberatoire', '0', '11', '30', '41', '45')),
  acre boolean NOT NULL DEFAULT false,
  debut_activite date,
  taux_autre numeric CHECK (taux_autre >= 0 AND taux_autre <= 100),
  CHECK (NOT acre OR debut_activite IS NOT NULL),
  CHECK (regime <> 'autre' OR taux_autre IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.frais_reparation (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  date date NOT NULL,
  libelle text NOT NULL CHECK (char_length(libelle) BETWEEN 1 AND 80),
  montant numeric NOT NULL CHECK (montant > 0 AND montant < 100000)
);

CREATE INDEX IF NOT EXISTS frais_reparation_user_id_idx
  ON public.frais_reparation (user_id);

REVOKE ALL PRIVILEGES ON TABLE public.profil_fiscal, public.frais_reparation
FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profil_fiscal, public.frais_reparation
TO authenticated;

ALTER TABLE public.profil_fiscal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profil_fiscal FORCE ROW LEVEL SECURITY;
ALTER TABLE public.frais_reparation ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frais_reparation FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS v2liv_user_access ON public.profil_fiscal;
CREATE POLICY v2liv_user_access ON public.profil_fiscal
  FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS v2liv_user_access ON public.frais_reparation;
CREATE POLICY v2liv_user_access ON public.frais_reparation
  FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Les journées regroupées, à relire : aucune ligne s'il n'y avait pas de doublon.
SELECT
  ancien.user_id,
  ancien."Date",
  count(*) AS shifts_avant,
  sum(ancien."Heure") AS heures_avant,
  (SELECT p."Heure" FROM public.planning p
   WHERE p.user_id = ancien.user_id AND p."Date" = ancien."Date") AS heures_maintenant
FROM public.planning_avant_regroupement ancien
GROUP BY ancien.user_id, ancien."Date"
ORDER BY min(ancien.id);
