-- Optional clues can travel separately from the GPS fix. Never advance the GPS
-- time just because a landmark arrived, or let a replay overwrite newer data.
alter table incidents add column text_landmark_at timestamptz, add column battery_at timestamptz;
update incidents set battery_at=location_at where battery is not null;

-- Preserve late answers in the timeline once, even after a newer answer.
alter table timeline add column answer_key text;
create unique index answer_once on timeline(incident_id,answer_key) where answer_key is not null;
