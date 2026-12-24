-- Whether the message about an email on the main page has been dismissed.
ALTER TABLE mail ADD COLUMN seen INTEGER NOT NULL DEFAULT 0;
