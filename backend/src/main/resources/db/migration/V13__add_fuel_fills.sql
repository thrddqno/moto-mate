CREATE TABLE moto_mate.fuel_fills (
    id UUID PRIMARY KEY,
    motorcycle_id UUID NOT NULL REFERENCES moto_mate.motorcycles(id),
    mileage INTEGER NOT NULL CHECK (mileage >= 0),
    date_filled DATE NOT NULL,
    litres NUMERIC(7, 3) NOT NULL CHECK (litres > 0),
    paid NUMERIC(10, 2) CHECK (paid >= 0),
    full_tank BOOLEAN NOT NULL,
    -- A fill-up before this one was not logged, so the distance since the last one says nothing about economy.
    missed_before BOOLEAN NOT NULL,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);
CREATE INDEX idx_fuel_fills_motorcycle_id ON moto_mate.fuel_fills(motorcycle_id);
