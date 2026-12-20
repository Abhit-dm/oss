-- Services need a super admin's approval before customers can see them. Hotels use the existing submitted/approved statuses.
ALTER TABLE services ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'not_requested'
  CHECK (approval_status IN ('not_requested', 'pending', 'approved', 'rejected'));
-- Services that were already live before approvals existed stay visible.
UPDATE services SET approval_status = 'approved' WHERE status = 'active' AND approval_status = 'not_requested';
