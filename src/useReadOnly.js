import { useAuth } from './App';

// View-only members of a business can look but not change shared records
// (the security rules refuse them too).
export default function useReadOnly() {
  const { org, orgRole } = useAuth();
  return !!org && orgRole === 'viewer';
}
