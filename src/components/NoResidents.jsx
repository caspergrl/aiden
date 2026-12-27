import { Upload } from 'lucide-react';
import EmptyState from './EmptyState';

// Business accounts with no residents yet: upload the whole list first, or add
// people one at a time. Without onUpload/onAdd (view-only members) it only explains.
export default function NoResidents({ onUpload, onAdd, style }) {
  const canAdd = !!onUpload;
  return (
    <EmptyState
      art="people"
      title={canAdd ? 'Add your residents' : 'No residents yet'}
      body={canAdd
        ? 'Upload a spreadsheet to add everyone at once, or add residents one at a time.'
        : 'Residents will appear here once your team adds them.'}
      actionLabel={canAdd ? 'Upload residents' : null}
      actionIcon={Upload}
      onAction={onUpload}
      secondaryLabel={canAdd ? 'Add one resident' : null}
      onSecondary={onAdd}
      style={style}
    />
  );
}
