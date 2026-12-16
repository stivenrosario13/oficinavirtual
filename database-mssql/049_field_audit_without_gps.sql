SET XACT_ABORT ON;
BEGIN TRANSACTION;

ALTER TABLE dbo.agency_profiles ALTER COLUMN latitude float NULL;
ALTER TABLE dbo.agency_profiles ALTER COLUMN longitude float NULL;
ALTER TABLE dbo.agency_profiles ALTER COLUMN accuracy_meters float NULL;
ALTER TABLE dbo.agency_profiles ALTER COLUMN location_captured_at datetime2(3) NULL;
ALTER TABLE dbo.audit_photos ALTER COLUMN latitude float NULL;
ALTER TABLE dbo.audit_photos ALTER COLUMN longitude float NULL;
ALTER TABLE dbo.audit_photos ALTER COLUMN accuracy_meters float NULL;

COMMIT TRANSACTION;
