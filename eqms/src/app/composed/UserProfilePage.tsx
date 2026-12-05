import { UserProfileView } from '@/features/security-authorization/user-management/profile/views/UserProfileView';
import { AuditTrailView } from '@/features/audit-trail/AuditTrailView';

/** User Profile with its Audit Trail tab, put together here so neither feature imports the other. */
export function UserProfilePage() {
  return <UserProfileView renderAuditTrail={(userId) => <AuditTrailView userId={userId} />} />;
}
