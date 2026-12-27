import { C } from '../theme';
import { useAuth } from '../App';

// Who added a business record. Personal records have no author, so it shows nothing.
export default function AddedBy({ item, style }) {
  const { user } = useAuth();
  if (!item?.createdBy) return null;
  return (
    <p style={{ fontSize: 12, color: C.muted, marginTop: 4, ...style }}>
      Added by {item.createdBy === user?.uid ? 'you' : item.createdByName || 'a team member'}
    </p>
  );
}
