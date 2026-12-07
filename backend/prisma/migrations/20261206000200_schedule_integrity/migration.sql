ALTER TABLE "work_orders"
  ADD CONSTRAINT "work_orders_scheduled_date_required"
  CHECK ("status" <> 'SCHEDULED' OR "scheduledDate" IS NOT NULL);
