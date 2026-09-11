-- ================================================================
-- COOPBARAHONA - MIGRACIÓN SEGURA DEL MÓDULO DE PAGOS
-- Ejecutar SOLO si ya tienes CooperativaDBfinal creada con datos.
-- No borra tablas ni registros.
-- ================================================================

BEGIN;

ALTER TABLE "Pago"
  ADD COLUMN IF NOT EXISTS monto_cuota NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS mora_pagada NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dias_mora INTEGER NOT NULL DEFAULT 0;

-- Para registros históricos, se conserva como monto de cuota lo que ya estaba
-- registrado como monto_pagado menos la mora conocida (normalmente 0 en versiones anteriores).
UPDATE "Pago"
   SET monto_cuota = GREATEST(0, monto_pagado - COALESCE(mora_pagada, 0))
 WHERE monto_cuota IS NULL;

ALTER TABLE "Pago"
  ALTER COLUMN monto_cuota SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'chk_pago_monto_cuota'
       AND conrelid = '"Pago"'::regclass
  ) THEN
    ALTER TABLE "Pago"
      ADD CONSTRAINT chk_pago_monto_cuota CHECK (monto_cuota >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'chk_pago_mora_pagada'
       AND conrelid = '"Pago"'::regclass
  ) THEN
    ALTER TABLE "Pago"
      ADD CONSTRAINT chk_pago_mora_pagada CHECK (mora_pagada >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'chk_pago_dias_mora'
       AND conrelid = '"Pago"'::regclass
  ) THEN
    ALTER TABLE "Pago"
      ADD CONSTRAINT chk_pago_dias_mora CHECK (dias_mora >= 0);
  END IF;
END $$;

-- El diseño actual admite un pago total por cuota. Si ya existen duplicados,
-- la migración se detiene para evitar perder información.
DO $$
BEGIN
  IF EXISTS (
    SELECT id_cuota FROM "Pago"
     GROUP BY id_cuota
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Existen cuotas con más de un pago. Revísalas antes de crear la restricción única.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'uq_pago_cuota'
       AND conrelid = '"Pago"'::regclass
  ) THEN
    ALTER TABLE "Pago"
      ADD CONSTRAINT uq_pago_cuota UNIQUE (id_cuota);
  END IF;
END $$;

COMMIT;
