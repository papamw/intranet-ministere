-- Extension nécessaire à la contrainte d'exclusion (égalité sur la salle + chevauchement d'intervalles).
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- CreateTable
CREATE TABLE "rooms_rooms" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "building" TEXT NOT NULL,
    "floor" TEXT NOT NULL DEFAULT '',
    "capacity" INTEGER NOT NULL,
    "equipment" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "rooms_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms_bookings" (
    "id" UUID NOT NULL,
    "room_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "attendees" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'confirmed',
    "cancelled_by" UUID,
    "cancel_reason" TEXT,
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "rooms_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rooms_rooms_name_key" ON "rooms_rooms"("name");

-- CreateIndex
CREATE INDEX "rooms_bookings_room_id_starts_at_idx" ON "rooms_bookings"("room_id", "starts_at");

-- CreateIndex
CREATE INDEX "rooms_bookings_user_id_starts_at_idx" ON "rooms_bookings"("user_id", "starts_at");

-- AddForeignKey
ALTER TABLE "rooms_bookings" ADD CONSTRAINT "rooms_bookings_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms_rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Cohérence des intervalles et capacité (SAL-03).
ALTER TABLE "rooms_rooms" ADD CONSTRAINT "rooms_rooms_capacity_positive" CHECK ("capacity" > 0);
ALTER TABLE "rooms_bookings" ADD CONSTRAINT "rooms_bookings_interval_valid" CHECK ("ends_at" > "starts_at");
ALTER TABLE "rooms_bookings" ADD CONSTRAINT "rooms_bookings_status_valid" CHECK ("status" IN ('confirmed', 'cancelled'));

-- Anti-chevauchement garanti par la base, même sous requêtes concurrentes : deux réservations confirmées de la même
-- salle ne peuvent pas se recouvrir. Les créneaux contigus (fin = début) sont permis ; une annulation libère le créneau.
ALTER TABLE "rooms_bookings" ADD CONSTRAINT "rooms_bookings_no_overlap"
  EXCLUDE USING gist ("room_id" WITH =, tstzrange("starts_at", "ends_at", '[)') WITH &&)
  WHERE ("status" = 'confirmed');
