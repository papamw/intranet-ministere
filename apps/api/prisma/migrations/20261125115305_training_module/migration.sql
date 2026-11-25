-- CreateTable
CREATE TABLE "training_courses" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "audience" TEXT NOT NULL DEFAULT '',
    "duration" TEXT NOT NULL DEFAULT '',
    "mode" TEXT NOT NULL DEFAULT 'onsite',
    "location" TEXT NOT NULL DEFAULT '',
    "instructor" TEXT NOT NULL DEFAULT '',
    "theme" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "training_courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_sessions" (
    "id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "deadline" TIMESTAMPTZ(6) NOT NULL,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "reminder_sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "training_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_enrollments" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "queued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "training_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "training_courses_theme_idx" ON "training_courses"("theme");

-- CreateIndex
CREATE INDEX "training_sessions_course_id_starts_at_idx" ON "training_sessions"("course_id", "starts_at");

-- CreateIndex
CREATE INDEX "training_sessions_starts_at_idx" ON "training_sessions"("starts_at");

-- CreateIndex
CREATE INDEX "training_enrollments_user_id_status_idx" ON "training_enrollments"("user_id", "status");

-- CreateIndex
CREATE INDEX "training_enrollments_session_id_status_queued_at_idx" ON "training_enrollments"("session_id", "status", "queued_at");

-- CreateIndex
CREATE UNIQUE INDEX "training_enrollments_session_id_user_id_key" ON "training_enrollments"("session_id", "user_id");

-- AddForeignKey
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "training_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_enrollments" ADD CONSTRAINT "training_enrollments_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "training_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Cohérence des données (FOR-02, FOR-03).
ALTER TABLE "training_courses" ADD CONSTRAINT "training_courses_mode_valid" CHECK ("mode" IN ('onsite', 'remote'));
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_capacity_positive" CHECK ("capacity" > 0);
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_interval_valid" CHECK ("ends_at" > "starts_at");
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_deadline_valid" CHECK ("deadline" <= "starts_at");
ALTER TABLE "training_enrollments" ADD CONSTRAINT "training_enrollments_status_valid"
  CHECK ("status" IN ('enrolled', 'waitlist', 'cancelled', 'present', 'absent'));
