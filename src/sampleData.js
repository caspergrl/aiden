// ─── Business sample data ─────────────────────────────────────────────────────
// Business-tier accounts with no data of their own get one sample care
// recipient and one sample to-do so the app isn't empty. Both are saved with
// `isSample: true`, labelled "Sample" in the UI, and removed automatically
// once the user adds a real record of the same kind. Individual accounts never
// get sample data. A copy lives in each app (aiden-project / aiden-web);
// keep them in sync.

export const SAMPLE_RECIPIENT = {
  name: 'Sample Resident',
  nickname: 'Sample',
  relationship: 'Resident',
  birthdate: '1944-02-08',
  address: '123 Example St',
  facilityType: null,
  email: '',
  phone: '',
  photo: null,
  conditions: ['Hypertension'],
  allergies: [],
  medications: ['Lisinopril (Zestril)'],
  insurancePlans: ['medicare'],
  mobility: [],
  notes: 'This is sample data to show how a care recipient looks. Add your first real care recipient and this sample will be removed.',
  importantNumbers: [],
  isSample: true,
};

// recipientId is filled in with the sample recipient's Firestore id at seed time.
export const SAMPLE_TODO = {
  title: 'Collect HIPAA authorization forms',
  completed: false,
  note: 'Sample to-do. Add your first real to-do and this sample will be removed.',
  partnerLink: null,
  recipientId: null,
  isSample: true,
};

export const SAMPLE_BADGE_STYLE = {
  fontSize: 10,
  fontWeight: 800,
  letterSpacing: 0.6,
  textTransform: 'uppercase',
  color: '#7a5a00',
  background: '#fdf3d7',
  borderRadius: 10,
  padding: '2px 8px',
  flexShrink: 0,
  whiteSpace: 'nowrap',
};
