-- Flyway owns the calomate schema. Authentication and the legacy SQL ledger stay separate.
CREATE TABLE ledger (
    owner_id varchar(255) PRIMARY KEY,
    version bigint NOT NULL,
    revision uuid NOT NULL,
    -- Individual meal creation may precede a full ledger sync.
    metadata jsonb CHECK (jsonb_typeof(metadata) = 'object')
);

-- Match Hibernate's pooled sequence allocation for MealEntry.
CREATE SEQUENCE meal_entry_seq START WITH 1 INCREMENT BY 50;

CREATE TABLE meal_entry (
    id bigint PRIMARY KEY,
    owner_id varchar(255) NOT NULL REFERENCES ledger (owner_id),
    meal_id uuid NOT NULL,
    meal_date date NOT NULL,
    position integer NOT NULL CHECK (position >= 0),
    slot varchar(255) NOT NULL CHECK (slot IN ('breakfast','lunch','dinner','snack')),
    name varchar(255) NOT NULL,
    amount double precision NOT NULL CHECK (amount > 0 AND amount <= 100000),
    ref varchar(255) NOT NULL CHECK (ref IN ('100g','serving')),
    per100 jsonb NOT NULL CHECK (jsonb_typeof(per100) = 'object'),
    food_id varchar(255),
    source varchar(255) NOT NULL CHECK (source IN
        ('search','barcode','photo','text','voice','custom','recipe','template','copy','sample')),
    CONSTRAINT meal_entry_owner_meal_key UNIQUE (owner_id, meal_id)
);

CREATE INDEX meal_entry_owner_date_idx ON meal_entry (owner_id, meal_date);
